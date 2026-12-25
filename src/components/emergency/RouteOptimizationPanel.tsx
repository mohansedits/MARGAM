import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  Info,
  Loader2,
  Milestone,
  RefreshCw,
  Route as RouteIcon,
  TrendingDown,
  Zap,
} from 'lucide-react';
import { useSim } from '../../context/SimulationContext';
import { Card, CardHeader, Badge, MetricCard } from '../ui/Card';
import { cn } from '../../lib/utils';

function CandidateStat({
  label,
  value,
  strong,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <div className="min-w-0">
      <p className="truncate text-[10px] font-semibold uppercase tracking-wide text-fg-muted">
        {label}
      </p>
      <p
        className={cn(
          'break-words tabular-nums text-foreground',
          strong ? 'text-xs font-extrabold' : 'text-xs font-semibold'
        )}
      >
        {value}
      </p>
    </div>
  );
}

/**
 * Route comparison panel for the Emergency Corridor. Shows OSRM-derived
 * candidates ranked by the deterministic simulated corridor model. Every
 * numeric estimate is explicitly labelled as simulated.
 */
export function RouteOptimizationPanel() {
  const {
    routePlan,
    analyzing,
    routingError,
    findRoute,
    selectCandidate,
    phase,
    heavyTraffic,
  } = useSim();

  const isLocked = phase === 'running' || phase === 'paused';

  return (
    <Card id="route-optimization">
      <CardHeader
        icon={<RouteIcon className="size-5" />}
        title="Route Optimization"
        sub="OSRM road routes compared with simulated congestion and signal delays"
        right={
          <>
            {heavyTraffic && (
              <Badge tone="warning" dot>
                Heavy Traffic (Sim)
              </Badge>
            )}
            <Badge tone="outline">Simulated Metrics</Badge>
          </>
        }
      />
      <div className="space-y-4 p-4 sm:p-5" aria-busy={analyzing}>
        {analyzing && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-xl border border-border fill-surface px-3 py-2.5 text-xs font-medium text-foreground"
          >
            <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin text-primary" />
            <span className="min-w-0 break-words">
              {routePlan
                ? 'Recalculating route candidates with OSRM…'
                : 'Calculating route with OSRM… This usually takes a few seconds.'}
            </span>
          </div>
        )}

        {routingError && !analyzing ? (
          <div
            role="alert"
            className="space-y-3 rounded-xl border border-danger/40 fill-danger-surface px-4 py-4 text-foreground"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 size-5 shrink-0 text-danger" />
              <div className="min-w-0">
                <p className="text-sm font-bold">Unable to calculate a route</p>
                <p className="mt-1 break-words text-xs leading-relaxed text-foreground">
                  {routingError}
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-fg-muted">
                  The Emergency Corridor uses OSRM road routing only — no straight-line or estimated
                  fallback route is drawn, and the simulation cannot start without a valid road
                  route.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void findRoute()}
                disabled={analyzing}
                className="inline-flex items-center gap-1.5 rounded-xl border border-danger/40 fill-card px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              >
                <RefreshCw className="size-3.5 text-danger" />
                Retry routing
              </button>
              <span className="text-[11px] leading-relaxed text-fg-muted">
                Check your internet connection and that router.project-osrm.org is reachable.
              </span>
            </div>
          </div>
        ) : !routePlan ? (
          !analyzing && (
            <div className="grid place-items-center rounded-xl border border-dashed border-border fill-surface px-4 py-8 text-center">
              <div className="max-w-md">
                <RouteIcon className="mx-auto size-8 text-fg-muted" />
                <p className="mt-2 text-sm font-bold text-foreground">No route available yet</p>
                <p className="mt-1 text-xs leading-relaxed text-fg-muted">
                  Choose a starting location and destination in the control panel, or click the map
                  to set the destination.
                </p>
              </div>
            </div>
          )
        ) : (
          <>
            {/* Origin -> destination */}
            <div className="flex flex-col gap-2 rounded-xl border border-border fill-surface px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold text-foreground">
                <span className="inline-flex min-w-0 items-center gap-1.5">
                  <span className="size-2 shrink-0 rounded-full bg-secondary" />
                  <span className="min-w-0 break-words">{routePlan.origin.name}</span>
                </span>
                <ArrowRight className="size-3.5 shrink-0 text-fg-muted" />
                <span className="inline-flex min-w-0 items-center gap-1.5">
                  <span className="size-2 shrink-0 rounded-full bg-danger" />
                  <span className="min-w-0 break-words">{routePlan.destination.name}</span>
                </span>
              </div>
              <Badge tone="blue" className="w-fit shrink-0">
                Road geometry: OSRM
              </Badge>
            </div>

            {/* Summary metrics */}
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <MetricCard
                label="Selected distance"
                value={`${routePlan.selected.distanceKm.toFixed(1)} km`}
                icon={<RouteIcon className="size-4" />}
              />
              <MetricCard
                label="Corridor ETA (simulated)"
                value={`${routePlan.selected.emergencyMinutes.toFixed(1)} min`}
                icon={<Zap className="size-4" />}
              />
              <MetricCard
                label="Time saved (simulated)"
                value={`${routePlan.timeSavedMin.toFixed(1)} min`}
                icon={<TrendingDown className="size-4" />}
              />
              <MetricCard
                label="Simulated signals"
                value={`${routePlan.selected.signalCount}`}
                icon={<Milestone className="size-4" />}
              />
            </div>
            <p className="text-[11px] leading-relaxed text-fg-muted">
              Time saved compares the selected corridor ETA (
              {routePlan.selected.emergencyMinutes.toFixed(1)} min) with the fastest simulated
              normal-traffic candidate ({routePlan.baselineNormalMin.toFixed(1)} min). Heavy
              traffic simulation is {routePlan.heavyTraffic ? 'on' : 'off'}.
            </p>

            {/* Candidate list */}
            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-[11px] font-bold uppercase tracking-wider text-fg-muted">
                  Candidate routes ({routePlan.candidates.length}) — ranked by simulated corridor
                  time
                </h3>
                {isLocked && (
                  <span className="text-[11px] font-medium text-fg-muted">
                    Selection locked while running or paused
                  </span>
                )}
              </div>
              <div className="space-y-2.5" role="group" aria-label="Route candidates">
                {routePlan.candidates.map((candidate) => {
                  const isSelected = candidate.id === routePlan.selectedCandidateId;
                  return (
                    <button
                      key={candidate.id}
                      type="button"
                      onClick={() => selectCandidate(candidate.id)}
                      disabled={isLocked}
                      aria-pressed={isSelected}
                      title={
                        isLocked
                          ? 'Stop or reset the simulation to change the selected route'
                          : `Use ${candidate.label}`
                      }
                      className={cn(
                        'block w-full min-w-0 rounded-xl border-2 px-3.5 py-3 text-left transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-70',
                        isSelected
                          ? 'fill-card shadow-soft'
                          : 'border-border fill-surface hover:border-border-hover hover:bg-muted'
                      )}
                      style={
                        isSelected
                          ? {
                              borderColor: candidate.color,
                              backgroundColor: `${candidate.color}0d`,
                            }
                          : undefined
                      }
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className="grid size-6 shrink-0 place-items-center rounded-md text-[11px] font-extrabold text-white"
                            style={{ backgroundColor: candidate.color }}
                            aria-label={`Rank ${candidate.rank}`}
                          >
                            {candidate.rank}
                          </span>
                          <span className="min-w-0">
                            <span className="block break-words text-sm font-bold text-foreground">
                              {candidate.label}
                            </span>
                            <span className="block break-words text-[11px] text-fg-muted">
                              {candidate.kind === 'direct'
                                ? 'Direct OSRM route'
                                : 'OSRM waypoint detour'}{' '}
                              · {candidate.steps.length} road steps
                            </span>
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {candidate.recommended && <Badge tone="success">Recommended</Badge>}
                          {isSelected && <Badge tone="primary">Selected</Badge>}
                        </div>
                      </div>

                      <div className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-1.5 sm:grid-cols-3">
                        <CandidateStat
                          label="Distance"
                          value={`${candidate.distanceKm.toFixed(1)} km`}
                        />
                        <CandidateStat
                          label="Corridor ETA (sim)"
                          value={`${candidate.emergencyMinutes.toFixed(1)} min`}
                          strong
                        />
                        <CandidateStat
                          label="Normal ETA (sim)"
                          value={`${candidate.normalMinutes.toFixed(1)} min`}
                        />
                        <CandidateStat
                          label="Saves vs normal (sim)"
                          value={`${candidate.timeSavedVsNormalMin.toFixed(1)} min`}
                        />
                        <CandidateStat
                          label="Signals (sim)"
                          value={`${candidate.signalCount} · congestion ${Math.round(
                            candidate.congestionFactor * 100
                          )}%`}
                        />
                        <CandidateStat
                          label="OSRM free-flow"
                          value={`${candidate.durationMin.toFixed(1)} min`}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
              {routePlan.candidates.length === 1 && (
                <p className="mt-2 text-[11px] leading-relaxed text-fg-muted">
                  OSRM returned a single distinct road route for this trip; alternative detours were
                  either too similar, too long, or unavailable.
                </p>
              )}
            </div>

            <p className="text-[10px] text-fg-muted">
              Planned{' '}
              {new Date(routePlan.generatedAt).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              })}{' '}
              · OSRM road geometry · deterministic simulated metrics
            </p>

            <details className="group rounded-xl border border-border fill-surface px-3.5 py-3">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-bold text-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <Info className="size-3.5 shrink-0 text-secondary" />
                  How these simulated estimates are calculated
                </span>
                <ChevronDown className="size-4 shrink-0 text-fg-muted transition-transform group-open:rotate-180" />
              </summary>
              <ul className="mt-2.5 list-disc space-y-1.5 pl-4 text-[11px] leading-relaxed text-fg-muted marker:text-primary">
                <li>
                  <strong className="font-semibold text-foreground">
                    Road geometry &amp; free-flow time:
                  </strong>{' '}
                  OSRM public driving API (router.project-osrm.org). The direct request asks for up
                  to 2 alternatives; two waypoint detours are offset perpendicular to the direct
                  path and rejected if ≤1.01×, &gt;2.4× or nearly identical to an existing route.
                </li>
                <li>
                  <strong className="font-semibold text-foreground">Simulated signals:</strong> one
                  per ~1.15 km of route, clamped to 1–8, placed by road distance along the geometry.
                </li>
                <li>
                  <strong className="font-semibold text-foreground">
                    Normal-traffic estimate (simulated):
                  </strong>{' '}
                  free-flow time plus a deterministic congestion factor (12–45%, or 45–95% with
                  heavy traffic on) and 22–62 s per simulated signal.
                </li>
                <li>
                  <strong className="font-semibold text-foreground">
                    Corridor estimate (simulated):
                  </strong>{' '}
                  free-flow time plus 20% of the congestion delay and ~4 s per simulated signal
                  (green corridor).
                </li>
                <li>
                  <strong className="font-semibold text-foreground">Ranking:</strong> lowest
                  simulated corridor ETA first. Values are deterministic for a given geometry and
                  are not live traffic measurements.
                </li>
              </ul>
            </details>
          </>
        )}
      </div>
    </Card>
  );
}
