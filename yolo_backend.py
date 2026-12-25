from __future__ import annotations

import logging
import os
import re
import sqlite3
import threading
import time
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

import cv2
from fastapi import FastAPI, File, Form, HTTPException, UploadFile, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse, JSONResponse
from fastapi.exception_handlers import RequestValidationError
from starlette.exceptions import HTTPException as StarletteHTTPException
from ultralytics import YOLO

from traffic_intelligence import get_traffic_intelligence, TrafficIntelligence
from traffic_intelligence import get_incident_detector, reset_incident_detector

# Configure structured logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s [%(levelname)s] %(name)s: %(message)s',
    datefmt='%Y-%m-%d %H:%M:%S',
)
logger = logging.getLogger("margam")

BASE_DIR = Path(__file__).resolve().parent
UPLOAD_DIR = BASE_DIR / "uploads"
UPLOAD_DIR.mkdir(exist_ok=True)
DATA_DIR = BASE_DIR / "data"
DATA_DIR.mkdir(exist_ok=True)
DB_PATH = DATA_DIR / "margam.db"
MODEL_NAME = os.getenv("YOLO_MODEL", "yolov8n.pt")
CONFIDENCE = float(os.getenv("YOLO_CONFIDENCE", "0.35"))
VEHICLE_CLASSES = {"car", "motorcycle", "bus", "truck", "bicycle"}
SCHEMA_VERSION = 1

# Security: allowed file extensions and max size
ALLOWED_EXTENSIONS = {".mp4", ".avi", ".mov", ".mkv", ".webm", ".mpeg", ".mpg"}
MAX_UPLOAD_SIZE = 500 * 1024 * 1024  # 500 MB
# Safe filename pattern: alphanumeric, dots, underscores, hyphens only
SAFE_FILENAME_PATTERN = re.compile(r'^[a-zA-Z0-9._-]+$')

# Performance: frame sampling
FRAME_SAMPLE_RATE = int(os.getenv("YOLO_FRAME_SAMPLE_RATE", "1"))  # Process every Nth frame
FRAME_SKIP_LOG_INTERVAL = 30  # Log skip stats every N frames
_frame_counter = 0  # Frame counter for sampling

# Security: API key for sensitive endpoints
API_KEY = os.getenv("MARGAM_API_KEY", "")

# Security: rate limiting
RATE_LIMIT_WINDOW = 60  # seconds
RATE_LIMIT_MAX_REQUESTS = 300  # requests per window (increased for frontend polling)
_rate_limit_clients: Dict[str, List[float]] = {}
_rate_limit_lock = threading.Lock()

# Endpoints exempt from rate limiting. These are lightweight, read-only, and
# polled frequently by the frontend. Exempting them prevents legitimate UI
# polling from exhausting the rate limit while security-sensitive endpoints
# (upload, session delete, incident acknowledge, etc.) remain protected.
_RATE_LIMIT_EXEMPT_PATHS = {
    "/api/health",
    "/api/status",
    "/api/traffic/status",
    "/api/traffic/congestion",
    "/api/traffic/behavior",
    "/api/traffic/throughput",
}

