# MARGAM Architecture (Stage 2 Foundation)

## Overview
MARGAM is an AI-powered traffic intelligence platform combining emergency routing, AI driver assistance, and real-time vehicle detection.

## Current architecture (as-is, working)
```
margam-yolo-real-detection/
â”œâ”€â”€ frontend/ (React + Vite)
â”‚   â”œâ”€â”€ src/
â”‚   â”‚   â”œâ”€â”€ App.tsx
â”‚   â”‚   â”œâ”€â”€ components/        # UI components (maps, panels, vision, history)
â”‚   â”‚   â”œâ”€â”€ context/           # Simulation state
â”‚   â”‚   â”œâ”€â”€ services/          # Client services (routing)
â”‚   â”‚   â””â”€â”€ data/              # Static data
â”‚   â””â”€â”€ index.html, vite.config.ts
â”‚
â”œâ”€â”€ backend-node/ (Express + tsx)
â”‚   â””â”€â”€ server.ts              # Serves Vite in dev, API routes (/api/driver-guidance, /api/compute-route)
â”‚
â”œâ”€â”€ ai-detection/ (FastAPI + YOLO + SQLite)
â”‚   â”œâ”€â”€ yolo_backend.py        # YOLOv8 inference, video upload/stream, session persistence
â”‚   â”œâ”€â”€ yolov8n.pt            # Model weights
â”‚   â””â”€â”€ requirements.txt
â”‚
â””â”€â”€ runtime/
    â”œâ”€â”€ uploads/               # Uploaded traffic videos
    â”œâ”€â”€ data/                  # SQLite database (margam.db) - excluded from Git
    â””â”€â”€ .venv/                 # Python environment
```

Note: Files are currently at root level (not in subfolders) - this doc describes logical separation. No files moved to avoid breaking imports/paths.

## Component responsibilities
- **Frontend (React/TS/Vite)**: UI for emergency routing, maps, driver copilot, traffic vision. Talks to Node API and YOLO API.
- **Node API (Express)**: Gemini driver guidance, Google Routes proxy, serves app. Port 3000.
- **YOLO API (FastAPI)**: Video ingestion, OpenCV+Ultralytics inference, MJPEG stream, stats. Port 8000.
- **Data flow**: Upload video â†’ YOLO API processes frames â†’ stream to frontend; counts/stats polled via /api/status.

## Data & processing
- **Inputs**: Uploaded video files (.mp4/.avi/.mov/.mkv/.webm), optional local camera (index 0).
- **Processing**: Per-frame YOLOv8 detection (classes: car,motorcycle,bus,truck,bicycle), bounding boxes drawn, counts aggregated per frame. ByteTrack tracking with persistent IDs across frames.
- **Outputs**: MJPEG stream, JSON stats, frames with overlays.
- **Persistence**: SQLite database (`data/margam.db`) stores session metadata, per-class current/unique counts, and aggregated metrics (FPS, latency). Schema versioned for future migrations.

## Session lifecycle (Stage 5)
1. **Session start**: `POST /api/upload-video` or `POST /api/use-camera` â†’ `create_session()` â†’ new DB record
2. **Frame processing**: `make_frame()` â†’ `update_session_frame()` called periodically â†’ upserts per-class counts
3. **Session end**: New upload/camera or backend shutdown â†’ `finalize_session()` â†’ writes aggregated metrics
4. **History access**: `GET /api/sessions` (list), `GET /api/sessions/{id}` (detail), `DELETE /api/sessions/{id}` (remove)

## Configuration
- YOLO env: `YOLO_MODEL` (default yolov8n.pt), `YOLO_CONFIDENCE` (default 0.35)

## Design principles (Stage 2)
- Reuse existing working components
- Keep services separated (Node vs Python)
- Document clearly for beginners
- No breaking changes to existing working features
- Build incrementally

