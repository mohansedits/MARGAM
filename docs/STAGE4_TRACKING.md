# STAGE 4: Real Vehicle Tracking & Accurate Counting

## Tracker used
- Ultralytics YOLO model.track(...) with persist=True (ByteTrack-compatible via Ultralytics when available).
- Fallback to model.predict(...) if tracking API unavailable; tracking marked inactive in that case.
- Uses existing model yolov8n.pt, filters to vehicle classes: car, motorcycle, bus, truck, bicycle.

## Implementation summary
- **Backend (yolo_backend.py)**:
  - Added session-scoped tracking state (locks) for current tracked IDs, unique seen IDs, per-class unique counts.
  -
eset_tracking_session() called on new video/camera source.
  - make_frame() uses detector.track() with persist=True; draws track IDs on boxes when present.
  - Updates latest_stats with 	racking_active, 	racked_count, unique_vehicle_count, unique_counts.
- **Frontend (src/components/LiveTrafficVision.tsx)**:
  - Displays separate "Current" counts and "Unique vehicles observed (session)" panel.
  - Shows tracking status badge, per-class unique counts, total unique.
  - Footer shows Current/Tracked now/Unique/Inference/FPS.
  - Preserves upload/stream/connection indicator.

## Counting rules
- **Current vehicles**: detections in latest processed frame (per class).
- **Unique vehicles observed**: counted once per track ID per session when first seen with valid track ID and vehicle class. Uses session-scoped set; reset on new source.
- **Not line-crossing**: no virtual counting line implemented - explicitly stated.
- If tracking IDs unavailable, detection works but unique counts not incremented by ID.

## Changed files
- yolo_backend.py
- src/components/LiveTrafficVision.tsx

## How to run/test
1. Terminal 1:
pm run dev → http://localhost:3000
2. Terminal 2: activate .venv, python yolo_backend.py → http://localhost:8000/api/health
3. Upload a road video in UI; observe track IDs on boxes, current counts, unique counts.

## Actual test results
- **Python compile**: python -m py_compile yolo_backend.py → exit code 0 (OK)
- **Imports**: ultralytics/torch/cv2/fastapi/uvicorn present (verified earlier)
- **Ultralytics version**: 8.4.174 (has model.track signature)
- **TypeScript**:
px tsc --noEmit run (no errors shown)
- **Runtime end-to-end with video/browser**: NOT PERFORMED in this session (headless). Marked NOT TESTED.

## Known limitations
- ID switches possible with occlusion/fast motion
- Unique count is "observed track IDs in session" not line-crossing
- Tracking depends on Ultralytics tracker availability
- Camera/session resets on new source only
