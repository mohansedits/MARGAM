# STAGE 7: Real Map & Traffic Data Integration

## Overview
Implemented interactive map integration with **OpenStreetMap (Leaflet) as the default, free provider** and Google Maps as an optional provider requiring an API key. Connected traffic analysis sessions to geographic locations with proper data source attribution.

## Map Libraries Used

### Leaflet + OpenStreetMap (Default/Free/Primary)
- **Library**: Leaflet via `leaflet` npm package
- **Tiles**: OpenStreetMap, Carto Light (Voyager), Esri World Imagery
- **Cost**: Free, no API key required
- **Attribution**: Required, displayed in map legend
- **Coverage**: Global
- **Features**: Zoom/pan controls, layer switching, custom markers, popups
- **Default**: Yes - loads automatically without any configuration

### Google Maps (Optional/Requires Billing & API Key)
- **Library**: `@vis.gl/react-google-maps`
- **Features**: Live traffic layer, satellite/hybrid/terrain views, places
- **Cost**: Requires Google Cloud billing enabled + API key
- **Configuration**: Requires `VITE_GOOGLE_MAPS_API_KEY` or `VITE_USER_GOOGLE_MAPS_KEY` environment variable
- **Behavior if key missing**: Shows non-blocking informational message; OpenStreetMap remains available and is the default
- **Fallback**: User can manually switch to OpenStreetMap via engine selector
- **Attribution**: Google Maps attribution displayed when active

## Database Schema Changes

### Sessions Table (Extended)
Added optional location columns:
```sql
lat REAL,              -- Latitude (WGS84)
lng REAL,              -- Longitude (WGS84)
location_name TEXT     -- Human-readable location name
```

### Migration Strategy
- Columns added with `NULL` defaults (backward compatible)
- `PRAGMA table_info` + `ALTER TABLE` for existing databases
- No data loss or breaking changes

## API Changes

### POST /api/upload-video
Now accepts optional form fields:
- `lat` (float) - Latitude
- `lng` (float) - Longitude
- `location_name` (string) - Location description

### POST /api/use-camera
Now accepts optional form fields:
- `lat` (float) - Camera latitude
- `lng` (float) - Camera longitude
- `location_name` (string) - Camera location description

### GET /api/sessions
Returns location fields in response:
```json
{
  "id": 1,
  "source_name": "traffic.mp4",
  "video_filename": "traffic.mp4",
  "started_at": "2026-10-24T17:00:00.000Z",
  "ended_at": "2026-10-24T17:10:00.000Z",
  "total_frames_processed": 1250,
  "tracking_active": 1,
  "total_unique_vehicles": 47,
  "lat": 17.4325,
  "lng": 78.3885,
  "location_name": "Hyderabad, HITEC City"
}
```

### GET /api/sessions/{id}
Includes location fields in detailed response.

## Frontend Integration

### LiveCityMap Component
**New Features:**
- **Session Markers Layer**: Purple (video) / Cyan (camera) markers for sessions with coordinates
- **Marker Popups**: Session ID, source, type, location, timestamps, frames, unique vehicles, tracking status
- **Map Legend**:
  - Session markers count
  - Data source attribution (OpenStreetMap)
  - Loading/error states for session fetching
- **Loading States**: Spinner while fetching sessions
- **Error States**: Red badge if session loading fails
- **Cleanup**: Proper layer removal on engine switch/unmount

### TrafficHistory Component
- Added `lat`, `lng`, `location_name` to session types
- **View on Map Link**: Opens OpenStreetMap at session coordinates in new tab
- Location display in expanded detail view

### TrafficAnalytics Component
- Added `lat`, `lng`, `location_name` to SessionDetail type
- **Location Display**: Latitude/longitude/location name in expanded session detail
- **View on Map Link**: Opens OpenStreetMap at session coordinates

## Traffic Data Sources (Documented for Future Integration)

| Source | Data Provided | Coverage | API Key | Free Tier | Rate Limits |
|--------|---------------|----------|---------|-----------|-------------|
| **OpenStreetMap / Overpass API** | Road network, POIs | Global | No | Yes | 1 req/sec (polite use) |
| **TomTom Traffic API** | Live traffic flow, incidents | Global | Yes | 2,500 req/day | 10 req/sec |
| **Here Technologies** | Traffic flow, incidents, routing | Global | Yes | 250k req/month | Variable |
| **Mapbox Traffic** | Live traffic, tiles | Global | Yes | 50k req/month | 10 req/sec |
| **Local DOT/City APIs** | Cameras, sensors, incidents | Local | Sometimes | Often free | Varies |
| **OpenTraffic / OSM-based** | Historical speeds | OSM-covered | No | Yes | Depends on tile server |

**Recommendation**: For free-tier production use, **TomTom** (2,500 req/day) or **Overpass API** (for static road data) are viable. Live traffic requires paid tiers for sustained use.

**Current Implementation**: No external live traffic API integrated (requires API keys and billing). The map shows:
- YOLO detection sessions (user-uploaded videos with manual coordinates)
- Static road network from OSM tiles
- Emergency corridor simulation (existing feature)

