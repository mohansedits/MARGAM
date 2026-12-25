import type { RouteStep } from './routingService';

/**
 * Deterministic, clearly-simulated traffic model for the Emergency Corridor module.
 *
 * Nothing in this file talks to the network. Geometry comes from OSRM (see
 * `planEmergencyRoute`); signal placement, congestion factors, delays and
 * travel-time estimates are simulated values derived from that geometry.
 */

const EARTH_RADIUS_KM = 6371;

export type SignalState = 'red' | 'yellow' | 'green';
export type RouteCandidateKind = 'direct' | 'detour';

export interface SimulatedSignal {
  id: string;
  name: string;
  lat: number;
  lng: number;
  state: SignalState;
  normalState: SignalState;
  isGreen: boolean;
  simulated: true;
  preempted: boolean;
  distanceAlongRouteKm: number;
  fraction: number;
}

export interface RawRouteCandidate {
  id: string;
  label: string;
  kind: RouteCandidateKind;
  /** OSRM road geometry as [lat, lng] pairs. */
  coordinates: [number, number][];
  /** OSRM road distance in km. */
  distanceKm: number;
  /** OSRM free-flow duration in minutes. */
  durationMin: number;
  steps: RouteStep[];
}

export interface SimulatedMetrics {
  signalCount: number;
  congestionFactor: number;
  congestionDelayMin: number;
  signalDelayMin: number;
  normalMinutes: number;
  emergencyCongestionDelayMin: number;
  emergencySignalDelayMin: number;
  emergencyMinutes: number;
}

export interface RoutePlanCandidate extends RawRouteCandidate, SimulatedMetrics {
  /** Simulated-time saved on this candidate when the green corridor is active. */
  timeSavedVsNormalMin: number;
  /** 1-based rank by simulated corridor time. */
  rank: number;
  color: string;
  recommended: boolean;
}

export interface RoutePointInfo {
  lat: number;
  lng: number;
  name: string;
}

export interface RoutePlan {
  origin: RoutePointInfo;
  destination: RoutePointInfo;
  heavyTraffic: boolean;
  generatedAt: number;
  candidates: RoutePlanCandidate[];
  selectedCandidateId: string;
  selected: RoutePlanCandidate;
  /** Fastest simulated normal-traffic time across all candidates. */
  baselineNormalMin: number;
  /** baselineNormalMin - selected.emergencyMinutes (never negative). */
  timeSavedMin: number;
  routingSource: 'osrm';
  simulatedMetrics: true;
}

export interface BuildRoutePlanOptions {
  origin: RoutePointInfo;
  destination: RoutePointInfo;
  selectedCandidateId?: string;
  generatedAt?: number;
}

export interface RoutePosition {
  lat: number;
  lng: number;
  /** Bearing in radians (0 = north, clockwise). */
  angle: number;
  bearingDeg: number;
  distanceKm: number;
  totalKm: number;
}

export const CANDIDATE_COLORS = ['#16a34a', '#2563eb', '#d97706', '#7c3aed', '#db2777', '#0891b2'];
const NORMAL_SIGNAL_CYCLE: SignalState[] = ['red', 'yellow', 'green'];
const MIN_SIGNALS = 1;
const MAX_SIGNALS = 8;
const SIGNAL_SPACING_KM = 1.15;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return EARTH_RADIUS_KM * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
}

