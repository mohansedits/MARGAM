import type { ReactNode } from 'react';
import {
  Activity,
  ArrowRight,
  Gauge,
  MapPin,
  Radio,
  Route as RouteIcon,
} from 'lucide-react';
import {
  useSim,
  type AlertLevel,
} from '../../context/SimulationContext';
import { EMERGENCY_VEHICLES } from '../../data/emergencyVehicles';
import { Card, CardHeader, Badge } from '../ui/Card';
import { cn } from '../../lib/utils';
import { PHASE_META, VEHICLE_ICONS } from './vehicleMeta';

const ALERT_DOT: Record<AlertLevel, string> = {
  critical: 'bg-danger',
  warning: 'bg-warning',
  info: 'bg-secondary',
  blockage: 'bg-warning',
  success: 'bg-success',
};

function Stat({
  label,
  value,
  icon,
}: {
  label: string;
  value: string;
  icon: ReactNode;
}) {
  return (
    <div className="min-w-0 rounded-xl border border-border fill-surface px-3 py-2.5">
      <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-fg-muted">
        <span className="shrink-0 text-primary">{icon}</span>
        <span className="min-w-0 truncate">{label}</span>
      </div>
      <p className="mt-1 truncate text-sm font-bold tabular-nums text-foreground">{value}</p>
    </div>
  );
}

/**
 * Informational tracking HUD for the simulated emergency run. Action buttons
 * live in `EmergencyControlSidebar` so the controls exist in exactly one place.
 */
export function VehicleTrackingPanel() {
  const {
    vehicleType,
    phase,
    ambulance,
    progressPercent,
    remainingDistanceKm,
    speedKmh,
    signalsOnRoute,
    corridor,
    alerts,
    startPoint,
    destPoint,
    routePlan,
    analyzing,
    routingError,
  } = useSim();

  const meta = EMERGENCY_VEHICLES[vehicleType];
  const Icon = VEHICLE_ICONS[vehicleType];
  const phaseMeta = PHASE_META[phase];
  const pct = Math.round(progressPercent * 100);
  const greenCount = signalsOnRoute.filter((s) => s.isGreen).length;
  const speed = ambulance?.speedKmh ?? (phase === 'running' ? speedKmh : 0);
  const recentAlerts = alerts.slice(0, 5);
  const isArrived = phase === 'arrived';

  let hint: string;
  if (analyzing) {
    hint = 'Calculating route with OSRM… Position and metrics update once the route is ready.';
  } else if (routingError) {
    hint = 'No active route — resolve the routing error to track a vehicle.';
  } else if (!routePlan) {
    hint = 'No route planned yet.';
  } else if (phase === 'running') {
    hint = `Following OSRM road geometry at ${speedKmh} km/h.${
      corridor ? ' Simulated signals on the route are preempted to green.' : ''
    }`;
  } else if (phase === 'paused') {
    hint = 'Simulation paused. The corridor state is held until you resume or stop.';
  } else if (phase === 'stopped') {
    hint = 'Stopped mid-route. Start Emergency resumes from this point, or Reset clears the run and re-plans.';
  } else if (isArrived) {
    hint = `Arrived at ${destPoint.name}. Start Emergency restarts from the origin, or Reset re-plans.`;
  } else {
    hint = 'Route planned. Use Start Emergency in the control panel to dispatch the simulated unit.';
  }

  return (
    <Card id="vehicle-tracking">
      <CardHeader
        icon={<Activity className="size-5" />}
        title="Vehicle Tracking"
        sub="Position along the OSRM road geometry (simulated run)"
        right={
          <>
            <Badge tone={phaseMeta.tone} dot>
              {phaseMeta.label}
            </Badge>
            <Badge tone="outline">Simulated</Badge>
          </>
        }
      />
      <div className="space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className="grid size-9 shrink-0 place-items-center rounded-xl text-white shadow-soft"
              style={{ backgroundColor: meta.color }}
            >
              <Icon className="size-4" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-foreground">{meta.unitName}</p>
              <p className="truncate text-[11px] text-fg-muted">
                {meta.label} · {meta.description}
              </p>
            </div>
          </div>
          <div className="min-w-0 sm:text-right">
            {ambulance ? (
              <>
                <p className="text-[10px] font-bold uppercase tracking-wider text-fg-muted">
                  Current position
                </p>
                <p
                  className="font-mono text-xs font-semibold tabular-nums text-foreground"
                  data-testid="vehicle-position"
                >
                  {ambulance.lat.toFixed(5)}, {ambulance.lng.toFixed(5)}
                </p>
              </>
            ) : (
              <p className="text-[11px] font-medium text-fg-muted">
                Position appears once dispatched
              </p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <Stat
            label="Remaining distance"
            value={routePlan ? `${remainingDistanceKm.toFixed(1)} km` : '—'}
            icon={<RouteIcon className="size-3.5" />}
          />
          <Stat
            label="Progress"
            value={routePlan ? `${pct}%` : '—'}
            icon={<Activity className="size-3.5" />}
          />
          <Stat
            label="Current speed"
            value={routePlan ? `${speed} km/h` : '—'}
            icon={<Gauge className="size-3.5" />}
          />
          <Stat
            label="Signals green"
            value={signalsOnRoute.length > 0 ? `${greenCount} / ${signalsOnRoute.length}` : '—'}
            icon={<Radio className="size-3.5" />}
          />
        </div>

        <div>
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] font-medium text-fg-muted">
            <span className="inline-flex min-w-0 max-w-full items-center gap-1.5">
              <MapPin className="size-3.5 shrink-0 text-secondary" />
              <span className="min-w-0 truncate">{startPoint.name}</span>
              <ArrowRight className="size-3.5 shrink-0" />
              <span className="min-w-0 truncate text-foreground">{destPoint.name}</span>
            </span>
            <span className="shrink-0 tabular-nums">
              {routePlan ? `${pct}% complete` : 'Awaiting route'}
            </span>
          </div>
          <div
            role="progressbar"
            aria-label="Simulated vehicle progress along the route"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
            className="h-2.5 w-full overflow-hidden rounded-full bg-muted"
          >
            <div
              className="h-full rounded-full transition-[width] duration-150 ease-linear"
              style={{
                width: `${Math.max(0, Math.min(100, progressPercent * 100))}%`,
                backgroundColor: meta.color,
              }}
            />
          </div>
        </div>

        <p className="text-xs leading-relaxed text-fg-muted">{hint}</p>

        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-fg-muted">
              Recent activity
            </h3>
            <span className="text-[10px] text-fg-muted">Latest {recentAlerts.length} events</span>
          </div>
          <ul
            className="max-h-40 space-y-1.5 overflow-y-auto pr-1"
            aria-label="Recent simulation events"
          >
            {recentAlerts.map((alert) => (
              <li
                key={alert.id}
                className="flex min-w-0 items-start gap-2 rounded-lg border border-border fill-surface px-2.5 py-1.5 text-[11px] leading-relaxed"
              >
                <span
                  className={cn('mt-1.5 size-1.5 shrink-0 rounded-full', ALERT_DOT[alert.level])}
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1 break-words text-foreground">{alert.text}</span>
                <span className="shrink-0 whitespace-nowrap font-mono text-[10px] text-fg-muted">
                  {alert.time}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Card>
  );
}
