# MARGAM API Documentation

## Base URL

```
http://localhost:8000
```

## Authentication

No authentication is required. All endpoints are publicly accessible.

## Traffic Intelligence Endpoints

### GET /api/traffic/status

Get current traffic intelligence status including congestion, behavior, and throughput.

**Response:**
```json
{
  "success": true,
  "data": {
    "congestion": {
      "score": 45,
      "category": "Moderate",
      "confidence": 0.85,
      "density": 12.5,
      "stopped_vehicle_ratio": 0.15,
      "slow_vehicle_ratio": 0.25,
      "density_trend": "stable",
      "data_quality": "good",
      "observations_used": 30
    },
    "behavior_signals": [
      {
        "signal": "increasing_density",
        "confidence": 0.8,
        "description": "Vehicle density is increasing",
        "data_quality": "good"
      }
    ],
    "throughput": {
      "vehicles_per_minute": 45.5,
      "total_crossings": 150,
      "unique_tracks_crossed": 45,
      "measurement_window_seconds": 300
    },
    "frame_buffer_size": 30,
    "active_tracks": 12,
    "counting_line_configured": true,
    "roi_configured": true,
    "session_id": 1,
    "uptime_seconds": 3600
  }
}
```

### GET /api/traffic/congestion

Get current congestion score and details.

**Response:**
```json
{
  "success": true,
  "congestion": {
    "score": 45,
    "category": "Moderate",
    "confidence": 0.85,
    "density": 12.5,
    "stopped_vehicle_ratio": 0.15,
    "slow_vehicle_ratio": 0.25,
    "density_trend": "stable",
    "data_quality": "good",
    "observations_used": 30
  }
}
```

### GET /api/traffic/behavior

Get current traffic behavior signals.

**Response:**
```json
{
  "success": true,
  "signals": [
    {
      "signal": "increasing_density",
      "confidence": 0.8,
      "description": "Vehicle density is increasing over the observation window",
      "data_quality": "good",
      "details": {}
    }
  ]
}
```

### GET /api/traffic/throughput

Get current vehicle throughput metrics.

**Response:**
```json
{
  "success": true,
  "throughput": {
    "total_crossings": 150,
    "crossings_by_class": {
      "car": 120,
      "truck": 20,
      "bus": 5,
      "motorcycle": 5,
      "bicycle": 0
    },
    "vehicles_per_minute": 45.5,
    "unique_tracks_crossed": 45,
    "measurement_window_seconds": 300,
    "data_quality": "good",
    "session_id": 1
  }
}
```

### GET /api/traffic/history

Get historical congestion scores.

**Query Parameters:**
- `limit` (optional): Maximum number of records (default: 100)

**Response:**
```json
{
  "success": true,
  "history": [
    {
      "score": 45,
      "category": "Moderate",
      "confidence": 0.85,
      "density": 12.5,
      "slow_ratio": 0.25,
      "stopped_ratio": 0.15,
      "density_trend": "stable",
      "data_quality": "good",
      "created_at": "2026-10-25T12:00:00Z"
    }
  ]
}
```

### POST /api/traffic/counting-line

Set virtual counting line for throughput measurement.

**Request Body:**
```
x1: number (0-1) - Start X coordinate (normalized)
y1: number (0-1) - Start Y coordinate (normalized)
x2: number (0-1) - End X coordinate (normalized)
y2: number (0-1) - End Y coordinate (normalized)
```

**Response:**
```json
{
  "success": true,
  "message": "Counting line set"
}
```

### POST /api/traffic/roi

Set region of interest for density calculation.

**Request Body:**
```
x1: number (0-1) - Start X coordinate (normalized)
y1: number (0-1) - Start Y coordinate (normalized)
x2: number (0-1) - End X coordinate (normalized)
y2: number (0-1) - End Y coordinate (normalized)
```

**Response:**
```json
{
  "success": true,
  "message": "ROI set"
}
```

### GET /api/traffic/session-congestion/{session_id}

Get the latest congestion record for a specific session.

**Response:**
```json
{
  "success": true,
  "congestion": {
    "score": 45,
    "category": "Moderate",
    "confidence": 0.85,
    "density": 12.5,
    "slow_ratio": 0.25,
    "stopped_ratio": 0.15,
    "density_trend": "stable",
    "data_quality": "good",
    "created_at": "2026-10-25T12:00:00Z"
  }
}
```

## Incident Detection Endpoints

### GET /api/incidents

Get active and acknowledged traffic incidents.

**Response:**
```json
{
  "success": true,
  "incidents": [
    {
      "id": 1,
      "incident_type": "high_congestion",
      "severity": "warning",
      "confidence": 0.85,
      "description": "High congestion detected (score: 75/100)",
      "details": {
        "score": 75,
        "category": "High",
        "stopped_ratio": 0.45
      },
      "acknowledged": false,
      "acknowledged_at": null,
      "created_at": "2026-10-25T12:00:00Z"
    }
  ]
}
```

