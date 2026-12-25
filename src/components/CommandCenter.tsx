import { useEffect, useState, useCallback, useRef } from 'react';
import {
  Power,
  Pause,
  Play,
  Wifi,
  WifiOff,
  AlertCircle,
  Activity,
  Clock,
  Camera,
  StopCircle,
  RefreshCw,
} from 'lucide-react';
import { Card, CardHeader, Badge } from './ui/Card';

const API_BASE = (import.meta.env.VITE_YOLO_API_URL || 'http://localhost:8000').replace(/\/$/, '');

type VisionStatus = {
  running: boolean;
  source: string;
  vehicle_count: number;
  counts: Record<string, number>;
  fps: number;
  latency_ms: number;
  confidence: number;
  message: string;
  tracking_active?: boolean;
  tracked_count?: number;
  unique_vehicle_count?: number;
  unique_counts?: Record<string, number>;
  paused?: boolean;
};

async function fetchWithTimeout(input: RequestInfo | URL, init: RequestInit = {}, timeoutMs = 5000) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(input, { ...init, signal: controller.signal });
    return res;
  } finally {
    clearTimeout(id);
  }
}

async function apiPost(path: string): Promise<{ ok: boolean; data?: any; error?: string }> {
  try {
    const res = await fetchWithTimeout(`${API_BASE}${path}`, {
      method: 'POST',
    }, 5000);
    const data = await res.json();
    return { ok: res.ok, data, error: res.ok ? undefined : data.detail || 'Request failed' };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Request failed' };
  }
}

function StatusPill({ label, value, tone }: { label: string; value: string; tone: 'success' | 'danger' | 'warning' | 'muted' }) {
  return (
    <div className="flex items-center gap-1">
      <Badge tone={tone} dot>
        {value}
      </Badge>
      <span className="text-xs text-fg-muted">{label}</span>
    </div>
  );
}

