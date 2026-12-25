import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Crosshair,
  MapPin,
  Maximize2,
  Minimize2,
  Activity,
  Layers,
  ArrowUpDown,
  Navigation,
  Info,
  Loader2,
  AlertTriangle,
  Siren,
  Route as RouteIcon,
} from 'lucide-react';
import { useSim } from '../context/SimulationContext';
import { EMERGENCY_VEHICLES } from '../data/emergencyVehicles';
import { Card, Badge } from './ui/Card';
import { cn } from '../lib/utils';

const API_BASE = (import.meta.env.VITE_YOLO_API_URL || 'http://localhost:8000').replace(/\/$/, '');

type SessionSummary = {
  id: number;
  source_name: string;
  video_filename: string | null;
  started_at: string;
  ended_at: string | null;
  total_frames_processed: number;
  tracking_active: number;
  total_unique_vehicles: number;
  lat: number | null;
  lng: number | null;
  location_name: string | null;
};

type SessionCongestion = {
  score: number;
  category: string;
};

type SessionDetail = SessionSummary & {
  latest_congestion?: {
    overall_congestion_score?: number;
    congestion_category?: string;
  } | null;
};

const CONGESTION_CATEGORY_COLORS: Record<string, string> = {
  Low: 'bg-emerald-500',
  Medium: 'bg-yellow-500',
  High: 'bg-orange-500',
  Severe: 'bg-red-500',
};

function getCongestionCategory(score: number): string {
  if (score < 25) return 'Low';
  if (score < 50) return 'Medium';
  if (score < 75) return 'High';
  return 'Severe';
}