### POST /api/incidents/{id}/acknowledge

Acknowledge (dismiss) a traffic incident.

**Response:**
```json
{
  "success": true,
  "message": "Incident 1 acknowledged"
}
```

## Session Endpoints

### GET /api/sessions

Get all saved traffic analysis sessions.

**Response:**
```json
{
  "success": true,
  "sessions": [
    {
      "id": 1,
      "source_name": "traffic_video.mp4",
      "video_filename": "traffic_video.mp4",
      "started_at": "2026-10-25T10:00:00Z",
      "ended_at": "2026-10-25T10:30:00Z",
      "total_frames_processed": 18000,
      "tracking_active": 0,
      "total_unique_vehicles": 150,
      "lat": null,
      "lng": null,
      "location_name": null
    }
  ]
}
```

### GET /api/sessions/{id}

Get detailed session data including per-class counts and metrics.

**Response:**
```json
{
  "success": true,
  "session": {
    "id": 1,
    "source_name": "traffic_video.mp4",
    "video_filename": "traffic_video.mp4",
    "started_at": "2026-10-25T10:00:00Z",
    "ended_at": "2026-10-25T10:30:00Z",
    "total_frames_processed": 18000,
    "tracking_active": 0,
    "total_unique_vehicles": 150,
    "lat": null,
    "lng": null,
    "location_name": null,
    "counts": [
      {"class_name": "car", "current_count": 120, "unique_count": 100},
      {"class_name": "motorcycle", "current_count": 5, "unique_count": 5},
      {"class_name": "bus", "current_count": 0, "unique_count": 0},
      {"class_name": "truck", "current_count": 20, "unique_count": 20},
      {"class_name": "bicycle", "current_count": 0, "unique_count": 0}
    ],
    "metrics": {
      "avg_fps": 25.5,
      "avg_latency_ms": 40.2,
      "max_fps": 30.0,
      "min_fps": 20.0,
      "total_unique_vehicles": 150
    }
  }
}
```

### DELETE /api/sessions/{id}

Delete a session and all its data.

**Response:**
```json
{
  "success": true,
  "message": "Session deleted"
}
```

## System Endpoints

### GET /api/health

Health check endpoint.

**Response:**
```json
{
  "ok": true,
  "service": "MARGAM YOLO API"
}
```

### GET /api/status

Get current YOLO detection status.

**Response:**
```json
{
  "running": true,
  "source": "traffic_video.mp4",
  "vehicle_count": 15,
  "counts": {"car": 10, "motorcycle": 2, "bus": 0, "truck": 2, "bicycle": 1},
  "fps": 25.5,
  "latency_ms": 40.2,
  "confidence": 0.35,
  "message": "YOLO is tracking and counting vehicles.",
  "tracking_active": true,
  "tracked_count": 12,
  "unique_vehicle_count": 150,
  "unique_counts": {"car": 100, "motorcycle": 5, "bus": 0, "truck": 20, "bicycle": 1}
}
```

### POST /api/upload-video

Upload a traffic video file.

**Request:** multipart/form-data
- `file`: Video file (MP4, AVI, MOV, MKV, WebM, max 500 MB)
- `lat`: Optional latitude
- `lng`: Optional longitude
- `location_name`: Optional location name

**Response:**
```json
{
  "success": true,
  "source": "traffic_video.mp4",
  "message": "Video loaded; YOLO tracking will run on the stream."
}
```

### POST /api/use-camera

Use local camera as video source.

**Request:** form data
- `lat`: Optional latitude
- `lng`: Optional longitude
- `location_name`: Optional location name

**Response:**
```json
{
  "success": true,
  "source": "Local camera 0"
}
```

### GET /api/video-feed

Get live video stream with YOLO bounding boxes.

**Response:** multipart/x-mixed-replace video stream

### POST /api/compute-route

Compute route between origin and destination.

**Request Body:**
```json
{
  "startLat": 17.4504,
  "startLng": 78.3809,
  "endLat": 17.4156,
  "endLng": 78.4124
}
```

**Response:**
```json
{
  "success": true,
  "source": "osrm",
  "coordinates": [[17.4504, 78.3809], ...],
  "distanceKm": 5.2,
  "durationMin": 12,
  "steps": [
    {"instruction": "Depart origin", "distanceMeters": 450, "durationSeconds": 40, "name": "Main Road"}
  ],
  "description": "OSRM Driving Route",
  "label": "osrm_driving"
}
```

### POST /api/performance/settings

Get or update performance configuration.

**GET Response:**
```json
{
  "success": true,
  "settings": {
    "frame_sample_rate": 1,
    "max_upload_size_mb": 500
  }
}
```

**POST Request Body:**
```
frame_sample_rate: number (1-60)
```

**POST Response:**
```json
{
  "success": true,
  "message": "Frame sample rate set to 2"
}
```