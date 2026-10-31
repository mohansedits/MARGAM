# MARGAM: Real YOLO vehicle detection setup

This patch replaces the illustrated/fixed vehicle SVG in `src/components/LiveTrafficVision.tsx` with a video stream supplied by a separate Python API. The API runs OpenCV + Ultralytics YOLO inference and draws bounding boxes on actual video frames. Counts are the detections in the **latest processed frame**, not a cumulative count of unique vehicles.

## Prerequisites

- Node.js 20+ and npm (or Bun, if you already use it)
- Python 3.10–3.12 recommended
- A traffic video such as an MP4
- Internet for the first YOLO model download (`yolov8n.pt`)

## 1. Install and start the existing MARGAM web app

Open a terminal in this project folder:

```bash
npm install
npm run dev
```

The existing Express/Vite app normally runs at `http://localhost:3000`.

## 2. Install and start the YOLO backend

Open a **second terminal** in the same project folder.

### Windows PowerShell

```powershell
py -3.11 -m venv .venv-yolo
.\.venv-yolo\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements-yolo.txt
python yolo_backend.py
```

If PowerShell blocks activation, run the venv Python directly instead:

```powershell
.\.venv-yolo\Scripts\python.exe -m pip install -r requirements-yolo.txt
.\.venv-yolo\Scripts\python.exe yolo_backend.py
```

### macOS / Linux

```bash
python3 -m venv .venv-yolo
source .venv-yolo/bin/activate
python -m pip install --upgrade pip
pip install -r requirements-yolo.txt
python yolo_backend.py
```

The API runs at `http://localhost:8000`. The first inference may take longer because the YOLO model is downloaded and initialized.

Check `http://localhost:8000/api/health`; it should return `{"ok":true,...}`.

## 3. Test real detections

1. Open MARGAM at `http://localhost:3000`.
2. Scroll to **Traffic Intelligence & Vision**.
3. Click **Upload traffic video** and select a road recording (`.mp4`, `.avi`, `.mov`, `.mkv`, or `.webm`, up to 500 MB).
4. Wait for the stream. YOLO should draw green bounding boxes and labels with confidence scores around vehicles it detects.
5. The car, motorcycle, bus, and truck values update from each processed frame. Bicycle detections are also included in the backend count.

The video loops back to its first frame when it reaches the end. Inference FPS depends on the computer and model; it is not guaranteed to be 30 FPS.

## Configuration

Optional environment variables for the Python process:

- `YOLO_MODEL=yolov8n.pt` — default lightweight model. Other compatible Ultralytics detection model names/paths can be used.
- `YOLO_CONFIDENCE=0.35` — detection confidence threshold.

Optional frontend variable (normally not required for local development):

```env
VITE_YOLO_API_URL=http://localhost:8000
```

If you change the API URL, set it before starting/restarting the frontend. The backend CORS allowlist may also need updating.

## Troubleshooting

- **Backend unreachable:** confirm the Python terminal is still running and `http://localhost:8000/api/health` opens.
- **`No module named cv2` / `ultralytics`:** activate `.venv-yolo` and rerun `pip install -r requirements-yolo.txt`.
- **PyTorch installation errors:** use Python 3.10–3.12 and follow the official PyTorch install instructions for your CPU/GPU and OS, then reinstall the requirements.
- **Video won't open:** re-encode it as MP4/H.264 and retry.
- **Slow inference:** use a shorter/lower-resolution video, close GPU-heavy apps, or configure a smaller compatible model. First inference is often slower.
- **No bounding boxes:** use a clear road clip where vehicles are visible; YOLO only detects objects it recognizes.

## Important scope and safety notes

- This patch supports an uploaded recording first. It does **not** automatically connect to Hyderabad traffic CCTV or fetch a public live feed. A real camera needs a permitted accessible RTSP/HTTP stream and secure credentials; do not expose camera passwords in frontend code.
- Counts are per-frame detections, so a vehicle visible across many frames will appear in many successive counts. Counting unique vehicles passing a line requires adding a tracker and a virtual counting line.
- Traffic signal control, emergency green-corridor activation, and route decisions remain outside this detection demo. Do not connect an unvalidated prototype to real traffic lights or use it as the sole basis for emergency routing.