function getCongestionColor(category: string): string {
  return CONGESTION_CATEGORY_COLORS[category] || CONGESTION_CATEGORY_COLORS.Low;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const TILE_LAYERS = {
  satellite: {
    name: 'Satellite',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution:
      'Tiles &copy; Esri &mdash; Source: Esri, i-cubed, USDA, USGS, AEX, GeoEye, Getmapping, Aerogrid, IGN, IGP, UPR-EGP, and the GIS User Community',
    maxZoom: 19,
  },
  terrain: {
    name: 'Terrain',
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    attribution:
      'Map data: &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, SRTM | Map style: &copy; <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA)',
    maxZoom: 17,
  },
} as const;

type TileMode = keyof typeof TILE_LAYERS;

const CITY_OPTIONS = [
  { id: 'hyderabad', name: 'Hyderabad' },
  { id: 'bengaluru', name: 'Bengaluru' },
  { id: 'mumbai', name: 'Mumbai' },
  { id: 'newyork', name: 'New York' },
] as const;

export type LiveCityMapVariant = 'default' | 'emergency';

export function LiveCityMap({ variant = 'default' }: { variant?: LiveCityMapVariant } = {}) {
  const {
    startPoint,
    destPoint,
    swapDirection,
    routeCoordinates,
    ambulance,
    phase,
    corridor,
    currentCity,
    selectCity,
    analyzing,
    blocked,
    heavyTraffic,
    setStartPoint,
    setDestPoint,
    pickMode,
    setPickMode,
    setPinLocation,
    signalsOnRoute,
    routePlan,
    vehicleType,
    routingError,
  } = useSim();

  const isEmergency = variant === 'emergency';
  const isLocked = phase === 'running' || phase === 'paused';
  const vehicleMeta = EMERGENCY_VEHICLES[vehicleType];
  const selectedRouteColor = isEmergency && routePlan ? routePlan.selected.color : '#16a34a';

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [pinMode, setPinMode] = useState<'none' | 'start' | 'dest'>('none');
  const [tileMode, setTileMode] = useState<TileMode>('satellite');
  const [showAlternatives, setShowAlternatives] = useState(true);

  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const routePolylineRef = useRef<L.Polyline | null>(null);
  const glowPolylineRef = useRef<L.Polyline | null>(null);
  const altPolylinesRef = useRef<L.Polyline[]>([]);
  const staticMarkersRef = useRef<L.Marker[]>([]);
  const signalMarkersRef = useRef<L.Marker[]>([]);
  const ambulanceMarkerRef = useRef<L.Marker | null>(null);
  const vehicleIconKeyRef = useRef('');
  const sessionMarkersRef = useRef<L.LayerGroup | null>(null);

  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [sessionCongestion, setSessionCongestion] = useState<Record<number, SessionCongestion>>({});
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionsError, setSessionsError] = useState('');

  // Initialize map
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: currentCity.center,
      zoom: currentCity.zoom,
      zoomControl: false,
    });

    const layer = TILE_LAYERS[tileMode];
    const tileLayer = L.tileLayer(layer.url, {
      attribution: layer.attribution,
      maxZoom: layer.maxZoom,
    }).addTo(map);

    tileLayerRef.current = tileLayer;
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    mapInstanceRef.current = map;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      tileLayerRef.current = null;
      routePolylineRef.current = null;
      glowPolylineRef.current = null;
      altPolylinesRef.current = [];
      staticMarkersRef.current = [];
      signalMarkersRef.current = [];
      ambulanceMarkerRef.current = null;
      vehicleIconKeyRef.current = '';
      sessionMarkersRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Recenter on city change
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    map.setView(currentCity.center, currentCity.zoom);
  }, [currentCity]);

  // Switch tile layer
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    const provider = TILE_LAYERS[tileMode];

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    const next = L.tileLayer(provider.url, {
      attribution: provider.attribution,
      maxZoom: provider.maxZoom,
    }).addTo(map);
    tileLayerRef.current = next;
  }, [tileMode]);

  // Emergency variant: crosshair cursor while picking; grab while locked.
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    const container = map.getContainer();
    if (!isEmergency) {
      container.style.cursor = '';
      return;
    }
    container.style.cursor = isLocked ? 'grab' : 'crosshair';
  }, [isEmergency, isLocked]);

  // Map click to place pins (legacy variant) or select start/destination (emergency variant)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    const handleClick = (e: L.LeafletMouseEvent) => {
      const { lat, lng } = e.latlng;
      if (isEmergency) {
        if (isLocked) return;
        setPinLocation(pickMode, lat, lng);
        return;
      }
      if (pinMode === 'none') return;
      const label = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
      if (pinMode === 'start') {
        setStartPoint({ id: `custom-start-${Date.now()}`, type: 'origin', name: `Custom: ${label}`, lat, lng });
      } else {
        setDestPoint({ id: `custom-dest-${Date.now()}`, type: 'hospital', name: `Custom: ${label}`, lat, lng });
      }
      setPinMode('none');
    };

    map.on('click', handleClick);
    return () => {
      map.off('click', handleClick);
    };
  }, [isEmergency, isLocked, pickMode, pinMode, setPinLocation, setStartPoint, setDestPoint]);

  // Route polylines (selected route + emergency alternatives)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (routePolylineRef.current) {
      map.removeLayer(routePolylineRef.current);
      routePolylineRef.current = null;
    }
    if (glowPolylineRef.current) {
      map.removeLayer(glowPolylineRef.current);
      glowPolylineRef.current = null;
    }
    altPolylinesRef.current.forEach((line) => map.removeLayer(line));
    altPolylinesRef.current = [];

    if (isEmergency && routePlan && showAlternatives) {
      routePlan.candidates.forEach((candidate) => {
        if (candidate.id === routePlan.selectedCandidateId) return;
        if (candidate.coordinates.length < 2) return;
        const alt = L.polyline(candidate.coordinates, {
          color: candidate.color,
          weight: 3,
          opacity: 0.75,
          dashArray: '8 8',
          lineCap: 'round',
          lineJoin: 'round',
        }).addTo(map);
        altPolylinesRef.current.push(alt);
      });
    }

    const coords = routeCoordinates ?? [];
    if (coords.length > 1) {
      const latlngs = coords.map((c) => [c[0], c[1]] as [number, number]);
      glowPolylineRef.current = L.polyline(latlngs, {
        color: selectedRouteColor,
        weight: 12,
        opacity: 0.22,
        lineCap: 'round',
      }).addTo(map);
      routePolylineRef.current = L.polyline(latlngs, {
        color: selectedRouteColor,
        weight: 5,
        opacity: 0.95,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(map);

      if (!isLocked) {
        map.fitBounds(routePolylineRef.current.getBounds(), { padding: [50, 50] });
      }
    }
  }, [routeCoordinates, phase, isEmergency, isLocked, routePlan, showAlternatives, selectedRouteColor]);

  // Static markers (start/destination)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    staticMarkersRef.current.forEach((m) => map.removeLayer(m));
    staticMarkersRef.current = [];

    const makeIcon = (color: string, label: string, pulse = false) => {
      const safeLabel = escapeHtml(label);
      return L.divIcon({
        className: '',
        html: `
          <div style="display:flex;flex-direction:column;align-items:center;gap:4px;">
            <div style="
              width:18px;height:18px;border-radius:9999px;background:${color};
              border:3px solid #fff;box-shadow:0 4px 12px rgba(0,0,0,0.25);
              ${pulse ? 'animation:pulse 1.5s infinite;' : ''}
            "></div>
            <div title="${safeLabel}" style="
              background:rgba(255,255,255,0.96);color:#111827;padding:2px 8px;border-radius:8px;
              font-size:10px;font-weight:700;white-space:nowrap;border:1px solid #e5e7eb;
              box-shadow:0 2px 8px rgba(0,0,0,0.12);max-width:200px;overflow:hidden;text-overflow:ellipsis;
            ">${safeLabel}</div>
          </div>`,
      });
    };

    const startLabel = isEmergency ? `Start · ${startPoint.name}` : startPoint.name;
    const destLabel = isEmergency ? `Destination · ${destPoint.name}` : destPoint.name;

    const startMarker = L.marker([startPoint.lat, startPoint.lng], {
      icon: makeIcon('#2563eb', startLabel),
      zIndexOffset: 500,
      keyboard: false,
    }).addTo(map);
    staticMarkersRef.current.push(startMarker);

    const destMarker = L.marker([destPoint.lat, destPoint.lng], {
      icon: makeIcon('#dc2626', destLabel),
      zIndexOffset: 500,
      keyboard: false,
    }).addTo(map);
    staticMarkersRef.current.push(destMarker);

    // Corridor is represented as simulation state (no fixed marker coordinates in context).
  }, [startPoint, destPoint, corridor, isEmergency]);

  // Simulated traffic signals (emergency variant only)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    signalMarkersRef.current.forEach((m) => map.removeLayer(m));
    signalMarkersRef.current = [];
    if (!isEmergency) return;

    const lamp = (on: boolean, color: string) =>
      `<span style="display:block;width:7px;height:7px;border-radius:9999px;background:${
        on ? color : '#374151'
      };box-shadow:${on ? `0 0 6px ${color}` : 'none'};"></span>`;

    signalsOnRoute.forEach((signal, index) => {
      const state = signal.state;
      const icon = L.divIcon({
        className: '',
        html: `
          <div style="display:flex;flex-direction:column;align-items:center;gap:2px;">
            <div style="display:flex;flex-direction:column;gap:2px;padding:3px;border-radius:6px;background:#111827;border:2px solid #ffffff;box-shadow:0 3px 8px rgba(0,0,0,0.35);">
              ${lamp(state === 'red', '#ef4444')}
              ${lamp(state === 'yellow', '#f59e0b')}
              ${lamp(state === 'green', '#22c55e')}
            </div>
            <div style="background:rgba(255,255,255,0.96);color:#111827;padding:1px 5px;border-radius:6px;font-size:9px;font-weight:800;white-space:nowrap;border:1px solid #e5e7eb;box-shadow:0 1px 4px rgba(0,0,0,0.15);">
              S${index + 1} · ${state.toUpperCase()}
            </div>
          </div>`,
        iconSize: [96, 54],
        iconAnchor: [48, 17],
      });

      const marker = L.marker([signal.lat, signal.lng], {
        icon,
        zIndexOffset: 700,
        keyboard: false,
      });
      marker.bindPopup(
        `<div style="font-size:12px;line-height:1.4;min-width:180px;">
          <div style="font-weight:700;margin-bottom:2px;">${escapeHtml(signal.name)} <span style="font-weight:600;color:#b45309;">(simulated)</span></div>
          <div><strong>State:</strong> ${state.toUpperCase()}${
            signal.preempted
              ? ' — preempted by green corridor'
              : state === signal.normalState
                ? ' — normal cycle'
                : ''
          }</div>
          <div><strong>Normal phase:</strong> ${signal.normalState.toUpperCase()}</div>
          <div><strong>Position:</strong> ${signal.distanceAlongRouteKm.toFixed(2)} km along route</div>
        </div>`
      );
      marker.addTo(map);
      signalMarkersRef.current.push(marker);
    });
  }, [isEmergency, signalsOnRoute]);

  // Camera sessions (legacy dashboard variant only; skipped on Emergency Corridor)
  useEffect(() => {
    if (isEmergency) {
      setSessions([]);
      setSessionCongestion({});
      setSessionsError('');
      setSessionsLoading(false);
      return;
    }

    let active = true;
    const fetchSessions = async () => {
      setSessionsLoading(true);
      setSessionsError('');
      try {
        const res = await fetch(`${API_BASE}/api/sessions`);
        if (!res.ok) throw new Error('Failed to load sessions');
        const data = await res.json();
        if (!active) return;
        const withLocation = (data.sessions || []).filter(
          (s: SessionSummary) => typeof s.lat === 'number' && typeof s.lng === 'number'
        );
        setSessions(withLocation);

        const congestionMap: Record<number, SessionCongestion> = {};
        await Promise.all(
          withLocation.map(async (s: SessionSummary) => {
            try {
              const detailRes = await fetch(`${API_BASE}/api/sessions/${s.id}`);
              if (!detailRes.ok) return;
              const detail: SessionDetail = await detailRes.json();
              const score = detail?.latest_congestion?.overall_congestion_score;
              if (typeof score === 'number') {
                const category = detail?.latest_congestion?.congestion_category || getCongestionCategory(score);
                congestionMap[s.id] = { score, category };
              }
            } catch {
              // ignore per-session detail errors
            }
          })
        );
        if (active) setSessionCongestion(congestionMap);
      } catch (err) {
        if (active) setSessionsError(err instanceof Error ? err.message : 'Could not load camera sessions.');
      } finally {
        if (active) setSessionsLoading(false);
      }
    };

    void fetchSessions();
    const id = window.setInterval(fetchSessions, 30000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [isEmergency]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (sessionMarkersRef.current) {
      map.removeLayer(sessionMarkersRef.current);
      sessionMarkersRef.current = null;
    }
    if (isEmergency || sessions.length === 0) return;

    const group = L.layerGroup();
    sessions.forEach((s) => {
      if (typeof s.lat !== 'number' || typeof s.lng !== 'number') return;
      const congestion = sessionCongestion[s.id];
      const category = congestion?.category || 'Low';
      const color = getCongestionColor(category).replace('bg-', '');
      const colorMap: Record<string, string> = {
        'emerald-500': '#10b981',
        'yellow-500': '#eab308',
        'orange-500': '#f97316',
        'red-500': '#ef4444',
      };
      const markerColor = colorMap[color] || '#10b981';
      const icon = L.divIcon({
        className: '',
        html: `
          <div style="display:flex;flex-direction:column;align-items:center;gap:2px;">
            <div style="
              width:14px;height:14px;border-radius:9999px;background:${markerColor};
              border:2px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,0.3);
            "></div>
            <div style="
              background:rgba(255,255,255,0.96);color:#111827;padding:2px 6px;border-radius:6px;
              font-size:9px;font-weight:700;white-space:nowrap;border:1px solid #e5e7eb;
              box-shadow:0 1px 4px rgba(0,0,0,0.12);max-width:160px;overflow:hidden;text-overflow:ellipsis;
            ">${(s.location_name || s.source_name).replace(/</g, '&lt;')}</div>
          </div>`,
        iconSize: [18, 34],
        iconAnchor: [9, 9],
      });
      const marker = L.marker([s.lat, s.lng], { icon, zIndexOffset: 200 });
      const scoreText = congestion ? `${Math.round(congestion.score)} (${category})` : 'No congestion data';
      marker.bindPopup(`
        <div style="font-size:12px;line-height:1.35;min-width:180px;">
          <div style="font-weight:700;margin-bottom:4px;">${(s.location_name || s.source_name).replace(/</g, '&lt;')}</div>
          <div><strong>Source:</strong> ${(s.source_name || 'Unknown').replace(/</g, '&lt;')}</div>
          <div><strong>Congestion:</strong> ${scoreText}</div>
          <div><strong>Unique vehicles:</strong> ${s.total_unique_vehicles ?? 0}</div>
        </div>
      `);
      marker.addTo(group);
    });
    group.addTo(map);
    sessionMarkersRef.current = group;
  }, [sessions, sessionCongestion, isEmergency]);

  // Emergency vehicle marker (rotates along the route geometry and follows the run)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    if (!ambulance) {
      if (ambulanceMarkerRef.current) {
        map.removeLayer(ambulanceMarkerRef.current);
        ambulanceMarkerRef.current = null;
        vehicleIconKeyRef.current = '';
      }
      return;
    }

    const color = isEmergency ? vehicleMeta.color : '#dc2626';
    const angleDeg = (ambulance.angle * 180) / Math.PI;
    const moving = phase === 'running';
    const chassisId = 'osm-emergency-vehicle-chassis';
    const labelHtml = isEmergency
      ? `<div style="margin-top:2px;background:${color};color:#ffffff;font-size:9px;font-weight:800;letter-spacing:0.02em;padding:1px 7px;border-radius:9999px;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.25);">${escapeHtml(
          vehicleMeta.unitName
        )}</div>`
      : '';

    const vehicleIcon = L.divIcon({
      className: '',
      html: `
        <div style="display:flex;flex-direction:column;align-items:center;width:112px;">
          <div style="position:relative;width:44px;height:44px;display:flex;align-items:center;justify-content:center;">
            <div class="${moving ? 'vehicle-pulse' : ''}" style="position:absolute;inset:0;border-radius:9999px;background:${color}33;"></div>
            <div id="${chassisId}" style="
              transform: rotate(${angleDeg}deg);
              width:28px;height:40px;border-radius:8px;background:#ffffff;border:2px solid ${color};
              box-shadow:0 10px 20px rgba(0,0,0,0.28);display:flex;align-items:center;justify-content:center;
              position:relative;transition:transform 75ms linear;
            ">
              <div style="position:absolute;top:-2px;left:3px;width:8px;height:4px;background:#2563eb;border-radius:2px;"></div>
              <div style="position:absolute;top:-2px;right:3px;width:8px;height:4px;background:#dc2626;border-radius:2px;"></div>
              <div style="width:10px;height:3px;background:${color};border-radius:2px;"></div>
              <div style="position:absolute;width:3px;height:10px;background:${color};border-radius:2px;"></div>
            </div>
          </div>
          ${labelHtml}
        </div>`,
      iconSize: [112, isEmergency ? 66 : 46],
      iconAnchor: [56, 22],
    });

    const iconKey = `${isEmergency ? vehicleType : 'ambulance'}-${moving ? 'moving' : 'still'}`;

    if (!ambulanceMarkerRef.current) {
      ambulanceMarkerRef.current = L.marker([ambulance.lat, ambulance.lng], {
        icon: vehicleIcon,
        zIndexOffset: 1000,
        keyboard: false,
      }).addTo(map);
      vehicleIconKeyRef.current = iconKey;
    } else {
      ambulanceMarkerRef.current.setLatLng([ambulance.lat, ambulance.lng]);
      if (vehicleIconKeyRef.current !== iconKey) {
        ambulanceMarkerRef.current.setIcon(vehicleIcon);
        vehicleIconKeyRef.current = iconKey;
      } else {
        const chassis = document.getElementById(chassisId);
        if (chassis) chassis.style.transform = `rotate(${angleDeg}deg)`;
      }
    }

    if (phase === 'running') {
      const bounds = map.getBounds();
      if (bounds && !bounds.pad(-0.12).contains([ambulance.lat, ambulance.lng])) {
        map.panTo([ambulance.lat, ambulance.lng], { animate: true, duration: 0.3 });
      }
    }
  }, [ambulance, phase, isEmergency, vehicleType, vehicleMeta.color, vehicleMeta.unitName]);

  useEffect(() => {
    return () => {
      if (ambulanceMarkerRef.current) {
        ambulanceMarkerRef.current.remove();
        ambulanceMarkerRef.current = null;
      }
    };
  }, []);

  const recenterMap = () => {
    const map = mapInstanceRef.current;
    if (!map) return;
    if (ambulance && (phase === 'running' || phase === 'paused')) {
      map.setView([ambulance.lat, ambulance.lng], 15);
    } else if (routePolylineRef.current) {
      map.fitBounds(routePolylineRef.current.getBounds(), { padding: [40, 40] });
    } else {
      map.setView(currentCity.center, currentCity.zoom);
    }
  };

  const mapHeight = isFullscreen
    ? 'calc(100vh - 150px)'
    : isEmergency
      ? 'clamp(340px, 52vh, 620px)'
      : 'min(56vw, 520px)';

  return (
    <Card
      id="live-map"
      className={cn('overflow-hidden transition-all', isFullscreen && 'fixed inset-3 z-50 shadow-2xl sm:inset-4')}
    >
      <div className="flex flex-col gap-3 border-b border-border fill-card px-4 py-3 shadow-soft">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary-surface text-primary">
                {isEmergency ? <Siren className="size-4" /> : <Layers className="size-4" />}
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-bold tracking-tight text-foreground">
                  {isEmergency ? 'Emergency Corridor Map' : 'Live Corridor Map'}
                </h3>
                <p className="text-xs text-fg-muted">
                  {isEmergency
                    ? 'Click the map to set the destination, or choose a start location. Signals and traffic are simulated.'
                    : 'Satellite and terrain view for route context and camera session markers.'}
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isEmergency ? (
              <>
                <Badge tone="outline">Simulated</Badge>
                {phase === 'running' && <Badge tone="success" dot>En Route</Badge>}
                {phase === 'paused' && <Badge tone="warning" dot>Paused</Badge>}
                {phase === 'stopped' && <Badge tone="muted" dot>Stopped</Badge>}
                {phase === 'arrived' && <Badge tone="success" dot>Arrived</Badge>}
                {corridor && <Badge tone="success" dot>Green Corridor</Badge>}
                {analyzing && <Badge tone="secondary" dot>Calculating Route</Badge>}
                {routingError && <Badge tone="danger" dot>Routing Failed</Badge>}
                {heavyTraffic && <Badge tone="warning" dot>Heavy Traffic (Sim)</Badge>}
              </>
            ) : (
              <>
                {phase === 'running' && <Badge tone="success" dot>Ambulance En Route</Badge>}
                {corridor && <Badge tone="success" dot>Corridor Active</Badge>}
                {analyzing && <Badge tone="secondary" dot>Calculating Route</Badge>}
                {blocked && <Badge tone="danger" dot>Incident Detour</Badge>}
                {heavyTraffic && <Badge tone="warning" dot>Congested</Badge>}
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-1 rounded-xl border border-border fill-surface p-1">
            {(Object.keys(TILE_LAYERS) as TileMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setTileMode(mode)}
                className={cn(
                  'rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors',
                  tileMode === mode
                    ? 'fill-primary text-primary-foreground shadow-soft'
                    : 'text-fg-muted hover:bg-muted hover:text-foreground'
                )}
                aria-pressed={tileMode === mode}
              >
                {TILE_LAYERS[mode].name}
              </button>
            ))}
          </div>

          {!isEmergency && (
            <>
              <label className="min-w-0">
                <span className="sr-only">City preset</span>
                <select
                  value={currentCity.id}
                  onChange={(e) => selectCity(e.target.value)}
                  className="max-w-full rounded-xl border border-input fill-surface px-3 py-2 text-xs font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  {CITY_OPTIONS.map((city) => (
                    <option key={city.id} value={city.id}>
                      {city.name}
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="button"
                onClick={swapDirection}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border fill-card px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
                title="Swap origin and destination"
              >
                <ArrowUpDown className="size-3.5 text-primary" />
                <span className="whitespace-nowrap">Swap Direction</span>
              </button>
            </>
          )}

          {isEmergency && (
            <button
              type="button"
              onClick={() => setShowAlternatives((v) => !v)}
              disabled={!routePlan || routePlan.candidates.length < 2}
              aria-pressed={showAlternatives}
              title="Show or hide alternative route candidates on the map"
              className={cn(
                'inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                showAlternatives && routePlan && routePlan.candidates.length > 1
                  ? 'border-primary fill-primary-surface text-primary'
                  : 'border-border fill-card text-foreground hover:bg-muted'
              )}
            >
              <RouteIcon className="size-3.5" />
              <span className="whitespace-nowrap">Alternatives {showAlternatives ? 'On' : 'Off'}</span>
            </button>
          )}

          <div className="ml-auto flex items-center gap-2">
            <span className="hidden text-[11px] text-fg-muted lg:inline">Leaflet map · no API key</span>
          </div>
        </div>
      </div>

      <div className="@container relative">
        <div style={{ height: mapHeight, minHeight: isFullscreen ? '320px' : isEmergency ? '340px' : '320px' }} className="w-full">
          <div
            ref={mapContainerRef}
            className="size-full overflow-hidden fill-card"
            aria-label={isEmergency ? 'Emergency corridor map' : 'Traffic map'}
            role="application"
          />
        </div>

        {isEmergency && (analyzing || routingError) && (
          <div
            role={routingError ? 'alert' : 'status'}
            className={cn(
              'absolute left-3 top-3 z-20 max-w-[min(24rem,calc(100%-4.5rem))] rounded-xl border px-3 py-2 text-xs font-semibold text-foreground shadow-soft',
              routingError ? 'border-danger/40 fill-danger-surface' : 'border-border fill-card'
            )}
          >
            <span className="flex items-start gap-2">
              {routingError ? (
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-danger" />
              ) : (
                <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin text-primary" />
              )}
              <span className="min-w-0 break-words">
                {routingError ? `Routing failed: ${routingError}` : 'Calculating route with OSRM…'}
              </span>
            </span>
          </div>
        )}

        <div className="absolute right-3 top-3 z-20 flex flex-col gap-2">
          <button
            type="button"
            onClick={recenterMap}
            className="grid size-9 place-items-center rounded-xl border border-border fill-card text-foreground shadow-soft transition-colors hover:bg-muted"
            title="Recenter map"
            aria-label="Recenter map"
          >
            <Crosshair className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => setIsFullscreen((v) => !v)}
            className="grid size-9 place-items-center rounded-xl border border-border fill-card text-foreground shadow-soft transition-colors hover:bg-muted"
            title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
          >
            {isFullscreen ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
          </button>
        </div>

        <div className="absolute bottom-3 left-3 right-3 z-20 flex flex-col gap-2 sm:right-auto sm:max-w-[calc(100%-4.5rem)]">
          {isEmergency ? (
            <div className="flex flex-col gap-1.5 rounded-xl border border-border fill-card px-3 py-2 shadow-soft">
              <div className="flex flex-wrap items-center gap-1.5 @min-[416px]:gap-2">
                <span className="hidden text-xs font-semibold text-fg-muted @min-[416px]:inline">Click map to set:</span>
                <button
                  type="button"
                  onClick={() => setPickMode('dest')}
                  disabled={isLocked}
                  aria-pressed={pickMode === 'dest'}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 @min-[416px]:px-2.5',
                    pickMode === 'dest'
                      ? 'fill-danger text-danger-foreground'
                      : 'text-foreground hover:bg-muted'
                  )}
                >
                  <MapPin className="size-3.5" />
                  Destination
                </button>
                <button
                  type="button"
                  onClick={() => setPickMode(pickMode === 'start' ? 'dest' : 'start')}
                  disabled={isLocked}
                  aria-pressed={pickMode === 'start'}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 @min-[416px]:px-2.5',
                    pickMode === 'start'
                      ? 'fill-secondary text-secondary-foreground'
                      : 'text-foreground hover:bg-muted'
                  )}
                >
                  <Navigation className="size-3.5" />
                  Start location
                </button>
              </div>
              <p className="text-[11px] font-medium text-fg-muted">
                {isLocked
                  ? 'Map selection is locked while the vehicle is en route or paused. Stop or reset the simulation to change locations.'
                  : pickMode === 'start'
                    ? 'Click anywhere on the map to drop the vehicle start location.'
                    : 'Click anywhere on the map to set the destination (default). Choose “Start location” to move the start point.'}
              </p>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border fill-card px-3 py-2 shadow-soft">
              <span className="text-xs font-semibold text-fg-muted">Set on map:</span>
              <button
                type="button"
                onClick={() => setPinMode(pinMode === 'start' ? 'none' : 'start')}
                className={cn(
                  'inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors',
                  pinMode === 'start'
                    ? 'fill-secondary text-secondary-foreground'
                    : 'text-foreground hover:bg-muted'
                )}
              >
                <MapPin className="size-3.5" />
                Origin
              </button>
              <button
                type="button"
                onClick={() => setPinMode(pinMode === 'dest' ? 'none' : 'dest')}
                className={cn(
                  'inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors',
                  pinMode === 'dest'
                    ? 'fill-danger text-danger-foreground'
                    : 'text-foreground hover:bg-muted'
                )}
              >
                <Activity className="size-3.5" />
                Hospital
              </button>
              {pinMode !== 'none' && (
                <span className="text-xs font-medium text-primary">
                  Tap the map to place the {pinMode === 'start' ? 'origin' : 'destination'}.
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-3 border-t border-border fill-card px-4 py-3 text-xs text-fg-muted">
        {isEmergency ? (
          <>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <span className="inline-flex min-w-0 items-center gap-1.5">
                <span className="size-2.5 shrink-0 rounded-full bg-secondary" />
                <span className="min-w-0 truncate">
                  Start: <strong className="text-foreground">{startPoint.name}</strong>
                </span>
              </span>
              <span className="inline-flex min-w-0 items-center gap-1.5">
                <span className="size-2.5 shrink-0 rounded-full bg-danger" />
                <span className="min-w-0 truncate">
                  Destination: <strong className="text-foreground">{destPoint.name}</strong>
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="h-1.5 w-5 shrink-0 rounded-full"
                  style={{ backgroundColor: selectedRouteColor }}
                />
                Selected route (OSRM)
              </span>
              {routePlan && routePlan.candidates.length > 1 && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block w-5 shrink-0 border-t-2 border-dashed border-secondary" />
                  Alternative candidates
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-flex shrink-0 flex-col gap-0.5 rounded bg-slate-900 px-1 py-0.5">
                  <span className="size-1.5 rounded-full bg-red-500" />
                  <span className="size-1.5 rounded-full bg-amber-400" />
                  <span className="size-1.5 rounded-full bg-green-500" />
                </span>
                Signals (simulated): red / yellow / green
              </span>
              {routePlan && (
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: vehicleMeta.color }}
                  />
                  {vehicleMeta.unitName} (simulated)
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <span className="inline-flex items-start gap-1.5">
                <Navigation className="mt-0.5 size-3.5 shrink-0 text-primary" />
                <span>
                  Routes use OSRM road geometry (OpenStreetMap). Signal phases, congestion and travel times are
                  simulated — not live traffic data.
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Info className="size-3.5 text-secondary" />
                <span>Map tiles: {TILE_LAYERS[tileMode].name} (no API key required)</span>
              </span>
            </div>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <span className="inline-flex min-w-0 items-center gap-1.5">
                <span className="size-2.5 shrink-0 rounded-full bg-primary" />
                <span className="truncate">
                  Origin: <strong className="text-foreground">{startPoint.name}</strong>
                </span>
              </span>
              <span className="inline-flex min-w-0 items-center gap-1.5">
                <span className="size-2.5 shrink-0 rounded-full bg-destructive" />
                <span className="truncate">
                  Destination: <strong className="text-foreground">{destPoint.name}</strong>
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-1.5 w-5 shrink-0 rounded-full bg-success" />
                Route corridor
              </span>
              {sessions.length > 0 && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-fg-muted">Sessions</span>
                  <span className="font-medium text-foreground">{sessions.length}</span>
                </span>
              )}
              {sessions.length > 0 && (
                <span className="inline-flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-fg-muted">
                    Congestion
                  </span>
                  {Object.entries(CONGESTION_CATEGORY_COLORS).map(([cat, color]) => (
                    <span key={cat} className="inline-flex items-center gap-1">
                      <span className={`size-2 rounded-full ${color}`} />
                      <span className="text-[10px] text-fg-muted">{cat}</span>
                    </span>
                  ))}
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <Info className="size-3.5 text-secondary" />
                <span>Map tiles: {TILE_LAYERS[tileMode].name} (no API key required)</span>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5">
                <Navigation className="size-3.5 text-primary" />
                <span>
                  Route follows OSRM road geometry when available; fallback geometry is used if routing is
                  unavailable.
                </span>
              </span>
              {sessionsLoading && (
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="size-3.5 animate-spin" />
                  Loading session markers...
                </span>
              )}
              {sessionsError && (
                <span className="inline-flex items-center gap-1.5 text-danger">
                  <AlertTriangle className="size-3.5" />
                  {sessionsError}
                </span>
              )}
            </div>
          </>
        )}
      </div>
    </Card>
  );
}
