import React, {
  createContext,
  useContext,
  useState,
  useRef,
  useEffect,
  useCallback,
  useMemo,
} from 'react';
import { sounds } from '../audio/sounds';
import { cityPresets, LocationPoint, CityPreset } from '../data/realLocations';
import { EMERGENCY_VEHICLES, type EmergencyVehicleType } from '../data/emergencyVehicles';
import { planEmergencyRoute, RoutingError, type RouteStep } from '../services/routingService';
import {
  buildRoutePlan,
  buildSimulatedSignals,
  pointAtFraction,
  preemptSignals,
  reevaluateRoutePlan,
  restoreSignals,
  type RoutePlan,
  type SimulatedSignal,
  type SignalState,
} from '../services/emergencySimulation';

export type SimPhase =
  | 'idle'
  | 'emergency'
  | 'found'
  | 'running'
  | 'paused'
  | 'stopped'
  | 'arrived';
export type AlertLevel = 'critical' | 'warning' | 'info' | 'blockage' | 'success';
/** Emergency map click target. Destination is the default. */
export type PickMode = 'dest' | 'start';

export interface AlertItem {
  id: number;
  level: AlertLevel;
  text: string;
  time: string;
}

export interface BannerState {
  text: string;
  tone: 'success' | 'danger' | 'info';
}

export interface AmbulancePos {
  lat: number;
  lng: number;
  angle: number;
  speedKmh: number;
}

/** Legacy signal shape kept for existing consumers; runtime uses SimulatedSignal. */
export interface RealSignalNode {
  id: string;
  name: string;
  lat: number;
  lng: number;
  isGreen: boolean;
  state?: SignalState;
  normalState?: SignalState;
  simulated?: boolean;
  preempted?: boolean;
  distanceAlongRouteKm?: number;
}

