"""
Integration tests for MARGAM FastAPI backend endpoints.

Tests API endpoints including health, status, traffic intelligence,
incidents, sessions, and route computation.

Run with: .venv\Scripts\python.exe test_api_integration.py
"""

import sys
import os
import json
from datetime import datetime, timezone
from pathlib import Path

# Add project root to path
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from fastapi.testclient import TestClient
from yolo_backend import app

client = TestClient(app)


def test_health_endpoint():
    """GET /api/health should return 200 with ok=true."""
    response = client.get("/api/health")
    assert response.status_code == 200
    data = response.json()
    assert data["ok"] is True
    assert data["service"] == "MARGAM YOLO API"
    print("PASS: test_health_endpoint")


def test_status_endpoint():
    """GET /api/status should return 200 with status object."""
    response = client.get("/api/status")
    assert response.status_code == 200
    data = response.json()
    assert "running" in data
    assert "source" in data
    assert "vehicle_count" in data
    assert "counts" in data
    print("PASS: test_status_endpoint")


def test_traffic_status_endpoint():
    """GET /api/traffic/status should return 200 with traffic data."""
    response = client.get("/api/traffic/status")
    assert response.status_code == 200
    data = response.json()
    assert data["success"] is True
    assert "data" in data
    print("PASS: test_traffic_status_endpoint")


def test_traffic_congestion_endpoint():
    """GET /api/traffic/congestion should return 200."""
    response = client.get("/api/traffic/congestion")
    assert response.status_code == 200
    data = response.json()
    assert data["success"] is True
    assert "congestion" in data
    print("PASS: test_traffic_congestion_endpoint")


def test_traffic_behavior_endpoint():
    """GET /api/traffic/behavior should return 200."""
    response = client.get("/api/traffic/behavior")
    assert response.status_code == 200
    data = response.json()
    assert data["success"] is True
    assert "signals" in data
    print("PASS: test_traffic_behavior_endpoint")


def test_traffic_throughput_endpoint():
    """GET /api/traffic/throughput should return 200."""
    response = client.get("/api/traffic/throughput")
    assert response.status_code == 200
    data = response.json()
    assert data["success"] is True
    assert "throughput" in data
    print("PASS: test_traffic_throughput_endpoint")


def test_traffic_history_endpoint():
    """GET /api/traffic/history should return 200."""
    response = client.get("/api/traffic/history?limit=100")
    assert response.status_code == 200
    data = response.json()
    assert data["success"] is True
    assert "history" in data
    print("PASS: test_traffic_history_endpoint")


def test_incidents_endpoint():
    """GET /api/incidents should return 200."""
    response = client.get("/api/incidents")
    assert response.status_code == 200
    data = response.json()
    assert data["success"] is True
    assert "incidents" in data
    print("PASS: test_incidents_endpoint")


def test_sessions_endpoint():
    """GET /api/sessions should return 200."""
    response = client.get("/api/sessions")
    assert response.status_code == 200
    data = response.json()
    assert data["success"] is True
    assert "sessions" in data
    print("PASS: test_sessions_endpoint")


def test_session_congestion_existing_session():
    """GET /api/traffic/session-congestion/{id} for existing session."""
    # First, create a session by uploading or using the existing DB
    response = client.get("/api/sessions")
    sessions = response.json().get("sessions", [])
    if sessions:
        session_id = sessions[0]["id"]
        response = client.get(f"/api/traffic/session-congestion/{session_id}")
        assert response.status_code == 200
        data = response.json()
        assert data["success"] is True
        print(f"PASS: test_session_congestion_existing_session (session {session_id})")
    else:
        # No sessions exist; test with non-existent ID
        response = client.get("/api/traffic/session-congestion/99999")
        assert response.status_code == 200
        data = response.json()
        assert data["success"] is True
        assert data["congestion"] is None
        print("PASS: test_session_congestion_existing_session (no sessions, tested 99999)")


def test_session_congestion_nonexistent_session():
    """GET /api/traffic/session-congestion/99999 should return 200 with null congestion."""
    response = client.get("/api/traffic/session-congestion/99999")
    assert response.status_code == 200
    data = response.json()
    assert data["success"] is True
    assert data["congestion"] is None
    print("PASS: test_session_congestion_nonexistent_session")


