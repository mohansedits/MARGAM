# MARGAM — Intelligent Traffic & Emergency Response Network

![MARGAM Logo](public/assets/margam-logo-CRuc3LF_.png)

*Original MARGAM emergency response logo — colors, proportions, and design preserved.*

---

## Project Overview

**MARGAM** (Metropolitan Autonomous Route Guidance & Management) is an AI-powered traffic intelligence and emergency response platform that combines YOLOv8 computer vision for vehicle detection, OSRM-based route optimization, and simulated emergency corridor modeling to provide traffic-aware ambulance routes with green signal priority simulation.

### Problem Statement

Urban emergency responders face critical time delays due to:
- **Unpredictable traffic congestion** en route to emergencies
- **Signalized intersections** that do not prioritize emergency vehicles
- **Lack of route optimization** considering real-time road geometry and signal delays
- **No centralized traffic analytics** for decision support

MARGAM addresses these challenges by providing:
- **OSRM-optimized routes** with simulated congestion and signal delay modeling
- **Emergency vehicle animation** following calculated road geometry
- **Simulated green corridor** with priority signal preemption
- **Three emergency vehicle types** (Ambulance, Fire Brigade, Police) with distinct visual identities
- **Route comparison** with alternative candidates and simulated time savings

---

## Features

### 🚨 Emergency Corridor Module (Primary Focus)

- **Interactive map selection**: Click anywhere on the map to set destination; vehicle start location selectable
- **Permanent responsive control sidebar**: Always visible; Ambulance/Fire Brigade/Police selection; Start/Stop/Reset simulation
- **OSRM route optimization**: Real OpenStreetMap Routing Machine requests; 3 route candidates compared (Direct, Eastern loop, Western loop)
- **Simulated traffic signals**: 8 signals with RED/YELLOW/GREEN states; priority preemption during green corridor simulation
- **Vehicle animation**: Follows calculated road geometry with pause/resume/stop controls
- **Simulated metrics**: Corridor ETA, normal route ETA, time saved — all explicitly labeled `simulated`
- **Vehicle types**: Ambulance (`#dc2626`), Fire Brigade (`#ea580c`), Police (`#2563eb`) with matching pulse colors

### 🤖 AI Traffic Detection & Intelligence

- **YOLOv8 object detection** for vehicle counting and classification
- **Congestion estimation** (0-100 score with EMA smoothing)
- **Traffic behavior analysis** (density trends, slowdown detection, stopped traffic)
- **Vehicle throughput counting** via virtual counting lines
- **Incident and anomaly detection** (congestion spikes, stopped traffic)
- **Traffic intelligence dashboard** with gauges and behavior signals

### 🗺️ Route Optimization

- **OSRM route computation** via `POST /api/compute-route`
- **3 alternative candidates** evaluated (Direct route, Eastern loop, Western loop)
- **Simulated congestion factors** and signal delay modeling
- **Distance and travel time** with time-saved comparisons
- **No Google Maps API key required** — uses free OSRM public endpoint

### 📊 Traffic Signal Optimization

- **8 signal simulation** with red/yellow/green cycle
- **Green corridor preemption** during emergency corridor simulation
- **Signal state badges** (STOP/CAUTION/CLEAR) in Signal Analysis tab
- **Simulated note** throughout UI explicitly labeling simulated data

---

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                    Frontend (React 19 + Vite)                   │
│                                                                 │
│  • Emergency Corridor Page                                      │
│    - Interactive map (Leaflet)                                  │
│    - OSRM route optimization                                    │
│    - Vehicle tracking animation                                 │
│    - Pause/Resume/Stop simulation                               │
│    - 3 emergency vehicle types                                  │
│    - Route candidates comparison                                │
│    - Signal analysis tab                                        │
│    - AI Driver Copilot tab                                      │
│                                                                 │
│  • Traffic Intelligence Dashboard                               │
│    - YOLOv8 video upload/processing                             │
│    - Congestion estimation                                      │
│    - Vehicle throughput counting                                │
│    - Incident detection                                         │
│                                                                 │
│  • Routing Service (Node/Express)                               │
│    - OSRM client / compute-route endpoint                       │
│    - Route candidate generation with detours                    │
│                                                                 │
│  • YOLO API (FastAPI + Python)                                  │
│    • Video ingestion & frame processing                         │
│    • Object detection & tracking (ByteTrack)                    │
│    • MJPEG stream to frontend                                   │
│                                                                 │
│  • SQLite Database                                              │
│    • Session metadata & per-class counts                        │
│    • Aggregated metrics (FPS, latency, history)                 │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
                               │ HTTP/JSON
                               ▼
