# MARGAM — AI Traffic Intelligence Platform

MARGAM is an AI-powered traffic intelligence platform that provides real-time vehicle detection, tracking, congestion estimation, behavior analysis, and throughput measurement using YOLOv8 computer vision.

## Overview

MARGAM processes video input (uploaded files or camera streams) through a YOLOv8 object detection and tracking pipeline to provide:

- **Real-time vehicle detection and tracking** with bounding boxes and class identification
- **Congestion estimation** (0-100 score with EMA smoothing)
- **Traffic behavior analysis** (density trends, slowdown detection, stopped traffic)
- **Vehicle throughput counting** via virtual counting lines
- **Traffic intelligence dashboard** with congestion gauges and behavior signals
- **Incident and anomaly detection** (congestion spikes, stopped traffic, throughput drops)
- **Route comparison and emergency corridor planning** (decision support)
- **Traffic signal optimization recommendations**

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                        Frontend (React + Vite)                  │
│  • Traffic Intelligence Dashboard                               │
│  • Congestion Gauge & Behavior Signals                          │
│  • Vehicle Throughput Metrics                                   │
│  • Incident & Anomaly Detection                                 │
│  • Traffic Signal Optimization                                  │
│  • Route Comparison                                             │
│  • Traffic Analytics                                            │
│  • Live City Map                                                │
└─────────────────────────────────────────────────────────────────┘
                              │ HTTP/JSON
                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                    Backend (FastAPI + Python)                   │
│  • YOLOv8 Object Detection & Tracking                           │
│  • Traffic Intelligence Module                                  │
│  • Incident & Anomaly Detection                                 │
│  • Database (SQLite)                                            │
│  • REST API Endpoints                                           │
└─────────────────────────────────────────────────────────────────┘
```

## Quick Start

### Prerequisites

- Node.js 20+ and npm
- Python 3.10–3.12
- A traffic video (MP4, AVI, MOV, MKV, or WebM, up to 500 MB)

### 1. Start the Frontend

```powershell
cd C:\Users\Mohan Chandhra\Downloads\margam-yolo-real-detection
npm install
npm run dev
```

The frontend runs at `http://localhost:3000`.

### 2. Start the Backend (YOLO API)

Open a second terminal:

```powershell
cd C:\Users\Mohan Chandhra\Downloads\margam-yolo-real-detection
.venv\Scripts\python.exe yolo_backend.py
```

The backend runs at `http://localhost:8000`.

### 3. Verify Both Services

- Backend health: `http://localhost:8000/api/health`
- Frontend: `http://localhost:3000`

### 4. Upload a Video

1. Open the frontend at `http://localhost:3000`
2. Navigate to the "Traffic Intelligence & Vision" section
3. Click "Upload traffic video" and select a road recording
4. Watch YOLO detect and track vehicles in real-time

## API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/health` | GET | Backend health check |
| `/api/status` | GET | Current YOLO detection status |
| `/api/upload-video` | POST | Upload a traffic video |
| `/api/use-camera` | POST | Use local camera |
| `/api/video-feed` | GET | Live video stream with YOLO detections |
| `/api/traffic/status` | GET | Traffic intelligence status |
| `/api/traffic/congestion` | GET | Current congestion score |
| `/api/traffic/behavior` | GET | Traffic behavior signals |
| `/api/traffic/throughput` | GET | Vehicle throughput metrics |
| `/api/traffic/history` | GET | Historical congestion data |
| `/api/traffic/counting-line` | POST | Set virtual counting line |
| `/api/traffic/roi` | POST | Set region of interest |
| `/api/traffic/session-congestion/{id}` | GET | Session congestion history |
| `/api/traffic/counting-line` | POST | Set virtual counting line |
| `/api/traffic/roi` | POST | Set region of interest |
| `/api/traffic/session-congestion/{id}` | GET | Session congestion |
| `/api/traffic/counting-line` | POST | Configure counting line |
| `/api/traffic/roi` | POST | Configure ROI |
| `/api/control/start` | POST | Start video processing |
| `/api/control/pause` | POST | Pause video processing |
| `/api/control/resume` | POST | Resume video processing |
| `/api/control/stop` | POST | Stop video processing |
| `/api/compute-route` | POST | Compute route between two points |
| `/api/incidents` | GET | Get traffic incidents |
| `/api/incidents/{id}/acknowledge` | POST | Acknowledge an incident |
| `/api/sessions` | GET | List all sessions |
| `/api/sessions/{id}` | GET | Get session details |
| `/api/sessions/{id}` | DELETE | Delete a session |

## Configuration

Environment variables can be set in `.env`:

| Variable | Description | Default |
|----------|-------------|---------|
| `YOLO_MODEL` | YOLO model to use | `yolov8n.pt` |
| `YOLO_CONFIDENCE` | Detection confidence threshold | `0.35` |
| `YOLO_API_URL` | Backend API URL (frontend) | `http://localhost:8000` |
| `YOLO_FRAME_SAMPLE_RATE` | Process every Nth frame | `1` |

## Project Structure

```
margam-yolo-real-detection/
├── src/
│   ├── components/          # React components
│   ├── components/ui/       # Reusable UI components
│   ├── context/             # React context providers
│   ├── data/                # Static data (city presets)
│   ├── services/            # API service functions
│   ├── App.tsx              # Main application
│   └── index.css            # Global styles
├── traffic_intelligence.py  # Traffic intelligence module
├── yolo_backend.py          # FastAPI backend
├── server.ts                # Express server
├── docs/                    # Documentation
├── tests/                   # Test files
├── .env.example             # Environment variables example
├── package.json             # Frontend dependencies
├── requirements.txt         # Python dependencies
└── README.md                # This file
```

## Known Limitations

- No real-time GPS/GPS coordinates are inferred from video detections
- Route computation requires Google Maps API key or uses OSRM fallback
- Emergency green-corridor is decision-support only; no real traffic light control
- Video processing is CPU-intensive; frame sampling can be adjusted via `YOLO_FRAME_SAMPLE_RATE`

## License

MIT