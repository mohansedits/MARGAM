import { describe, it, expect } from 'vitest';
import {
  CANDIDATE_COLORS,
  averageSampleSeparationKm,
  buildRoutePlan,
  buildSimulatedSignals,
  deterministicSeed,
  evaluateRawCandidate,
  haversineKm,
  pointAtDistanceKm,
  pointAtFraction,
  polylineLengthKm,
  preemptSignals,
  reevaluateRoutePlan,
  restoreSignals,
  simulateCandidateMetrics,
  simulateSignalCount,
  type RawRouteCandidate,
} from './emergencySimulation';

const LINE: [number, number][] = [
  [17.4, 78.4],
  [17.4, 78.41],
  [17.41, 78.41],
];

const ORIGIN = { lat: 17.45, lng: 78.38, name: 'Origin' };
const DEST = { lat: 17.43, lng: 78.42, name: 'Destination' };

function makeRaw(
  id: string,
  overrides: Partial<RawRouteCandidate> = {}
): RawRouteCandidate {
  return {
    id,
    label: `Route ${id}`,
    kind: 'direct',
    coordinates: [
      [17.45, 78.38],
      [17.44, 78.4],
      [17.43, 78.42],
    ],
    distanceKm: 2.2,
    durationMin: 4,
    steps: [],
    ...overrides,
  };
}

describe('polyline geometry helpers', () => {
  it('haversineKm is symmetric and matches ~1.112 km per 0.01 degree latitude', () => {
    const km = haversineKm(17.4, 78.4, 17.41, 78.4);
    expect(km).toBeCloseTo((6371 * Math.PI * 0.01) / 180, 3);
    expect(km).toBeCloseTo(1.112, 3);
    expect(haversineKm(17.41, 78.4, 17.4, 78.4)).toBeCloseTo(km, 9);
    expect(haversineKm(17.4, 78.4, 17.4, 78.4)).toBe(0);
  });

  it('polylineLengthKm sums all segments', () => {
    const seg1 = haversineKm(17.4, 78.4, 17.4, 78.41);
    const seg2 = haversineKm(17.4, 78.41, 17.41, 78.41);
    expect(polylineLengthKm(LINE)).toBeCloseTo(seg1 + seg2, 9);
    expect(polylineLengthKm([[17.4, 78.4]])).toBe(0);
  });

  it('pointAtFraction moves by road distance, not vertex index', () => {
    const total = polylineLengthKm(LINE);
    const first = haversineKm(17.4, 78.4, 17.4, 78.41);
    const second = haversineKm(17.4, 78.41, 17.41, 78.41);

    const half = pointAtFraction(LINE, 0.5);
    // Half the distance falls inside the second (northbound) segment even
    // though the vertex-index midpoint is the corner [17.4, 78.41].
    expect(half.distanceKm).toBeCloseTo(total / 2, 9);
    expect(half.lng).toBeCloseTo(78.41, 9);
    expect(half.lat).toBeGreaterThan(17.4);
    const expectedLat = 17.4 + 0.01 * ((total / 2 - first) / second);
    expect(half.lat).toBeCloseTo(expectedLat, 9);
    expect(half.bearingDeg).toBeCloseTo(0, 1);
    expect(half.totalKm).toBeCloseTo(total, 9);
  });

  it('pointAtDistanceKm and pointAtFraction clamp out-of-range input', () => {
    const total = polylineLengthKm(LINE);
    expect(pointAtFraction(LINE, -1)).toMatchObject({ lat: 17.4, lng: 78.4, distanceKm: 0 });
    const end = pointAtFraction(LINE, 2);
    expect(end.lat).toBeCloseTo(17.41, 9);
    expect(end.lng).toBeCloseTo(78.41, 9);
    expect(end.distanceKm).toBeCloseTo(total, 9);
    expect(pointAtFraction(LINE, 1).distanceKm).toBeCloseTo(total, 9);
    // Deterministic for identical inputs.
    expect(pointAtFraction(LINE, 0.37)).toEqual(pointAtFraction(LINE, 0.37));
  });

  it('pointAtDistanceKm / pointAtFraction handle degenerate polylines safely', () => {
    expect(pointAtDistanceKm([], 1)).toMatchObject({ lat: 0, lng: 0, distanceKm: 0, totalKm: 0 });
    expect(pointAtFraction([[17.4, 78.4]], 0.5)).toMatchObject({ lat: 17.4, lng: 78.4, totalKm: 0 });
    const repeated: [number, number][] = [
      [17.4, 78.4],
      [17.4, 78.4],
    ];
    expect(pointAtDistanceKm(repeated, 0.5)).toMatchObject({ lat: 17.4, lng: 78.4, totalKm: 0 });
    const straight: [number, number][] = [
      [17.4, 78.4],
      [17.4, 78.41],
    ];
    const mid = pointAtDistanceKm(straight, haversineKm(17.4, 78.4, 17.4, 78.41) / 2);
    expect(mid.lng).toBeCloseTo(78.405, 9);
    expect(mid.bearingDeg).toBeCloseTo(90, 1);
  });
});

