import { useEffect, useState, useCallback, useRef } from 'react';
import {
  AlertTriangle,
  AlertCircle,
  Info,
  Clock,
  Activity,
  Car,
  RefreshCw,
  Shield,
  CheckCircle2,
  WifiOff,
} from 'lucide-react';
import { Card, CardHeader, Badge, MetricCard } from './ui/Card';
import { authHeaders } from '../services/apiClient';

const API_BASE = (import.meta.env.VITE_YOLO_API_URL || 'http://localhost:8000').replace(/\/$/, '');

type Incident = {
  id: number;
  incident_type: string;
  severity: string;
  confidence: number;
  description: string;
  details: Record<string, any>;
  acknowledged: boolean;
  acknowledged_at: string | null;
  created_at: string;
};

type IncidentTypeInfo = {
  label: string;
  tone: 'danger' | 'warning' | 'primary' | 'muted';
  icon: React.ComponentType<{ className?: string }>;
};

const INCIDENT_TYPE_INFO: Record<string, IncidentTypeInfo> = {
  empty_detections: { label: 'Empty Detections', tone: 'primary', icon: AlertCircle },
  missing_tracks: { label: 'Missing Tracks', tone: 'primary', icon: AlertCircle },
  score_bounds: { label: 'Score Bounds', tone: 'muted', icon: Info },
  category_thresholds: { label: 'Category Threshold', tone: 'muted', icon: Info },
  roi_filtering: { label: 'ROI Filtering', tone: 'muted', icon: Info },
  ema_smoothing: { label: 'EMA Smoothing', tone: 'muted', icon: Info },
  density_trend: { label: 'Density Trend', tone: 'primary', icon: Activity },
  insufficient_observations: { label: 'Insufficient Observations', tone: 'warning', icon: AlertTriangle },
  stopped_vs_slow: { label: 'Stopped vs Slow', tone: 'warning', icon: Car },
  counting_line_crossings: { label: 'Counting Line Crossing', tone: 'primary', icon: Activity },
  duplicate_prevention: { label: 'Duplicate Prevention', tone: 'muted', icon: Info },
  source_session_reset: { label: 'Source/Session Reset', tone: 'primary', icon: Shield },
  track_history_cleanup: { label: 'Track History Cleanup', tone: 'muted', icon: Info },
  persistence_errors: { label: 'Persistence Error', tone: 'danger', icon: AlertTriangle },
  api_validation: { label: 'API Validation', tone: 'danger', icon: AlertTriangle },
  congestion_high: { label: 'High Congestion', tone: 'warning', icon: AlertTriangle },
  congestion_severe: { label: 'Severe Congestion', tone: 'danger', icon: AlertTriangle },
  stopped_traffic: { label: 'Stopped Traffic', tone: 'danger', icon: AlertTriangle },
  throughput_drop: { label: 'Throughput Drop', tone: 'warning', icon: Activity },
  density_change: { label: 'Density Change', tone: 'warning', icon: Activity },
  camera_disconnected: { label: 'Camera Disconnected', tone: 'danger', icon: WifiOff },
  stale_observations: { label: 'Stale Observations', tone: 'warning', icon: Clock },
  possible_stopped_traffic: { label: 'Possible Stopped Traffic', tone: 'danger', icon: AlertTriangle },
  possible_slowdown: { label: 'Possible Slowdown', tone: 'warning', icon: AlertTriangle },
};