app = FastAPI(title="MARGAM YOLO Traffic Vision API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        # Production origins (configure via CORS_ORIGINS env var, comma-separated)
        *(os.getenv("CORS_ORIGINS", "").split(",") if os.getenv("CORS_ORIGINS") else []),
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Security headers middleware
@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["X-XSS-Protection"] = "1; mode=block"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response

@app.middleware("http")
async def auth_middleware(request: Request, call_next):
    # Read-only GET endpoints are public — the frontend needs them without auth.
    # Never embed MARGAM_API_KEY in VITE_ variables or browser JavaScript.
    if request.method == "GET":
        return await call_next(request)

    # State-changing operations require API key when configured.
    # MARGAM_API_KEY is backend-only; never ship it to the browser.
    path = request.url.path
    api_key = request.headers.get("X-API-Key")
    if API_KEY and api_key != API_KEY:
        return JSONResponse(
            status_code=401,
            content={"success": False, "error": "Invalid or missing API key"},
            headers=_cors_headers(request),
        )
    return await call_next(request)


def _check_rate_limit(client_ip: str) -> bool:
    """Check if client has exceeded rate limit. Returns True if allowed."""
    now = time.time()
    with _rate_limit_lock:
        if client_ip not in _rate_limit_clients:
            _rate_limit_clients[client_ip] = []
        # Remove old entries
        _rate_limit_clients[client_ip] = [
            t for t in _rate_limit_clients[client_ip] if now - t < RATE_LIMIT_WINDOW
        ]
        if len(_rate_limit_clients[client_ip]) >= RATE_LIMIT_MAX_REQUESTS:
            return False
        _rate_limit_clients[client_ip].append(now)
        return True

def _cors_headers(request: Request) -> dict[str, str]:
    """Return CORS headers for error responses that bypass the CORSMiddleware."""
    origin = request.headers.get("origin", "")
    allowed_origins = [
        "http://localhost:3000", "http://127.0.0.1:3000",
        "http://localhost:5173", "http://127.0.0.1:5173",
    ]
    # Add production origins from CORS_ORIGINS env var
    cors_env = os.getenv("CORS_ORIGINS", "")
    if cors_env:
        allowed_origins.extend([o.strip() for o in cors_env.split(",") if o.strip()])
    # Only echo back the origin if it's in the allowlist; otherwise omit the header
    if origin and origin in allowed_origins:
        return {
            "Access-Control-Allow-Origin": origin,
            "Access-Control-Allow-Credentials": "true",
            "Access-Control-Allow-Methods": "*",
            "Access-Control-Allow-Headers": "*",
        }
    return {}


@app.middleware("http")
async def rate_limit_middleware(request: Request, call_next):
    client_ip = request.client.host if request.client else "unknown"
    path = request.url.path
    # Exempt lightweight health/status endpoints from rate limiting so frontend
    # polling does not exhaust the rate limit and block security-sensitive calls.
    if path not in _RATE_LIMIT_EXEMPT_PATHS and not _check_rate_limit(client_ip):
        logger.warning("Rate limit exceeded for %s", client_ip)
        return JSONResponse(
            status_code=429,
            content={"success": False, "error": "Rate limit exceeded. Try again later."},
            headers=_cors_headers(request),
        )
    return await call_next(request)



@app.middleware("http")
async def log_requests(request: Request, call_next):
    start_time = time.time()
    try:
        response = await call_next(request)
        duration = (time.time() - start_time) * 1000
        logger.info(
            "%s %s %s %.1fms",
            request.method,
            request.url.path,
            response.status_code,
            duration,
        )
        return response
    except Exception as exc:
        duration = (time.time() - start_time) * 1000
        logger.error(
            "%s %s ERROR %.1fms: %s",
            request.method,
            request.url.path,
            duration,
            str(exc),
        )
        raise


# Exception handlers for consistent error responses
@app.exception_handler(StarletteHTTPException)
async def http_exception_handler(request: Request, exc: StarletteHTTPException):
    logger.warning("HTTP %s error at %s: %s", exc.status_code, request.url.path, exc.detail)
    return JSONResponse(
        status_code=exc.status_code,
        content={"success": False, "error": exc.detail},
    )


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    logger.warning("Validation error at %s: %s", request.url.path, str(exc))
    return JSONResponse(
        status_code=422,
        content={"success": False, "error": "Invalid request parameters"},
    )


@app.exception_handler(Exception)
async def general_exception_handler(request: Request, exc: Exception):
    logger.error("Unhandled error at %s: %s", request.url.path, str(exc), exc_info=True)
    return JSONResponse(
        status_code=500,
        content={"success": False, "error": "Internal server error"},
    )

model: YOLO | None = None
model_lock = threading.Lock()
state_lock = threading.Lock()
capture_lock = threading.Lock()
capture: cv2.VideoCapture | None = None
source_name = "No video loaded"
running = False
paused = False
current_session_id: int | None = None

# Tracking/session state
tracked_ids_current: set[int] = set()
unique_ids_seen: set[int] = set()
unique_counts_by_class: dict[str, int] = {name: 0 for name in sorted(VEHICLE_CLASSES)}
tracking_active = False
track_lock = threading.Lock()

# Frame processing counter for unique frame numbering
_frame_counter: int = 0
# DB write batching: only persist traffic intelligence every N frames
_TI_DB_WRITE_INTERVAL = 30
_ti_db_write_counter: int = 0

latest_stats: dict[str, Any] = {
    "running": False, "source": source_name, "vehicle_count": 0,
    "counts": {"car": 0, "motorcycle": 0, "bus": 0, "truck": 0, "bicycle": 0},
    "fps": 0, "latency_ms": 0, "confidence": CONFIDENCE,
    "message": "Upload a traffic video to start YOLO detection.",
    "tracking_active": False,
    "tracked_count": 0,
    "unique_vehicle_count": 0,
    "unique_counts": {"car": 0, "motorcycle": 0, "bus": 0, "truck": 0, "bicycle": 0},
}


def get_db() -> sqlite3.Connection:
    """Get a database connection with row factory."""
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    """Initialize database schema with versioning."""
    with get_db() as conn:
        cursor = conn.cursor()
        # Schema version table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS schema_version (
                version INTEGER PRIMARY KEY,
                applied_at TEXT NOT NULL
            )
        """)
        # Check current version
        cursor.execute("SELECT version FROM schema_version ORDER BY version DESC LIMIT 1")
        row = cursor.fetchone()
        current_version = row[0] if row else 0

        # Create all tables idempotently. CREATE TABLE IF NOT EXISTS is a no-op
        # when the table already exists, so this is safe to run on every
        # startup. It ensures tables added in later code versions (e.g.
        # incidents, congestion_history) are created even if the database was
        # initialized by an older code version that already recorded
        # schema_version = 1. Without this, GET /api/incidents and
        # GET /api/traffic/session-congestion/{session_id} return 500 because
        # their tables are missing from the database.
        # Sessions table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS sessions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                source_name TEXT NOT NULL,
                video_filename TEXT,
                started_at TEXT NOT NULL,
                ended_at TEXT,
                total_frames_processed INTEGER DEFAULT 0,
                tracking_active INTEGER DEFAULT 0,
                created_at TEXT NOT NULL,
                lat REAL,
                lng REAL,
                location_name TEXT
            )
        """)
        # Migration: add location columns if they don't exist (for existing databases)
        cursor.execute("PRAGMA table_info(sessions)")
        columns = [row[1] for row in cursor.fetchall()]
        if 'lat' not in columns:
            cursor.execute("ALTER TABLE sessions ADD COLUMN lat REAL")
        if 'lng' not in columns:
            cursor.execute("ALTER TABLE sessions ADD COLUMN lng REAL")
        if 'location_name' not in columns:
            cursor.execute("ALTER TABLE sessions ADD COLUMN location_name TEXT")
        # Session counts per class - with unique constraint for upsert
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS session_counts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                session_id INTEGER NOT NULL,
                class_name TEXT NOT NULL,
                current_count INTEGER DEFAULT 0,
                unique_count INTEGER DEFAULT 0,
                updated_at TEXT NOT NULL,
                FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE,
                UNIQUE(session_id, class_name)
            )
        """)
        # Session metrics (aggregated)
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS session_metrics (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                session_id INTEGER NOT NULL,
                avg_fps REAL DEFAULT 0,
                avg_latency_ms REAL DEFAULT 0,
                max_fps REAL DEFAULT 0,
                min_fps REAL DEFAULT 0,
                total_unique_vehicles INTEGER DEFAULT 0,
                updated_at TEXT NOT NULL,
                FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
            )
        """)
        # Indexes for query performance
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_sessions_started_at ON sessions(started_at DESC)")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_session_counts_session_id ON session_counts(session_id)")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_session_metrics_session_id ON session_metrics(session_id)")

        # Traffic intelligence tables
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS traffic_observations (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                session_id INTEGER NOT NULL,
                frame_number INTEGER NOT NULL,
                timestamp TEXT NOT NULL,
                vehicle_count INTEGER NOT NULL,
                unique_count INTEGER NOT NULL,
                counts_json TEXT NOT NULL,
                unique_counts_json TEXT NOT NULL,
                fps REAL NOT NULL,
                latency_ms REAL NOT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
            )
        """)
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS congestion_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                session_id INTEGER NOT NULL,
                score REAL NOT NULL,
                category TEXT NOT NULL,
                confidence REAL NOT NULL,
                density REAL NOT NULL,
                slow_ratio REAL NOT NULL,
                stopped_ratio REAL NOT NULL,
                density_trend TEXT NOT NULL,
                data_quality TEXT NOT NULL,
                details_json TEXT NOT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
            )
        """)
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS throughput_counts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                session_id INTEGER NOT NULL,
                class_name TEXT NOT NULL,
                crossing_count INTEGER DEFAULT 0,
                unique_tracks_crossed INTEGER DEFAULT 0,
                measurement_window_seconds REAL NOT NULL,
                vehicles_per_minute REAL NOT NULL,
                created_at TEXT NOT NULL,
                FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
            )
        """)
        # Indexes for traffic intelligence tables
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_traffic_obs_session ON traffic_observations(session_id)")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_congestion_hist_session ON congestion_history(session_id)")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_throughput_session ON throughput_counts(session_id)")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_traffic_obs_timestamp ON traffic_observations(timestamp)")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_congestion_hist_timestamp ON congestion_history(created_at)")

        # Incident/Anomaly detection table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS incidents (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                session_id INTEGER NOT NULL,
                incident_type TEXT NOT NULL,
                severity TEXT NOT NULL,
                confidence REAL NOT NULL,
                description TEXT NOT NULL,
                evidence_json TEXT NOT NULL,
                acknowledged INTEGER DEFAULT 0,
                acknowledged_at TEXT,
                created_at TEXT NOT NULL,
                FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
            )
        """)
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_incidents_session ON incidents(session_id)")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_incidents_created_at ON incidents(created_at)")
        cursor.execute("CREATE INDEX IF NOT EXISTS idx_incidents_acknowledged ON incidents(acknowledged)")

        # Record schema version only when it changes
        if current_version < SCHEMA_VERSION:
            cursor.execute(
                "INSERT OR REPLACE INTO schema_version (version, applied_at) VALUES (?, ?)",
                (SCHEMA_VERSION, datetime.now(timezone.utc).isoformat())
            )
        conn.commit()


def create_session(source_name: str, video_filename: str | None, lat: float | None = None, lng: float | None = None, location_name: str | None = None) -> int:
    """Create a new session record and return its ID."""
    now = datetime.now(timezone.utc).isoformat()
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute(
            """
            INSERT INTO sessions (source_name, video_filename, started_at, ended_at, total_frames_processed, tracking_active, created_at, lat, lng, location_name)
            VALUES (?, ?, ?, NULL, 0, 0, ?, ?, ?, ?)
            """,
            (source_name, video_filename, now, now, lat, lng, location_name)
        )
        conn.commit()
        return cursor.lastrowid