describe('simulateSignalCount', () => {
  it('spaces ~1 signal per 1.15 km and clamps to 1..8', () => {
    expect(simulateSignalCount(0.1)).toBe(1);
    expect(simulateSignalCount(1.15)).toBe(1);
    expect(simulateSignalCount(2.3)).toBe(2);
    expect(simulateSignalCount(4.6)).toBe(4);
    expect(simulateSignalCount(9.2)).toBe(8);
    expect(simulateSignalCount(25)).toBe(8);
  });
});

describe('deterministicSeed', () => {
  it('is stable per string and lands in [0, 1)', () => {
    const a = deterministicSeed('hyderabad|17.4500,78.3809');
    expect(a).toBe(deterministicSeed('hyderabad|17.4500,78.3809'));
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThan(1);
    expect(deterministicSeed('hyderabad|17.4500,78.3809')).not.toBe(
      deterministicSeed('bengaluru|12.9716,77.5946')
    );
  });
});

describe('simulated metrics model', () => {
  it('produces identical metrics for identical geometry (deterministic)', () => {
    const a = simulateCandidateMetrics(LINE, 2.17, 4.5, false);
    const b = simulateCandidateMetrics(LINE, 2.17, 4.5, false);
    expect(a).toEqual(b);
    expect(a.signalCount).toBe(simulateSignalCount(2.17));
    expect(a.congestionFactor).toBeGreaterThanOrEqual(0.12);
    expect(a.congestionFactor).toBeLessThanOrEqual(0.45);
  });

  it('follows the documented formulas for normal and corridor ETA', () => {
    const base = 4.5;
    const m = simulateCandidateMetrics(LINE, 2.17, base, false);
    expect(m.congestionDelayMin).toBeCloseTo(base * m.congestionFactor, 9);
    expect(m.signalDelayMin).toBeCloseTo((m.signalCount * (22 + m.congestionFactor * 40)) / 60, 9);
    expect(m.normalMinutes).toBeCloseTo(base + m.congestionDelayMin + m.signalDelayMin, 9);
    expect(m.emergencyCongestionDelayMin).toBeCloseTo(m.congestionDelayMin * 0.2, 9);
    expect(m.emergencySignalDelayMin).toBeCloseTo((m.signalCount * 4) / 60, 9);
    expect(m.emergencyMinutes).toBeCloseTo(
      base + m.emergencyCongestionDelayMin + m.emergencySignalDelayMin,
      9
    );
    expect(m.normalMinutes).toBeGreaterThan(m.emergencyMinutes);
  });

  it('heavy traffic raises the congestion factor and never lowers corridor ETA', () => {
    const normal = simulateCandidateMetrics(LINE, 2.17, 4.5, false);
    const heavy = simulateCandidateMetrics(LINE, 2.17, 4.5, true);
    expect(heavy.congestionFactor).toBeGreaterThanOrEqual(0.45);
    expect(heavy.congestionFactor).toBeLessThanOrEqual(0.95);
    expect(heavy.congestionFactor).toBeGreaterThan(normal.congestionFactor);
    expect(heavy.normalMinutes).toBeGreaterThan(normal.normalMinutes);
    expect(heavy.emergencyMinutes).toBeGreaterThanOrEqual(normal.emergencyMinutes);
    expect(heavy.signalCount).toBe(normal.signalCount);
  });

  it('evaluateRawCandidate attaches metrics, saved time and raw fields', () => {
    const raw = makeRaw('a', { distanceKm: 4.6, durationMin: 9 });
    const evaluated = evaluateRawCandidate(raw, false);
    const metrics = simulateCandidateMetrics(raw.coordinates, 4.6, 9, false);
    expect(evaluated.emergencyMinutes).toBeCloseTo(metrics.emergencyMinutes, 9);
    expect(evaluated.normalMinutes).toBeCloseTo(metrics.normalMinutes, 9);
    expect(evaluated.timeSavedVsNormalMin).toBeCloseTo(
      Math.max(0, metrics.normalMinutes - metrics.emergencyMinutes),
      9
    );
    expect(evaluated.label).toBe('Route a');
    expect(evaluated.kind).toBe('direct');
  });
});