┌─────────────────────────────────────────────────────────────────┐
│                 Backend Services                                │
│                                                                 │
│  • Node/Express (server.ts)                                     │
│    • Serves Vite dev app (port 5173)                            │
│    • API routes: /api/compute-route, /api/status               │
│    • OSRM client to router.project-osrm.org                     │
│                                                                 │
│  • FastAPI + YOLOv8 (yolo_backend.py)                           │
│    • Video upload & frame processing                            │
│    • YOLOv8n.pt inference                                       │
│    • MJPEG stream (/api/video-feed)                             │
│    • Session persistence (SQLite)                               │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

### Key Technical Decisions

- **OSRM only** — No Google Maps or CARTO API key dependencies
- **Free public endpoint** `https://router.project-osrm.org` — no self-hosted infrastructure required
- **Simulated metrics** explicitly labeled throughout UI — not live traffic data
- **Leaflet-only map** — No Google Maps, no API keys, no paid dependencies
- **All simulated features clearly marked** with "simulated" branding and notes
- **Responsive design** from 390×844 mobile to 1920×1080 desktop

---

## Technology Stack

| Layer         | Technology                          |
|---------------|-------------------------------------|
| **Frontend**  | React 19, Vite 8.3.4, TypeScript 7.0.2 |
| **UI Library**| lucide-react 0.546.0, Tailwind CSS 3.4.0 |
| **Mapping**   | Leaflet 1.9.4 (OSRM routing only) |
| **Routing**   | OSRM public endpoint (`router.project-osrm.org`) |
| **Backend**   | Node.js/Express (server.ts, port 5173) |
| **Vision**    | Python 3.12, YOLOv8 (ultralytics), OpenCV |
| **Backend API**| FastAPI, uvicorn, SQLite (SQLAlchemy) |
| **Testing**   | Vitest 5.1.0, jsdom, 67 tests across 7 test files |
| **Build**     | Vite 8.3.4 production build (2280 modules) |
| **Styling**   | Tailwind CSS utilities + custom CSS (`src/index.css`) |

---

## Installation Instructions

### Prerequisites

- **Node.js 20+** and **npm** (or `pnpm`/`yarn`)
- **Python 3.10–3.12**
- **Python dependencies**: `yolov8n.pt` model weight (placed in project root)
- **Git** (for version control)

### 1. Frontend Setup

```powershell
# Install dependencies
cd C:\Users\Mohan Chandhra\Downloads\margam-yolo-real-detection
npm install

# Start development server
npm run dev

# Frontend runs at http://localhost:5173
```

### 2. Backend (YOLO AI Detection) Setup

```powershell
# Open a second terminal
cd C:\Users\Mohan Chandhra\Downloads\margam-yolo-real-detection

# Start the YOLO backend
.venv\Scripts\python.exe yolo_backend.py

# Backend runs at http://localhost:8000
```

### 3. Verify Both Services

- **Backend health**: `http://localhost:8000/api/health`
- **Frontend**: `http://localhost:5173`
- **Emergency Corridor**: Navigate to `#/emergency-corridor` in the app

### 4. Upload a Traffic Video

1. Open the frontend at `http://localhost:5173`
2. Go to the "Traffic Intelligence & Vision" section
3. Click "Upload traffic video" and select a road recording (MP4, AVI, MOV, MKV, WebM, max 500 MB)
4. Watch YOLO detect and track vehicles in real-time

---

## Project Structure

```
margam-yolo-real-detection/
├── public/                   # Static assets (favicon, logo)
│   ├── favicon.png           # 256×256 PNG icon
│   └── assets/
│       └── margam-logo-CRuc3LF_.png  # Original MARGAM logo (preserved design)
│
├── src/                      # Frontend source code
│   ├── App.tsx               # Main application component
│   ├── main.tsx              # Entry point
│   ├── pages/                # Page components
│   │   └── EmergencyCorridorPage.tsx   # Emergency corridor module
│   ├── components/           # React components
│   │   ├── emergency/        # Emergency corridor UI components
│   │   │   ├── EmergencyControlSidebar.tsx
│   │   │   ├── EmergencyStatusStrip.tsx
│   │   │   ├── RouteOptimizationPanel.tsx
│   │   │   └── VehicleTrackingPanel.tsx
│   │   ├── LiveCityMap.tsx   # Emergency map variant (Leaflet, OSRM)
│   │   ├── AIDriverCopilot.tsx
│   │   ├── SignalOptimization.tsx
│   │   ├── LiveTrafficVision.tsx
│   │   ├── RouteComparison.tsx
│   │   ├── SimulationControls.tsx
│   │   ├── StartEmergencyForm.tsx
│   │   └── TrafficAnalytics.tsx
│   ├── context/              # React context (SimulationContext)
│   │   └── SimulationContext.emergency.test.tsx
│   ├── services/             # API service functions
│   │   ├── routingService.ts         # OSRM route planning
│   │   ├── emergencySimulation.ts    # Deterministic simulated metrics
│   │   ├── emergencySimulation.test.ts
│   │   ├── routingService.emergency.test.ts
│   │   └── apiClient.ts
│   ├── ui/                   # Reusable UI components
│   │   ├── Sidebar.tsx
│   │   ├── TopNav.tsx
│   │   ├── Shell.tsx
│   │   ├── Card.tsx
│   │   ├── PageTabs.tsx
│   │   ├── navigation.ts
│   │   └── navigation/
│   ├── hooks/
│   ├── data/                 # Static data (emergencyVehicles.ts)
│   ├── index.css             # Global styles (logo overflow fix, typography scope)
│   └── vite.config.ts
│
├── traffic_intelligence.py   # Traffic intelligence module (Python)
├── yolo_backend.py           # FastAPI YOLOv8 backend
├── server.ts                 # Express server + API routes
├── data/                     # SQLite database (margam.db) - excluded from Git
├── tests/                    # Test registry
├── docs/                     # Documentation files
├── .gitignore                # Git exclusions
├── .env.example              # Environment variables example
├── package.json              # Frontend dependencies
├── package-lock.json         # Pinned dependency versions
├── vite.config.ts            # Vite configuration
├── tsconfig.json             # TypeScript configuration
├── README.md                 # This file
└── README_YOLO.md            # YOLO-specific documentation
```