def update_session_frame(session_id: int, stats: dict[str, Any]) -> None:
    """Update session with current frame stats (called periodically)."""
    now = datetime.now(timezone.utc).isoformat()
    with get_db() as conn:
        cursor = conn.cursor()
        # Update session frame count and tracking status
        cursor.execute(
            """
            UPDATE sessions
            SET total_frames_processed = total_frames_processed + 1,
                tracking_active = ?
            WHERE id = ?
            """,
            (1 if stats.get("tracking_active") else 0, session_id)
        )
        # Upsert per-class counts
        counts = stats.get("counts", {})
        unique_counts = stats.get("unique_counts", {})
        for cls_name in sorted(VEHICLE_CLASSES):
            cursor.execute(
                """
                INSERT INTO session_counts (session_id, class_name, current_count, unique_count, updated_at)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(session_id, class_name) DO UPDATE SET
                    current_count = excluded.current_count,
                    unique_count = excluded.unique_count,
                    updated_at = excluded.updated_at
                """,
                (session_id, cls_name, counts.get(cls_name, 0), unique_counts.get(cls_name, 0), now)
            )
        conn.commit()


def finalize_session(session_id: int, stats: dict[str, Any]) -> None:
    """Finalize session with aggregated metrics when video ends or new source starts."""
    now = datetime.now(timezone.utc).isoformat()
    with get_db() as conn:
        cursor = conn.cursor()
        # Get frame count for averaging
        cursor.execute("SELECT total_frames_processed FROM sessions WHERE id = ?", (session_id,))
        row = cursor.fetchone()
        total_frames = row[0] if row else 0

        # Calculate averages from session_metrics if we tracked them, or use final stats
        unique_total = stats.get("unique_vehicle_count", 0)
        fps = stats.get("fps", 0)
        latency = stats.get("latency_ms", 0)

        cursor.execute(
            """
            INSERT INTO session_metrics (session_id, avg_fps, avg_latency_ms, max_fps, min_fps, total_unique_vehicles, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (session_id, fps, latency, fps, latency, unique_total, now)
        )
        cursor.execute(
            "UPDATE sessions SET ended_at = ? WHERE id = ?",
            (now, session_id)
        )
        conn.commit()


def get_all_sessions() -> list[dict[str, Any]]:
    """Get all sessions with summary data."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("""
            SELECT
                s.id,
                s.source_name,
                s.video_filename,
                s.started_at,
                s.ended_at,
                s.total_frames_processed,
                s.tracking_active,
                s.lat,
                s.lng,
                s.location_name,
                COALESCE(SUM(sc.unique_count), 0) as total_unique_vehicles
            FROM sessions s
            LEFT JOIN session_counts sc ON s.id = sc.session_id
            GROUP BY s.id
            ORDER BY s.started_at DESC
        """)
        rows = cursor.fetchall()
        return [dict(row) for row in rows]


def get_session_detail(session_id: int) -> dict[str, Any] | None:
    """Get detailed session data including per-class counts and metrics."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM sessions WHERE id = ?", (session_id,))
        session = cursor.fetchone()
        if not session:
            return None
        session_dict = dict(session)

        cursor.execute("SELECT class_name, current_count, unique_count FROM session_counts WHERE session_id = ?", (session_id,))
        counts = [dict(row) for row in cursor.fetchall()]
        session_dict["counts"] = counts

        cursor.execute("SELECT * FROM session_metrics WHERE session_id = ?", (session_id,))
        metrics = cursor.fetchone()
        if metrics:
            session_dict["metrics"] = dict(metrics)

        return session_dict