export function CommandCenter() {
  const [status, setStatus] = useState<VisionStatus | null>(null);
  const [backendHealth, setBackendHealth] = useState<'unknown' | 'healthy' | 'unhealthy'>('unknown');
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState<Set<string>>(new Set());
  const pollRef = useRef<number | null>(null);
  const healthRef = useRef<number | null>(null);

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetchWithTimeout(`${API_BASE}/api/status`, {}, 4000);
      if (!res.ok) throw new Error('Backend not responding');
      const data = await res.json();
      if (data) {
        setStatus(data as VisionStatus);
        setLastUpdate(new Date());
        setError(null);
      }
    } catch {
      setError('Cannot reach YOLO backend');
    }
  }, []);

  const fetchHealth = useCallback(async () => {
    try {
      const res = await fetchWithTimeout(`${API_BASE}/api/health`, {}, 3000);
      if (!res.ok) throw new Error('Health check failed');
      const data = await res.json();
      setBackendHealth(data?.ok ? 'healthy' : 'unhealthy');
    } catch {
      setBackendHealth('unhealthy');
    }
  }, []);

  const handleAction = async (path: string, label: string) => {
    setActionLoading((prev) => new Set(prev).add(label));
    try {
      const result = await apiPost(path);
      if (result.ok) {
        setError(null);
        await fetchStatus();
      } else {
        setError(result.error || `Failed to ${label.toLowerCase()}`);
      }
    } finally {
      setActionLoading((prev) => {
        const next = new Set(prev);
        next.delete(label);
        return next;
      });
    }
  };

  useEffect(() => {
    fetchStatus();
    fetchHealth();
    pollRef.current = window.setInterval(fetchStatus, 2000);
    healthRef.current = window.setInterval(fetchHealth, 5000);
    return () => {
      if (pollRef.current) window.clearInterval(pollRef.current);
      if (healthRef.current) window.clearInterval(healthRef.current);
    };
  }, [fetchStatus, fetchHealth]);

  const isRunning = status?.running === true;
  const isPaused = status?.paused === true;
  const isConnected = backendHealth === 'healthy';

  return (
    <Card className="overflow-hidden shadow-soft">
      <CardHeader
        icon={<Activity className="size-5" />}
        title="Traffic Command Center"
        sub="Live monitoring, playback control, and system status"
        right={
          <div className="flex items-center gap-2">
            <StatusPill
              label={isConnected ? 'Backend Online' : 'Backend Offline'}
              value={isConnected ? 'Online' : 'Offline'}
              tone={isConnected ? 'success' : 'danger'}
            />
            <StatusPill
              label={isRunning ? (isPaused ? 'Paused' : 'Running') : 'Stopped'}
              value={isRunning ? (isPaused ? 'PAUSED' : 'RUNNING') : 'STOPPED'}
              tone={isRunning ? (isPaused ? 'warning' : 'success') : 'danger'}
            />
          </div>
        }
      />
      <div className="p-4 sm:p-5">
        {/* Status Row */}
        <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6 mb-6">
          <div className="rounded-lg border border-border fill-card p-3 shadow-soft">
            <div className="flex items-center gap-2 text-xs text-fg-muted mb-1">
              <Camera className="size-4" />
              <span>Video Source</span>
            </div>
            <div className="text-lg font-bold tabular-nums text-foreground">
              {status?.source || 'None'}
            </div>
            <div className="text-[11px] text-fg-muted">
              {isRunning ? 'Active' : 'No source loaded'}
            </div>
          </div>
          <div className="rounded-lg border border-border fill-card p-3 shadow-soft">
            <div className="flex items-center gap-2 text-xs text-fg-muted mb-1">
              <Activity className="size-4" />
              <span>Vehicles (Frame)</span>
            </div>
            <div className="text-3xl font-bold tabular-nums text-foreground">
              {status?.vehicle_count ?? 0}
            </div>
            <div className="text-[11px] text-fg-muted">
              {isPaused ? 'Paused' : 'Live detection'}
            </div>
          </div>
          <div className="rounded-lg border border-border fill-card p-3 shadow-soft">
            <div className="flex items-center gap-2 text-xs text-fg-muted mb-1">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width={16}
                height={16}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
              <span>Unique (Session)</span>
            </div>
            <div className="text-3xl font-bold tabular-nums text-foreground">
              {status?.unique_vehicle_count ?? 0}
            </div>
            <div className="text-[11px] text-fg-muted">Tracked once per ID</div>
          </div>
          <div className="rounded-lg border border-border fill-card p-3 shadow-soft">
            <div className="flex items-center gap-2 text-xs text-fg-muted mb-1">
              <Clock className="size-4" />
              <span>Inference Latency</span>
            </div>
            <div className="text-3xl font-bold tabular-nums text-foreground">
              {status?.latency_ms ?? 0}ms
            </div>
            <div className="text-[11px] text-fg-muted">{status?.fps ?? 0} FPS</div>
          </div>
          <div className="rounded-lg border border-border fill-card p-3 shadow-soft">
            <div className="flex items-center gap-2 text-xs text-fg-muted mb-1">
              <RefreshCw className="size-4" />
              <span>Last Update</span>
            </div>
            <div className="text-lg font-bold tabular-nums text-foreground">
              {lastUpdate ? lastUpdate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—'}
            </div>
            <div className="text-[11px] text-fg-muted">
              {isConnected ? 'Live' : 'Offline'}
            </div>
          </div>
          <div className="rounded-lg border border-border fill-card p-3 shadow-soft">
            <div className="flex items-center gap-2 text-xs text-fg-muted mb-1">
              <AlertCircle className="size-4" />
              <span>Message</span>
            </div>
            <div className="text-sm font-medium text-foreground">{status?.message || '—'}</div>
          </div>
        </div>

        {/* Controls Row */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-fg-muted">Playback Control</span>
          </div>
          <div className="flex items-center gap-2">
            {!isRunning && (
              <button
                onClick={() => handleAction('/api/control/start', 'Start')}
                disabled={actionLoading.has('Start') || !isConnected}
                className="inline-flex items-center gap-2 rounded-lg fill-primary text-primary-foreground shadow-soft disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Play className="size-4" />
                {actionLoading.has('Start') ? 'Starting…' : 'Start'}
              </button>
            )}
            {isRunning && !isPaused && (
              <button
                onClick={() => handleAction('/api/control/pause', 'Pause')}
                disabled={actionLoading.has('Pause')}
                className="inline-flex items-center gap-2 rounded-lg fill-warning text-warning-foreground hover:bg-warning/90 disabled:opacity-50 disabled:cursor-not-allowed shadow-soft"
              >
                <Pause className="size-4" />
                {actionLoading.has('Pause') ? 'Pausing…' : 'Pause'}
              </button>
            )}
            {isRunning && isPaused && (
              <button
                onClick={() => handleAction('/api/control/resume', 'Resume')}
                disabled={actionLoading.has('Resume')}
                className="inline-flex items-center gap-2 rounded-lg fill-success text-success-foreground hover:bg-success/90 disabled:opacity-50 disabled:cursor-not-allowed shadow-soft"
              >
                <Play className="size-4" />
                {actionLoading.has('Resume') ? 'Resuming…' : 'Resume'}
              </button>
            )}
            {isRunning && (
              <button
                onClick={() => handleAction('/api/control/stop', 'Stop')}
                disabled={actionLoading.has('Stop')}
                className="inline-flex items-center gap-2 rounded-lg fill-danger text-danger-foreground hover:bg-danger/90 disabled:opacity-50 disabled:cursor-not-allowed shadow-soft"
              >
                <StopCircle className="size-4" />
                {actionLoading.has('Stop') ? 'Stopping…' : 'Stop'}
              </button>
            )}
          </div>
        </div>

        {/* Error Banner */}
        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-lg border border-danger/30 fill-danger-surface p-3 text-sm text-danger">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Quick Stats by Class */}
        {status && Object.keys(status.counts).some((k) => (status.counts as any)[k] > 0) && (
          <div className="mt-6">
            <h3 className="text-sm font-semibold text-fg-muted mb-3">Vehicles by Class (Current Frame)</h3>
            <div className="grid gap-2 sm:grid-cols-5">
              {['car', 'motorcycle', 'bus', 'truck', 'bicycle'].map((cls) => {
                const count = (status.counts as any)[cls] || 0;
                return (
                  <div key={cls} className="rounded-lg border border-border fill-card p-3 text-center shadow-soft">
                    <div className="text-[11px] text-fg-muted font-medium capitalize">{cls}</div>
                    <div className="text-2xl font-bold tabular-nums text-foreground">{count}</div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}
