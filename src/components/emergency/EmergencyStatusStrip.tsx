import {
  AlertTriangle,
  CheckCircle2,
  Info,
  Loader2,
  Pause,
  RefreshCw,
  Siren,
  Square,
} from 'lucide-react';
import { useSim } from '../../context/SimulationContext';
import { EMERGENCY_VEHICLES } from '../../data/emergencyVehicles';
import { cn } from '../../lib/utils';

type StripTone = 'info' | 'success' | 'warning' | 'danger';

const TONE_STYLES: Record<StripTone, string> = {
  info: 'border-border fill-card',
  success: 'border-success/30 fill-success-surface',
  warning: 'border-warning/40 fill-warning-surface',
  danger: 'border-danger/40 fill-danger-surface',
};

const ICON_STYLES: Record<StripTone, string> = {
  info: 'text-primary',
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-danger',
};

/**
 * One-line context banner above the emergency map. Purely derived from the
 * live simulation state so it never shows stale action messages.
 */
export function EmergencyStatusStrip() {
  const {
    phase,
    analyzing,
    routingError,
    routePlan,
    vehicleType,
    progressPercent,
    corridor,
    heavyTraffic,
    findRoute,
    destPoint,
  } = useSim();

  const meta = EMERGENCY_VEHICLES[vehicleType];
  const pct = Math.round(progressPercent * 100);

  let tone: StripTone = 'info';
  let text: string;
  let icon = <Info className="size-4" />;

  if (routingError) {
    tone = 'danger';
    text = `Routing failed — ${routingError}`;
    icon = <AlertTriangle className="size-4" />;
  } else if (analyzing) {
    tone = 'info';
    text = 'Calculating route with OSRM…';
    icon = <Loader2 className="size-4 animate-spin" />;
  } else if (phase === 'running') {
    tone = 'success';
    text = `${meta.unitName} en route${corridor ? ' — simulated green corridor active' : ''}${
      heavyTraffic ? ' · heavy traffic (simulated)' : ''
    }.`;
    icon = <Siren className="size-4" />;
  } else if (phase === 'paused') {
    tone = 'warning';
    text = `${meta.unitName} paused at ${pct}% — corridor and simulated green signals are held.`;
    icon = <Pause className="size-4" />;
  } else if (phase === 'stopped') {
    tone = 'warning';
    text = `${meta.unitName} stopped at ${pct}% — simulated signals restored. Start Emergency resumes; Reset re-plans.`;
    icon = <Square className="size-4" />;
  } else if (phase === 'arrived') {
    tone = 'success';
    text = `${meta.label} arrived at ${destPoint.name}. Start Emergency restarts the trip; Reset re-plans.`;
    icon = <CheckCircle2 className="size-4" />;
  } else if (routePlan) {
    tone = 'success';
    const saved =
      routePlan.timeSavedMin > 0.05
        ? ` · ${routePlan.timeSavedMin.toFixed(1)} min faster than the normal route (simulated)`
        : '';
    text = `Route ready via OSRM — ${routePlan.selected.distanceKm.toFixed(1)} km · ${routePlan.selected.emergencyMinutes.toFixed(
      1
    )} min corridor ETA (simulated)${saved}${heavyTraffic ? ' · heavy traffic (simulated)' : ''}.`;
    icon = <CheckCircle2 className="size-4" />;
  } else {
    tone = 'info';
    text = 'Select a starting location and destination to plan a route with OSRM.';
    icon = <Info className="size-4" />;
  }

  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      aria-live={tone === 'danger' ? 'assertive' : 'polite'}
      data-testid="emergency-status"
      data-tone={tone}
      className={cn(
        'flex flex-wrap items-start justify-between gap-2 rounded-xl border px-3.5 py-2.5 shadow-soft',
        TONE_STYLES[tone]
      )}
    >
      <div className="flex min-w-0 flex-1 items-start gap-2">
        <span className={cn('mt-0.5 shrink-0', ICON_STYLES[tone])}>{icon}</span>
        <p className="min-w-0 break-words text-xs font-medium leading-relaxed text-foreground sm:text-sm">
          {text}
        </p>
      </div>
      {routingError && (
        <button
          type="button"
          onClick={() => void findRoute()}
          disabled={analyzing}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-danger/40 fill-card px-2.5 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
        >
          <RefreshCw className="size-3.5 text-danger" />
          Retry
        </button>
      )}
    </div>
  );
}