describe('buildRoutePlan', () => {
  const raws = [
    makeRaw('slow', {
      label: 'Southern loop',
      kind: 'detour',
      distanceKm: 3.4,
      durationMin: 10,
      coordinates: [
        [17.45, 78.38],
        [17.41, 78.4],
        [17.43, 78.42],
      ],
    }),
    makeRaw('fast', { label: 'Direct route', distanceKm: 1.9, durationMin: 4 }),
    makeRaw('mid', {
      label: 'Direct alternative 1',
      distanceKm: 2.4,
      durationMin: 6,
      coordinates: [
        [17.45, 78.38],
        [17.435, 78.405],
        [17.43, 78.42],
      ],
    }),
  ];

  it('ranks candidates by simulated corridor time and marks rank 1 recommended', () => {
    const plan = buildRoutePlan(raws, false, {
      origin: ORIGIN,
      destination: DEST,
      generatedAt: 1234,
    });
    expect(plan).not.toBeNull();
    if (!plan) return;

    expect(plan.candidates).toHaveLength(3);
    expect(plan.candidates.map((c) => c.id)).toEqual(['fast', 'mid', 'slow']);
    expect(plan.candidates.map((c) => c.rank)).toEqual([1, 2, 3]);
    expect(plan.candidates.map((c) => c.color)).toEqual(CANDIDATE_COLORS.slice(0, 3));
    expect(plan.candidates.map((c) => c.recommended)).toEqual([true, false, false]);
    for (let i = 1; i < plan.candidates.length; i++) {
      expect(plan.candidates[i].emergencyMinutes).toBeGreaterThanOrEqual(
        plan.candidates[i - 1].emergencyMinutes
      );
    }

    expect(plan.routingSource).toBe('osrm');
    expect(plan.simulatedMetrics).toBe(true);
    expect(plan.generatedAt).toBe(1234);
    expect(plan.origin).toEqual(ORIGIN);
    expect(plan.destination).toEqual(DEST);
    expect(plan.heavyTraffic).toBe(false);
    expect(plan.selectedCandidateId).toBe('fast');
    expect(plan.selected.id).toBe('fast');
    expect(plan.baselineNormalMin).toBeCloseTo(
      Math.min(...plan.candidates.map((c) => c.normalMinutes)),
      9
    );
    expect(plan.timeSavedMin).toBeCloseTo(
      Math.max(0, plan.baselineNormalMin - plan.selected.emergencyMinutes),
      9
    );
    expect(plan.timeSavedMin).toBeGreaterThan(0);
  });

  it('keeps an explicitly selected candidate while still ranking the best first', () => {
    const plan = buildRoutePlan(raws, false, {
      origin: ORIGIN,
      destination: DEST,
      selectedCandidateId: 'mid',
    });
    expect(plan).not.toBeNull();
    if (!plan) return;
    expect(plan.candidates[0].id).toBe('fast');
    expect(plan.candidates[0].recommended).toBe(true);
    expect(plan.selectedCandidateId).toBe('mid');
    expect(plan.selected.id).toBe('mid');
    expect(plan.candidates.find((c) => c.id === 'mid')?.recommended).toBe(false);
    expect(plan.timeSavedMin).toBeCloseTo(
      Math.max(0, plan.baselineNormalMin - plan.selected.emergencyMinutes),
      9
    );
  });

  it('falls back to the best candidate when the requested id is missing', () => {
    const plan = buildRoutePlan(raws, false, {
      origin: ORIGIN,
      destination: DEST,
      selectedCandidateId: 'does-not-exist',
    });
    expect(plan?.selectedCandidateId).toBe('fast');
  });

  it('re-scores under heavy traffic deterministically', () => {
    const normalPlan = buildRoutePlan(raws, false, { origin: ORIGIN, destination: DEST });
    const heavyPlan = buildRoutePlan(raws, true, { origin: ORIGIN, destination: DEST });
    expect(normalPlan).not.toBeNull();
    expect(heavyPlan).not.toBeNull();
    if (!normalPlan || !heavyPlan) return;

    expect(heavyPlan.heavyTraffic).toBe(true);
    expect(heavyPlan.candidates.map((c) => c.id).sort()).toEqual(['fast', 'mid', 'slow']);
    for (const heavyCandidate of heavyPlan.candidates) {
      const source = raws.find((r) => r.id === heavyCandidate.id)!;
      const expected = evaluateRawCandidate(source, true);
      expect(heavyCandidate.normalMinutes).toBeCloseTo(expected.normalMinutes, 9);
      expect(heavyCandidate.emergencyMinutes).toBeCloseTo(expected.emergencyMinutes, 9);
      expect(heavyCandidate.congestionFactor).toBeGreaterThanOrEqual(0.45);
    }
    const normalBaseline = normalPlan.baselineNormalMin;
    const heavyBaseline = heavyPlan.baselineNormalMin;
    expect(heavyBaseline).toBeGreaterThan(normalBaseline);
  });

  it('filters unusable candidates and returns null when none remain', () => {
    const unusable = [
      makeRaw('zero-distance', { distanceKm: 0 }),
      makeRaw('bad-coords', { coordinates: [[17.45, 78.38]] }),
      makeRaw('nan-duration', { durationMin: Number.NaN }),
    ];
    expect(buildRoutePlan(unusable, false, { origin: ORIGIN, destination: DEST })).toBeNull();
    expect(buildRoutePlan([], false, { origin: ORIGIN, destination: DEST })).toBeNull();

    const mixed = buildRoutePlan([...unusable, makeRaw('good')], false, {
      origin: ORIGIN,
      destination: DEST,
    });
    expect(mixed?.candidates.map((c) => c.id)).toEqual(['good']);
  });

  it('reevaluateRoutePlan re-scores without mutating the original plan', () => {
    const plan = buildRoutePlan(raws, false, {
      origin: ORIGIN,
      destination: DEST,
      selectedCandidateId: 'mid',
    });
    expect(plan).not.toBeNull();
    if (!plan) return;

    const heavy = reevaluateRoutePlan(plan, true);
    expect(plan.heavyTraffic).toBe(false);
    expect(heavy.heavyTraffic).toBe(true);
    expect(heavy.selectedCandidateId).toBe('mid');
    expect(heavy.candidates.map((c) => c.id).sort()).toEqual(['fast', 'mid', 'slow']);
    for (const candidate of heavy.candidates) {
      const expected = evaluateRawCandidate(makeRaw(candidate.id, candidate), true);
      expect(candidate.normalMinutes).toBeCloseTo(expected.normalMinutes, 9);
    }

    const switched = reevaluateRoutePlan(plan, false, 'slow');
    expect(switched.selectedCandidateId).toBe('slow');
    expect(switched.selected.id).toBe('slow');
  });
});