def delete_session(session_id: int) -> bool:
    """Delete a session and all related data."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("DELETE FROM sessions WHERE id = ?", (session_id,))
        conn.commit()
        return cursor.rowcount > 0


# Initialize database on module load
init_db()


def sanitize_filename(filename: str) -> str:
    """Sanitize a filename to prevent path traversal and unsafe characters."""
    # Get just the basename
    name = Path(filename).name
    # Replace unsafe characters with underscore
    name = re.sub(r'[^a-zA-Z0-9._-]', '_', name)
    # Ensure it's not empty
    if not name or name in ('.', '..'):
        name = 'uploaded_file'
    return name


def cleanup_upload_file(filename: str) -> None:
    """Safely delete an uploaded file."""
    try:
        safe_name = sanitize_filename(filename)
        file_path = UPLOAD_DIR / safe_name
        if file_path.exists():
            file_path.unlink()
            logger.info("Deleted upload file: %s", file_path)
    except Exception as exc:
        logger.warning("Failed to delete upload file %s: %s", filename, exc)


def get_model() -> YOLO:
    global model
    with model_lock:
        if model is None:
            try:
                model = YOLO(MODEL_NAME)
            except Exception as exc:
                raise RuntimeError(
                    f"YOLO model '{MODEL_NAME}' could not be loaded ({exc}). "
                    "Place yolov8n.pt in the backend working directory or set YOLO_MODEL to a valid model path."
                ) from exc
        return model


def reset_tracking_session() -> None:
    global tracked_ids_current, unique_ids_seen, unique_counts_by_class, tracking_active, current_session_id
    with track_lock:
        tracked_ids_current = set()
        unique_ids_seen = set()
        unique_counts_by_class = {name: 0 for name in sorted(VEHICLE_CLASSES)}
        tracking_active = False
    current_session_id = None

    # Reset traffic intelligence
    try:
        ti = get_traffic_intelligence()
        ti.reset()
    except Exception:
        pass  # Don't let TI errors break the reset


def set_source(path: str | int, name: str, lat: float | None = None, lng: float | None = None, location_name: str | None = None) -> None:
    global capture, source_name, running, latest_stats, current_session_id

    # Finalize previous session if exists
    if current_session_id is not None:
        finalize_session(current_session_id, latest_stats)

    new_cap = cv2.VideoCapture(path if isinstance(path, int) else str(path))
    if not new_cap.isOpened():
        new_cap.release()
        raise ValueError("OpenCV could not open this video. Try a standard MP4 (H.264) file.")

    video_filename = None
    if isinstance(path, str) and not isinstance(path, int):
        video_filename = sanitize_filename(Path(path).name)

    with capture_lock:
        old = capture
        capture = new_cap
        source_name = name
        running = True
        if old is not None:
            old.release()

    reset_tracking_session()
    current_session_id = create_session(source_name, video_filename, lat, lng, location_name)

    # Initialize traffic intelligence for new session
    try:
        ti = get_traffic_intelligence()
        ti.set_session(current_session_id)
        # Set default ROI to center 80% of frame (normalized)
        ti.set_roi(0.1, 0.1, 0.9, 0.9)
    except Exception:
        pass  # Don't let TI errors break the stream

    with state_lock:
        latest_stats = {
            "running": True, "source": source_name, "vehicle_count": 0,
            "counts": {"car": 0, "motorcycle": 0, "bus": 0, "truck": 0, "bicycle": 0},
            "fps": 0, "latency_ms": 0, "confidence": CONFIDENCE,
            "message": "Video loaded. YOLO is tracking and counting vehicles.",
            "tracking_active": False,
            "tracked_count": 0,
            "unique_vehicle_count": 0,
            "unique_counts": {"car": 0, "motorcycle": 0, "bus": 0, "truck": 0, "bicycle": 0},
            # Traffic intelligence fields
            "congestion_score": 0,
            "congestion_category": "Unknown",
            "congestion_confidence": 0.0,
            "congestion_density": 0.0,
            "congestion_slow_ratio": 0.0,
            "congestion_stopped_ratio": 0.0,
            "congestion_density_trend": "insufficient_data",
            "congestion_data_quality": "insufficient",
            "behavior_signals": [],
            "throughput_vpm": 0.0,
            "throughput_crossings": 0,
            "throughput_unique_tracks": 0,
            "throughput_data_quality": "none",
        }


def make_frame() -> bytes | None:
    global running, tracked_ids_current, unique_ids_seen, unique_counts_by_class, tracking_active
    global _frame_counter
    with capture_lock:
        cap = capture
        if cap is None or not running or paused:
            return None
        ok, frame = cap.read()
        if not ok:
            # Loop uploaded recordings for continuous dashboard playback.
            cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
            ok, frame = cap.read()
        if not ok:
            return None

    # Frame sampling: process every Nth frame to reduce CPU load
    _frame_counter += 1
    if _frame_counter % FRAME_SAMPLE_RATE != 0:
        # Skip YOLO processing but still return the frame for display
        ok, encoded = cv2.imencode(".jpg", frame, [int(cv2.IMWRITE_JPEG_QUALITY), 82])
        return encoded.tobytes() if ok else None

    started = time.perf_counter()
    try:
        detector = get_model()
        # Use tracking if available; fall back to predict if track fails
        try:
            results = detector.track(frame, conf=CONFIDENCE, verbose=False, imgsz=640, persist=True)
            tracking_active = True
        except Exception:
            try:
                results = detector.predict(frame, conf=CONFIDENCE, verbose=False, imgsz=640)
                tracking_active = False
            except Exception:
                raise
        result = results[0]
        counts = {name: 0 for name in sorted(VEHICLE_CLASSES)}
        current_tracked = set()
        if result.boxes is not None:
            boxes = result.boxes
            for i in range(len(boxes)):
                box = boxes[i]
                cls_id = int(box.cls[0].item())
                label = detector.names.get(cls_id, str(cls_id))
                if label not in VEHICLE_CLASSES:
                    continue
                counts[label] += 1
                conf = float(box.conf[0].item())
                x1, y1, x2, y2 = map(int, box.xyxy[0].tolist())
                color = (50, 220, 150)
                tid = None
                try:
                    if getattr(boxes, "id", None) is not None and boxes.id is not None:
                        tid_val = boxes.id[i]
                        if tid_val is not None:
                            # handle tensor
                            try:
                                tid = int(tid_val.item())
                            except Exception:
                                tid = int(tid_val)
                except Exception:
                    tid = None
                if tid is not None:
                    current_tracked.add(tid)
                cv2.rectangle(frame, (x1, y1), (x2, y2), color, 2)
                if tid is not None:
                    text = f"{label.upper()} #{tid} {conf * 100:.0f}%"
                else:
                    text = f"{label.upper()} {conf * 100:.0f}%"
                (tw, th), _ = cv2.getTextSize(text, cv2.FONT_HERSHEY_SIMPLEX, 0.5, 2)
                top = max(0, y1 - th - 10)
                cv2.rectangle(frame, (x1, top), (x1 + tw + 8, top + th + 8), color, -1)
                cv2.putText(frame, text, (x1 + 4, top + th + 2),
                            cv2.FONT_HERSHEY_SIMPLEX, 0.5, (10, 25, 35), 2, cv2.LINE_AA)

        # Update unique counts for new track IDs
        if tracking_active and current_tracked:
            with track_lock:
                tracked_ids_current = set(current_tracked)
                for tid in current_tracked:
                    if tid not in unique_ids_seen:
                        unique_ids_seen.add(tid)
                        # attribute to most common class for this frame? we don't have per-tid class mapping easily
                        # but we count by class of current detections; better to track per-tid class
                        pass
            # Better approach: track class per tid
        # Redo unique counting with class mapping
        with track_lock:
            tracked_ids_current = set(current_tracked)
            # build tid->class map for current frame
            tid_to_class = {}
            if tracking_active and result.boxes is not None:
                boxes = result.boxes
                for i in range(len(boxes)):
                    box = boxes[i]
                    cls_id = int(box.cls[0].item())
                    label = detector.names.get(cls_id, str(cls_id))
                    if label not in VEHICLE_CLASSES:
                        continue
                    tid = None
                    try:
                        if getattr(boxes, "id", None) is not None and boxes.id is not None:
                            tid_val = boxes.id[i]
                            if tid_val is not None:
                                try:
                                    tid = int(tid_val.item())
                                except Exception:
                                    tid = int(tid_val)
                    except Exception:
                        tid = None
                    if tid is not None:
                        tid_to_class[tid] = label
            for tid, cls_label in tid_to_class.items():
                if tid not in unique_ids_seen:
                    unique_ids_seen.add(tid)
                    if cls_label in unique_counts_by_class:
                        unique_counts_by_class[cls_label] += 1

        latency = (time.perf_counter() - started) * 1000
        cv2.putText(frame, "MARGAM | YOLO VEHICLE TRACKING", (14, 30),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.72, (255, 255, 255), 2, cv2.LINE_AA)

        # Prepare frame data for traffic intelligence
        _frame_counter += 1
        frame_number = _frame_counter

        # Build track data for traffic intelligence
        tracks_data = []
        if tracking_active and result.boxes is not None:
            boxes = result.boxes
            for i in range(len(boxes)):
                box = boxes[i]
                cls_id = int(box.cls[0].item())
                label = detector.names.get(cls_id, str(cls_id))
                if label not in VEHICLE_CLASSES:
                    continue
                conf = float(box.conf[0].item())
                x1, y1, x2, y2 = map(int, box.xyxy[0].tolist())
                tid = None
                try:
                    if getattr(boxes, "id", None) is not None and boxes.id is not None:
                        tid_val = boxes.id[i]
                        if tid_val is not None:
                            try:
                                tid = int(tid_val.item())
                            except Exception:
                                tid = int(tid_val)
                except Exception:
                    tid = None
                if tid is not None:
                    tracks_data.append({
                        "track_id": tid,
                        "class_name": label,
                        "x": (x1 + x2) / 2 / frame.shape[1],  # normalized x
                        "y": (y1 + y2) / 2 / frame.shape[0],  # normalized y
                        "w": (x2 - x1) / frame.shape[1],
                        "h": (y2 - y1) / frame.shape[0],
                    })

        # Prepare frame data for traffic intelligence
        timestamp = time.time()
        current_counts = counts
        current_unique_counts = dict(unique_counts_by_class)
        current_tracked_count = len(tracked_ids_current) if tracking_active else 0
        current_unique_total = len(unique_ids_seen)
        current_fps = round(1000 / latency, 1) if latency > 0 else 0
        current_latency = round(latency, 1)
        tracking_msg = "YOLO is tracking and counting vehicles." if tracking_active else "YOLO is detecting vehicles (tracking unavailable)."

        # Feed frame data to traffic intelligence
        frame_data = {
            "frame_number": frame_number,
            "timestamp": timestamp,
            "vehicle_count": sum(current_counts.values()),
            "counts": current_counts,
            "unique_count": current_unique_total,
            "tracked_ids": list(tracked_ids_current) if tracking_active else [],
            "tracks": tracks_data,
            "fps": current_fps,
            "latency_ms": current_latency,
        }

        # Process frame through traffic intelligence
        try:
            ti = get_traffic_intelligence()
            ti.process_frame(frame_data)
        except Exception:
            pass  # Don't let TI errors break the stream

        # Get traffic intelligence status
        ti_status = {}
        try:
            ti = get_traffic_intelligence()
            ti_status = ti.get_status()
        except Exception:
            pass

        congestion = ti_status.get("congestion")
        behavior_signals = ti_status.get("behavior_signals", [])
        throughput = ti_status.get("throughput")

        # Prepare updated stats
        current_counts = counts
        current_unique_counts = dict(unique_counts_by_class)
        current_tracked_count = len(tracked_ids_current) if tracking_active else 0
        current_unique_total = len(unique_ids_seen)
        current_fps = round(1000 / latency, 1) if latency > 0 else 0
        current_latency = round(latency, 1)
        tracking_msg = "YOLO is tracking and counting vehicles." if tracking_active else "YOLO is detecting vehicles (tracking unavailable)."

        with state_lock:
            latest_stats.update({
                "running": True, "source": source_name,
                "vehicle_count": sum(current_counts.values()), "counts": current_counts,
                "latency_ms": current_latency,
                "fps": current_fps,
                "confidence": CONFIDENCE,
                "message": tracking_msg,
                "tracking_active": tracking_active,
                "tracked_count": current_tracked_count,
                "unique_vehicle_count": current_unique_total,
                "unique_counts": current_unique_counts,
                # Traffic intelligence fields
                "congestion_score": congestion.get("score", 0) if congestion else 0,
                "congestion_category": congestion.get("category", "Unknown") if congestion else "Unknown",
                "congestion_confidence": congestion.get("confidence", 0.0) if congestion else 0.0,
                "congestion_density": congestion.get("density", 0.0) if congestion else 0.0,
                "congestion_slow_ratio": congestion.get("slow_vehicle_ratio", 0.0) if congestion else 0.0,
                "congestion_stopped_ratio": congestion.get("stopped_vehicle_ratio", 0.0) if congestion else 0.0,
                "congestion_density_trend": congestion.get("density_trend", "insufficient_data") if congestion else "insufficient_data",
                "congestion_data_quality": congestion.get("data_quality", "insufficient") if congestion else "insufficient",
                "behavior_signals": [s.get("signal", "") for s in behavior_signals],
                "throughput_vpm": throughput.get("vehicles_per_minute", 0.0) if throughput else 0.0,
                "throughput_crossings": throughput.get("total_crossings", 0) if throughput else 0,
                "throughput_unique_tracks": throughput.get("unique_tracks_crossed", 0) if throughput else 0,
                "throughput_data_quality": throughput.get("data_quality", "none") if throughput else "none",
            })

        # Persist to database periodically (every _TI_DB_WRITE_INTERVAL frames to avoid overhead)
        if current_session_id is not None and (sum(current_counts.values()) > 0 or current_unique_total > 0):
            global _ti_db_write_counter
            _ti_db_write_counter += 1
            if _ti_db_write_counter % _TI_DB_WRITE_INTERVAL != 0:
                # Skip DB write this frame, but still update in-memory session stats
                pass
            else:
                try:
                    update_session_frame(current_session_id, latest_stats)

                    # Persist traffic intelligence data
                    try:
                        ti = get_traffic_intelligence()
                        ti_status = ti.get_status()

                        congestion = ti_status.get("congestion")
                        if congestion:
                            # Save traffic observation
                            now = datetime.now(timezone.utc).isoformat()
                            with get_db() as conn:
                                cursor = conn.cursor()
                                cursor.execute("""
                                    INSERT INTO traffic_observations
                                    (session_id, frame_number, timestamp, vehicle_count, unique_count,
                                     counts_json, unique_counts_json, fps, latency_ms, created_at)
                                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                                """, (
                                    current_session_id,
                                    frame_number,
                                    datetime.now(timezone.utc).isoformat(),
                                    sum(current_counts.values()),
                                    current_unique_total,
                                    json.dumps(current_counts),
                                    json.dumps(current_unique_counts),
                                    current_fps,
                                    current_latency,
                                    now
                                ))

                                # Save congestion history
                                if ti_status.get("congestion"):
                                    c = ti_status["congestion"]
                                    cursor.execute("""
                                        INSERT INTO congestion_history
                                        (session_id, score, category, confidence, density, slow_ratio,
                                         stopped_ratio, density_trend, data_quality, details_json, created_at)
                                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                                    """, (
                                        current_session_id,
                                        c.get("score", 0),
                                        c.get("category", "Unknown"),
                                        c.get("confidence", 0.0),
                                        c.get("density", 0.0),
                                        c.get("slow_vehicle_ratio", 0.0),
                                        c.get("stopped_vehicle_ratio", 0.0),
                                        c.get("density_trend", "insufficient_data"),
                                        c.get("data_quality", "insufficient"),
                                        json.dumps(c.get("details", {})),
                                        now
                                    ))

                                # Save throughput if available
                                throughput = ti_status.get("throughput")
                                if throughput and throughput.get("total_crossings", 0) > 0:
                                    cursor.execute("""
                                        INSERT INTO throughput_counts
                                        (session_id, class_name, crossing_count, unique_tracks_crossed,
                                         measurement_window_seconds, vehicles_per_minute, created_at)
                                        VALUES (?, ?, ?, ?, ?, ?, ?)
                                    """, (
                                        current_session_id,
                                        "all",
                                        throughput.get("total_crossings", 0),
                                        throughput.get("unique_tracks_crossed", 0),
                                        throughput.get("measurement_window_seconds", 0.0),
                                        throughput.get("vehicles_per_minute", 0.0),
                                        now
                                    ))

                                # Detect and persist incidents
                                try:
                                    detector = get_incident_detector()
                                    new_incidents = detector.detect(ti_status, latest_stats)
                                    for inc in new_incidents:
                                        cursor.execute("""
                                            INSERT INTO incidents
                                            (session_id, incident_type, severity, confidence,
                                             description, evidence_json, acknowledged, created_at)
                                            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                                        """, (
                                            current_session_id,
                                            inc["incident_type"],
                                            inc["severity"],
                                            inc["confidence"],
                                            inc["description"],
                                            json.dumps(inc["details"]),
                                            0,
                                            inc["created_at"],
                                        ))
                                except Exception:
                                    pass  # Don't let incident detection break the stream
                                conn.commit()
                    except Exception:
                        pass  # Don't let TI DB errors break the stream
                except Exception:
                    pass  # Don't let DB errors break the stream

        ok, encoded = cv2.imencode(".jpg", frame, [int(cv2.IMWRITE_JPEG_QUALITY), 82])
        return encoded.tobytes() if ok else None
    except Exception as exc:
        with state_lock:
            latest_stats["message"] = f"Detection/Tracking error: {exc}"
        try:
            ok, encoded = cv2.imencode(".jpg", frame)
            return encoded.tobytes() if ok else None
        except Exception:
            return None


# =============================================================================
# Incident and Anomaly Detection
# =============================================================================

class IncidentDetector:
    """
    Detects traffic incidents and anomalies based on YOLO detection/tracking
    data and traffic intelligence metrics.

    Detectable anomalies:
    - Unusually high congestion
    - Sustained traffic stoppage
    - Sudden reductions in throughput
    - Unusual density changes
    - Camera or processing failure
    - Stale observations
    """

    def __init__(self, config: Optional[Dict[str, Any]] = None):
        self.config = {
            "congestion_high_threshold": 75,
            "congestion_severe_threshold": 90,
            "stopped_ratio_threshold": 0.30,
            "slow_ratio_threshold": 0.50,
            "throughput_drop_threshold": 0.50,
            "density_change_threshold": 0.40,
            "stale_observation_seconds": 60,
            "min_frames_for_anomaly": 5,
            "duplicate_suppression_seconds": 30,
            **(config or {}),
        }
        self._lock = threading.RLock()
        self._active_incidents: Dict[str, Dict[str, Any]] = {}
        self._incident_id_counter = 0
        self._last_detection_time: Optional[float] = None
        self._last_congestion_score: Optional[float] = None
        self._last_throughput: Optional[float] = None
        self._last_density: Optional[float] = None

    def detect(self, ti_status: Dict[str, Any], backend_status: Dict[str, Any]) -> List[Dict[str, Any]]:
        """
        Analyze current traffic intelligence and backend status for anomalies.
        Returns a list of new incident dicts (not yet persisted).
        """
        with self._lock:
            now = time.time()
            new_incidents: List[Dict[str, Any]] = []

            congestion = ti_status.get("congestion")
            signals = ti_status.get("behavior_signals", [])
            throughput = ti_status.get("throughput")
            frame_buffer_size = ti_status.get("frame_buffer_size", 0)
            active_tracks = ti_status.get("active_tracks", 0)

            running = backend_status.get("running", False)
            source = backend_status.get("source", "Unknown")
            message = backend_status.get("message", "")

            # 1. Camera/processing failure
            if not running and source != "No video loaded":
                incident = self._create_incident(
                    incident_type="camera_disconnected",
                    severity="critical",
                    description="Video source disconnected or not running",
                    data_quality="high",
                    details={"source": source, "message": message},
                )
                if incident:
                    new_incidents.append(incident)

            # 2. Stale observations
            if congestion:
                congestion_age = self._get_congestion_age(congestion)
                if congestion_age and congestion_age > self.config["stale_observation_seconds"]:
                    incident = self._create_incident(
                        incident_type="stale_observations",
                        severity="warning",
                        description=f"No new traffic observations for {congestion_age:.0f} seconds",
                        data_quality=congestion.get("data_quality", "unknown"),
                        details={
                            "age_seconds": round(congestion_age, 1),
                            "threshold_seconds": self.config["stale_observation_seconds"],
                            "last_score": congestion.get("score", 0),
                        },
                    )
                    if incident:
                        new_incidents.append(incident)

            # 3. High congestion
            if congestion:
                score = congestion.get("score", 0)
                if score >= self.config["congestion_severe_threshold"]:
                    incident = self._create_incident(
                        incident_type="severe_congestion",
                        severity="critical",
                        description=f"Severe congestion detected (score: {score}/100)",
                        data_quality=congestion.get("data_quality", "unknown"),
                        details={
                            "score": score,
                            "category": congestion.get("category", "Unknown"),
                            "stopped_ratio": congestion.get("stopped_vehicle_ratio", 0),
                            "slow_ratio": congestion.get("slow_vehicle_ratio", 0),
                            "density": congestion.get("density", 0),
                        },
                    )
                    if incident:
                        new_incidents.append(incident)
                elif score >= self.config["congestion_high_threshold"]:
                    incident = self._create_incident(
                        incident_type="high_congestion",
                        severity="warning",
                        description=f"High congestion detected (score: {score}/100)",
                        data_quality=congestion.get("data_quality", "unknown"),
                        details={
                            "score": score,
                            "category": congestion.get("category", "Unknown"),
                            "stopped_ratio": congestion.get("stopped_vehicle_ratio", 0),
                            "slow_ratio": congestion.get("slow_vehicle_ratio", 0),
                            "density": congestion.get("density", 0),
                        },
                    )
                    if incident:
                        new_incidents.append(incident)

            # 4. Stopped traffic
            if congestion:
                stopped_ratio = congestion.get("stopped_vehicle_ratio", 0)
                if stopped_ratio >= self.config["stopped_ratio_threshold"]:
                    incident = self._create_incident(
                        incident_type="stopped_traffic",
                        severity="warning",
                        description=f"High proportion of stopped vehicles ({stopped_ratio:.0%})",
                        data_quality=congestion.get("data_quality", "unknown"),
                        details={
                            "stopped_ratio": stopped_ratio,
                            "slow_ratio": congestion.get("slow_vehicle_ratio", 0),
                            "threshold": self.config["stopped_ratio_threshold"],
                        },
                    )
                    if incident:
                        new_incidents.append(incident)

            # 5. Throughput drop
            if throughput and self._last_throughput is not None:
                prev = self._last_throughput
                curr = throughput.get("vehicles_per_minute", 0)
                if prev > 0 and curr < prev * (1 - self.config["throughput_drop_threshold"]):
                    drop_pct = (prev - curr) / prev * 100
                    incident = self._create_incident(
                        incident_type="throughput_drop",
                        severity="warning",
                        description=f"Sudden throughput decrease ({drop_pct:.0f}% drop)",
                        data_quality=throughput.get("data_quality", "unknown"),
                        details={
                            "previous_vpm": round(prev, 1),
                            "current_vpm": round(curr, 1),
                            "drop_percent": round(drop_pct, 1),
                        },
                    )
                    if incident:
                        new_incidents.append(incident)

            # 6. Density change
            if congestion and self._last_density is not None:
                prev_density = self._last_density
                curr_density = congestion.get("density", 0)
                if prev_density > 0:
                    change = abs(curr_density - prev_density) / prev_density
                    if change >= self.config["density_change_threshold"]:
                        direction = "increase" if curr_density > prev_density else "decrease"
                        incident = self._create_incident(
                            incident_type="density_change",
                            severity="warning",
                            description=f"Sudden density {direction} ({change:.0%} change)",
                            data_quality=congestion.get("data_quality", "unknown"),
                            details={
                                "previous_density": round(prev_density, 2),
                                "current_density": round(curr_density, 2),
                                "change_percent": round(change * 100, 1),
                                "direction": direction,
                            },
                        )
                        if incident:
                            new_incidents.append(incident)

            # 7. Behavior signals from traffic intelligence
            for signal in signals:
                signal_name = signal.get("signal", "")
                signal_confidence = signal.get("confidence", 0)
                signal_desc = signal.get("description", "")

                if signal_name in ("possible_stopped_traffic", "possible_slowdown") and signal_confidence > 0.6:
                    incident = self._create_incident(
                        incident_type=signal_name,
                        severity="warning" if signal_confidence < 0.8 else "critical",
                        description=signal_desc,
                        data_quality=signal.get("data_quality", "unknown"),
                        details=signal.get("details", {}),
                    )
                    if incident:
                        new_incidents.append(incident)

            # Update state
            self._last_detection_time = now
            if congestion:
                self._last_congestion_score = congestion.get("score")
                self._last_density = congestion.get("density")
            if throughput:
                self._last_throughput = throughput.get("vehicles_per_minute")

            return new_incidents

    def _create_incident(
        self,
        incident_type: str,
        severity: str,
        description: str,
        data_quality: str,
        details: Dict[str, Any],
    ) -> Optional[Dict[str, Any]]:
        """Create an incident if not a duplicate of a recent one."""
        now = time.time()

        # Duplicate suppression: don't create same type within window
        key = incident_type
        if key in self._active_incidents:
            last_time = self._active_incidents[key].get("first_detected", 0)
            if now - last_time < self.config["duplicate_suppression_seconds"]:
                return None

        self._incident_id_counter += 1
        incident = {
            "id": self._incident_id_counter,
            "incident_type": incident_type,
            "severity": severity,
            "confidence": 0.8,  # Default confidence
            "description": description,
            "data_quality": data_quality,
            "details": details,
            "created_at": datetime.now(timezone.utc).isoformat(),
            "first_detected": now,
            "acknowledged": False,
        }
        self._active_incidents[key] = incident
        return incident

    def get_active_incidents(self) -> List[Dict[str, Any]]:
        """Return all active (unacknowledged) incidents."""
        with self._lock:
            return [inc for inc in self._active_incidents.values() if not inc["acknowledged"]]

    def acknowledge(self, incident_id: int) -> bool:
        """Mark an incident as acknowledged."""
        with self._lock:
            for inc in self._active_incidents.values():
                if inc["id"] == incident_id:
                    inc["acknowledged"] = True
                    inc["acknowledged_at"] = datetime.now(timezone.utc).isoformat()
                    return True
        return False

    def reset(self):
        """Reset all incident state."""
        with self._lock:
            self._active_incidents.clear()
            self._incident_id_counter = 0
            self._last_detection_time = None
            self._last_congestion_score = None
            self._last_throughput = None
            self._last_density = None


# Global incident detector instance
_incident_detector: Optional[IncidentDetector] = None
_incident_detector_lock = threading.Lock()


def get_incident_detector() -> IncidentDetector:
    """Get or create the global incident detector instance."""
    global _incident_detector
    with _incident_detector_lock:
        if _incident_detector is None:
            _incident_detector = IncidentDetector()
        return _incident_detector


def reset_incident_detector() -> None:
    """Reset the global incident detector (for testing)."""
    global _incident_detector
    with _incident_detector_lock:
        if _incident_detector:
            _incident_detector.reset()
            _incident_detector = None


# Incident Detection API endpoints
@app.get("/api/incidents")
def get_incidents():
    """Get active (unacknowledged) traffic incidents."""
    try:
        detector = get_incident_detector()
        incidents = detector.get_active_incidents()
        # Also fetch acknowledged incidents from DB for history
        with get_db() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                SELECT id, incident_type, severity, confidence, description,
                       evidence_json, acknowledged, acknowledged_at, created_at
                FROM incidents
                ORDER BY created_at DESC
                LIMIT 50
            """)
            rows = cursor.fetchall()
            db_incidents = [dict(row) for row in rows]
        # Merge: active incidents from memory, acknowledged from DB
        active_ids = {inc["id"] for inc in incidents}
        all_incidents = []
        for inc in incidents:
            all_incidents.append({
                "id": inc["id"],
                "incident_type": inc["incident_type"],
                "severity": inc["severity"],
                "confidence": inc["confidence"],
                "description": inc["description"],
                "details": json.loads(inc["evidence_json"]) if inc.get("evidence_json") else {},
                "acknowledged": inc["acknowledged"],
                "acknowledged_at": inc.get("acknowledged_at"),
                "created_at": inc["created_at"],
            })
        for row in db_incidents:
            if row["id"] not in active_ids:
                all_incidents.append({
                    "id": row["id"],
                    "incident_type": row["incident_type"],
                    "severity": row["severity"],
                    "confidence": row["confidence"],
                    "description": row["description"],
                    "details": json.loads(row["evidence_json"]) if row["evidence_json"] else {},
                    "acknowledged": bool(row["acknowledged"]),
                    "acknowledged_at": row["acknowledged_at"],
                    "created_at": row["created_at"],
                })
        all_incidents.sort(key=lambda x: x.get("created_at", ""), reverse=True)
        return {"success": True, "incidents": all_incidents[:50]}
    except Exception as exc:
        raise HTTPException(500, f"Failed to get incidents: {exc}")