const SEVERITY_INFO: Record<string, { label: string; tone: string }> = {
  critical: { label: 'Critical', tone: 'danger' },
  warning: { label: 'Warning', tone: 'warning' },
  info: { label: 'Info', tone: 'primary' },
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

export type IncidentMode = 'all' | 'active' | 'details' | 'history';

export function IncidentDetection({ mode = 'all' }: { mode?: IncidentMode }) {
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const pollRef = useRef<number | null>(null);

  const fetchIncidents = useCallback(async () => {
    try {
      const res = await fetchWithTimeout(`${API_BASE}/api/incidents`, {}, 5000);
      if (!res.ok) throw new Error('Failed to fetch incidents');
      const data = await res.json();
      if (data.success) {
        setIncidents(data.incidents || []);
        setError(null);
      } else {
        throw new Error('Invalid response');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load incidents');
    } finally {
      setLoading(false);
    }
  }, []);

  const acknowledgeIncident = useCallback(async (id: number) => {
    try {
      const res = await fetchWithTimeout(`${API_BASE}/api/incidents/${id}/acknowledge`, {
        method: 'POST',
        headers: authHeaders(),
      }, 5000);
      if (!res.ok) throw new Error('Failed to acknowledge incident');
      const data = await res.json();
      if (data.success) {
        setIncidents((prev) => prev.map((inc) => (inc.id === id ? { ...inc, acknowledged: true } : inc)));
      } else {
        setError(data.message || 'Failed to acknowledge incident');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to acknowledge incident');
    }
  }, []);

  useEffect(() => {
    fetchIncidents();
    pollRef.current = window.setInterval(fetchIncidents, 10000);
    return () => {
      if (pollRef.current) window.clearInterval(pollRef.current);
    };
  }, [fetchIncidents]);

  const activeIncidents = incidents.filter((inc) => !inc.acknowledged);
  const acknowledgedIncidents = incidents.filter((inc) => inc.acknowledged);
  const criticalCount = incidents.filter((inc) => !inc.acknowledged && inc.severity === 'critical').length;
  const warningCount = incidents.filter((inc) => !inc.acknowledged && inc.severity === 'warning').length;

  const formatTime = (isoString: string): string => {
    try {
      return new Date(isoString).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    } catch { return isoString; }
  };

  const formatDate = (isoString: string): string => {
    try {
      return new Date(isoString).toLocaleDateString([], { month: 'short', day: 'numeric' });
    } catch { return isoString; }
  };

  return (
    <Card className="shadow-soft">
      <CardHeader
        icon={<AlertTriangle className="size-5" />}
        title="Incident & Anomaly Detection"
        sub="Automated detection of traffic anomalies and system issues"
        right={
          <Badge
            tone={criticalCount > 0 ? 'danger' : warningCount > 0 ? 'warning' : 'muted'}
            dot
          >
            {activeIncidents.length} Active
          </Badge>
        }
      />
      <div className="p-4 sm:p-5">
        {/* Overview Metrics */}
        {(mode === 'all' || mode === 'active') && (
        <div className="grid gap-4 sm:grid-cols-4 mb-6">
          <MetricCard
            label="Active Incidents"
            value={activeIncidents.length}
            icon={<AlertTriangle className="size-4" />}
            tone={activeIncidents.length > 0 ? 'danger' : 'success'}
          />
          <MetricCard
            label="Critical"
            value={criticalCount}
            icon={<AlertCircle className="size-4" />}
            tone={criticalCount > 0 ? 'danger' : 'success'}
          />
          <MetricCard
            label="Warning"
            value={warningCount}
            icon={<Activity className="size-4" />}
            tone={warningCount > 0 ? 'warning' : 'success'}
          />
          <MetricCard
            label="Acknowledged"
            value={acknowledgedIncidents.length}
            icon={<CheckCircle2 className="size-4" />}
            tone="muted"
          />
        </div>
        )}

        {/* Error State */}
        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-lg border border-danger/30 fill-danger-surface p-3 text-sm text-danger">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Empty State */}
        {loading ? (
          <div className="flex min-h-[200px] flex-col items-center justify-center gap-3 px-6 text-center text-fg-muted">
            <RefreshCw className="size-10 animate-spin text-primary" />
            <p className="font-semibold text-foreground">Loading incidents...</p>
          </div>
        ) : mode === 'history' && acknowledgedIncidents.length === 0 ? (
          <div className="flex min-h-[200px] flex-col items-center justify-center gap-3 px-6 text-center text-fg-muted">
            <CheckCircle2 className="size-12 opacity-50 mb-3" />
            <p className="font-semibold text-foreground">No acknowledged incidents</p>
            <p className="text-sm text-fg-subtle">
              Acknowledged incidents will be archived here.
            </p>
          </div>
        ) : mode === 'details' && activeIncidents.length === 0 ? (
          <div className="flex min-h-[200px] flex-col items-center justify-center gap-3 px-6 text-center text-fg-muted">
            <Shield className="size-12 opacity-50 mb-3" />
            <p className="font-semibold text-foreground">No active incident details</p>
            <p className="text-sm text-fg-subtle">
              Full diagnostic details appear here when the YOLO backend detects an anomaly.
            </p>
          </div>
        ) : activeIncidents.length === 0 && acknowledgedIncidents.length === 0 ? (
          <div className="flex min-h-[200px] flex-col items-center justify-center gap-3 px-6 text-center text-fg-muted">
            <Shield className="size-12 opacity-50 mb-3" />
            <p className="font-semibold text-foreground">No incidents detected</p>
            <p className="text-sm text-fg-subtle">
              Traffic intelligence is operating within normal parameters.
            </p>
          </div>
        ) : (
          <>
            {/* Active Incidents */}
            {mode !== 'history' && activeIncidents.length > 0 && (
              <div className="mb-6">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-danger">Active Incidents</h3>
                  <span className="text-xs font-bold text-danger">{activeIncidents.length} requiring attention</span>
                </div>
                <div className="space-y-2">
                  {activeIncidents.map((incident) => {
                    const typeInfo = INCIDENT_TYPE_INFO[incident.incident_type] || {
                      label: incident.incident_type.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase()),
                      tone: 'muted',
                      icon: Info,
                    };
                    const severityInfo = SEVERITY_INFO[incident.severity] || SEVERITY_INFO.info;
                    const TheIcon = typeInfo.icon;
                    return (
                      <div
                        key={incident.id}
                        className={`flex items-start gap-3 p-3 rounded-lg border ${incident.severity === 'critical' ? 'border-danger/30 fill-danger-surface' : 'border-border fill-muted'}`}
                      >
                        <div className="flex items-center gap-2">
                          <TheIcon className={`size-4 shrink-0 ${incident.severity === 'critical' ? 'text-danger' : 'text-warning'}`} />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-sm">{typeInfo.label}</span>
                              <Badge tone={severityInfo.tone as any}>
                                {severityInfo.label}
                              </Badge>
                              <span className="text-[10px] text-fg-muted">
                                {(incident.confidence * 100).toFixed(0)}% confidence
                              </span>
                            </div>
                            <p className="mt-1 text-sm text-fg-muted">{incident.description}</p>
                            {incident.details && Object.keys(incident.details).length > 0 && (
                              <div className="mt-2 text-[10px] text-fg-muted font-mono">
                                {Object.entries(incident.details).map(([k, v]) => (
                                  <div key={k}>
                                    {k}: {typeof v === 'number' ? v.toFixed(2) : String(v)}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                          <button
                            onClick={() => acknowledgeIncident(incident.id)}
                            className="text-xs font-medium text-primary hover:text-primary/90 hover:underline"
                          >
                            Acknowledge
                          </button>
                        </div>
                        <div className="text-[10px] text-fg-muted">
                          {formatDate(incident.created_at)} · {formatTime(incident.created_at)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Acknowledged Incidents */}
            {(mode === 'all' || mode === 'history') && acknowledgedIncidents.length > 0 && (
              <div className="mt-6">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-fg-muted">
                    Acknowledged Incidents
                  </h3>
                  <span className="text-xs font-bold text-fg-muted">{acknowledgedIncidents.length} resolved</span>
                </div>
                <div className="space-y-2">
                  {acknowledgedIncidents.map((incident) => {
                    const typeInfo = INCIDENT_TYPE_INFO[incident.incident_type] || {
                      label: incident.incident_type.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase()),
                      tone: 'muted',
                      icon: Info,
                    };
                    const TheIcon = typeInfo.icon;
                    return (
                      <div
                        key={incident.id}
                        className="flex items-center justify-between p-3 rounded-lg border border-border fill-muted"
                      >
                        <div className="flex items-center gap-3">
                          <TheIcon className="size-4 text-fg-muted shrink-0" />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-sm line-through text-fg-muted">{typeInfo.label}</span>
                              <span className="text-[10px] text-fg-muted">Acknowledged</span>
                            </div>
                            <p className="mt-1 text-sm text-fg-muted line-through">{incident.description}</p>
                          </div>
                          <div className="text-[10px] text-fg-muted">
                            {formatTime(incident.acknowledged_at || incident.created_at)}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </Card>
  );
}