describe('simulated traffic signals', () => {
  it('places signals evenly by road distance and cycles red -> yellow -> green', () => {
    const signals = buildSimulatedSignals(LINE, 4.6);
    expect(signals).toHaveLength(4);
    expect(signals.map((s) => s.id)).toEqual(['SIG-1', 'SIG-2', 'SIG-3', 'SIG-4']);
    expect(signals.map((s) => s.name)).toEqual(['Signal 1', 'Signal 2', 'Signal 3', 'Signal 4']);
    expect(signals.map((s) => s.normalState)).toEqual(['red', 'yellow', 'green', 'red']);
    expect(signals.map((s) => s.state)).toEqual(['red', 'yellow', 'green', 'red']);
    expect(signals.map((s) => s.isGreen)).toEqual([false, false, true, false]);
    expect(signals.every((s) => s.simulated === true && s.preempted === false)).toBe(true);

    const total = polylineLengthKm(LINE);
    signals.forEach((signal, index) => {
      expect(signal.fraction).toBeCloseTo((index + 1) / 5, 9);
      expect(signal.distanceAlongRouteKm).toBeCloseTo((total * (index + 1)) / 5, 9);
      expect(signal.lat).toBeGreaterThanOrEqual(17.4);
      expect(signal.lat).toBeLessThanOrEqual(17.41);
      expect(signal.lng).toBeGreaterThanOrEqual(78.4);
      expect(signal.lng).toBeLessThanOrEqual(78.41);
    });
  });

  it('derives the signal count from route distance when not provided', () => {
    const total = polylineLengthKm(LINE);
    const signals = buildSimulatedSignals(LINE);
    expect(signals).toHaveLength(simulateSignalCount(total));
    expect(signals[0].fraction).toBeCloseTo(1 / (signals.length + 1), 9);
  });

  it('returns no signals for degenerate geometry', () => {
    expect(buildSimulatedSignals([])).toEqual([]);
    expect(buildSimulatedSignals([[17.4, 78.4]])).toEqual([]);
    expect(
      buildSimulatedSignals([
        [17.4, 78.4],
        [17.4, 78.4],
      ])
    ).toEqual([]);
  });

  it('preemptSignals sets every signal green without mutating the input', () => {
    const signals = buildSimulatedSignals(LINE, 4.6);
    const preempted = preemptSignals(signals);
    expect(preempted.every((s) => s.state === 'green' && s.isGreen && s.preempted)).toBe(true);
    expect(preempted.every((s) => s.simulated === true)).toBe(true);
    // Original array is untouched.
    expect(signals.map((s) => s.state)).toEqual(['red', 'yellow', 'green', 'red']);
    expect(signals.every((s) => s.preempted === false)).toBe(true);
    // Normal phase is remembered for restoration.
    expect(preempted.map((s) => s.normalState)).toEqual(['red', 'yellow', 'green', 'red']);
  });

  it('restoreSignals returns every signal to its normal cycle phase', () => {
    const signals = buildSimulatedSignals(LINE, 4.6);
    const restored = restoreSignals(preemptSignals(signals));
    expect(restored.map((s) => s.state)).toEqual(['red', 'yellow', 'green', 'red']);
    expect(restored.map((s) => s.isGreen)).toEqual([false, false, true, false]);
    expect(restored.every((s) => s.preempted === false)).toBe(true);
    // Restoring an already normal set is a no-op on state.
    expect(restoreSignals(signals).map((s) => s.state)).toEqual(['red', 'yellow', 'green', 'red']);
  });
});

describe('averageSampleSeparationKm', () => {
  it('is zero for identical geometries and large for divergent ones', () => {
    const a = LINE;
    const northLoop: [number, number][] = [
      [17.4, 78.4],
      [17.42, 78.405],
      [17.41, 78.41],
    ];
    expect(averageSampleSeparationKm(a, a)).toBeCloseTo(0, 9);
    expect(averageSampleSeparationKm(a, northLoop)).toBeGreaterThan(0.5);
  });

  it('measures a constant parallel offset', () => {
    const a: [number, number][] = [
      [17.4, 78.4],
      [17.4, 78.41],
    ];
    const b: [number, number][] = [
      [17.41, 78.4],
      [17.41, 78.41],
    ];
    const offset = haversineKm(17.4, 78.4, 17.41, 78.4);
    expect(averageSampleSeparationKm(a, b)).toBeCloseTo(offset, 2);
  });

  it('returns Infinity for degenerate polylines', () => {
    expect(averageSampleSeparationKm([], LINE)).toBe(Infinity);
    expect(averageSampleSeparationKm(LINE, [[17.4, 78.4]])).toBe(Infinity);
  });
});