@app.post("/api/incidents/{incident_id}/acknowledge")
def acknowledge_incident(incident_id: int):
    """Acknowledge (dismiss) a traffic incident."""
    try:
        detector = get_incident_detector()
        if detector.acknowledge(incident_id):
            # Also persist acknowledgment to DB
            with get_db() as conn:
                cursor = conn.cursor()
                cursor.execute("""
                    UPDATE incidents SET acknowledged = 1, acknowledged_at = ?
                    WHERE id = ?
                """, (datetime.now(timezone.utc).isoformat(), incident_id))
                conn.commit()
            return {"success": True, "message": f"Incident {incident_id} acknowledged"}
        return {"success": False, "message": f"Incident {incident_id} not found"}
    except Exception as exc:
        raise HTTPException(500, f"Failed to acknowledge incident: {exc}")


@app.get("/api/performance/settings")
def get_performance_settings():
    """Get performance configuration settings."""
    return {
        "success": True,
        "settings": {
            "frame_sample_rate": FRAME_SAMPLE_RATE,
            "max_upload_size_mb": MAX_UPLOAD_SIZE // (1024 * 1024),
        },
    }


@app.post("/api/performance/settings")
def set_performance_settings(
    frame_sample_rate: int = Form(...),
):
    """Update performance configuration settings."""
    global FRAME_SAMPLE_RATE
    if frame_sample_rate < 1 or frame_sample_rate > 60:
        raise HTTPException(400, "frame_sample_rate must be between 1 and 60")
    FRAME_SAMPLE_RATE = frame_sample_rate
    logger.info("Frame sample rate set to %d", FRAME_SAMPLE_RATE)
    return {"success": True, "message": f"Frame sample rate set to {FRAME_SAMPLE_RATE}"}