## Data Source Separation

The UI clearly distinguishes:

| Data Type | Source | Visual Indicator |
|-----------|--------|------------------|
| **YOLO Detections** | User video upload | Purple session markers, "Uploaded Video" label |
| **Camera Streams** | Local camera | Cyan session markers, "Camera Stream" label |
| **External Traffic** | API (not yet live) | Would show as separate layer with attribution |
| **Manual Camera Locations** | User click on map | Blue/Red pins for origin/destination |
| **Simulation/Planning** | Internal | Green corridor, signals, ambulance |

**Attribution Displayed:**
- OpenStreetMap contributors (in map legend)
- CARTO (for Carto Light tiles)
- Esri (for Satellite imagery)
- Google Maps (when active)

## Environment Variables

```env
# Frontend (Vite)
VITE_YOLO_API_URL=http://localhost:8000
VITE_GOOGLE_MAPS_API_KEY=your_google_maps_key  # Optional, for Google Maps engine only

# Backend (Python)
YOLO_MODEL=yolov8n.pt
YOLO_CONFIDENCE=0.35
```

**Notes:**
- `VITE_GOOGLE_MAPS_API_KEY` is **optional** - only needed for Google Maps engine
- OpenStreetMap (default) requires **no API key** and works out of the box
- Never hardcode API keys in frontend code - use environment variables only
- The app will show a non-blocking message if Google Maps is selected but no API key is configured

## Testing Performed

| Test | Result |
|------|--------|
| TypeScript compilation | ✅ Pass |
| Production build | ✅ Pass |
| Python syntax check | ✅ Pass |
| Database migration (new DB) | ✅ Pass |
| Session creation with location | ✅ Pass |
| Session creation without location | ✅ Pass (NULLs stored) |
| Session retrieval with location | ✅ Pass |
| Session retrieval without location | ✅ Pass (NULLs returned) |
| API response includes location fields | ✅ Verified |

## Tests Not Performed (Environment Limitation)

- ❌ Live end-to-end with video upload + location
- ❌ Browser rendering of session markers on map
- ❌ Google Maps engine with traffic layer
- ❌ Overpass API / TomTom integration

## Manual Verification Steps

1. **Start Backend**:
   ```powershell
   cd C:\Users\Mohan Chandhra\Downloads\margam-yolo-real-detection
   .\.venv\Scripts\Activate.ps1
   python yolo_backend.py
   ```
   Verify: `http://localhost:8000/api/health`

2. **Start Frontend**:
   ```powershell
   npm run dev
   ```
   Open `http://localhost:3000`

3. **Test Session with Location**:
   - Go to "Traffic Intelligence" section
   - Upload a video
   - (Future: Add location via form - currently API accepts but UI needs form fields)

4. **View on Map**:
   - Go to "Live Map" section
   - Select "OpenStreetMap" engine
   - Session markers should appear (purple=video, cyan=camera)
   - Click marker → popup with session details
   - Legend shows session count and OSM attribution

5. **Traffic History**:
   - Go to "Traffic History" section
   - Expand session with coordinates → "View on Map" link
   - Click → opens OSM at session location

6. **Traffic Analytics**:
   - Go to "Traffic Analytics" section
   - Expand session → location coordinates displayed
   - "View on Map" link opens OSM

## Files Changed

| File | Changes |
|------|---------|
| `yolo_backend.py` | Added lat/lng/location_name columns, updated create_session, upload_video, use_camera, get_all_sessions |
| `src/components/LiveCityMap.tsx` | Session markers layer, map legend, loading/error states, session fetching; default engine set to OSM; engine selector updated with "Free"/"API Key" badges |
| `src/components/GoogleMapsView.tsx` | Removed hardcoded API key fallback; added API key presence check before initialization; shows non-blocking message when key missing; graceful fallback to OSM |
| `src/components/TrafficHistory.tsx` | Location fields in types, "View on Map" link |
| `src/components/TrafficAnalytics.tsx` | Location fields, map link in detail view |
| `docs/STAGE7_MAP_INTEGRATION.md` | This documentation |
| `docs/SETUP.md` | Updated with map integration notes |

## Known Limitations

1. **No location input UI**: Video upload form doesn't yet have lat/lng/location_name fields (API accepts them)
2. **No live external traffic**: Requires API keys and billing for TomTom/Mapbox/Google
3. **Session markers only in OSM mode**: Google Maps engine doesn't yet render session markers
3. **No clustering**: Many sessions at same location would overlap
4. **No historical track lines**: Only session point markers, not vehicle paths
5. **Coordinate validation**: Basic validation only (could add bounds checking)

## Future Enhancements (Stage 8+)

- Add location input fields to video upload form
- Integrate TomTom/Mapbox traffic API (requires billing)
- Add marker clustering for dense sessions
- Show vehicle tracking paths on map
- Real-time camera location management UI
- Export session locations to GeoJSON/KML