import {
  averageSampleSeparationKm,
  clampNumber,
  pointAtFraction,
  type RawRouteCandidate,
} from './emergencySimulation';

export interface RouteStep {
  instruction: string;
  distanceMeters: number;
  durationSeconds: number;
  name: string;
}

export interface RouteResult {
  coordinates: [number, number][]; // [lat, lng]
  distanceKm: number;
  durationMin: number;
  steps: RouteStep[];
  success: boolean;
  source: 'osrm' | 'fallback';
  label?: string;
}

// Haversine formula to compute distance between two lat/lng points in km
export function getDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371; // Earth radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

// Generate realistic street waypoints instantly along real road grid (0ms latency)
function generateGeometricFallbackRoute(
  startLat: number,
  startLng: number,
  endLat: number,
  endLng: number
): RouteResult {
  const coordinates: [number, number][] = [];
  const steps: RouteStep[] = [];

  coordinates.push([startLat, startLng]);

  const isLatDominant = Math.abs(endLat - startLat) > Math.abs(endLng - startLng);
  let currentLat = startLat;
  let currentLng = startLng;
  const dLat = endLat - startLat;
  const dLng = endLng - startLng;
  const dist = Math.sqrt(dLat * dLat + dLng * dLng);
  const blockSize = 0.0045;
  const numBlocks = Math.max(2, Math.floor(dist / blockSize));
  let isHorizontal = !isLatDominant;

  for (let i = 1; i <= numBlocks; i++) {
    const t = i / numBlocks;
    let nextLat, nextLng;
    if (isHorizontal) {
      nextLat = currentLat;
      nextLng = startLng + dLng * t;
    } else {
      nextLat = startLat + dLat * t;
      nextLng = currentLng;
    }

    const noise = (Math.random() - 0.5) * 0.0001;
    if (isHorizontal) nextLat += noise;
    else nextLng += noise;

    if (i > 1) {
      coordinates.push([nextLat, currentLng]);
      coordinates.push([nextLat, nextLng]);
    } else {
      coordinates.push([nextLat, nextLng]);
    }

    steps.push({
      instruction: isHorizontal
        ? `Turn ${dLat > 0 ? 'North' : 'South'} onto local road`
        : `Turn ${dLng > 0 ? 'East' : 'West'} onto local road`,
      distanceMeters: blockSize * 111000,
      durationSeconds: 45,
      name: isHorizontal ? 'Avenue' : 'Street',
    });

    currentLat = nextLat;
    currentLng = nextLng;
    isHorizontal = !isHorizontal;
  }

  coordinates.push([endLat, endLng]);
  const distKm = getDistanceKm(startLat, startLng, endLat, endLng) * 1.35;

  return {
    coordinates,
    distanceKm: Number(distKm.toFixed(2)),
    durationMin: Math.max(2, Math.ceil((distKm / 24) * 60)),
    steps,
    success: true,
    source: 'fallback',
    label: 'Calculated Route (Geometric Approximation)',
  };
}

async function computeRouteOSRM(
  startLat: number,
  startLng: number,
  endLat: number,
  endLng: number
): Promise<RouteResult | null> {
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${startLng},${startLat};${endLng},${endLat}?overview=full&geometries=geojson&steps=true`;
    const response = await fetch(url);
    if (!response.ok) return null;
    const data = await response.json();

    if (data.code !== 'Ok' || !data.routes || data.routes.length === 0) return null;

    const route = data.routes[0];
    const coordinates: [number, number][] = route.geometry.coordinates.map(
      (coord: [number, number]) => [coord[1], coord[0]]
    );

    const steps: RouteStep[] = [];
    if (route.legs && route.legs[0] && route.legs[0].steps) {
      for (const step of route.legs[0].steps) {
        steps.push({
          instruction: step.maneuver?.type
            ? `${step.maneuver.type}${step.maneuver.modifier ? ' ' + step.maneuver.modifier : ''}`
            : 'Continue',
          distanceMeters: step.distance || 0,
          durationSeconds: step.duration || 0,
          name: step.name || 'Road',
        });
      }
    }

    return {
      coordinates,
      distanceKm: Number((route.distance / 1000).toFixed(2)),
      durationMin: Math.max(1, Math.ceil(route.duration / 60)),
      steps,
      success: true,
      source: 'osrm',
      label: 'OSRM Route (OpenStreetMap Road Geometry)',
    };
  } catch {
    return null;
  }
}

export async function computeRoute(
  startLat: number,
  startLng: number,
  endLat: number,
  endLng: number,
  _opts?: unknown
): Promise<RouteResult> {
  const osrmResult = await computeRouteOSRM(startLat, startLng, endLat, endLng);
  if (osrmResult && osrmResult.coordinates.length > 2) {
    return osrmResult;
  }

  return generateGeometricFallbackRoute(startLat, startLng, endLat, endLng);
}

export async function computeAlternativeRouteOSRM(
  startLat: number,
  startLng: number,
  endLat: number,
  endLng: number
): Promise<RouteResult | null> {
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${startLng},${startLat};${endLng},${endLat}?overview=full&geometries=geojson&steps=true&alternatives=2`;
    const response = await fetch(url);
    if (!response.ok) return null;
    const data = await response.json();

    if (data.code !== 'Ok' || !data.routes || data.routes.length < 2) return null;

    const route = data.routes[1];
    const coordinates: [number, number][] = route.geometry.coordinates.map(
      (coord: [number, number]) => [coord[1], coord[0]]
    );

    return {
      coordinates,
      distanceKm: Number((route.distance / 1000).toFixed(2)),
      durationMin: Math.max(1, Math.ceil(route.duration / 60)),
      steps: [],
      success: true,
      source: 'osrm',
      label: 'Alternative Route (OSRM)',
    };
  } catch {
    return null;
  }
}