@app.get("/api/health")
def health():
    return {"ok": True, "service": "MARGAM YOLO API"}


@app.get("/api/status")
def status():
    with state_lock:
        return dict(latest_stats)


@app.post("/api/upload-video")
async def upload_video(
    file: UploadFile = File(...),
    lat: float | None = Form(default=None),
    lng: float | None = Form(default=None),
    location_name: str | None = Form(default=None)
):
    suffix = Path(file.filename or "traffic.mp4").suffix.lower()
    if suffix not in ALLOWED_EXTENSIONS:
        raise HTTPException(400, "Unsupported video type. Upload MP4, AVI, MOV, MKV or WebM.")
    safe_name = sanitize_filename(file.filename or "traffic.mp4")
    destination = UPLOAD_DIR / safe_name
    data = await file.read()
    if len(data) > MAX_UPLOAD_SIZE:
        raise HTTPException(413, f"Video is larger than the {MAX_UPLOAD_SIZE // (1024*1024)} MB upload limit.")
    try:
        get_model()
    except Exception as exc:
        raise HTTPException(503, str(exc)) from exc

    destination.write_bytes(data)
    logger.info("Uploaded video: %s (%d bytes)", safe_name, len(data))
    try:
        set_source(str(destination), safe_name, lat, lng, location_name)
    except ValueError as exc:
        destination.unlink(missing_ok=True)
        raise HTTPException(400, str(exc)) from exc

    # Remove other uploaded recordings now that this file is the active source.
    for existing in UPLOAD_DIR.iterdir():
        if (existing.is_file() and existing.name != safe_name
                and existing.suffix.lower() in ALLOWED_EXTENSIONS):
            try:
                existing.unlink()
            except OSError:
                pass

    return {"success": True, "source": safe_name, "message": "Video loaded; YOLO tracking will run on the stream."}


