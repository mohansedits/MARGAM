# MARGAM Setup Guide (Stage 2 Foundation)

## Prerequisites
- Node.js 20+ (npm)
- Python 3.10-3.12
- Existing project at: `C:\Users\Mohan Chandhra\Downloads\margam-yolo-real-detection`
- Python venv exists at `.\.venv\` with dependencies installed (verified)

## Environment variables
Create `.env` or `.env.local` as needed. Never commit secrets.

From `.env.example`:
```env
GEMINI_API_KEY="YOUR_GEMINI_KEY"
APP_URL="http://localhost:3000"
VITE_GOOGLE_MAPS_API_KEY="YOUR_GOOGLE_MAPS_KEY"
VITE_YOLO_API_URL="http://localhost:8000"
```

Notes:
- Vite reads `VITE_*` vars (use `.env.local` in project root or as appropriate)
- Express reads server vars from environment
- YOLO backend uses `YOLO_MODEL`, `YOLO_CONFIDENCE` (optional)

## Map Integration (Stage 7)
The map uses **Leaflet + OpenStreetMap** by default (free, no API key required).

**Optional: Google Maps Engine**
To enable Google Maps with live traffic layer:
1. Get a Google Maps JavaScript API key from Google Cloud Console
2. Enable Billing on the project (required for Traffic layer)
3. Add `VITE_GOOGLE_MAPS_API_KEY="your_key"` to environment

**Traffic Data Sources** (for future live traffic integration):
- TomTom Traffic API: 2,500 req/day free tier
- Mapbox: 50k req/month free tier
- HERE Technologies: 250k req/month free tier
- All require API keys and registration

Notes:
- Vite reads `VITE_*` vars (use `.env.local` in project root or as appropriate)
- Express reads server vars from environment
- YOLO backend uses `YOLO_MODEL`, `YOLO_CONFIDENCE` (optional)

## Terminal 1: Start Node frontend + API
```powershell
cd C:\Users\Mohan Chandhra\Downloads\margam-yolo-real-detection
npm install  # only if needed
npm run dev
```
- Runs `tsx server.ts` via Vite dev middleware + Express
- App: http://localhost:3000

## Terminal 2: Start Python YOLO backend
```powershell
cd C:\Users\Mohan Chandhra\Downloads\margam-yolo-real-detection
.\.venv\Scripts\Activate.ps1
python yolo_backend.py
```
If activation blocked:
```powershell
.\.venv\Scripts\python.exe yolo_backend.py
```
- FastAPI on http://localhost:8000
- Health: http://localhost:8000/api/health
- Status: http://localhost:8000/api/status
- Stream: http://localhost:8000/api/video-feed
- Sessions: http://localhost:8000/api/sessions
- Session detail: http://localhost:8000/api/sessions/{id}

## Quick verification
1. Open http://localhost:8000/api/health → should return `{"ok":true,...}`
2. Open http://localhost:3000 → app loads
3. Go to "Traffic Intelligence & Vision" → upload a small MP4 → stream appears with boxes
4. Go to "Traffic History" section → click Refresh → verify session appears after upload
5. Go to "Traffic Analytics" section → verify empty state initially
6. After upload, click Refresh in Analytics → verify session appears with metrics
7. Test filters: Source type, date range, session selection for comparison
8. Go to "Live Map" section → select "OpenStreetMap" engine → map loads with OSM tiles
9. Click "Traffic History" → expand session → "View on Map" opens OSM at session location

## Troubleshooting
- CORS: YOLO allows localhost:3000/5173 (already configured)
- Missing modules: activate venv and ensure deps installed
- Port conflicts: ensure 3000 and 8000 free
- Large video: >500MB rejected by backend
- First inference: may be slower (model init)

## Notes
- Do not move existing files/weights yet
- `yolov8n.pt` stays at root (referenced by backend)
- `uploads/` holds uploaded videos
- No secrets printed in logs