export async function searchAddressOSM(
  query: string
): Promise<Array<{ name: string; lat: number; lng: number }>> {
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(query)}`;
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return [];
    const data = await response.json();
    if (!Array.isArray(data)) return [];
    return data.map((item: any) => ({
      name: String(item.display_name || query),
      lat: Number(item.lat),
      lng: Number(item.lon),
    })).filter((p: { lat: number; lng: number }) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
  } catch {
    return [];
  }
}

// Compatibility exports for existing callers.
export const fetchRealRoute = computeRoute;
export const generateRealisticRoadFallback = generateGeometricFallbackRoute;

// ─────────────────────────────────────────────────────────────────────────────
// Emergency Corridor routing (OSRM only — no geometric fallback)
// ─────────────────────────────────────────────────────────────────────────────

export type RoutingErrorCode =
  | 'network'
  | 'timeout'
  | 'no_route'
  | 'invalid_response'
  | 'invalid_request'
  | 'aborted';

/** Typed routing failure surfaced to the Emergency Corridor UI. */
export class RoutingError extends Error {
  code: RoutingErrorCode;

  constructor(message: string, code: RoutingErrorCode) {
    super(message);
    this.name = 'RoutingError';
    this.code = code;
    Object.setPrototypeOf(this, RoutingError.prototype);
  }
}

export interface OsrmRoute {
  /** [lat, lng] pairs */
  coordinates: [number, number][];
  distanceKm: number;
  durationMin: number;
  steps: RouteStep[];
}

export interface OsrmRequestOptions {
  /** Number of alternative routes to request (0 = only the primary route). */
  alternatives?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface EmergencyRoutePlan {
  candidates: RawRouteCandidate[];
  directKm: number;
  rejectedDetours: number;
}

const OSRM_ROUTING_BASE = 'https://router.project-osrm.org/route/v1/driving';
const DEFAULT_OSRM_TIMEOUT_MS = 12000;
const DETOUR_SIMILARITY_KM = 0.1;
const DETOUR_MIN_RATIO = 1.01;
const DETOUR_MAX_RATIO = 2.4;
const EARTH_KM_PER_DEG_LAT = 110.574;
const EARTH_KM_PER_DEG_LNG = 111.32;

export function parseOsrmRoute(route: unknown): OsrmRoute | null {
  if (!route || typeof route !== 'object') return null;
  const candidate = route as {
    geometry?: { coordinates?: unknown };
    distance?: unknown;
    duration?: unknown;
    legs?: Array<{ steps?: Array<any> }>;
  };

  const rawCoords = candidate.geometry?.coordinates;
  if (!Array.isArray(rawCoords) || rawCoords.length < 2) return null;

  const coordinates: [number, number][] = [];
  for (const coord of rawCoords) {
    if (!Array.isArray(coord) || coord.length < 2) return null;
    const lng = Number(coord[0]);
    const lat = Number(coord[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
    coordinates.push([lat, lng]);
  }

  const distanceKm = Number(candidate.distance) / 1000;
  const durationMin = Number(candidate.duration) / 60;
  if (!Number.isFinite(distanceKm) || distanceKm <= 0) return null;
  if (!Number.isFinite(durationMin) || durationMin < 0) return null;

  const steps: RouteStep[] = [];
  if (Array.isArray(candidate.legs)) {
    for (const leg of candidate.legs) {
      if (!Array.isArray(leg?.steps)) continue;
      for (const step of leg.steps) {
        steps.push({
          instruction: step?.maneuver?.type
            ? `${step.maneuver.type}${step.maneuver.modifier ? ' ' + step.maneuver.modifier : ''}`
            : 'Continue',
          distanceMeters: Number(step?.distance) || 0,
          durationSeconds: Number(step?.duration) || 0,
          name: step?.name || 'Road',
        });
      }
    }
  }

  return { coordinates, distanceKm, durationMin, steps };
}

/**
 * Request driving routes from the public OSRM server for one or more [lat, lng]
 * waypoints. Throws a typed `RoutingError` on every failure mode (network,
 * timeout, abort, unreadable response, no drivable route).
 */
export async function requestOsrmRoutes(
  points: Array<[number, number]>,
  options: OsrmRequestOptions = {}
): Promise<OsrmRoute[]> {
  if (
    !Array.isArray(points) ||
    points.length < 2 ||
    points.some(
      (p) =>
        !Array.isArray(p) ||
        p.length < 2 ||
        !Number.isFinite(p[0]) ||
        !Number.isFinite(p[1]) ||
        Math.abs(p[0]) > 90 ||
        Math.abs(p[1]) > 180
    )
  ) {
    throw new RoutingError('At least two valid coordinates are required to plan a route.', 'invalid_request');
  }

  if (options.signal?.aborted) {
    throw new RoutingError('Route planning was cancelled.', 'aborted');
  }

  const path = points.map(([lat, lng]) => `${lng.toFixed(6)},${lat.toFixed(6)}`).join(';');
  const params = new URLSearchParams({
    overview: 'full',
    geometries: 'geojson',
    steps: 'true',
  });
  if (options.alternatives && options.alternatives > 0) {
    params.set('alternatives', String(options.alternatives));
  }
  const url = `${OSRM_ROUTING_BASE}/${path}?${params.toString()}`;

  const controller = new AbortController();
  const timeoutMs = options.timeoutMs ?? DEFAULT_OSRM_TIMEOUT_MS;
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onExternalAbort = () => controller.abort();
  options.signal?.addEventListener('abort', onExternalAbort, { once: true });

  const timeoutError = () =>
    new RoutingError('Routing service timed out. Check your connection and try again.', 'timeout');

  try {
    let response: Response;
    try {
      response = await fetch(url, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
    } catch (err) {
      if (options.signal?.aborted) throw new RoutingError('Route planning was cancelled.', 'aborted');
      if (timedOut) throw timeoutError();
      if (err instanceof Error && err.name === 'AbortError') {
        throw new RoutingError('Route planning was cancelled.', 'aborted');
      }
      throw new RoutingError(
        'Unable to reach the routing service. Check your internet connection and try again.',
        'network'
      );
    }

    if (!response || typeof response.ok !== 'boolean') {
      throw new RoutingError('Routing service returned an unexpected response.', 'invalid_response');
    }
    if (!response.ok) {
      throw new RoutingError(`Routing service returned HTTP ${response.status}.`, 'invalid_response');
    }

    let data: any;
    try {
      data = await response.json();
    } catch {
      if (options.signal?.aborted) throw new RoutingError('Route planning was cancelled.', 'aborted');
      if (timedOut) throw timeoutError();
      throw new RoutingError('Routing service returned unreadable data.', 'invalid_response');
    }

    if (!data || data.code !== 'Ok') {
      const code = data && typeof data.code === 'string' ? ` (${data.code})` : '';
      throw new RoutingError(`Routing service could not find a drivable route${code}.`, 'no_route');
    }

    const routes: OsrmRoute[] = Array.isArray(data.routes)
      ? data.routes.map(parseOsrmRoute).filter((route: OsrmRoute | null): route is OsrmRoute => route !== null)
      : [];

    if (routes.length === 0) {
      throw new RoutingError('Routing service did not return a usable road route.', 'no_route');
    }
    return routes;
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', onExternalAbort);
  }
}

interface DetourSpec {
  id: string;
  label: string;
  waypoint: [number, number];
}

function describeDetourSide(northKm: number, eastKm: number): { key: string; label: string } {
  if (Math.abs(northKm) >= Math.abs(eastKm)) {
    return northKm >= 0
      ? { key: 'north', label: 'Northern loop' }
      : { key: 'south', label: 'Southern loop' };
  }
  return eastKm >= 0
    ? { key: 'east', label: 'Eastern loop' }
    : { key: 'west', label: 'Western loop' };
}

/**
 * Plan Emergency Corridor candidates using OSRM only:
 *  - the direct response with up to 2 OSRM alternatives, plus
 *  - two waypoint-detour requests offset perpendicular to the direct path
 *    (Northern/Southern/Eastern/Western loops depending on travel axis).
 *
 * Detours that are not meaningfully longer than the direct route, more than
 * 2.4x longer, or geometrically near-identical to an existing candidate are
 * discarded. Detour request failures are non-fatal; a direct-route failure
 * throws `RoutingError`.
 */
export async function planEmergencyRoute(
  origin: { lat: number; lng: number },
  destination: { lat: number; lng: number },
  options: { signal?: AbortSignal; timeoutMs?: number } = {}
): Promise<EmergencyRoutePlan> {
  const directRoutes = await requestOsrmRoutes(
    [
      [origin.lat, origin.lng],
      [destination.lat, destination.lng],
    ],
    { alternatives: 2, signal: options.signal, timeoutMs: options.timeoutMs }
  );

  const candidates: RawRouteCandidate[] = [];
  const isDuplicateGeometry = (coords: [number, number][]) =>
    candidates.some(
      (existing) => averageSampleSeparationKm(existing.coordinates, coords) < DETOUR_SIMILARITY_KM
    );

  directRoutes.forEach((route, index) => {
    if (isDuplicateGeometry(route.coordinates)) return;
    candidates.push({
      id: index === 0 ? 'direct-0' : `direct-${index}`,
      label: index === 0 ? 'Direct route' : `Direct alternative ${index}`,
      kind: 'direct',
      coordinates: route.coordinates,
      distanceKm: route.distanceKm,
      durationMin: route.durationMin,
      steps: route.steps,
    });
  });

  const direct = directRoutes[0];
  const directKm = direct.distanceKm;
  const offsetKm = clampNumber(0.22 * directKm, 0.4, 2.2);

  const midpoint = pointAtFraction(direct.coordinates, 0.5);
  const cosLat = Math.cos((midpoint.lat * Math.PI) / 180) || 1;
  const northKm = (destination.lat - origin.lat) * EARTH_KM_PER_DEG_LAT;
  const eastKm = (destination.lng - origin.lng) * EARTH_KM_PER_DEG_LNG * cosLat;
  const baseLength = Math.hypot(northKm, eastKm);

  if (baseLength < 0.05) {
    // Origin and destination are effectively the same point; no meaningful loop detours.
    return { candidates, directKm, rejectedDetours: 0 };
  }

  // Unit perpendicular to origin -> destination, expressed as (north, east) components.
  const perpNorth = -eastKm / baseLength;
  const perpEast = northKm / baseLength;
  const latOffset = (perpNorth * offsetKm) / EARTH_KM_PER_DEG_LAT;
  const lngOffset = (perpEast * offsetKm) / (EARTH_KM_PER_DEG_LNG * cosLat);

  const sideA = describeDetourSide(perpNorth * offsetKm, perpEast * offsetKm);
  const sideB = describeDetourSide(-perpNorth * offsetKm, -perpEast * offsetKm);

  const specs: DetourSpec[] = [
    {
      id: `detour-${sideA.key}`,
      label: sideA.label,
      waypoint: [midpoint.lat + latOffset, midpoint.lng + lngOffset],
    },
    {
      id: `detour-${sideB.key}`,
      label: sideB.label,
      waypoint: [midpoint.lat - latOffset, midpoint.lng - lngOffset],
    },
  ];

  const settled = await Promise.allSettled(
    specs.map((spec) =>
      requestOsrmRoutes(
        [
          [origin.lat, origin.lng],
          spec.waypoint,
          [destination.lat, destination.lng],
        ],
        { signal: options.signal, timeoutMs: options.timeoutMs }
      )
    )
  );

  if (options.signal?.aborted) {
    throw new RoutingError('Route planning was cancelled.', 'aborted');
  }

  let rejectedDetours = 0;
  settled.forEach((result, index) => {
    if (result.status !== 'fulfilled') {
      rejectedDetours++;
      return;
    }
    const spec = specs[index];
    const route = result.value[0];
    if (!route) {
      rejectedDetours++;
      return;
    }
    const ratio = route.distanceKm / directKm;
    if (ratio <= DETOUR_MIN_RATIO || ratio > DETOUR_MAX_RATIO) {
      rejectedDetours++;
      return;
    }
    if (isDuplicateGeometry(route.coordinates)) {
      rejectedDetours++;
      return;
    }
    candidates.push({
      id: spec.id,
      label: spec.label,
      kind: 'detour',
      coordinates: route.coordinates,
      distanceKm: route.distanceKm,
      durationMin: route.durationMin,
      steps: route.steps,
    });
  });

  return { candidates, directKm, rejectedDetours };
}
