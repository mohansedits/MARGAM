# MARGAM UI Fix Report

## Scope
Polish/fix pass on the existing MARGAM app (no rebuild from scratch, no push, no deploy). Focus: UI overflow/layout fixes, map simplification (Satellite/Terrain only), AI Traffic Vision upload workspace redesign, config/docs cleanup, and verification.

## Issues Found
- **Map mode clutter / unwanted dependencies**: Live map exposed OpenStreetMap/CARTO/Google modes and imported a Google Maps component (@vis.gl/react-google-maps, @types/google.maps) plus Google API-key checks.
- **Google Maps config leakage/risk**: VITE_GOOGLE_MAPS_API_KEY placeholders/mappings existed in .env.example, ercel.json, and multiple docs; server.ts contained Google Routes API key handling.
- **Routing dependency on Google code path**: outingService.ts included Google Directions client code and Google source typing.
- **Traffic Vision layout cramped**: Upload and detection were split across small cards/tabs with side-by-side layout and limited preview prominence.
- **Overflow risk**: Card headers/badges/metric text could force width on small screens; global content lacked defensive min-width/overflow wrapping guards.
- **Build blocker discovered during verification**: PowerShell Set-Content -Encoding UTF8 wrote BOMs to package.json and ercel.json, breaking Vite/PostCSS JSON parsing (fixed).

## Changes Made
### Map simplification (Satellite/Terrain only)
- Reworked LiveCityMap to use Leaflet-only map with exactly two base layers:
  - **Satellite**: Esri World Imagery tiles (no API key)
  - **Terrain**: OpenTopoMap tiles (no API key)
- Removed CARTO, streets, and Google map engine switching/UI.
- Removed Google map legend/control branches and Google-specific traffic toggle.
- Kept existing route polyline, origin/destination markers, ambulance marker animation, recenter/fullscreen, and camera-session markers/congestion coloring.
- Added overflow-hidden to map container to clip Leaflet internals.

### Google Maps removal / config cleanup
- Deleted unused src/components/GoogleMapsView.tsx.
- Removed Google Maps code paths from src/services/routingService.ts; routing now uses OSRM road geometry + local geometric fallback (no paid API).
- Added compatible exports (etchRealRoute, generateRealisticRoadFallback, searchAddressOSM) so existing callers continue to work.
- Removed Google Maps API key usage from server.ts route computation (OSRM-only path kept).
- Removed VITE_GOOGLE_MAPS_API_KEY from .env.example and ercel.json.
- Removed Google Maps key mappings/placeholders from docs (DEPLOYMENT.md, docs/SETUP.md, docs/ARCHITECTURE.md, docs/STAGE7_MAP_INTEGRATION.md, FINAL_PROJECT_REPORT.md, PROJECT_AUDIT.md, SETUP_GUIDE.md).
- Removed map-specific deps from package.json: @vis.gl/react-google-maps, @types/google.maps.

### AI Traffic Vision redesign
- Rebuilt LiveTrafficVision into a single spacious vertical workspace:
  - Top status bar (backend connection, processing state, FPS/latency/confidence/source)
  - Large main video preview with clear empty state
  - Upload controls below preview (drag/drop, browse, selected filename/size, Start analysis)
  - Upload/processing progress and actionable errors
  - Collapsible detection results panel (current-frame counts, unique session counts/categories, tracking status, model/session stats)
- Updated TrafficVisionPage to use the new workspace for Upload/Detection tabs (no cramped side-by-side upload+telemetry layout).
- Kept real upload endpoint (/api/upload-video), status polling (/api/status), and MJPEG stream (/api/video-feed).

### UI overflow/layout polish
- Added global overflow guards in src/index.css (min-width:0, body overflow-x:hidden, main overflow-x:clip, media max-width, wrapping rules).
- Hardened Card, CardHeader, Badge, SectionHeader, MetricCard for wrapping/min-width/flex behavior.
- Improved PageBanner wrapping/responsive layout.
- Minor copy fix in RouteComparison to remove stale Google wording.

## Files Modified (main)
- src/components/LiveCityMap.tsx (rewritten/simplified)
- src/components/GoogleMapsView.tsx (deleted)
- src/components/LiveTrafficVision.tsx (rewritten)
- src/pages/TrafficVisionPage.tsx
- src/services/routingService.ts
- src/components/ui/Card.tsx
- src/components/ui/PageTabs.tsx
- src/index.css
- src/components/RouteComparison.tsx
- server.ts
- .env.example
- ercel.json
- package.json
- docs/SETUP.md, docs/ARCHITECTURE.md, docs/STAGE7_MAP_INTEGRATION.md, DEPLOYMENT.md, FINAL_PROJECT_REPORT.md, PROJECT_AUDIT.md, SETUP_GUIDE.md (Google Maps key/config cleanup)
- src/components/LiveTrafficVision.test.tsx (updated to match redesigned UI)

## Removed Google Maps Dependencies / Config
- Removed package deps: @vis.gl/react-google-maps, @types/google.maps
- Removed frontend Google Maps component and all Google map engine UI/options
- Removed Google Maps routing/API-key code path from server.ts
- Removed VITE_GOOGLE_MAPS_API_KEY / VITE_USER_GOOGLE_MAPS_KEY references from source/config/docs

## Remaining API / Runtime Requirements
- **YOLO backend required for real detection**: run local FastAPI backend (.venv\\Scripts\\python.exe yolo_backend.py) with ultralytics and model weights available.
- **Model weights**: yolov8n.pt must be present in backend working directory (or YOLO_MODEL set). File is local/gitignored in this workspace.
- **OSRM public endpoint** used for route geometry when available; fallback geometric route is used when OSRM is unavailable.
- **No Google Maps API key required**.
- **No NVIDIA/other secret keys stored**. If a key was pasted in chat earlier, rotate it.

## Test / Verification Results
- 
px tsc --noEmit �o. PASS
- 
pm run build �o. PASS (Vite production build succeeded; existing chunk-size warning remains)
- 
px vitest run �o. PASS (3 files, 8 tests)

### Browser smoke check (local dev server)
- Started local frontend (http://127.0.0.1:5173) and backend (http://127.0.0.1:8000) for inspection.
- Dashboard traffic map tab: **Satellite** and **Terrain** visible; **CARTO** absent; **Google Maps** absent. No page-level horizontal overflow (scrollWidth == clientWidth).
- AI Traffic Vision page: redesigned workspace visible (Video preview, upload controls, Start analysis, Detection results). No page-level horizontal overflow.
- Settings page inspected; no Google Maps config field present.
- Local backend smoke: /api/health OK and real sample upload to /api/upload-video returned success (Video loaded; YOLO tracking will run on the stream.).
- Note: automated overflow probe flagged Leaflet internal tile/SVG elements extending outside the map viewport bounds (expected for map rendering); page scroll width remained equal to client width and map container was set to clip overflow.

## Remaining Issues / Notes
- I did not rerun Python backend tests in this pass (backend logic unchanged except server.ts routing cleanup); previous recorded passes were 32/32 and 19/19.
- Existing Vite warning about __dirname in ite.config.ts and large JS chunk warning remain (pre-existing/non-blocking).
- Deployment not performed (by request). 
- The frontend still contains many pre-existing uncommitted changes from prior work in this workspace; this pass added targeted fixes on top.