def test_session_detail_existing():
    """GET /api/sessions/{id} for existing session."""
    response = client.get("/api/sessions")
    sessions = response.json().get("sessions", [])
    if sessions:
        session_id = sessions[0]["id"]
        response = client.get(f"/api/sessions/{session_id}")
        assert response.status_code == 200
        data = response.json()
        assert data["success"] is True
        assert data["session"]["id"] == session_id
        print(f"PASS: test_session_detail_existing (session {session_id})")
    else:
        print("SKIP: test_session_detail_existing (no sessions in DB)")


def test_session_detail_nonexistent():
    """GET /api/sessions/99999 should return 404."""
    response = client.get("/api/sessions/99999")
    assert response.status_code == 404
    print("PASS: test_session_detail_nonexistent")


def test_control_pause_without_source():
    """POST /api/control/pause without running source should return 400."""
    response = client.post("/api/control/pause")
    assert response.status_code == 400
    print("PASS: test_control_pause_without_source")


def test_control_stop_without_source():
    """POST /api/control/stop without running source should return 200 (idempotent)."""
    response = client.post("/api/control/stop")
    assert response.status_code == 200
    print("PASS: test_control_stop_without_source")


def test_control_start_without_source():
    """POST /api/control/start without loaded source should return 400."""
    response = client.post("/api/control/start")
    assert response.status_code == 400
    print("PASS: test_control_start_without_source")


def test_upload_video_unsupported_type():
    """POST /api/upload-video with unsupported file type should return 400."""
    files = {"file": ("test.txt", b"not a video", "text/plain")}
    response = client.post("/api/upload-video", files=files)
    assert response.status_code == 400
    print("PASS: test_upload_video_unsupported_type")


def test_performance_settings_endpoint():
    """GET /api/performance/settings should return 200."""
    response = client.get("/api/performance/settings")
    assert response.status_code == 200
    data = response.json()
    assert data["success"] is True
    assert "settings" in data
    print("PASS: test_performance_settings_endpoint")


def test_video_feed_endpoint():
    """GET /api/video-feed route serves an MJPEG generator (non-blocking check)."""
    import threading
    import time
    from yolo_backend import frame_generator

    routes = {getattr(r, "path", "") for r in app.routes}
    assert "/api/video-feed" in routes

    # The live stream runs indefinitely when a video is loaded; verify the
    # generator can start and be stopped cleanly without blocking the test runner.
    stop = threading.Event()
    result = {}

    def consume():
        try:
            result["chunk"] = next(frame_generator(stop))
        except StopIteration:
            result["empty"] = True

    thread = threading.Thread(target=consume, daemon=True)
    thread.start()
    time.sleep(0.4)
    stop.set()
    thread.join(timeout=2)
    assert not thread.is_alive(), "frame_generator did not stop when signaled"
    if "chunk" in result:
        assert result["chunk"].startswith(b"--frame\r\nContent-Type: image/jpeg")
    print("PASS: test_video_feed_endpoint")


if __name__ == "__main__":
    print("=" * 60)
    print("MARGAM Backend API Integration Tests")
    print("=" * 60)

    tests = [
        test_health_endpoint,
        test_status_endpoint,
        test_traffic_status_endpoint,
        test_traffic_congestion_endpoint,
        test_traffic_behavior_endpoint,
        test_traffic_throughput_endpoint,
        test_traffic_history_endpoint,
        test_incidents_endpoint,
        test_sessions_endpoint,
        test_session_congestion_existing_session,
        test_session_congestion_nonexistent_session,
        test_session_detail_existing,
        test_session_detail_nonexistent,
        test_control_pause_without_source,
        test_control_stop_without_source,
        test_control_start_without_source,
        test_upload_video_unsupported_type,
        test_performance_settings_endpoint,
        test_video_feed_endpoint,
    ]

    passed = 0
    failed = 0
    for test in tests:
        try:
            test()
            passed += 1
        except Exception as e:
            print(f"FAIL: {test.__name__}: {e}")
            failed += 1

    print("\n" + "=" * 60)
    print(f"Results: {passed} passed, {failed} failed out of {passed + failed}")
    print("=" * 60)
