import React, { useEffect, useRef, useState, Component, ErrorInfo, ReactNode } from 'react';
import { APIProvider, Map, useMap } from '@vis.gl/react-google-maps';
import { useSim } from '../context/SimulationContext';
import { AlertCircle, RefreshCw, Layers, Info, Shield } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
  fallback: (error: Error) => ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

class GoogleMapsErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.warn('Google Maps caught error:', error, errorInfo);
  }

  render() {
    if (this.state.hasError && this.state.error) {
      return this.props.fallback(this.state.error);
    }
    return this.props.children;
  }
}

interface GoogleMapsInnerProps {
  pinMode: 'none' | 'start' | 'dest';
  onPinPlaced: () => void;
  showTraffic: boolean;
  mapType: 'roadmap' | 'satellite' | 'hybrid' | 'terrain';
}

function GoogleMapsInner({
  pinMode,
  onPinPlaced,
  showTraffic,
  mapType,
}: GoogleMapsInnerProps) {
  const map = useMap();

  const {
    startPoint,
    destPoint,
    routeCoordinates,
    ambulance,
    phase,
    corridor,
    blocked,
    blockPos,
    signalsOnRoute,
    setPinLocation,
  } = useSim();

  const trafficLayerRef = useRef<google.maps.TrafficLayer | null>(null);
  const routePolylineRef = useRef<google.maps.Polyline | null>(null);
  const glowPolylineRef = useRef<google.maps.Polyline | null>(null);
  const staticMarkersRef = useRef<google.maps.Marker[]>([]);
  const ambulanceMarkerRef = useRef<google.maps.Marker | null>(null);

  // Configure Map Type
  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps) return;
    try {
      const resolved =
        mapType === 'satellite'
          ? google.maps.MapTypeId.SATELLITE
          : mapType === 'hybrid'
          ? google.maps.MapTypeId.HYBRID
          : mapType === 'terrain'
          ? google.maps.MapTypeId.TERRAIN
          : google.maps.MapTypeId.ROADMAP;
      map.setMapTypeId(resolved);
    } catch {
      // Ignore
    }
  }, [map, mapType]);

  // Traffic Layer Toggle
  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps) return;
    try {
      if (showTraffic) {
        if (!trafficLayerRef.current) {
          trafficLayerRef.current = new google.maps.TrafficLayer();
        }
        trafficLayerRef.current.setMap(map);
      } else {
        trafficLayerRef.current?.setMap(null);
      }
    } catch {
      // Ignore
    }
    return () => {
      try {
        trafficLayerRef.current?.setMap(null);
      } catch {
        // Ignore
      }
    };
  }, [map, showTraffic]);

  // Map Click for placing pins
  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps) return;

    const listener = map.addListener('click', (e: google.maps.MapMouseEvent) => {
      if (pinMode === 'none' || !e.latLng) return;
      const lat = Number(e.latLng.lat().toFixed(5));
      const lng = Number(e.latLng.lng().toFixed(5));
      setPinLocation(pinMode, lat, lng);
      onPinPlaced();
    });

    return () => {
      if (listener && typeof google !== 'undefined' && google.maps && google.maps.event) {
        google.maps.event.removeListener(listener);
      }
    };
  }, [map, pinMode, onPinPlaced, setPinLocation]);

  // Draw Emergency Corridor Polyline
  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps) return;

    if (!routeCoordinates || routeCoordinates.length === 0) {
      routePolylineRef.current?.setMap(null);
      glowPolylineRef.current?.setMap(null);
      return;
    }

    try {
      const path = routeCoordinates.map((c) => ({ lat: c[0], lng: c[1] }));

      routePolylineRef.current?.setMap(null);
      glowPolylineRef.current?.setMap(null);

      glowPolylineRef.current = new google.maps.Polyline({
        path,
        strokeColor: corridor ? '#10b981' : '#3b82f6',
        strokeOpacity: 0.35,
        strokeWeight: corridor ? 14 : 10,
        map,
      });

      routePolylineRef.current = new google.maps.Polyline({
        path,
        strokeColor: corridor ? '#059669' : '#2563eb',
        strokeOpacity: 0.95,
        strokeWeight: 5,
        map,
      });

      if (phase !== 'running') {
        const bounds = new google.maps.LatLngBounds();
        path.forEach((p) => bounds.extend(p));
        map.fitBounds(bounds, 50);
      }
    } catch {
      // Ignore
    }

    return () => {
      try {
        routePolylineRef.current?.setMap(null);
        glowPolylineRef.current?.setMap(null);
      } catch {
        // Ignore
      }
    };
  }, [map, routeCoordinates, corridor, phase]);

  // 1. Render Static Overlays (Origin, Hospital, Signals, Blockage)
  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps) return;

    try {
      staticMarkersRef.current.forEach((m) => m.setMap(null));
      staticMarkersRef.current = [];

      // Origin Marker
      const originMarker = new google.maps.Marker({
        position: { lat: startPoint.lat, lng: startPoint.lng },
        map,
        title: `Origin: ${startPoint.name}`,
        icon: {
          path: google.maps.SymbolPath.CIRCLE,
          scale: 10,
          fillColor: '#2563eb',
          fillOpacity: 1,
          strokeColor: '#ffffff',
          strokeWeight: 3,
        },
        label: {
          text: 'START',
          color: '#ffffff',
          fontSize: '9px',
          fontWeight: 'bold',
        },
      });
      staticMarkersRef.current.push(originMarker);

      // Hospital Destination Marker
      const destMarker = new google.maps.Marker({
        position: { lat: destPoint.lat, lng: destPoint.lng },
        map,
        title: `Hospital: ${destPoint.name}`,
        icon: {
          path: google.maps.SymbolPath.CIRCLE,
          scale: 12,
          fillColor: '#dc2626',
          fillOpacity: 1,
          strokeColor: '#ffffff',
          strokeWeight: 3,
        },
        label: {
          text: 'H',
          color: '#ffffff',
          fontSize: '11px',
          fontWeight: 'black',
        },
      });
      staticMarkersRef.current.push(destMarker);

      // Traffic Signals along Corridor
      signalsOnRoute.forEach((sig) => {
        const sigMarker = new google.maps.Marker({
          position: { lat: sig.lat, lng: sig.lng },
          map,
          title: `Signal ${sig.id}: ${sig.isGreen ? 'PREEMPTED GREEN' : 'Normal'}`,
          icon: {
            path: google.maps.SymbolPath.CIRCLE,
            scale: 6,
            fillColor: sig.isGreen ? '#10b981' : '#ef4444',
            fillOpacity: 1,
            strokeColor: '#1e293b',
            strokeWeight: 2,
          },
        });
        staticMarkersRef.current.push(sigMarker);
      });

      // Incident / Blockage Marker
      if (blocked && blockPos) {
        const blockMarker = new google.maps.Marker({
          position: { lat: blockPos.lat, lng: blockPos.lng },
          map,
          title: `Road Incident: ${blockPos.name}`,
          icon: {
            path: 'M -4,-4 L 4,4 M 4,-4 L -4,4',
            scale: 3,
            strokeColor: '#dc2626',
            strokeWeight: 4,
          },
        });
        staticMarkersRef.current.push(blockMarker);
      }
    } catch {
      // Ignore
    }

    return () => {
      try {
        staticMarkersRef.current.forEach((m) => m.setMap(null));
        staticMarkersRef.current = [];
      } catch {
        // Ignore
      }
    };
  }, [map, startPoint, destPoint, signalsOnRoute, blocked, blockPos]);

  // 2. High-performance Ambulance Marker & Smooth Viewport Tracking (Zero Satellite Buffering)
  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps) return;

    if (!ambulance || phase === 'idle') {
      if (ambulanceMarkerRef.current) {
        ambulanceMarkerRef.current.setMap(null);
        ambulanceMarkerRef.current = null;
      }
      return;
    }

    try {
      const headingDeg = (ambulance.angle * 180) / Math.PI;

      if (!ambulanceMarkerRef.current) {
        ambulanceMarkerRef.current = new google.maps.Marker({
          position: { lat: ambulance.lat, lng: ambulance.lng },
          map,
          zIndex: 1000,
          title: 'AMBULANCE-01 (Priority: CRITICAL)',
          icon: {
            path: google.maps.SymbolPath.FORWARD_CLOSED_ARROW,
            scale: 6,
            fillColor: '#dc2626',
            fillOpacity: 1,
            strokeColor: '#ffffff',
            strokeWeight: 2,
            rotation: headingDeg,
          },
        });
      } else {
        ambulanceMarkerRef.current.setPosition({ lat: ambulance.lat, lng: ambulance.lng });
        ambulanceMarkerRef.current.setIcon({
          path: google.maps.SymbolPath.FORWARD_CLOSED_ARROW,
          scale: 6,
          fillColor: '#dc2626',
          fillOpacity: 1,
          strokeColor: '#ffffff',
          strokeWeight: 2,
          rotation: headingDeg,
        });
      }

      // Smooth camera follow without thrashing satellite tiles on every tick
      if (phase === 'running') {
        const bounds = map.getBounds();
        if (bounds) {
          const ne = bounds.getNorthEast();
          const sw = bounds.getSouthWest();
          const latMargin = (ne.lat() - sw.lat()) * 0.12;
          const lngMargin = (ne.lng() - sw.lng()) * 0.12;
          const isComfortablyInside =
            ambulance.lat >= sw.lat() + latMargin &&
            ambulance.lat <= ne.lat() - latMargin &&
            ambulance.lng >= sw.lng() + lngMargin &&
            ambulance.lng <= ne.lng() - lngMargin;

          if (!isComfortablyInside) {
            map.panTo({ lat: ambulance.lat, lng: ambulance.lng });
          }
        }
      }
    } catch {
      // Ignore
    }
  }, [map, ambulance, phase]);

  // Clean up ambulance marker on unmount
  useEffect(() => {
    return () => {
      if (ambulanceMarkerRef.current) {
        ambulanceMarkerRef.current.setMap(null);
        ambulanceMarkerRef.current = null;
      }
    };
  }, []);

  return null;
}

