import { Activity, ShieldCheck, Clock, Users } from 'lucide-react';
import { useSim } from '../../context/SimulationContext';
import { useBackendStatus } from '../../hooks/useBackendStatus';
import { Card, Badge } from '../ui/Card';
import { cn } from '../../lib/utils';

export function DashboardHeader() {
  const {
    phase,
    corridor,
    blocked,
    heavyTraffic,
    etaMin,
    distanceKm,
    signalsOnRoute,
  } = useSim();
  const backendStatus = useBackendStatus();

  const operationalState =
    phase === 'arrived'
      ? { label: 'Mission Complete', tone: 'success' as const }
      : blocked
        ? { label: 'Incident Detour Active', tone: 'danger' as const }
        : heavyTraffic
          ? { label: 'Congestion Detected', tone: 'warning' as const }
          : corridor
            ? { label: 'Green Corridor Active', tone: 'success' as const }
            : { label: 'Network Nominal', tone: 'primary' as const };

  const backendTone =
    backendStatus === 'connected' ? 'success'
      : backendStatus === 'disconnected' ? 'danger'
      : 'muted';

  const backendLabel =
    backendStatus === 'connected' ? 'Backend Online'
      : backendStatus === 'disconnected' ? 'Backend Offline'
      : 'Connecting…';

  return (
    <Card className="overflow-hidden shadow-soft">
      <div className="px-5 sm:px-6 pt-6 pb-4">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-primary mb-1">
              MARGAM Command Centre
            </p>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
              Intelligent Traffic Operations
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Badge tone={operationalState.tone} dot className="whitespace-nowrap">
              {operationalState.label}
            </Badge>
            <Badge tone={backendTone} dot className="whitespace-nowrap">
              {backendLabel}
            </Badge>
          </div>
        </div>

        {/* Operational quick-read bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-xl border border-border fill-card p-3 shadow-soft">
            <div className="flex items-center justify-between mb-1">
              <span className="text-[10px] font-bold text-fg-muted uppercase">Route Distance</span>
              <Activity className="size-3.5 text-primary" />
            </div>
            <div className="text-lg font-bold tabular-nums text-foreground">
              {distanceKm.toFixed(1)} km
            </div>
          </div>
          <div className="rounded-xl border border-border fill-card p-3 shadow-soft">
            <div className="flex items-center justify-between mb-1">
              <span className="text-[10px] font-bold text-fg-muted uppercase">ETA</span>
              <Clock className="size-3.5 text-primary" />
            </div>
            <div className="text-lg font-bold tabular-nums text-foreground">
              {etaMin} min
            </div>
          </div>
          <div className="rounded-xl border border-border fill-card p-3 shadow-soft">
            <div className="flex items-center justify-between mb-1">
              <span className="text-[10px] font-bold text-fg-muted uppercase">Signals</span>
              <ShieldCheck className="size-3.5 text-primary" />
            </div>
            <div className="text-lg font-bold tabular-nums text-foreground">
              {signalsOnRoute.length}
            </div>
          </div>
          <div className="rounded-xl border border-border fill-card p-3 shadow-soft">
            <div className="flex items-center justify-between mb-1">
              <span className="text-[10px] font-bold text-fg-muted uppercase">Phase</span>
              <Users className="size-3.5 text-primary" />
            </div>
            <div className="text-lg font-bold tabular-nums text-foreground capitalize">
              {phase}
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}
