# MARGAM Setup Guide

## Prerequisites

- Node.js 20+ and npm
- Python 3.10–3.12
- A traffic video (MP4, AVI, MOV, MKV, or WebM, up to 500 MB)

## Project Directory

`C:\Users\Mohan Chandhra\Downloads\margam-yolo-real-detection`

## Step 1: Clone/Extract the Project

Ensure the project is at:
```
C:\Users\Mohan Chandhra\Downloads\margam-yolo-real-detection/
```

## Step 2: Install Frontend Dependencies

```powershell
cd C:\Users\Mohan Chandhra\Downloads\margam-yolo-real-detection
npm install
```

## Step 3: Start the Frontend

```powershell
cd C:\Users\Mohan Chandhra\Downloads\margam-yolo-real-detection
npm run dev
```

The frontend runs at `http://localhost:3000`.

## Step 4: Start the Backend

Open a **second** PowerShell terminal:

```powershell
cd C:\Users\Mohan Chandhra\Downloads\margam-yolo-real-detection
.venv\Scripts\python.exe yolo_backend.py
```

The backend runs at `http://localhost:8000`.

If PowerShell blocks activation, run the venv Python directly:
```powershell
.venv\Scripts\python.exe yolo_backend.py
```

## Step 5: Verify Both Services

| Endpoint | URL | Expected |
|----------|-----|----------|
| Backend Health | http://localhost:8000/api/health | `{"ok":true,...}` |
| Frontend | http://localhost:3000 | App loads |

## Step 6: Upload a Video

1. Open `http://localhost:3000`
2. Go to "Traffic Intelligence & Vision"
3. Click "Upload traffic video"
4. Select a road recording (MP4, AVI, MOV, MKV, WebM, max 500 MB)
5. Watch YOLO detect and track vehicles

## Environment Configuration

Create a `.env` file in the project root:

```env
# Backend
YOLO_MODEL=yolov8n.pt
YOLO_CONFIDENCE=0.35
YOLO_FRAME_SAMPLE_RATE=1

# Frontend
VITE_YOLO_API_URL=http://localhost:8000
VITE_GOOGLE_MAPS_API_KEY=your_google_maps_key  # Optional, for Google Maps
```

## API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/health` | GET | Backend health |
| `/api/status` | GET | Current detection status |
| `/api/upload-video` | POST | Upload video |
| `/api/use-camera` | POST | Use camera |
| `/api/video-feed` | GET | Live video stream |
| `/api/traffic/status` | GET | Traffic intelligence status |
| `/api/traffic/congestion` | GET | Congestion score |
| `/api/traffic/behavior` | GET | Behavior signals |
| `/api/traffic/throughput` | GET | Vehicle throughput |
| `/api/traffic/history` | GET | Congestion history |
| `/api/traffic/counting-line` | POST | Set counting line |
| `/api/traffic/roi` | POST | Set ROI |
| `/api/traffic/session-congestion/{id}` | GET | Session congestion |
| `/api/incidents` | GET | Incident list |
| `/api/incidents/{id}/acknowledge` | POST | Acknowledge incident |
| `/api/sessions` | GET | Session list |
| `/api/sessions/{id}` | GET | Session details |
| `/api/sessions/{id}` | DELETE | Delete session |
| `/api/compute-route` | POST | Compute route |
| `/api/control/start` | POST | Start processing |
| `/api/control/pause` | POST | Pause processing |
| `/api/control/resume` | POST | Resume processing |
| `/api/control/stop` | POST | Stop processing |
| `/api/performance/settings` | GET/POST | Performance settings |

## Troubleshooting

| Issue | Solution |
|-------|----------|
| Backend won't start | Ensure `.venv\Scripts\python.exe` exists and dependencies installed |
| Frontend won't start | Run `npm install` first |
| CORS errors | Backend allows localhost:3000 and localhost:5173 |
| Port conflicts | Ensure ports 3000 and 8000 are free |
| Large video rejected | Max upload is 500 MB |
| First inference slow | YOLO model downloads on first run |
| No detections | Ensure video has visible vehicles and confidence threshold is appropriate |

## File Locations

| File | Purpose |
|------|---------|
| `yolo_backend.py` | FastAPI backend |
| `traffic_intelligence.py` | Traffic intelligence module |
| `server.ts` | Express server |
| `src/components/` | React components |
| `src/components/ui/` | Reusable UI components |
| `src/context/SimulationContext.tsx` | Simulation context |
| `src/services/routingService.ts` | Routing service |
| `src/data/realLocations.ts` | City presets |
| `data/margam.db` | SQLite database |
| `uploads/` | Uploaded videos |
| `yolov8n.pt` | YOLO model |

## License

MIT