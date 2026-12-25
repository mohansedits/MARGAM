# MARGAM AI â€” Deployment Guide

## Deployment Architecture

**Frontend:** Vercel (Vite/React production build)  
**Backend:** Render (FastAPI/Python)  

This architecture separates concerns: the frontend is a static build served via Vercel's CDN, while the backend runs as a persistent Python service on Render with access to the filesystem and YOLO model.

---

## Prerequisites

- GitHub account with the repository connected
- Vercel account (free tier sufficient)
- Render account (free tier sufficient)
- YOLO model weights file (`yolov8n.pt`) â€” not in git, must be deployed separately

---

## Environment Variables

### Backend (Render)

| Variable | Description | Example |
|----------|-------------|---------|
| `CORS_ORIGINS` | Comma-separated list of allowed frontend origins | `https://margam-ai.vercel.app` |
| `MARGAM_API_KEY` | API key for authenticated backend endpoints | *(generate a secure random string)* |
| `YOLO_MODEL` | Path to YOLO model weights | `yolov8n.pt` |
| `UPLOAD_DIR` | Directory for uploaded videos | `./uploads` |
| `DATA_DIR` | Directory for SQLite database | `./data` |

### Frontend (Vercel)

| Variable | Description | Example |
|----------|-------------|---------|
| `VITE_YOLO_API_URL` | Backend API base URL | `https://margam-api.onrender.com` |

**Important:** Never commit `.env` files. The `.env.example` file contains placeholder values only.

---

## Backend Deployment (Render)

1. Connect your GitHub repository to Render
2. Create a new "Web Service"
3. Configure:
   - **Runtime:** Python 3
   - **Build Command:** `pip install -r requirements.txt`
   - **Start Command:** `.venv/Scripts/python.exe yolo_backend.py` (or `python yolo_backend.py`)
   - **Health Check Path:** `/api/health`
4. Add environment variables from the table above
5. Upload `yolov8n.pt` model weights to the Render service (or configure build to download them)
6. Deploy and verify: `https://your-backend.onrender.com/api/health`

### Backend Requirements (`requirements.txt`)

```
fastapi==0.115.0
uvicorn==0.30.0
ultralytics==8.3.0
opencv-python-headless==4.10.0
python-multipart==0.0.9
```

---

## Frontend Deployment (Vercel)

1. Connect your GitHub repository to Vercel
2. Import the project
3. Configure:
   - **Framework Preset:** Vite
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
   - **Development Command:** `npm run dev`
4. Add environment variables from the table above
5. Deploy and verify: `https://your-frontend.vercel.app`

---

## Production Considerations

### YOLO Model Weights
- `yolov8n.pt` is excluded from git (`.gitignore`)
- The model file (~6MB) must be available on the deployed backend
- Options: upload directly to Render, or configure the backend to download from a URL on startup

### Uploaded Videos
- Uploaded videos are stored locally in `uploads/`
- Render's filesystem is ephemeral â€” uploaded videos may be lost on redeploy
- For production, consider using S3-compatible object storage

### Database
- SQLite database at `data/margam.db`
- Render's filesystem is ephemeral â€” data may be lost on redeploy
- For production, consider migrating to PostgreSQL

### CORS
- The backend's CORS allowlist is configured via `CORS_ORIGINS` env var
- Add your Vercel frontend URL to `CORS_ORIGINS`
- Local development origins (`localhost:3000`, `localhost:5173`) are always allowed

### Rate Limiting
- 300 requests per 60 seconds per IP
- Exempt paths: `/api/health`, `/api/status`, `/api/traffic/status`, `/api/traffic/congestion`, `/api/traffic/behavior`, `/api/traffic/throughput`
- Health and status endpoints are exempt to allow frontend polling without exhausting limits

### Authentication
- Sensitive endpoints require `X-API-Key` header matching `MARGAM_API_KEY`
- Public endpoints (health, status, video-feed, docs) do not require authentication

### Camera Access
- Browser camera access requires HTTPS
- A hosted backend cannot access the webcam on your personal laptop
- Camera functionality works only when running locally or when users grant camera permissions on their own devices

---

## Verification Checklist

After deployment:

- [ ] Backend health endpoint returns 200: `GET https://your-backend.onrender.com/api/health`
- [ ] Backend status endpoint returns 200: `GET https://your-backend.onrender.com/api/status`
- [ ] Frontend loads without console errors
- [ ] Frontend can communicate with backend (CORS headers present)
- [ ] Traffic intelligence data loads correctly
- [ ] Rate limiting does not block frontend polling

---

## Rollback

- **Frontend:** Vercel supports instant rollback via the dashboard
- **Render:** Render supports rollback to previous deploys via the dashboard