@app.post("/api/use-camera")
def use_camera(
    lat: float | None = Form(default=None),
    lng: float | None = Form(default=None),
    location_name: str | None = Form(default=None)
):
    try:
        set_source(0, "Local camera 0", lat, lng, location_name)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    return {"success": True, "source": "Local camera 0"}


# Traffic Intelligence Control Endpoints
@app.post("/api/control/pause")
def control_pause():
    """Pause video frame processing."""
    global paused, running
    with state_lock:
        if not running:
            raise HTTPException(400, "No video source is running")
        paused = True
        latest_stats["message"] = "Video processing paused"
    return {"success": True, "message": "Processing paused", "paused": True}


@app.post("/api/control/resume")
def control_resume():
    """Resume video frame processing."""
    global paused
    with state_lock:
        if not running:
            raise HTTPException(400, "No video source is running")
        paused = False
        latest_stats["message"] = "Video processing resumed"
    return {"success": True, "message": "Processing resumed", "paused": False}


@app.post("/api/control/stop")
def control_stop():
    """Stop video processing and release the capture."""
    global running, paused, capture, source_name, current_session_id
    with state_lock:
        running = False
        paused = False
        latest_stats["message"] = "Video processing stopped"
        latest_stats["running"] = False
    with capture_lock:
        if capture is not None:
            try:
                capture.release()
            except Exception:
                pass
            capture = None
    source_name = "No video loaded"
    current_session_id = None
    try:
        ti = get_traffic_intelligence()
        ti.reset()
    except Exception:
        pass
    return {"success": True, "message": "Processing stopped"}


