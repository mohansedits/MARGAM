import type { ReactNode } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Info,
  Loader2,
  MapPin,
  Navigation,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Siren,
  Square,
} from 'lucide-react';
import { useSim } from '../../context/SimulationContext';
import {
  EMERGENCY_VEHICLE_TYPES,
  EMERGENCY_VEHICLES,
} from '../../data/emergencyVehicles';
import { Card, Badge } from '../ui/Card';
import { cn } from '../../lib/utils';
import { VEHICLE_ICONS } from './vehicleMeta';

const selectClass =
  'mt-1 w-full min-w-0 rounded-xl border border-input fill-card px-3 py-2.5 text-xs sm:text-sm font-medium text-foreground shadow-soft focus:outline-none focus:ring-2 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-60';

const pickButtonClass =
  'inline-flex min-h-[2.5rem] w-full items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-center text-[11px] font-semibold leading-tight transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50';

function SectionTitle({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <h3
      id={id}
      className="text-[11px] font-bold uppercase tracking-wider text-fg-muted"
    >
      {children}
    </h3>
  );
}

export function EmergencyControlSidebar() {
  const {
    currentCity,
    startPoint,
    destPoint,
    setStartPoint,
    setDestPoint,
    pickMode,
    setPickMode,
    vehicleType,
    setVehicleType,
    phase,
    analyzing,
    heavyTraffic,
    simulateTraffic,
    routePlan,
    routingError,
    findRoute,
    startEmergency,
    pauseSimulation,
    resumeSimulation,
    stopSimulation,
    reset,
  } = useSim();

  const meta = EMERGENCY_VEHICLES[vehicleType];
  const isRunning = phase === 'running';
  const isPaused = phase === 'paused';
  const isLocked = isRunning || isPaused;
  const isStopped = phase === 'stopped';
  const isArrived = phase === 'arrived';

  // Start is available once a plan exists OR while the plan is loading (the
  // action awaits the in-flight OSRM request). It is blocked on routing errors
  // and while a run is already active.
  const canStart = !isLocked && !routingError && (routePlan !== null || analyzing);
  const canStop = isRunning || isPaused;

  const customStart = !currentCity.origins.some((o) => o.id === startPoint.id);
  const customDest = !currentCity.hospitals.some((h) => h.id === destPoint.id);

  let startHint: string;
  if (isRunning) {
    startHint = `${meta.unitName} is en route. Pause, stop or reset to change the run.`;
  } else if (isPaused) {
    startHint = `${meta.unitName} is paused. Use Resume or Stop Simulation.`;
  } else if (routingError) {
    startHint = 'Start is disabled until OSRM routing succeeds.';
  } else if (analyzing && !routePlan) {
    startHint = 'Planning with OSRM — Start Emergency will wait for the route.';
  } else if (isStopped) {
    startHint = 'Resumes the stopped run from its current progress.';
  } else if (isArrived) {
    startHint = 'Restarts the completed trip from the starting location.';
  } else if (routePlan) {
    startHint = `Dispatches ${meta.unitName} on the selected route (simulated).`;
  } else {
    startHint = 'Select a start and destination to enable dispatch.';
  }

  return (
    <Card id="emergency-controls" className="overflow-hidden">
      <div className="flex items-start gap-3 border-b border-border px-4 py-4">
        <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary-surface text-primary">
          <Siren className="size-4" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-bold tracking-tight text-foreground">Emergency Dispatch</h2>
          <p className="text-xs text-fg-muted">Simulated green-corridor controls</p>
        </div>
        <Badge tone="outline" className="shrink-0">
          Simulated
        </Badge>
      </div>

      <div className="divide-y divide-border">
        {/* Vehicle picker */}
        <section className="space-y-2.5 px-4 py-4" aria-labelledby="vehicle-picker-label">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <SectionTitle id="vehicle-picker-label">Emergency vehicle</SectionTitle>
            {isLocked && (
              <span className="text-[10px] font-medium text-fg-muted">Locked while active</span>
            )}
          </div>
          <div className="grid grid-cols-3 gap-2" role="group" aria-label="Emergency vehicle type">
            {EMERGENCY_VEHICLE_TYPES.map((type) => {
              const item = EMERGENCY_VEHICLES[type];
              const Icon = VEHICLE_ICONS[type];
              const active = vehicleType === type;
              return (
                <button
                  key={type}
                  type="button"
                  onClick={() => setVehicleType(type)}
                  disabled={isLocked}
                  aria-pressed={active}
                  title={`${item.label} — ${item.description}`}
                  className={cn(
                    'flex min-w-0 flex-col items-center gap-1 rounded-xl border-2 px-1.5 py-2.5 text-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50',
                    active
                      ? 'fill-card shadow-soft'
                      : 'border-border fill-surface text-fg-muted hover:bg-muted hover:text-foreground'
                  )}
                  style={
                    active
                      ? { borderColor: item.color, backgroundColor: `${item.color}12` }
                      : undefined
                  }
                >
                  <Icon
                    className="size-4 shrink-0"
                    style={active ? { color: item.color } : undefined}
                  />
                  <span className="text-[11px] font-bold leading-tight text-foreground">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-fg-muted">
            <span
              className="mt-1 size-2 shrink-0 rounded-full"
              style={{ backgroundColor: meta.color }}
            />
            <span className="min-w-0 break-words">
              Unit <strong className="font-semibold text-foreground">{meta.unitName}</strong> ·{' '}
              {meta.description}
            </span>
          </p>
        </section>

        {/* Route points */}
        <section className="space-y-3 px-4 py-4" aria-labelledby="locations-label">
          <SectionTitle id="locations-label">Route points</SectionTitle>

          <div>
            <label
              htmlFor="emergency-start-select"
              className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-fg-muted"
            >
              <span className="size-2 shrink-0 rounded-full bg-secondary" />
              Starting location
            </label>
            <select
              id="emergency-start-select"
              className={selectClass}
              value={startPoint.id}
              disabled={isLocked}
              onChange={(e) => {
                const found = currentCity.origins.find((o) => o.id === e.target.value);
                if (found) setStartPoint(found);
              }}
            >
              {currentCity.origins.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
              {customStart && (
                <option value={startPoint.id}>{startPoint.name} (map pick)</option>
              )}
            </select>
            <p className="mt-1 flex items-center gap-1 text-[11px] tabular-nums text-fg-muted">
              <MapPin className="size-3 shrink-0 text-secondary" />
              {startPoint.lat.toFixed(4)}, {startPoint.lng.toFixed(4)}
            </p>
          </div>

          <div>
            <label
              htmlFor="emergency-dest-select"
              className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-fg-muted"
            >
              <span className="size-2 shrink-0 rounded-full bg-danger" />
              Destination location
            </label>
            <select
              id="emergency-dest-select"
              className={selectClass}
              value={destPoint.id}
              disabled={isLocked}
              onChange={(e) => {
                const found = currentCity.hospitals.find((h) => h.id === e.target.value);
                if (found) setDestPoint(found);
              }}
            >
              {currentCity.hospitals.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
              {customDest && (
                <option value={destPoint.id}>{destPoint.name} (map pick)</option>
              )}
            </select>
            <p className="mt-1 flex items-center gap-1 text-[11px] tabular-nums text-fg-muted">
              <MapPin className="size-3 shrink-0 text-danger" />
              {destPoint.lat.toFixed(4)}, {destPoint.lng.toFixed(4)}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Pick route points on the map">
            <button
              type="button"
              onClick={() => setPickMode('start')}
              disabled={isLocked}
              aria-pressed={pickMode === 'start'}
              title="Click the map to set the vehicle starting location"
              className={cn(
                pickButtonClass,
                pickMode === 'start' && !isLocked
                  ? 'border-secondary fill-secondary text-secondary-foreground shadow-soft'
                  : 'border-border fill-card text-foreground hover:bg-muted'
              )}
            >
              <Navigation className="size-3.5 shrink-0" />
              Set start on map
            </button>
            <button
              type="button"
              onClick={() => setPickMode('dest')}
              disabled={isLocked}
              aria-pressed={pickMode === 'dest'}
              title="Click the map to set the destination (default click target)"
              className={cn(
                pickButtonClass,
                pickMode === 'dest' && !isLocked
                  ? 'border-danger fill-danger text-danger-foreground shadow-soft'
                  : 'border-border fill-card text-foreground hover:bg-muted'
              )}
            >
              <MapPin className="size-3.5 shrink-0" />
              Pick destination on map
            </button>
          </div>
          <p className="text-[11px] leading-relaxed text-fg-muted">
            {isLocked
              ? 'Route points are locked while the vehicle is en route or paused. Stop or reset the simulation to move them.'
              : pickMode === 'start'
                ? 'Click anywhere on the map to place the vehicle start location. Destination becomes the default click target again afterwards.'
                : 'Click anywhere on the map to set the destination (default). Or choose a preset above.'}
          </p>
        </section>

        {/* Routing status */}
        <section className="space-y-2.5 px-4 py-4" aria-label="Routing status">
          {analyzing && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-xl border border-border fill-surface px-3 py-2.5 text-xs font-medium text-foreground"
            >
              <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin text-primary" />
              <span className="min-w-0 break-words">Calculating route with OSRM…</span>
            </div>
          )}

          {!analyzing && routingError && (
            <div
              role="alert"
              className="space-y-2 rounded-xl border border-danger/40 fill-danger-surface px-3 py-2.5 text-xs"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-danger" />
                <div className="min-w-0">
                  <p className="font-bold text-foreground">Routing failed</p>
                  <p className="mt-0.5 break-words leading-relaxed text-foreground">{routingError}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void findRoute()}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-danger/40 fill-card px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <RefreshCw className="size-3.5 text-danger" />
                Retry routing
              </button>
            </div>
          )}

          {!analyzing && !routingError && routePlan && (
            <div className="flex items-start gap-2 rounded-xl border border-success/30 fill-success-surface px-3 py-2.5 text-xs">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" />
              <div className="min-w-0">
                <p className="font-bold text-foreground">Route ready · OSRM</p>
                <p className="mt-0.5 break-words leading-relaxed text-foreground">
                  {routePlan.selected.distanceKm.toFixed(1)} km ·{' '}
                  {routePlan.selected.emergencyMinutes.toFixed(1)} min corridor ETA (simulated)
                </p>
              </div>
            </div>
          )}

          {!analyzing && !routingError && !routePlan && (
            <div className="rounded-xl border border-border fill-surface px-3 py-2.5 text-xs leading-relaxed text-fg-muted">
              No route planned yet. Choose a starting location and destination.
            </div>
          )}
        </section>

        {/* Simulated traffic toggle */}
        <section className="px-4 py-4">
          <button
            type="button"
            onClick={simulateTraffic}
            disabled={isLocked}
            aria-pressed={heavyTraffic}
            title={
              isLocked
                ? 'Stop or reset the simulation to change traffic conditions'
                : 'Toggle simulated heavy congestion and re-rank candidate routes'
            }
            className={cn(
              'flex w-full items-start gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60',
              heavyTraffic
                ? 'border-warning/50 fill-warning-surface'
                : 'border-border fill-surface hover:bg-muted'
            )}
          >
            <span
              className={cn(
                'mt-0.5 grid size-5 shrink-0 place-items-center rounded-md border-2',
                heavyTraffic
                  ? 'border-warning bg-warning text-white'
                  : 'border-border-hover fill-card'
              )}
              aria-hidden="true"
            >
              {heavyTraffic && <Check className="size-3.5" strokeWidth={3} />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-foreground">
                Heavy traffic congestion
                <Badge tone={heavyTraffic ? 'warning' : 'muted'}>
                  {heavyTraffic ? 'On · simulated' : 'Off'}
                </Badge>
              </span>
              <span className="mt-1 block text-[11px] leading-relaxed text-fg-muted">
                Adds simulated congestion to normal-traffic estimates and re-ranks route candidates
                without a new network request.
              </span>
            </span>
          </button>
        </section>

        {/* Simulation actions */}
        <section className="space-y-2.5 px-4 py-4" aria-label="Simulation actions">
          <button
            type="button"
            onClick={() => void startEmergency()}
            disabled={!canStart}
            title={
              canStart
                ? 'Start the simulated emergency run on the selected route'
                : startHint
            }
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold text-white shadow-soft transition-all hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:brightness-100"
            style={{ backgroundColor: meta.color }}
          >
            <Play className="size-4 fill-current" />
            Start Emergency
          </button>
          <p className="text-center text-[11px] leading-relaxed text-fg-muted">{startHint}</p>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={isPaused ? resumeSimulation : pauseSimulation}
              disabled={!(isRunning || isPaused)}
              title={
                isPaused
                  ? 'Resume the paused simulated run'
                  : 'Pause the simulated run (corridor state is held)'
              }
              className="inline-flex min-h-[2.5rem] items-center justify-center gap-1.5 rounded-xl border border-border fill-card px-3 py-2 text-xs font-bold text-foreground transition-colors hover:bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-card"
            >
              {isPaused ? (
                <Play className="size-3.5" />
              ) : (
                <Pause className="size-3.5" />
              )}
              {isPaused ? 'Resume' : 'Pause'}
            </button>
            <button
              type="button"
              onClick={stopSimulation}
              disabled={!canStop}
              title={
                canStop
                  ? 'Stop the run in place and restore simulated signals'
                  : 'Available while the vehicle is en route or paused'
              }
              className="inline-flex min-h-[2.5rem] items-center justify-center gap-1.5 rounded-xl border border-danger/40 fill-danger-surface px-3 py-2 text-xs font-bold text-foreground transition-colors hover:bg-danger-surface/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-danger-surface"
            >
              <Square className="size-3.5 text-danger" />
              Stop Simulation
            </button>
          </div>

          <button
            type="button"
            onClick={reset}
            title="Stop the run, clear the green corridor and re-plan the current route"
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-border fill-card px-3 py-2.5 text-xs font-bold text-foreground transition-colors hover:bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <RotateCcw className="size-3.5 text-primary" />
            Reset
          </button>
        </section>

        {/* Instructions */}
        <section className="px-4 py-4">
          <details className="group rounded-xl border border-border fill-surface px-3 py-2.5">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-bold text-foreground">
              <span className="inline-flex items-center gap-1.5">
                <Info className="size-3.5 shrink-0 text-secondary" />
                How it works
              </span>
              <span className="text-[10px] font-semibold uppercase tracking-wide text-fg-muted group-open:hidden">
                Show
              </span>
              <span className="hidden text-[10px] font-semibold uppercase tracking-wide text-fg-muted group-open:inline">
                Hide
              </span>
            </summary>
            <ol className="mt-2.5 list-decimal space-y-1.5 pl-4 text-[11px] leading-relaxed text-fg-muted marker:font-bold marker:text-primary">
              <li>
                Pick Ambulance, Fire Brigade or Police, then choose the starting location and
                destination — or click the map (destination is the default click target).
              </li>
              <li>
                OSRM returns real road geometry and up to four candidates are ranked using
                deterministic simulated congestion and signal delays.
              </li>
              <li>
                Start Emergency runs the unit along the selected road geometry and preempts
                simulated route signals to green.
              </li>
              <li>
                Pause, Resume or Stop Simulation at any time. Stop restores simulated signals;
                Reset clears the run and re-plans.
              </li>
            </ol>
            <p className="mt-2.5 rounded-lg border border-warning/30 fill-warning-surface px-2.5 py-2 text-[11px] leading-relaxed text-foreground">
              Simulation only. Traffic signals, congestion and travel times are simulated
              estimates — no live traffic data or real signal controllers are used.
            </p>
          </details>
        </section>
      </div>
    </Card>
  );
}
