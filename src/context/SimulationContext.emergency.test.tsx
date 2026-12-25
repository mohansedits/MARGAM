import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, waitFor, act, cleanup } from '@testing-library/react';
import { SimulationProvider, useSim } from './SimulationContext';
import type { EmergencyVehicleType } from '../data/emergencyVehicles';
import { OSRM_FIXTURES, createOsrmMockControl, installOsrmMock } from '../tests/osrmMock';

const mockFetch = globalThis.fetch as unknown as ReturnType<typeof vi.fn>;

let sim: ReturnType<typeof useSim>;

function Probe() {
  sim = useSim();
  return null;
}

function mount() {
  return render(
    <SimulationProvider>
      <Probe />
    </SimulationProvider>
  );
}

async function waitForPlanReady() {
  await waitFor(() => {
    expect(sim.analyzing).toBe(false);
    expect(sim.routePlan).not.toBeNull();
  });
}

let control: ReturnType<typeof createOsrmMockControl>;

beforeEach(() => {
  mockFetch.mockReset();
  control = createOsrmMockControl();
  installOsrmMock(mockFetch, control);
});

afterEach(() => {
  cleanup();
});

describe('Emergency Corridor simulation flow', () => {
  it('plans an OSRM route on mount and builds cycled simulated signals', async () => {
    mount();
    await waitForPlanReady();

    expect(sim.phase).toBe('idle');
    expect(sim.vehicleType).toBe('ambulance');
    expect(sim.pickMode).toBe('dest');
    expect(sim.routingError).toBeNull();
    expect(sim.corridor).toBe(false);
    expect(sim.heavyTraffic).toBe(false);

    const plan = sim.routePlan!;
    expect(plan.routingSource).toBe('osrm');
    expect(plan.simulatedMetrics).toBe(true);
    const ids = plan.candidates.map((c) => c.id);
    expect(ids).toHaveLength(4);
    expect(new Set(ids).size).toBe(4);
    expect(ids.filter((id) => id.startsWith('direct-')).sort()).toEqual([
      'direct-0',
      'direct-1',
    ]);
    const detours = plan.candidates.filter((c) => c.kind === 'detour');
    expect(detours).toHaveLength(2);
    expect(detours.every((c) => /^detour-(north|south|east|west)$/.test(c.id))).toBe(true);
    expect(detours.every((c) => c.label.endsWith('loop'))).toBe(true);
    // 4.0 km direct candidate scores best and is selected by default.
    expect(plan.selectedCandidateId).toBe('direct-0');
    expect(sim.selectedCandidateId).toBe('direct-0');
    expect(sim.routeCoordinates).toEqual(OSRM_FIXTURES.direct.coordinates);
    expect(sim.routeSteps.length).toBe(OSRM_FIXTURES.direct.steps);
    expect(sim.distanceKm).toBe(4);

    // 4.0 km -> 3 simulated signals cycling red, yellow, green.
    expect(sim.signalsOnRoute).toHaveLength(3);
    expect(sim.signalsOnRoute.map((s) => s.state)).toEqual(['red', 'yellow', 'green']);
    expect(sim.signalsOnRoute.every((s) => s.simulated && !s.preempted)).toBe(true);
    // One direct request (alternatives=2) plus two waypoint detour requests.
    expect(control.requests).toHaveLength(3);
  });

  it.each<[EmergencyVehicleType, string]>([
    ['ambulance', 'AMBULANCE-01'],
    ['fire', 'FIRE-01'],
    ['police', 'POLICE-01'],
  ])('runs the complete %s dispatch flow', async (type, unitName) => {
    mount();
    await waitForPlanReady();
    act(() => sim.setVehicleType(type));
    // Faster pacing keeps the movement/pause assertions quick in tests.
    act(() => sim.setSimPace(5));
    expect(sim.vehicleType).toBe(type);

    // Start selection is single-shot; pickMode returns to destination afterwards.
    act(() => sim.setPickMode('start'));
    expect(sim.pickMode).toBe('start');
    act(() => sim.setPinLocation('start', 17.46, 78.39));
    expect(sim.startPoint.name).toBe('Dropped start (17.4600, 78.3900)');
    expect(sim.pickMode).toBe('dest');
    await waitFor(() => {
      expect(sim.analyzing).toBe(false);
      expect(sim.routePlan?.origin.lat).toBeCloseTo(17.46, 6);
    });

    // Default map click sets the destination.
    act(() => sim.setPinLocation('dest', 17.42, 78.41));
    expect(sim.destPoint.name).toBe('Dropped destination (17.4200, 78.4100)');
    expect(sim.pickMode).toBe('dest');
    await waitFor(() => {
      expect(sim.analyzing).toBe(false);
      expect(sim.routePlan?.destination.lat).toBeCloseTo(17.42, 6);
    });
    expect(sim.phase).toBe('idle');

    // Dispatch: en route, corridor active, every simulated signal preempted green.
    await act(async () => {
      await sim.startEmergency();
    });
    expect(sim.phase).toBe('running');
    expect(sim.corridor).toBe(true);
    expect(sim.signalsOnRoute.length).toBeGreaterThan(0);
    expect(
      sim.signalsOnRoute.every((s) => s.state === 'green' && s.isGreen && s.preempted)
    ).toBe(true);
    expect(sim.alerts[0].text).toContain(unitName);
    expect(sim.ambulance).not.toBeNull();

    // Vehicle moves by road distance along the route geometry.
    await waitFor(() => expect(sim.progressPercent).toBeGreaterThan(0.02), {
      timeout: 2500,
    });
    const movingPos = sim.ambulance!;
    expect(movingPos.speedKmh).toBe(48);
    expect(Number.isFinite(movingPos.lat)).toBe(true);
    expect(Number.isFinite(movingPos.lng)).toBe(true);
    expect(sim.remainingDistanceKm).toBeLessThan(4);

    // Pause holds progress, corridor and preempted signals and locks mutations.
    act(() => sim.pauseSimulation());
    expect(sim.phase).toBe('paused');
    expect(sim.corridor).toBe(true);
    expect(sim.signalsOnRoute.every((s) => s.state === 'green')).toBe(true);
    expect(sim.ambulance!.speedKmh).toBe(0);
    const pausedProgress = sim.progressPercent;
    const otherType: EmergencyVehicleType = type === 'fire' ? 'police' : 'fire';
    const selectedBeforeLock = sim.selectedCandidateId;
    const otherCandidate = sim.routePlan!.candidates.find(
      (c) => c.id !== selectedBeforeLock
    )!;
    act(() => {
      sim.setVehicleType(otherType);
      sim.selectCandidate(otherCandidate.id);
      sim.setPinLocation('dest', 17.4, 78.4);
      sim.simulateTraffic();
      sim.setPickMode('start');
      sim.selectCity('mumbai');
    });
    expect(sim.vehicleType).toBe(type);
    expect(sim.selectedCandidateId).toBe(selectedBeforeLock);
    expect(sim.destPoint.lat).toBeCloseTo(17.42, 6);
    expect(sim.heavyTraffic).toBe(false);
    expect(sim.pickMode).toBe('dest');
    expect(sim.currentCity.id).toBe('hyderabad');
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(sim.progressPercent).toBe(pausedProgress);

    // Resume continues from the paused point.
    act(() => sim.resumeSimulation());
    expect(sim.phase).toBe('running');
    await waitFor(() => expect(sim.progressPercent).toBeGreaterThan(pausedProgress), {
      timeout: 2500,
    });

    // Stop: corridor off, signals restored to normal cycle, progress retained.
    act(() => sim.stopSimulation());
    expect(sim.phase).toBe('stopped');
    expect(sim.corridor).toBe(false);
    expect(sim.signalsOnRoute.every((s) => !s.preempted)).toBe(true);
    expect(sim.signalsOnRoute.map((s) => s.state)).toEqual(
      sim.signalsOnRoute.map((s) => s.normalState)
    );
    expect(sim.signalsOnRoute.map((s) => s.state)).toEqual(['red', 'yellow', 'green']);
    const stoppedProgress = sim.progressPercent;
    expect(stoppedProgress).toBeGreaterThan(0);
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(sim.progressPercent).toBe(stoppedProgress);

    // Start from stopped resumes in place (does not restart at the origin).
    await act(async () => {
      await sim.startEmergency();
    });
    expect(sim.phase).toBe('running');
    expect(sim.corridor).toBe(true);
    expect(sim.progressPercent).toBeGreaterThanOrEqual(stoppedProgress);
    expect(sim.signalsOnRoute.every((s) => s.state === 'green' && s.preempted)).toBe(true);

    // Reset: idle, cleared run, normal signals, heavy traffic off, re-planned.
    const requestsBeforeReset = control.requests.length;
    act(() => sim.reset());
    expect(sim.phase).toBe('idle');
    expect(sim.progressPercent).toBe(0);
    expect(sim.corridor).toBe(false);
    expect(sim.heavyTraffic).toBe(false);
    expect(sim.pickMode).toBe('dest');
    expect(sim.vehicleType).toBe(type);
    expect(sim.signalsOnRoute.every((s) => !s.preempted)).toBe(true);
    await waitForPlanReady();
    expect(control.requests.length).toBe(requestsBeforeReset + 3);
  });

  it('re-ranks under heavy traffic without refetching and supports candidate selection', async () => {
    mount();
    await waitForPlanReady();
    const initialPlan = sim.routePlan!;
    const initialRequests = control.requests.length;
    expect(initialPlan.candidates).toHaveLength(4);
    expect(initialPlan.candidates[0].recommended).toBe(true);

    act(() => sim.simulateTraffic());
    expect(sim.heavyTraffic).toBe(true);
    expect(control.requests.length).toBe(initialRequests);
    expect(sim.routePlan).not.toBe(initialPlan);
    expect(sim.routePlan!.heavyTraffic).toBe(true);
    expect(sim.routePlan!.candidates).toHaveLength(4);
    expect(sim.routePlan!.candidates.every((c) => c.congestionFactor >= 0.45)).toBe(true);
    expect(sim.analyzing).toBe(false);

    // Selecting another candidate swaps geometry/signals without a new request.
    const target = sim.routePlan!.candidates.find(
      (c) => c.id !== sim.selectedCandidateId
    )!;
    act(() => sim.selectCandidate(target.id));
    expect(sim.selectedCandidateId).toBe(target.id);
    expect(sim.routePlan!.selected.id).toBe(target.id);
    expect(sim.routeCoordinates).toEqual(target.coordinates);
    expect(sim.phase).toBe('idle');
    expect(sim.corridor).toBe(false);
    expect(control.requests.length).toBe(initialRequests);
    expect(sim.signalsOnRoute.every((s) => !s.preempted)).toBe(true);
    expect(sim.signalsOnRoute).toHaveLength(
      target.signalCount
    );
    expect(sim.distanceKm).toBe(target.distanceKm);

    // Unknown ids are ignored.
    act(() => sim.selectCandidate('missing-id'));
    expect(sim.selectedCandidateId).toBe(target.id);

    // Turning heavy traffic back off re-scores to lighter congestion.
    act(() => sim.simulateTraffic());
    expect(sim.heavyTraffic).toBe(false);
    expect(sim.routePlan!.candidates.every((c) => c.congestionFactor <= 0.45)).toBe(true);
    expect(control.requests.length).toBe(initialRequests);
  });

  it('arrives at the destination, restores signals and restarts from the origin', async () => {
    mount();
    await waitForPlanReady();
    act(() => sim.setSimPace(100));

    await act(async () => {
      await sim.startEmergency();
    });
    expect(sim.phase).toBe('running');

    await waitFor(() => expect(sim.phase).toBe('arrived'), { timeout: 3000 });
    expect(sim.progressPercent).toBe(1);
    expect(sim.remainingDistanceKm).toBe(0);
    expect(sim.corridor).toBe(false);
    expect(sim.signalsOnRoute.every((s) => !s.preempted)).toBe(true);
    expect(sim.ambulance).not.toBeNull();
    expect(sim.alerts[0].text).toContain('arrived at');

    // Starting from arrived restarts at the origin with the corridor re-engaged.
    await act(async () => {
      await sim.startEmergency();
    });
    expect(sim.phase).toBe('running');
    expect(sim.progressPercent).toBeLessThan(0.5);
    expect(sim.corridor).toBe(true);
    expect(sim.signalsOnRoute.every((s) => s.state === 'green' && s.preempted)).toBe(true);

    // Stopping then switching vehicle type resets leftover run progress.
    act(() => sim.stopSimulation());
    expect(sim.phase).toBe('stopped');
    act(() => sim.setVehicleType('police'));
    expect(sim.vehicleType).toBe('police');
    expect(sim.phase).toBe('idle');
    expect(sim.progressPercent).toBe(0);
    expect(sim.corridor).toBe(false);
    expect(sim.signalsOnRoute.every((s) => !s.preempted)).toBe(true);
  });

  it('ignores duplicate dispatch calls while already running', async () => {
    mount();
    await waitForPlanReady();
    await act(async () => {
      await Promise.all([sim.startEmergency(), sim.startEmergency()]);
    });
    expect(sim.phase).toBe('running');
    expect(sim.alerts.filter((a) => a.text.includes('dispatched'))).toHaveLength(1);
    expect(sim.corridor).toBe(true);
    act(() => sim.reset());
  });

  it('surfaces OSRM failures, clears the route and blocks starting until retry succeeds', async () => {
    mount();
    await waitForPlanReady();
    const requestsBeforeFailure = control.requests.length;

    control.fail = true;
    act(() => sim.setPinLocation('dest', 17.42, 78.41));
    await waitFor(() => {
      expect(sim.analyzing).toBe(false);
      expect(sim.routingError).not.toBeNull();
    });
    expect(sim.routingError).toContain('Unable to reach the routing service');
    // No route, no signals, no fallback geometry: the simulation is idle.
    expect(sim.routePlan).toBeNull();
    expect(sim.selectedCandidateId).toBeNull();
    expect(sim.routeCoordinates).toBeNull();
    expect(sim.routeSteps).toEqual([]);
    expect(sim.signalsOnRoute).toEqual([]);
    expect(sim.phase).toBe('idle');
    expect(sim.corridor).toBe(false);
    expect(sim.alerts[0].level).toBe('critical');
    expect(sim.alerts[0].text).toContain('Routing failed');
    expect(sim.banner?.tone).toBe('danger');
    // Only the failed direct request ran; detours are skipped.
    expect(control.requests.length).toBe(requestsBeforeFailure + 1);

    // Start Emergency must not dispatch or silently plan while an error is active.
    const requestsDuringError = control.requests.length;
    await act(async () => {
      await sim.startEmergency();
    });
    expect(sim.phase).toBe('idle');
    expect(sim.corridor).toBe(false);
    expect(sim.routePlan).toBeNull();
    expect(control.requests.length).toBe(requestsDuringError);
    expect(sim.banner?.text).toContain('Cannot start');

    // Retry once OSRM is reachable again.
    control.fail = false;
    await act(async () => {
      await sim.findRoute();
    });
    await waitFor(() => {
      expect(sim.analyzing).toBe(false);
      expect(sim.routingError).toBeNull();
      expect(sim.routePlan).not.toBeNull();
    });
    expect(sim.routePlan!.destination.lat).toBeCloseTo(17.42, 6);
    expect(sim.signalsOnRoute.length).toBeGreaterThan(0);
    expect(control.requests.length).toBe(requestsDuringError + 3);

    // Starting now works.
    await act(async () => {
      await sim.startEmergency();
    });
    expect(sim.phase).toBe('running');
    act(() => sim.reset());
  });

  it('waits for an in-flight initial OSRM plan when Start Emergency is pressed early', async () => {
    let release!: () => void;
    control.pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    mount();
    expect(sim.analyzing).toBe(true);
    expect(sim.routePlan).toBeNull();
    expect(sim.phase).toBe('idle');

    let startPromise!: Promise<void>;
    act(() => {
      startPromise = sim.startEmergency();
    });
    // Still waiting on OSRM: nothing has been dispatched or duplicated, and
    // only the direct request has been sent (detours follow a direct success).
    expect(sim.phase).toBe('idle');
    expect(sim.corridor).toBe(false);
    expect(control.requests).toHaveLength(1);

    await act(async () => {
      release();
      await startPromise;
    });

    expect(sim.analyzing).toBe(false);
    expect(sim.routingError).toBeNull();
    expect(sim.phase).toBe('running');
    expect(sim.corridor).toBe(true);
    expect(sim.progressPercent).toBe(0);
    expect(sim.signalsOnRoute).toHaveLength(3);
    expect(sim.signalsOnRoute.every((s) => s.state === 'green' && s.preempted)).toBe(true);
    expect(sim.alerts.filter((a) => a.text.includes('dispatched'))).toHaveLength(1);
    // Starting early reused the in-flight plan instead of replanning.
    expect(control.requests).toHaveLength(3);
    act(() => sim.reset());
  });

  it('blocks Start Emergency with a banner when the awaited initial OSRM plan fails', async () => {
    let release!: () => void;
    control.pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    control.fail = true;
    mount();
    expect(sim.analyzing).toBe(true);

    let startPromise!: Promise<void>;
    act(() => {
      startPromise = sim.startEmergency();
    });

    await act(async () => {
      release();
      await startPromise;
    });

    expect(sim.analyzing).toBe(false);
    expect(sim.routingError).toContain('Unable to reach the routing service');
    expect(sim.phase).toBe('idle');
    expect(sim.corridor).toBe(false);
    expect(sim.routePlan).toBeNull();
    expect(sim.routeCoordinates).toBeNull();
    expect(sim.signalsOnRoute).toEqual([]);
    expect(sim.banner?.tone).toBe('danger');
    expect(sim.banner?.text).toContain('Cannot start');
    // Only the direct request ran before failing; no detours and no retry loop.
    expect(control.requests).toHaveLength(1);
  });
});