@app.post("/api/control/start")
def control_start():
    """Start/resume video processing after stop."""
    global running, paused
    with state_lock:
        if capture is None:
            raise HTTPException(400, "No video source loaded. Upload a video or use a camera first.")
        running = True
        paused = False
        latest_stats["running"] = True
        latest_stats["message"] = "Video processing started"
    return {"success": True, "message": "Processing started", "running": True}


def frame_generator(stop_event: threading.Event | None = None):
    """Yield MJPEG frames until stopped. stop_event allows clean test/shutdown exit."""
    stop = stop_event or threading.Event()
    while not stop.is_set():
        frame = make_frame()
        if frame is None:
            stop.wait(0.2)
            continue
        yield b"--frame\r\nContent-Type: image/jpeg\r\nCache-Control: no-cache\r\n\r\n" + frame + b"\r\n"
        # A small yield prevents the browser stream from busy-spinning.
        stop.wait(0.01)


@app.get("/api/video-feed")
def video_feed():
    return StreamingResponse(
        frame_generator(),
        media_type="multipart/x-mixed-replace; boundary=frame",
        headers={"Cache-Control": "no-cache, no-store, must-revalidate", "Pragma": "no-cache"}
    )


# Session History API endpoints
@app.get("/api/sessions")
def list_sessions():
    """Get all saved traffic analysis sessions."""
    try:
        sessions = get_all_sessions()
        return {"success": True, "sessions": sessions}
    except Exception as exc:
        raise HTTPException(500, f"Failed to fetch sessions: {exc}")


@app.get("/api/sessions/{session_id}")
def get_session(session_id: int):
    """Get detailed session data including per-class counts and metrics."""
    try:
        session = get_session_detail(session_id)
        if not session:
            raise HTTPException(404, "Session not found")
        return {"success": True, "session": session}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(500, f"Failed to fetch session: {exc}")


@app.delete("/api/sessions/{session_id}")
def delete_session_endpoint(session_id: int):
    """Delete a session and all its data."""
    try:
        deleted = delete_session(session_id)
        if not deleted:
            raise HTTPException(404, "Session not found")
        return {"success": True, "message": "Session deleted"}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(500, f"Failed to delete session: {exc}")


# Traffic Intelligence API endpoints
@app.get("/api/traffic/status")
def traffic_status():
    """Get current traffic intelligence status including congestion, behavior, and throughput."""
    try:
        ti = get_traffic_intelligence()
        status = ti.get_status()
        return {"success": True, "data": status}
    except Exception as exc:
        raise HTTPException(500, f"Failed to get traffic status: {exc}")


@app.get("/api/traffic/congestion")
def traffic_congestion():
    """Get current congestion score and details."""
    try:
        ti = get_traffic_intelligence()
        congestion = ti.get_congestion_score()
        if congestion:
            return {"success": True, "congestion": congestion.__dict__}
        return {"success": True, "congestion": None}
    except Exception as exc:
        raise HTTPException(500, f"Failed to get congestion: {exc}")


@app.get("/api/traffic/behavior")
def traffic_behavior():
    """Get current traffic behavior signals."""
    try:
        ti = get_traffic_intelligence()
        signals = ti.get_behavior_signals()
        return {"success": True, "signals": [s.__dict__ for s in signals]}
    except Exception as exc:
        raise HTTPException(500, f"Failed to get behavior signals: {exc}")


@app.get("/api/traffic/throughput")
def traffic_throughput():
    """Get current vehicle throughput metrics."""
    try:
        ti = get_traffic_intelligence()
        throughput = ti.get_throughput_metrics()
        if throughput:
            return {"success": True, "throughput": throughput.__dict__}
        return {"success": True, "throughput": None}
    except Exception as exc:
        raise HTTPException(500, f"Failed to get throughput: {exc}")


@app.get("/api/traffic/history")
def traffic_history(limit: int = 100):
    """Get historical congestion scores."""
    try:
        ti = get_traffic_intelligence()
        history = ti.get_congestion_history(limit)
        return {"success": True, "history": [h.__dict__ for h in history]}
    except Exception as exc:
        raise HTTPException(500, f"Failed to get history: {exc}")


@app.get("/api/traffic/session-congestion/{session_id}")
def traffic_session_congestion(session_id: int):
    """Get the latest congestion record for a specific session."""
    try:
        with get_db() as conn:
            cursor = conn.cursor()
            cursor.execute("""
                SELECT score, category, confidence, density, slow_ratio, stopped_ratio,
                       density_trend, data_quality, created_at, details_json
                FROM congestion_history
                WHERE session_id = ?
                ORDER BY created_at DESC
                LIMIT 1
            """, (session_id,))
            row = cursor.fetchone()
            if not row:
                return {"success": True, "congestion": None}
            return {"success": True, "congestion": dict(row)}
    except Exception as exc:
        raise HTTPException(500, f"Failed to get session congestion: {exc}")


@app.post("/api/traffic/counting-line")
def set_counting_line(
    x1: float = Form(...),
    y1: float = Form(...),
    x2: float = Form(...),
    y2: float = Form(...)
):
    """Set virtual counting line for throughput measurement (normalized 0-1 coordinates)."""
    try:
        ti = get_traffic_intelligence()
        ti.set_counting_line(x1, y1, x2, y2)
        return {"success": True, "message": "Counting line set"}
    except Exception as exc:
        raise HTTPException(500, f"Failed to set counting line: {exc}")


@app.post("/api/traffic/roi")
def set_roi(
    x1: float = Form(...),
    y1: float = Form(...),
    x2: float = Form(...),
    y2: float = Form(...)
):
    """Set region of interest for density calculation (normalized 0-1 coordinates)."""
    try:
        ti = get_traffic_intelligence()
        ti.set_roi(x1, y1, x2, y2)
        return {"success": True, "message": "ROI set"}
    except Exception as exc:
        raise HTTPException(500, f"Failed to set ROI: {exc}")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("yolo_backend:app", host="0.0.0.0", port=8000, reload=False)