export function getBearingRadians(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const y = Math.sin(((lng2 - lng1) * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180);
  const x =
    Math.cos((lat1 * Math.PI) / 180) * Math.sin((lat2 * Math.PI) / 180) -
    Math.sin((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.cos(((lng2 - lng1) * Math.PI) / 180);
  return Math.atan2(y, x);
}

/** Total length of a [lat, lng] polyline in km. */
export function polylineLengthKm(coords: [number, number][]): number {
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    total += haversineKm(coords[i - 1][0], coords[i - 1][1], coords[i][0], coords[i][1]);
  }
  return total;
}

/**
 * Distance-based point lookup along a polyline. Unlike vertex-index
 * interpolation this keeps the vehicle moving at a constant road speed even
 * when OSRM returns densely sampled geometry on straight stretches.
 */
export function pointAtDistanceKm(coords: [number, number][], distanceKm: number): RoutePosition {
  if (coords.length === 0) {
    return { lat: 0, lng: 0, angle: 0, bearingDeg: 0, distanceKm: 0, totalKm: 0 };
  }
  if (coords.length === 1) {
    const [lat, lng] = coords[0];
    return { lat, lng, angle: 0, bearingDeg: 0, distanceKm: 0, totalKm: 0 };
  }

  let totalKm = 0;
  const segmentLengths: number[] = [0];
  for (let i = 1; i < coords.length; i++) {
    const seg = haversineKm(coords[i - 1][0], coords[i - 1][1], coords[i][0], coords[i][1]);
    segmentLengths.push(seg);
    totalKm += seg;
  }

  if (totalKm <= 0) {
    const [lat, lng] = coords[0];
    return { lat, lng, angle: 0, bearingDeg: 0, distanceKm: 0, totalKm: 0 };
  }

  const target = clamp(distanceKm, 0, totalKm);
  let walked = 0;

  for (let i = 1; i < coords.length; i++) {
    const seg = segmentLengths[i];
    if (seg <= 1e-9) continue;
    if (walked + seg >= target - 1e-12) {
      const a = coords[i - 1];
      const b = coords[i];
      const t = clamp((target - walked) / seg, 0, 1);
      const lat = a[0] + (b[0] - a[0]) * t;
      const lng = a[1] + (b[1] - a[1]) * t;
      const angle = getBearingRadians(a[0], a[1], b[0], b[1]);
      return {
        lat,
        lng,
        angle,
        bearingDeg: (angle * 180) / Math.PI,
        distanceKm: target,
        totalKm,
      };
    }
    walked += seg;
  }

  // Target sits at (or numerically past) the final vertex.
  const lastA = coords[coords.length - 2];
  const lastB = coords[coords.length - 1];
  const angle = getBearingRadians(lastA[0], lastA[1], lastB[0], lastB[1]);
  return {
    lat: lastB[0],
    lng: lastB[1],
    angle,
    bearingDeg: (angle * 180) / Math.PI,
    distanceKm: totalKm,
    totalKm,
  };
}

/** Distance-based lookup using a 0..1 fraction of the total polyline length. */
export function pointAtFraction(coords: [number, number][], fraction: number): RoutePosition {
  if (coords.length === 0) {
    return { lat: 0, lng: 0, angle: 0, bearingDeg: 0, distanceKm: 0, totalKm: 0 };
  }
  const totalKm = polylineLengthKm(coords);
  return pointAtDistanceKm(coords, totalKm * clamp(fraction, 0, 1));
}

/** FNV-1a based deterministic hash mapped to [0, 1). */
export function deterministicSeed(text: string): number {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return ((hash >>> 0) % 100000) / 100000;
}

function geometryFingerprint(coords: [number, number][]): string {
  const last = coords.length - 1;
  const indices = [0, Math.floor(last * 0.25), Math.floor(last * 0.5), Math.floor(last * 0.75), last];
  return indices.map((i) => `${coords[i][0].toFixed(4)},${coords[i][1].toFixed(4)}`).join('|');
}

export function simulateSignalCount(distanceKm: number): number {
  return clamp(Math.round(distanceKm / SIGNAL_SPACING_KM), MIN_SIGNALS, MAX_SIGNALS);
}

/**
 * Simulated congestion + signal delay model. All values are estimates derived
 * deterministically from the road geometry so the same trip always scores the
 * same way (no random numbers, no live traffic claims).
 */
export function simulateCandidateMetrics(
  coords: [number, number][],
  distanceKm: number,
  durationMin: number,
  heavyTraffic: boolean
): SimulatedMetrics {
  const first = coords[0] ?? [0, 0];
  const last = coords[coords.length - 1] ?? [0, 0];
  const seed = deterministicSeed(
    `${first[0].toFixed(4)},${first[1].toFixed(4)}|${last[0].toFixed(4)},${last[1].toFixed(4)}|${geometryFingerprint(coords)}|${distanceKm.toFixed(2)}`
  );

  const signalCount = simulateSignalCount(distanceKm);
  const congestionFactor = heavyTraffic ? 0.45 + seed * 0.5 : 0.12 + seed * 0.33;
  const base = Math.max(0.5, durationMin);

  const congestionDelayMin = base * congestionFactor;
  const signalDelayMin = (signalCount * (22 + congestionFactor * 40)) / 60;
  const normalMinutes = base + congestionDelayMin + signalDelayMin;

  const emergencyCongestionDelayMin = congestionDelayMin * 0.2;
  const emergencySignalDelayMin = (signalCount * 4) / 60;
  const emergencyMinutes = base + emergencyCongestionDelayMin + emergencySignalDelayMin;

  return {
    signalCount,
    congestionFactor,
    congestionDelayMin,
    signalDelayMin,
    normalMinutes,
    emergencyCongestionDelayMin,
    emergencySignalDelayMin,
    emergencyMinutes,
  };
}

function isUsableRawCandidate(raw: RawRouteCandidate): boolean {
  return (
    Array.isArray(raw.coordinates) &&
    raw.coordinates.length >= 2 &&
    raw.coordinates.every(
      (c) => Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[1])
    ) &&
    Number.isFinite(raw.distanceKm) &&
    raw.distanceKm > 0 &&
    Number.isFinite(raw.durationMin) &&
    raw.durationMin >= 0
  );
}

export function evaluateRawCandidate(
  raw: RawRouteCandidate,
  heavyTraffic: boolean
): Omit<RoutePlanCandidate, 'rank' | 'color' | 'recommended'> {
  const metrics = simulateCandidateMetrics(raw.coordinates, raw.distanceKm, raw.durationMin, heavyTraffic);
  return {
    ...raw,
    ...metrics,
    timeSavedVsNormalMin: Math.max(0, metrics.normalMinutes - metrics.emergencyMinutes),
  };
}

/**
 * Score, rank (by simulated corridor time) and select candidates.
 * `selectedCandidateId` keeps a user's explicit choice when it still exists;
 * otherwise the best-ranked candidate is selected.
 */
export function buildRoutePlan(
  rawCandidates: RawRouteCandidate[],
  heavyTraffic: boolean,
  options: BuildRoutePlanOptions
): RoutePlan | null {
  const usable = rawCandidates.filter(isUsableRawCandidate);
  if (usable.length === 0) return null;

  const ranked = usable
    .map((raw) => evaluateRawCandidate(raw, heavyTraffic))
    .sort(
      (a, b) =>
        a.emergencyMinutes - b.emergencyMinutes ||
        a.distanceKm - b.distanceKm ||
        a.id.localeCompare(b.id)
    )
    .map((candidate, index) => ({
      ...candidate,
      rank: index + 1,
      recommended: index === 0,
      color: CANDIDATE_COLORS[Math.min(index, CANDIDATE_COLORS.length - 1)],
    }));

  const selected = ranked.find((c) => c.id === options.selectedCandidateId) ?? ranked[0];
  const baselineNormalMin = Math.min(...ranked.map((c) => c.normalMinutes));
  const timeSavedMin = Math.max(0, baselineNormalMin - selected.emergencyMinutes);

  return {
    origin: options.origin,
    destination: options.destination,
    heavyTraffic,
    generatedAt: options.generatedAt ?? Date.now(),
    candidates: ranked,
    selectedCandidateId: selected.id,
    selected,
    baselineNormalMin,
    timeSavedMin,
    routingSource: 'osrm',
    simulatedMetrics: true,
  };
}

function toRawCandidate(candidate: RoutePlanCandidate): RawRouteCandidate {
  return {
    id: candidate.id,
    label: candidate.label,
    kind: candidate.kind,
    coordinates: candidate.coordinates,
    distanceKm: candidate.distanceKm,
    durationMin: candidate.durationMin,
    steps: candidate.steps,
  };
}

/**
 * Re-score an existing plan under new simulated traffic conditions without
 * issuing new network requests. Falls back to the previous plan if the input
 * somehow contains no usable candidates.
 */
export function reevaluateRoutePlan(
  plan: RoutePlan,
  heavyTraffic: boolean,
  selectedCandidateId?: string
): RoutePlan {
  const next = buildRoutePlan(plan.candidates.map(toRawCandidate), heavyTraffic, {
    origin: plan.origin,
    destination: plan.destination,
    selectedCandidateId: selectedCandidateId ?? plan.selectedCandidateId,
  });
  return next ?? plan;
}

/**
 * Place simulated traffic signals at evenly spaced road-distance fractions of
 * the active route. Normal phases cycle red -> yellow -> green; the corridor
 * preemption helpers below switch all of them to green and restore afterwards.
 */
export function buildSimulatedSignals(
  coords: [number, number][],
  distanceKm?: number
): SimulatedSignal[] {
  const totalKm = polylineLengthKm(coords);
  if (coords.length < 2 || totalKm <= 0) return [];

  const count = simulateSignalCount(distanceKm && distanceKm > 0 ? distanceKm : totalKm);
  const signals: SimulatedSignal[] = [];

  for (let i = 1; i <= count; i++) {
    const fraction = i / (count + 1);
    const position = pointAtFraction(coords, fraction);
    const normalState = NORMAL_SIGNAL_CYCLE[(i - 1) % NORMAL_SIGNAL_CYCLE.length];
    signals.push({
      id: `SIG-${i}`,
      name: `Signal ${i}`,
      lat: position.lat,
      lng: position.lng,
      state: normalState,
      normalState,
      isGreen: normalState === 'green',
      simulated: true,
      preempted: false,
      distanceAlongRouteKm: position.distanceKm,
      fraction,
    });
  }

  return signals;
}

export function preemptSignals(signals: SimulatedSignal[]): SimulatedSignal[] {
  return signals.map((signal) => ({
    ...signal,
    state: 'green',
    isGreen: true,
    preempted: true,
  }));
}

export function restoreSignals(signals: SimulatedSignal[]): SimulatedSignal[] {
  return signals.map((signal) => ({
    ...signal,
    state: signal.normalState,
    isGreen: signal.normalState === 'green',
    preempted: false,
  }));
}

/** Average distance (km) between corresponding samples of two polylines. */
export function averageSampleSeparationKm(
  a: [number, number][],
  b: [number, number][],
  samples = 12
): number {
  const lenA = polylineLengthKm(a);
  const lenB = polylineLengthKm(b);
  if (lenA <= 0 || lenB <= 0) return Infinity;

  let sum = 0;
  let count = 0;
  for (let i = 0; i <= samples; i++) {
    const f = i / samples;
    const pa = pointAtDistanceKm(a, lenA * f);
    const pb = pointAtDistanceKm(b, lenB * f);
    sum += haversineKm(pa.lat, pa.lng, pb.lat, pb.lng);
    count++;
  }
  return count > 0 ? sum / count : Infinity;
}

export function clampNumber(value: number, min: number, max: number): number {
  return clamp(value, min, max);
}
