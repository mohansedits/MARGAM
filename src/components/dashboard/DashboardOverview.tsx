import { useEffect, useState } from 'react';
import { Car, Activity, Clock, ShieldCheck, AlertTriangle, Gauge, Truck, Bus, Bike } from 'lucide-react';
import { useSim } from '../../context/SimulationContext';
import { useBackendStatus } from '../../hooks/useBackendStatus';
import { Card, CardHeader, MetricCard, Badge } from '../ui/Card';
import { cn } from '../../lib/utils';

const API_BASE = (import.meta.env.VITE_YOLO_API_URL || 'http://localhost:8000').replace(/\/$/, '');

type VisionStatus = {
  running: boolean;
  vehicle_count: number;
  unique_vehicle_count: number;
  fps: number;
  latency_ms: number;
  counts: Record<string, number>;
  message: string;
};

async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs = 5000
) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(input, { ...init, signal: controller.signal });
    return res;
  } finally {
    clearTimeout(id);
  }
}

export function DashboardOverview() {
  const { etaMin, corridor, blocked, heavyTraffic, signalsOnRoute, distanceKm, phase } = useSim();
  const backendStatus = useBackendStatus();

  const [status, setStatus] = useState<VisionStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [congestion, setCongestion] = useState<{ score: number; category: string } | null>(null);
  const [congestionLoading, setCongestionLoading] = useState(true);
  const [incidents, setIncidents] = useState<{ active: number; critical: number }>({
    active: 0,
    critical: 0,
  });
  const [incidentsLoading, setIncidentsLoading] = useState(true);

  useEffect(() => {
    let active = true;

    const loadStatus = async () => {
      try {
        const res = await fetchWithTimeout(`${API_BASE}/api/status`, {}, 4000);
        if (!res.ok) throw new Error('Backend not responding');
        const data = await res.json();
        if (active) setStatus(data);
      } catch {
        if (active) setStatus(null);
      } finally {
        if (active) setStatusLoading(false);
      }
    };

    const loadCongestion = async () => {
      try {
        const res = await fetchWithTimeout(`${API_BASE}/api/traffic/congestion`, {}, 4000);
        if (!res.ok) throw new Error('Congestion unavailable');
        const data = await res.json();
        if (active && data.success && data.congestion) {
          setCongestion({
            score: data.congestion.score,
            category: data.congestion.category,
          });
        }
      } catch {
        if (active) setCongestion(null);
      } finally {
        if (active) setCongestionLoading(false);
      }
    };

    const loadIncidents = async () => {
      try {
        const res = await fetchWithTimeout(`${API_BASE}/api/incidents`, {}, 4000);
        if (!res.ok) throw new Error('Incidents unavailable');
        const data = await res.json();
        if (active && data.success && Array.isArray(data.incidents)) {
          const activeList = data.incidents.filter((i: any) => !i.acknowledged);
          setIncidents({
            active: activeList.length,
            critical: activeList.filter((i: any) => i.severity === 'critical').length,
          });
        }
      } catch {
        if (active) setIncidents({ active: 0, critical: 0 });
      } finally {
        if (active) setIncidentsLoading(false);
      }
    };

    void loadStatus();
    void loadCongestion();
    void loadIncidents();

    return () => {
      active = false;
    };
  }, []);

  const greenSignals = signalsOnRoute.filter((s) => s.isGreen).length;

  const toneForCongestion = (score: number) => {
    if (score >= 75) return 'danger';
    if (score >= 50) return 'warning';
    if (score >= 25) return 'muted';
    return 'success';
  };

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {/* Live Vehicles */}
      <Card className="p-4 shadow-soft">
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2 text-[10px] font-bold text-fg-muted uppercase mb-1">
              <Car className="size-3.5 text-primary" />
              <span>Live Vehicles</span>
            </div>
            <div className="text-3xl font-bold tabular-nums text-foreground">
              {statusLoading ? '—' : status?.vehicle_count ?? 0}
            </div>
            <div className="text-xs text-fg-muted">
              {status?.running ? 'YOLO active' : 'No source loaded'}
            </div>
          </div>
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary-surface text-primary">
            <Activity className="size-4" />
          </div>
        </div>
      </Card>

      {/* Congestion Score */}
      <Card className="p-4 shadow-soft">
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2 text-[10px] font-bold text-fg-muted uppercase mb-1">
              <Gauge className="size-3.5 text-primary" />
              <span>Congestion Score</span>
            </div>
            <div className="text-3xl font-bold tabular-nums text-foreground">
              {congestionLoading || !congestion ? '—' : congestion.score.toFixed(0)}
            </div>
            <div className="text-xs text-fg-muted">
              {congestion?.category ?? '—'}
            </div>
          </div>
          <div className="flex h-8 w-8 items-center justify-center rounded-full">
            <span
              className={cn(
                'size-2.5 rounded-full',
                congestion
                  ? congestion.score >= 75
                    ? 'bg-danger'
                    : congestion.score >= 50
                      ? 'bg-warning'
                      : congestion.score >= 25
                        ? 'bg-muted'
                        : 'bg-success'
                  : 'bg-muted'
              )}
            />
          </div>
        </div>
      </Card>

      {/* ETA */}
      <Card className="p-4 shadow-soft">
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2 text-[10px] font-bold text-fg-muted uppercase mb-1">
              <Clock className="size-3.5 text-primary" />
              <span>Emergency ETA</span>
            </div>
            <div className="text-3xl font-bold tabular-nums text-foreground">
              {etaMin} min
            </div>
            <div className="text-xs text-fg-muted">{distanceKm.toFixed(1)} km remaining</div>
          </div>
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-success-surface text-success">
            <ShieldCheck className="size-4" />
          </div>
        </div>
      </Card>

      {/* Active Incidents */}
      <Card className="p-4 shadow-soft">
        <div className="flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2 text-[10px] font-bold text-fg-muted uppercase mb-1">
              <AlertTriangle className="size-3.5 text-danger" />
              <span>Active Incidents</span>
            </div>
            <div className="text-3xl font-bold tabular-nums text-foreground">
              {incidentsLoading ? '—' : incidents.active}
            </div>
            <div className="text-xs text-fg-muted">
              {incidents.critical > 0 ? `${incidents.critical} critical` : 'All clear'}
            </div>
          </div>
          <div className="flex h-8 w-8 items-center justify-center rounded-full">
            <span
              className={cn(
                'size-2.5 rounded-full',
                incidents.critical > 0
                  ? 'bg-danger animate-pulse'
                  : incidents.active > 0
                    ? 'bg-warning'
                    : 'bg-success'
              )}
            />
          </div>
        </div>
      </Card>

      {/* Vehicle Class Breakdown */}
      <Card className="lg:col-span-2 p-4 shadow-soft">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-bold text-foreground">Vehicle Mix (Current Frame)</h3>
          <Badge
            tone={statusLoading || !status ? 'muted' : status.running ? 'success' : 'muted'}
            dot
          >
            {statusLoading || !status ? 'Idle' : status.running ? 'Live' : 'Idle'}
          </Badge>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {[
            { label: 'Cars', key: 'car', icon: Car, color: 'text-primary' },
            { label: 'Motorcycles', key: 'motorcycle', icon: Bike, color: 'text-purple-600' },
            { label: 'Buses', key: 'bus', icon: Bus, color: 'text-amber-600' },
            { label: 'Trucks', key: 'truck', icon: Truck, color: 'text-danger' },
            { label: 'Bicycles', key: 'bicycle', icon: Bike, color: 'text-success' },
          ].map(({ label, key, icon: Icon, color }) => {
            const count = statusLoading || !status ? 0 : (status.counts[key] ?? 0);
            return (
              <div key={key} className="rounded-lg border border-border fill-surface p-3 shadow-soft">
                <div className="flex items-center justify-between mb-1">
                  <div className="flex items-center gap-2 text-[10px] font-semibold text-fg-muted">
                    <Icon className={`size-3.5 ${color}`} />
                    <span>{label}</span>
                  </div>
                  <div className="text-[10px] font-mono font-bold text-foreground">{count}</div>
                </div>
                <div className="h-1 w-full bg-border rounded-full">
                  <div
                    className="h-full bg-primary rounded-full transition-colors"
                    style={{
                      width: Math.min(100, (count / Math.max(1, status?.vehicle_count || 1)) * 100),
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