export function formatCurrentTime(): string {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

// Compute bearing angle between two lat/lng points in radians
export function calculateBearing(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const y = Math.sin(((lon2 - lon1) * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180);
  const x =
    Math.cos((lat1 * Math.PI) / 180) * Math.sin((lat2 * Math.PI) / 180) -
    Math.sin((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.cos(((lon2 - lon1) * Math.PI) / 180);
  return Math.atan2(y, x);
}

// Legacy vertex-index interpolation helper (kept for compatibility).
export function getPositionAlongRealPolyline(
  coords: [number, number][],
  fraction: number
): AmbulancePos {
  if (coords.length === 0) return { lat: 0, lng: 0, angle: 0, speedKmh: 0 };
  if (coords.length === 1) return { lat: coords[0][0], lng: coords[0][1], angle: 0, speedKmh: 0 };

  const totalSegments = coords.length - 1;
  const targetIndex = Math.min(totalSegments - 1, Math.max(0, fraction * totalSegments));
  const baseIndex = Math.floor(targetIndex);
  const segFrac = targetIndex - baseIndex;

  const p1 = coords[baseIndex];
  const p2 = coords[Math.min(coords.length - 1, baseIndex + 1)];

  const lat = p1[0] + (p2[0] - p1[0]) * segFrac;
  const lng = p1[1] + (p2[1] - p1[1]) * segFrac;
  const angle = calculateBearing(p1[0], p1[1], p2[0], p2[1]);

  return { lat, lng, angle, speedKmh: 54 };
}

function isTrackingPhase(phase: SimPhase): boolean {
  return phase === 'running' || phase === 'paused';
}

function plansMatch(plan: RoutePlan, origin: LocationPoint, destination: LocationPoint): boolean {
  const eps = 1e-6;
  return (
    Math.abs(plan.origin.lat - origin.lat) < eps &&
    Math.abs(plan.origin.lng - origin.lng) < eps &&
    Math.abs(plan.destination.lat - destination.lat) < eps &&
    Math.abs(plan.destination.lng - destination.lng) < eps
  );
}

interface SimulationContextValue {
  currentCity: CityPreset;
  startPoint: LocationPoint;
  destPoint: LocationPoint;
  routeCoordinates: [number, number][] | null;
  routeSteps: RouteStep[];
  phase: SimPhase;
  analyzing: boolean;
  corridor: boolean;
  blocked: boolean;
  blockPos: { lat: number; lng: number; name: string } | null;
  rerouted: boolean;
  heavyTraffic: boolean;
  alerts: AlertItem[];
  banner: BannerState | null;
  ambulance: AmbulancePos | null;
  etaMin: number;
  distanceKm: number;
  speedKmh: number;
  setSpeedKmh: (speed: number | null) => void;
  remainingDistanceKm: number;
  activeEtaSeconds: number;
  arrivalClockTime: string;
  simPace: number;
  setSimPace: (pace: number) => void;
  signalsOnRoute: SimulatedSignal[];
  progressPercent: number;
  soundEnabled: boolean;
  mapCenter: [number, number];
  mapZoom: number;
  setSoundEnabled: (val: boolean) => void;
  selectCity: (cityId: string) => void;
  setStartPoint: (point: LocationPoint) => void;
  setDestPoint: (point: LocationPoint) => void;
  setPinLocation: (mode: 'start' | 'dest', lat: number, lng: number, name?: string) => void;
  swapDirection: () => void;
  setDirection: (origin: LocationPoint, destination: LocationPoint) => Promise<void>;
  startEmergency: () => Promise<void>;
  findRoute: () => Promise<void>;
  startRoute: () => Promise<void>;
  activateCorridor: () => void;
  simulateTraffic: () => void;
  createBlockage: () => void;
  optimizeRoute: () => void;
  reset: () => void;
  // ── Emergency Corridor workspace additions ──
  vehicleType: EmergencyVehicleType;
  setVehicleType: (type: EmergencyVehicleType) => void;
  pickMode: PickMode;
  setPickMode: (mode: PickMode) => void;
  routePlan: RoutePlan | null;
  selectedCandidateId: string | null;
  selectCandidate: (candidateId: string) => void;
  routingError: string | null;
  pauseSimulation: () => void;
  resumeSimulation: () => void;
  stopSimulation: () => void;
}

const SimulationContext = createContext<SimulationContextValue | null>(null);

export function SimulationProvider({ children }: { children: React.ReactNode }) {
  const initialCity = cityPresets.hyderabad;
  const initialStart = initialCity.origins[0];
  const initialDest = initialCity.hospitals[0];

  const [currentCity, setCurrentCity] = useState<CityPreset>(initialCity);
  const [startPoint, setStartPointState] = useState<LocationPoint>(initialStart);
  const [destPoint, setDestPointState] = useState<LocationPoint>(initialDest);

  const [phase, setPhase] = useState<SimPhase>('idle');
  const [analyzing, setAnalyzing] = useState(false);
  const [routeCoordinates, setRouteCoordinates] = useState<[number, number][] | null>(null);
  const [routeSteps, setRouteSteps] = useState<RouteStep[]>([]);
  const [routePlan, setRoutePlan] = useState<RoutePlan | null>(null);
  const [selectedCandidateId, setSelectedCandidateId] = useState<string | null>(null);
  const [routingError, setRoutingError] = useState<string | null>(null);
  const [progressPercent, setProgressPercent] = useState(0);

  const [corridor, setCorridor] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [blockPos, setBlockPos] = useState<{ lat: number; lng: number; name: string } | null>(null);
  const [rerouted, setRerouted] = useState(false);
  const [heavyTraffic, setHeavyTraffic] = useState(false);
  const [soundEnabled, setSoundEnabledState] = useState(true);

  const [distanceKm, setDistanceKm] = useState(0);
  const [customSpeed, setCustomSpeed] = useState<number | null>(null);
  const [simPace, setSimPace] = useState<number>(1);

  // Realistic simulated urban emergency speeds:
  // Green Corridor Wave: 48 km/h | Normal Traffic: 34 km/h | Heavy Congestion: 22 km/h | Congested with Corridor: 32 km/h
  const baseSpeed = heavyTraffic ? (corridor ? 32 : 22) : corridor ? 48 : 34;
  const speedKmh = customSpeed ?? baseSpeed;

  const remainingDistanceKm = useMemo(() => {
    if (phase === 'arrived') return 0;
    const rem = distanceKm * (1 - progressPercent);
    return Math.max(0, Math.round(rem * 10) / 10);
  }, [distanceKm, progressPercent, phase]);

  const activeEtaSeconds = useMemo(() => {
    if (phase === 'arrived') return 0;
    if (speedKmh <= 0 || remainingDistanceKm <= 0) return 0;
    // Calibrated urban emergency transit formula:
    // Cruising travel time at speed + junction/intersection deceleration & clearance buffer (~12s per remaining km)
    const baseSec = (remainingDistanceKm / speedKmh) * 3600;
    const junctionBufferSec = Math.round(remainingDistanceKm * 12);
    return Math.max(15, Math.round(baseSec + junctionBufferSec));
  }, [remainingDistanceKm, speedKmh, phase]);

  const etaMin = useMemo(() => {
    if (phase === 'arrived') return 0;
    return Math.max(1, Math.round(activeEtaSeconds / 60));
  }, [activeEtaSeconds, phase]);

  const arrivalClockTime = useMemo(() => {
    if (phase === 'arrived') return 'ARRIVED';
    return new Date(Date.now() + activeEtaSeconds * 1000).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }, [activeEtaSeconds, phase]);

  const [signalsOnRoute, setSignalsOnRoute] = useState<SimulatedSignal[]>([]);
  const [vehicleType, setVehicleTypeState] = useState<EmergencyVehicleType>('ambulance');
  const [pickMode, setPickModeState] = useState<PickMode>('dest');

  const [alerts, setAlerts] = useState<AlertItem[]>([
    {
      id: 0,
      level: 'info',
      text: 'Traffic network online. Select a start and destination to plan a route.',
      time: '—',
    },
  ]);
  const [banner, setBanner] = useState<BannerState | null>(null);

  const alertIdCounter = useRef(1);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const requestIdRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const planInFlightRef = useRef<Promise<boolean> | null>(null);
  const routePlanRef = useRef<RoutePlan | null>(null);

  // Latest-value mirrors for async callbacks / timers.
  const phaseRef = useRef<SimPhase>(phase);
  const progressRef = useRef(progressPercent);
  const corridorRef = useRef(corridor);
  const heavyTrafficRef = useRef(heavyTraffic);
  const startRef = useRef(startPoint);
  const destRef = useRef(destPoint);
  const vehicleTypeRef = useRef(vehicleType);
  const routingErrorRef = useRef<string | null>(routingError);
  const simPaceRef = useRef(simPace);

  phaseRef.current = phase;
  corridorRef.current = corridor;
  heavyTrafficRef.current = heavyTraffic;
  startRef.current = startPoint;
  destRef.current = destPoint;
  vehicleTypeRef.current = vehicleType;
  routingErrorRef.current = routingError;
  simPaceRef.current = simPace;
  // progressRef is updated together with every setProgressPercent call so the
  // animation loop never reads a stale value between renders.

  const setSoundEnabled = (val: boolean) => {
    sounds.enabled = val;
    setSoundEnabledState(val);
  };

  const addTimer = (fn: () => void, delayMs: number) => {
    const tid = setTimeout(fn, delayMs);
    timersRef.current.push(tid);
    return tid;
  };

  const pushAlert = useCallback((level: AlertLevel, text: string) => {
    const id = alertIdCounter.current++;
    setAlerts((prev) => [{ id, level, text, time: formatCurrentTime() }, ...prev].slice(0, 8));
  }, []);

  const triggerBanner = useCallback((text: string, tone: 'success' | 'danger' | 'info') => {
    setBanner({ text, tone });
  }, []);

  /**
   * Remove the planned route (used when OSRM planning fails). The simulation
   * never falls back to a geometric path and never starts without a plan.
   */
  const clearRouteState = useCallback(() => {
    routePlanRef.current = null;
    setRoutePlan(null);
    setSelectedCandidateId(null);
    setRouteCoordinates(null);
    setRouteSteps([]);
    setSignalsOnRoute([]);
    setDistanceKm(0);
    progressRef.current = 0;
    setProgressPercent(0);
    corridorRef.current = false;
    setCorridor(false);
    phaseRef.current = 'idle';
    setPhase('idle');
  }, []);

  /**
   * Apply a scored plan to the map state. Signals are placed on the selected
   * OSRM geometry (simulated) and preempted to green only when a corridor is
   * currently active.
   */
  const applyPlan = useCallback((plan: RoutePlan, preserveProgress: boolean) => {
    routePlanRef.current = plan;
    setRoutePlan(plan);
    setSelectedCandidateId(plan.selectedCandidateId);
    const selected = plan.selected;
    setRouteCoordinates(selected.coordinates);
    setRouteSteps(selected.steps);
    setDistanceKm(selected.distanceKm);
    if (!preserveProgress) {
      progressRef.current = 0;
      setProgressPercent(0);
    }
    const baseSignals = buildSimulatedSignals(selected.coordinates, selected.distanceKm);
    setSignalsOnRoute(corridorRef.current ? preemptSignals(baseSignals) : baseSignals);
    routingErrorRef.current = null;
    setRoutingError(null);
  }, []);

  /** Reset run state (phase/progress/corridor/blockage) but keep the plan. */
  const resetRunFlags = useCallback(() => {
    phaseRef.current = 'idle';
    setPhase('idle');
    corridorRef.current = false;
    setCorridor(false);
    setBlocked(false);
    setBlockPos(null);
    setRerouted(false);
    progressRef.current = 0;
    setProgressPercent(0);
    setSignalsOnRoute((prev) => restoreSignals(prev));
  }, []);

  /**
   * Plan a route with OSRM only. Superseded requests are aborted and ignored
   * via the request id guard. On failure the route is cleared and a visible
   * `routingError` is set.
   */
  const planRouteInternal = useCallback(
    async (origin: LocationPoint, destination: LocationPoint, heavy: boolean): Promise<boolean> => {
      const reqId = ++requestIdRef.current;
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setAnalyzing(true);
      routingErrorRef.current = null;
      setRoutingError(null);

      const run = (async (): Promise<boolean> => {
        try {
          const { candidates } = await planEmergencyRoute(origin, destination, {
            signal: controller.signal,
          });
          if (reqId !== requestIdRef.current) return false;

          const plan = buildRoutePlan(candidates, heavy, {
            origin: { lat: origin.lat, lng: origin.lng, name: origin.name },
            destination: { lat: destination.lat, lng: destination.lng, name: destination.name },
          });
          if (!plan) {
            throw new RoutingError(
              'Routing service did not return a usable road route.',
              'no_route'
            );
          }
          applyPlan(plan, false);
          return true;
        } catch (err) {
          if (reqId !== requestIdRef.current) return false;
          if (err instanceof RoutingError && err.code === 'aborted') return false;

          const message =
            err instanceof RoutingError
              ? err.message
              : 'Unable to plan a route right now. Check your internet connection and try again.';

          clearRouteState();
          routingErrorRef.current = message;
          setRoutingError(message);
          pushAlert('critical', `Routing failed: ${message}`);
          triggerBanner(`Routing failed — ${message}`, 'danger');
          return false;
        } finally {
          if (reqId === requestIdRef.current) {
            planInFlightRef.current = null;
            if (abortRef.current === controller) abortRef.current = null;
            setAnalyzing(false);
          }
        }
      })();

      planInFlightRef.current = run;
      return run;
    },
    [applyPlan, clearRouteState, pushAlert, triggerBanner]
  );

  // Initial route plan on mount (OSRM only; no fallback route is ever drawn).
  useEffect(() => {
    let cancelled = false;
    void planRouteInternal(initialStart, initialDest, false).then((ok) => {
      if (cancelled || !ok) return;
      const plan = routePlanRef.current;
      if (plan) {
        pushAlert(
          'info',
          `Route planned: ${plan.selected.distanceKm.toFixed(1)} km to ${initialDest.name} via OSRM. Corridor ETA ~${plan.selected.emergencyMinutes.toFixed(1)} min (simulated).`
        );
      }
    });

    return () => {
      cancelled = true;
      requestIdRef.current += 1;
      abortRef.current?.abort();
      timersRef.current.forEach((tid) => clearTimeout(tid));
      timersRef.current = [];
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Set direction: reset transient run state, then plan via OSRM.
  const setDirection = useCallback(
    async (origin: LocationPoint, destination: LocationPoint) => {
      if (isTrackingPhase(phaseRef.current)) return;
      resetRunFlags();
      triggerBanner(`Planning route: ${origin.name} → ${destination.name}`, 'info');
      const ok = await planRouteInternal(origin, destination, heavyTrafficRef.current);
      if (ok) {
        const plan = routePlanRef.current;
        if (plan) {
          sounds.playGreenCorridor();
          pushAlert(
            'info',
            `Route planned: ${plan.selected.distanceKm.toFixed(1)} km to ${destination.name} via OSRM. Corridor ETA ~${plan.selected.emergencyMinutes.toFixed(1)} min, normal ~${plan.selected.normalMinutes.toFixed(1)} min (simulated).`
          );
          triggerBanner(
            `Route planned — ${plan.selected.distanceKm.toFixed(1)} km, ${plan.selected.emergencyMinutes.toFixed(1)} min corridor ETA (simulated)`,
            'success'
          );
        }
      }
    },
    [planRouteInternal, pushAlert, resetRunFlags, triggerBanner]
  );

  const selectCity = useCallback(
    (cityId: string) => {
      if (isTrackingPhase(phaseRef.current)) return;
      sounds.playClick();
      const city = cityPresets[cityId] || cityPresets.hyderabad;
      setCurrentCity(city);
      const origin = city.origins[0];
      const hospital = city.hospitals[0];
      startRef.current = origin;
      destRef.current = hospital;
      setStartPointState(origin);
      setDestPointState(hospital);
      pushAlert('info', `Area shifted to ${city.name}. Setting direction to ${hospital.name}.`);
      void setDirection(origin, hospital);
    },
    [pushAlert, setDirection]
  );

  const swapDirection = useCallback(() => {
    if (isTrackingPhase(phaseRef.current)) return;
    sounds.playClick();
    const prevStart = startRef.current;
    const prevDest = destRef.current;
    startRef.current = prevDest;
    destRef.current = prevStart;
    setStartPointState(prevDest);
    setDestPointState(prevStart);
    pushAlert('info', `Direction swapped: ${prevDest.name} → ${prevStart.name}.`);
    void setDirection(prevDest, prevStart);
  }, [pushAlert, setDirection]);

  const setStartPoint = useCallback(
    (point: LocationPoint) => {
      if (isTrackingPhase(phaseRef.current)) return;
      startRef.current = point;
      setStartPointState(point);
      void setDirection(point, destRef.current);
    },
    [setDirection]
  );

  const setDestPoint = useCallback(
    (point: LocationPoint) => {
      if (isTrackingPhase(phaseRef.current)) return;
      destRef.current = point;
      setDestPointState(point);
      void setDirection(startRef.current, point);
    },
    [setDirection]
  );

  const setPinLocation = useCallback(
    (mode: 'start' | 'dest', lat: number, lng: number, name?: string) => {
      if (isTrackingPhase(phaseRef.current)) return;
      sounds.playClick();
      const label = mode === 'start' ? 'Dropped start' : 'Dropped destination';
      const newPoint: LocationPoint = {
        id: `custom-${mode}-${Date.now()}`,
        name: name || `${label} (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
        lat,
        lng,
        type: mode === 'start' ? 'origin' : 'hospital',
      };
      // Map selection for the start point is single-shot; destination stays the default.
      setPickModeState('dest');
      if (mode === 'start') {
        startRef.current = newPoint;
        setStartPointState(newPoint);
        void setDirection(newPoint, destRef.current);
      } else {
        destRef.current = newPoint;
        setDestPointState(newPoint);
        void setDirection(startRef.current, newPoint);
      }
    },
    [setDirection]
  );

  const setPickMode = useCallback((mode: PickMode) => {
    if (isTrackingPhase(phaseRef.current)) return;
    setPickModeState(mode);
  }, []);

  const setVehicleType = useCallback(
    (type: EmergencyVehicleType) => {
      if (isTrackingPhase(phaseRef.current)) return;
      if (!EMERGENCY_VEHICLES[type]) return;
      sounds.playClick();
      if (
        progressRef.current > 0 ||
        phaseRef.current === 'stopped' ||
        phaseRef.current === 'arrived'
      ) {
        // Switching vehicle type drops any leftover run progress so the new
        // unit starts cleanly from the origin.
        resetRunFlags();
      }
      vehicleTypeRef.current = type;
      setVehicleTypeState(type);
    },
    [resetRunFlags]
  );

  const selectCandidate = useCallback(
    (candidateId: string) => {
      if (isTrackingPhase(phaseRef.current)) return;
      const plan = routePlanRef.current;
      if (!plan || !plan.candidates.some((c) => c.id === candidateId)) return;
      sounds.playClick();
      resetRunFlags();
      const nextPlan = reevaluateRoutePlan(plan, heavyTrafficRef.current, candidateId);
      applyPlan(nextPlan, false);
      triggerBanner(
        `Selected ${nextPlan.selected.label}: ${nextPlan.selected.distanceKm.toFixed(1)} km, ${nextPlan.selected.emergencyMinutes.toFixed(1)} min corridor ETA (simulated)`,
        'info'
      );
    },
    [applyPlan, resetRunFlags, triggerBanner]
  );

  // Start Emergency — awaits any in-flight plan and never starts without a valid OSRM route.
  const startEmergency = useCallback(async (): Promise<void> => {
    if (isTrackingPhase(phaseRef.current)) return;

    if (planInFlightRef.current) {
      await planInFlightRef.current;
    }
    // A double click (or a run started while awaiting the plan) must not dispatch twice.
    if (isTrackingPhase(phaseRef.current)) return;

    let plan = routePlanRef.current;
    const start = startRef.current;
    const dest = destRef.current;

    if (!plan || !plansMatch(plan, start, dest)) {
      if (routingErrorRef.current) {
        triggerBanner('Cannot start: route planning failed. Fix the routing error and retry.', 'danger');
        return;
      }
      const ok = await planRouteInternal(start, dest, heavyTrafficRef.current);
      if (!ok) {
        triggerBanner('Cannot start: no road route is available for the selected points.', 'danger');
        return;
      }
      plan = routePlanRef.current;
      if (!plan || !plansMatch(plan, start, dest)) return;
    }

    const vehicle = EMERGENCY_VEHICLES[vehicleTypeRef.current];
    const prevPhase = phaseRef.current;

    if (prevPhase === 'stopped') {
      // Resume the in-progress run from the stop point.
      sounds.playRadioChirp();
      sounds.playSirenPulse();
      phaseRef.current = 'running';
      setPhase('running');
      corridorRef.current = true;
      setCorridor(true);
      setSignalsOnRoute((prev) => preemptSignals(prev));
      pushAlert('critical', `${vehicle.unitName} resumed toward ${dest.name}. Simulated green corridor re-engaged.`);
      triggerBanner(`${vehicle.label} resumed — simulated green corridor re-engaged`, 'success');
      return;
    }

    if (prevPhase === 'arrived') {
      // Restart the completed run from the beginning.
      progressRef.current = 0;
      setProgressPercent(0);
    }

    sounds.playRadioChirp();
    sounds.playSirenPulse();
    phaseRef.current = 'running';
    setPhase('running');
    corridorRef.current = true;
    setCorridor(true);
    setBlocked(false);
    setBlockPos(null);
    setRerouted(false);
    setSignalsOnRoute((prev) => preemptSignals(prev));
    pushAlert(
      'critical',
      `${vehicle.unitName} dispatched: ${start.name} → ${dest.name}. ${plan.selected.distanceKm.toFixed(1)} km, ~${plan.selected.emergencyMinutes.toFixed(1)} min corridor ETA (simulated).`
    );
    triggerBanner(`${vehicle.label} en route — simulated green corridor active`, 'success');
  }, [planRouteInternal, pushAlert, triggerBanner]);

  const findRoute = useCallback(async () => {
    await setDirection(startRef.current, destRef.current);
  }, [setDirection]);

  // Legacy alias used by older components.
  const startRoute = useCallback(async () => {
    await startEmergency();
  }, [startEmergency]);

  const pauseSimulation = useCallback(() => {
    if (phaseRef.current !== 'running') return;
    const vehicle = EMERGENCY_VEHICLES[vehicleTypeRef.current];
    sounds.playClick();
    phaseRef.current = 'paused';
    setPhase('paused');
    const pct = Math.round(progressRef.current * 100);
    pushAlert('info', `${vehicle.unitName} paused at ${pct}% of the route.`);
    triggerBanner(`${vehicle.label} paused — simulated progress held at ${pct}%`, 'info');
  }, [pushAlert, triggerBanner]);

  const resumeSimulation = useCallback(() => {
    if (phaseRef.current !== 'paused') return;
    const vehicle = EMERGENCY_VEHICLES[vehicleTypeRef.current];
    sounds.playClick();
    phaseRef.current = 'running';
    setPhase('running');
    pushAlert('info', `${vehicle.unitName} resumed toward ${destRef.current.name}.`);
    triggerBanner(`${vehicle.label} resumed — simulated corridor active`, 'success');
  }, [pushAlert, triggerBanner]);

  const stopSimulation = useCallback(() => {
    if (!isTrackingPhase(phaseRef.current)) return;
    const vehicle = EMERGENCY_VEHICLES[vehicleTypeRef.current];
    sounds.playClick();
    phaseRef.current = 'stopped';
    setPhase('stopped');
    corridorRef.current = false;
    setCorridor(false);
    setSignalsOnRoute((prev) => restoreSignals(prev));
    const pct = Math.round(progressRef.current * 100);
    pushAlert('warning', `${vehicle.unitName} stopped at ${pct}% of the route. Green corridor deactivated.`);
    triggerBanner(
      `${vehicle.label} stopped at ${pct}% — simulated signals restored. Start Emergency resumes from here.`,
      'info'
    );
  }, [pushAlert, triggerBanner]);

  const activateCorridor = useCallback(() => {
    if (!routePlanRef.current) {
      triggerBanner('Plan a valid route before activating the green corridor.', 'info');
      return;
    }
    sounds.playGreenCorridor();
    corridorRef.current = true;
    setCorridor(true);
    setSignalsOnRoute((prev) => preemptSignals(prev));
    pushAlert('success', 'Green corridor active. Simulated signals along the route preempted to GREEN.');
    triggerBanner('Green corridor active — simulated route signals switched to GREEN', 'success');
  }, [pushAlert, triggerBanner]);

  const simulateTraffic = useCallback(() => {
    if (isTrackingPhase(phaseRef.current)) return;
    sounds.playAlert();
    const next = !heavyTrafficRef.current;
    heavyTrafficRef.current = next;
    setHeavyTraffic(next);
    pushAlert(
      'warning',
      next
        ? 'High traffic congestion reported on arterial roads (simulated).'
        : 'Traffic density easing on main avenues (simulated).'
    );
    const plan = routePlanRef.current;
    if (plan) {
      // Re-score candidates without new network requests. Keep the current
      // selection when a run is in progress / stopped mid-route so the vehicle
      // geometry does not jump; otherwise pick the new best candidate.
      const keepSelection = progressRef.current > 0;
      const nextPlan = reevaluateRoutePlan(
        plan,
        next,
        keepSelection ? plan.selectedCandidateId : undefined
      );
      applyPlan(nextPlan, true);
    }
  }, [applyPlan, pushAlert]);

  // Legacy simulated blockage scenario (kept for older components): resets the
  // run, marks a blockage, then recomputes a route with OSRM.
  const createBlockage = useCallback(() => {
    if (isTrackingPhase(phaseRef.current)) {
      triggerBanner('Stop or reset the simulation before reporting a new blockage.', 'info');
      return;
    }
    const plan = routePlanRef.current;
    if (blocked || !plan) return;
    sounds.playAlert();
    const coords = plan.selected.coordinates;
    const aheadIndex = Math.min(
      coords.length - 1,
      Math.max(0, Math.floor((progressRef.current + 0.28) * (coords.length - 1)))
    );
    const target = coords[aheadIndex];
    resetRunFlags();
    setBlocked(true);
    setBlockPos({ lat: target[0], lng: target[1], name: 'Reported road blockage (simulated)' });
    setRerouted(false);
    pushAlert('blockage', 'Simulated road blockage reported on the active path. Recalculating a detour…');
    triggerBanner('Simulated road blockage on the active path — recalculating route…', 'danger');

    addTimer(() => {
      void (async () => {
        const ok = await planRouteInternal(startRef.current, destRef.current, heavyTrafficRef.current);
        if (!ok) return;
        setRerouted(true);
        pushAlert('success', 'Route recalculated via OSRM for the simulated blockage scenario.');
        triggerBanner('Route recalculated for the simulated blockage scenario', 'success');
      })();
    }, 1200);
  }, [blocked, planRouteInternal, pushAlert, resetRunFlags, triggerBanner]);

  const optimizeRoute = useCallback(() => {
    if (isTrackingPhase(phaseRef.current)) return;
    sounds.playClick();
    pushAlert('info', 'Re-optimizing route candidates for the current simulated conditions.');
    void setDirection(startRef.current, destRef.current);
  }, [pushAlert, setDirection]);

  const reset = useCallback(() => {
    sounds.playClick();
    timersRef.current.forEach((tid) => clearTimeout(tid));
    timersRef.current = [];
    requestIdRef.current += 1;
    abortRef.current?.abort();

    const origin = startRef.current;
    const destination = destRef.current;

    phaseRef.current = 'idle';
    setPhase('idle');
    setAnalyzing(false);
    progressRef.current = 0;
    setProgressPercent(0);
    corridorRef.current = false;
    setCorridor(false);
    setSignalsOnRoute((prev) => restoreSignals(prev));
    setBlocked(false);
    setBlockPos(null);
    setRerouted(false);
    heavyTrafficRef.current = false;
    setHeavyTraffic(false);
    setBanner(null);
    setPickModeState('dest');
    setAlerts([
      {
        id: alertIdCounter.current++,
        level: 'info',
        text: `Simulation reset. Route re-planned from ${origin.name} to ${destination.name}.`,
        time: formatCurrentTime(),
      },
    ]);
    void planRouteInternal(origin, destination, false);
  }, [planRouteInternal]);

  // Animation movement tick loop — distance-based along the OSRM road geometry.
  useEffect(() => {
    if (phase !== 'running' || !routeCoordinates || routeCoordinates.length < 2) return;

    const interval = setInterval(() => {
      const step = 0.0018 * simPaceRef.current;
      const next = progressRef.current + step;
      if (next >= 1) {
        clearInterval(interval);
        progressRef.current = 1;
        setProgressPercent(1);
        phaseRef.current = 'arrived';
        setPhase('arrived');
        corridorRef.current = false;
        setCorridor(false);
        setSignalsOnRoute((prev) => restoreSignals(prev));
        sounds.playGreenCorridor();
        const vehicle = EMERGENCY_VEHICLES[vehicleTypeRef.current];
        const destinationName = destRef.current.name;
        pushAlert('success', `${vehicle.unitName} arrived at ${destinationName}. Simulated trip complete.`);
        triggerBanner(`${vehicle.label} arrived at ${destinationName}`, 'success');
        return;
      }
      progressRef.current = next;
      setProgressPercent(next);
    }, 100);

    return () => clearInterval(interval);
  }, [phase, routeCoordinates, pushAlert, triggerBanner]);

  const ambulance = useMemo<AmbulancePos | null>(() => {
    if (phase === 'idle') return null;
    if (routeCoordinates && routeCoordinates.length > 0) {
      const pos = pointAtFraction(routeCoordinates, progressPercent);
      return {
        lat: pos.lat,
        lng: pos.lng,
        angle: pos.angle,
        speedKmh: phase === 'running' ? speedKmh : 0,
      };
    }
    return { lat: startPoint.lat, lng: startPoint.lng, angle: 0, speedKmh: 0 };
  }, [phase, routeCoordinates, progressPercent, startPoint.lat, startPoint.lng, speedKmh]);

  const mapCenter = useMemo<[number, number]>(() => {
    if (ambulance && (phase === 'running' || phase === 'paused')) {
      return [ambulance.lat, ambulance.lng];
    }
    if (routeCoordinates && routeCoordinates.length > 0) {
      const mid = routeCoordinates[Math.floor(routeCoordinates.length / 2)];
      return [mid[0], mid[1]];
    }
    return [(startPoint.lat + destPoint.lat) / 2, (startPoint.lng + destPoint.lng) / 2];
  }, [ambulance, phase, routeCoordinates, startPoint, destPoint]);

  const mapZoom = currentCity.zoom;

  const value = useMemo(
    () => ({
      currentCity,
      startPoint,
      destPoint,
      routeCoordinates,
      routeSteps,
      phase,
      analyzing,
      corridor,
      blocked,
      blockPos,
      rerouted,
      heavyTraffic,
      alerts,
      banner,
      ambulance,
      etaMin,
      distanceKm,
      speedKmh,
      setSpeedKmh: setCustomSpeed,
      remainingDistanceKm,
      activeEtaSeconds,
      arrivalClockTime,
      simPace,
      setSimPace,
      signalsOnRoute,
      progressPercent,
      soundEnabled,
      mapCenter,
      mapZoom,
      setSoundEnabled,
      selectCity,
      setStartPoint,
      setDestPoint,
      setPinLocation,
      swapDirection,
      setDirection,
      startEmergency,
      findRoute,
      startRoute,
      activateCorridor,
      simulateTraffic,
      createBlockage,
      optimizeRoute,
      reset,
      vehicleType,
      setVehicleType,
      pickMode,
      setPickMode,
      routePlan,
      selectedCandidateId,
      selectCandidate,
      routingError,
      pauseSimulation,
      resumeSimulation,
      stopSimulation,
    }),
    [
      currentCity,
      startPoint,
      destPoint,
      routeCoordinates,
      routeSteps,
      phase,
      analyzing,
      corridor,
      blocked,
      blockPos,
      rerouted,
      heavyTraffic,
      alerts,
      banner,
      ambulance,
      etaMin,
      distanceKm,
      speedKmh,
      remainingDistanceKm,
      activeEtaSeconds,
      arrivalClockTime,
      simPace,
      signalsOnRoute,
      progressPercent,
      soundEnabled,
      mapCenter,
      mapZoom,
      selectCity,
      setStartPoint,
      setDestPoint,
      setPinLocation,
      swapDirection,
      setDirection,
      startEmergency,
      findRoute,
      startRoute,
      activateCorridor,
      simulateTraffic,
      createBlockage,
      optimizeRoute,
      reset,
      vehicleType,
      setVehicleType,
      pickMode,
      setPickMode,
      routePlan,
      selectedCandidateId,
      selectCandidate,
      routingError,
      pauseSimulation,
      resumeSimulation,
      stopSimulation,
    ]
  );

  return <SimulationContext.Provider value={value}>{children}</SimulationContext.Provider>;
}

export function useSim() {
  const context = useContext(SimulationContext);
  if (!context) {
    throw new Error('useSim must be used inside SimulationProvider');
  }
  return context;
}