---

## Usage Guide

### Emergency Corridor Workflow

1. **Select vehicle type**: Ambulance, Fire Brigade, or Police (sidebar buttons)
2. **Set destination**: Click anywhere on the interactive map, or select a preset hospital
3. **Set start location**: Use "Start location" button or click map to place vehicle origin
4. **Start simulation**: Press "Start Emergency" — all 8 signals turn GREEN; vehicle pulses match unit color
5. **Monitor progress**: Watch vehicle follow OSRM road geometry; remaining distance displays
6. **Pause/Resume**: Hold corridor and green signals with Pause; Resume continues from saved progress
7. **Stop**: Ends simulation, restores original signals, retains progress for restart
8. **Reset**: Clears vehicle, returns to idle state; Start button re-enabled

### Traffic Intelligence Workflow

1. **Upload video** (MP4/AVI/MOV/MKV/WebM, max 500 MB) or use local camera
2. **YOLOv8 processes frames** — detection, tracking, congestion estimation
3. **View dashboard** — congestion gauges, behavior signals, throughput metrics
4. **Set counting line** (virtual) for vehicle throughput measurement
5. **Set ROI** (region of interest) for density calculation
6. **Review session history** — list, details, delete sessions

### API Endpoints (Key)

| Endpoint | Description |
|----------|-------------|
| `GET /api/health` | Backend health check |
| `POST /api/compute-route` | OSRM route computation (start/end coordinates) |
| `GET /api/traffic/status` | Congestion, behavior, throughput status |
| `GET /api/traffic/congestion` | Current congestion score |
| `POST /api/upload-video` | Upload video for YOLO processing |
| `GET /api/video-feed` | Live video stream with bounding boxes |
| `GET /api/sessions` | List analysis sessions |

### Distinguishing Simulated vs Real Features

| Feature | Status | Label |
|---------|--------|-------|
| OSRM route geometry | ✅ Real (free public endpoint) | `source: osrm` |
| Corridor ETA / time saved | ⚠️ Simulated | `simulated metrics` |
| Signal states (RED/YELLOW/GREEN) | ⚠️ Simulated | `simulated green corridor` |
| Vehicle pulse animation | ⚠️ Simulated | `simulated corridor active` |
| Congestion score (0-100) | ⚠️ Simulated | `simulated congestion` |
| Vehicle detection & tracking | ✅ Real (YOLOv8) | `real vehicle detection` |
| Video upload/processing | ✅ Real (Python FastAPI) | `real AI detection` |
| SQLite session storage | ✅ Real (local database) | `real session persistence` |

> **Important**: All `simulated` features are explicitly labeled in the UI and use deterministic FNV-1a seeded models. They are **not** live traffic data. The OSRM endpoint is the only real external dependency.

---

## Known Limitations

- **No real-time GPS coordinates** are inferred from video detections
- **Route computation** uses free OSRM public endpoint; rate limits / CORS / timeouts (default 12s) apply
- **Emergency green corridor** is decision-support only; no real traffic light control
- **Simulated metrics** are deterministic FNV-1a seeded models — not live data
- **YOLOv8 inference** is CPU-intensive; adjust frame sampling via `YOLO_FRAME_SAMPLE_RATE`
- **No Google Maps API key required** — all routing via OSRM

---

## License

MIT

---

## Contact & Support

- **Repository**: GitHub (see project settings)
- **Issues**: Use GitHub Issues for bug reports and feature requests
- **Security**: No API keys or credentials stored in the repository
- **Note**: If you pasted an NVIDIA API key earlier, please rotate it — none are stored in this workspace