interface GoogleMapsViewProps {
  pinMode: 'none' | 'start' | 'dest';
  onPinPlaced: () => void;
  showTraffic: boolean;
  mapType: 'roadmap' | 'satellite' | 'hybrid' | 'terrain';
  onFallbackToOsm?: () => void;
}

export function GoogleMapsView({
  pinMode,
  onPinPlaced,
  showTraffic,
  mapType,
  onFallbackToOsm,
}: GoogleMapsViewProps) {
  const { mapCenter, mapZoom } = useSim();
  const [authError, setAuthError] = useState(false);
  const [keyMissing, setKeyMissing] = useState(false);

  const apiKey =
    import.meta.env.VITE_USER_GOOGLE_MAPS_KEY ||
    import.meta.env.VITE_GOOGLE_MAPS_API_KEY;

  // Check if API key is configured
  useEffect(() => {
    if (!apiKey) {
      setKeyMissing(true);
    }
  }, [apiKey]);

  // Intercept Google Maps Authentication errors if project billing isn't linked
  useEffect(() => {
    if (!apiKey) return;
    const originalAuthFailure = (window as unknown as { gm_authFailure?: () => void }).gm_authFailure;
    (window as unknown as { gm_authFailure?: () => void }).gm_authFailure = () => {
      console.warn('Google Maps authentication failure detected on key.');
      setAuthError(true);
      if (originalAuthFailure) originalAuthFailure();
    };

    return () => {
      (window as unknown as { gm_authFailure?: () => void }).gm_authFailure = originalAuthFailure;
    };
  }, [apiKey]);

  if (keyMissing) {
    return (
      <div className="flex h-full flex-col items-center justify-center bg-slate-50 p-6 text-center">
        <Info className="size-10 text-blue-500 mb-3" />
        <h3 className="text-base font-bold text-foreground">Google Maps API Key Not Configured</h3>
        <p className="mt-1 max-w-md text-sm text-muted-foreground">
          Google Maps requires an API key with billing enabled. OpenStreetMap remains available as the default map provider.
        </p>
        <div className="mt-4 flex items-center justify-center gap-2">
          <button
            onClick={onFallbackToOsm}
            className="flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow transition hover:brightness-110"
          >
            <Layers className="size-4" />
            Use OpenStreetMap
          </button>
          <button
            onClick={() => window.open('https://developers.google.com/maps/documentation/javascript/get-api-key', '_blank')}
            className="flex items-center gap-2 rounded-xl border border-border bg-background px-4 py-2 text-sm font-medium hover:bg-muted transition-colors"
          >
            <Shield className="size-4" />
            Get API Key
          </button>
        </div>
      </div>
    );
  }

  if (authError) {
    return (
      <div className="flex h-full flex-col items-center justify-center bg-slate-50 p-6 text-center">
        <AlertCircle className="size-10 text-amber-400 mb-3" />
        <h3 className="text-base font-bold text-foreground">Google Maps Authorization Notice</h3>
        <p className="mt-1 max-w-md text-sm text-muted-foreground">
          The Google Maps key requires Billing enabled in Google Cloud Console. OpenStreetMap remains available as the default map provider.
        </p>
        <button
          onClick={onFallbackToOsm}
          className="mt-4 flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-extrabold text-primary-foreground shadow-lg transition hover:brightness-110 cursor-pointer"
        >
          <Layers className="size-4" />
          Switch to OpenStreetMap Engine
        </button>
      </div>
    );
  }

  if (!apiKey) {
    return null;
  }

  return (
    <GoogleMapsErrorBoundary
      fallback={(err) => (
        <div className="flex h-full flex-col items-center justify-center bg-slate-50 p-6 text-center">
          <AlertCircle className="size-8 text-amber-400 mb-2" />
          <p className="text-sm text-muted-foreground">{err.message}</p>
          <button
            onClick={onFallbackToOsm}
            className="mt-3 flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-sm font-bold text-primary-foreground cursor-pointer"
          >
            Switch to OpenStreetMap Engine
          </button>
        </div>
      )}
    >
      <APIProvider apiKey={apiKey} solutionChannel="GMP_aistudio">
        <Map
          mapTypeId={mapType === 'satellite' ? 'hybrid' : mapType}
          center={{ lat: mapCenter[0], lng: mapCenter[1] }}
          zoom={mapZoom}
          gestureHandling="greedy"
          disableDefaultUI={false}
          className="size-full"
        >
          <GoogleMapsInner
            pinMode={pinMode}
            onPinPlaced={onPinPlaced}
            showTraffic={showTraffic}
            mapType={mapType}
          />
        </Map>
      </APIProvider>
    </GoogleMapsErrorBoundary>
  );
}
