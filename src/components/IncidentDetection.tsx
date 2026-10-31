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
  tone: 'red' | 'orange' | 'blue' | 'gray';
  icon: React.ComponentType<{ className?: string }>;
};

const INCIDENT_TYPE_INFO: Record<string, IncidentTypeInfo> = {
  empty_detections: { label: 'Empty Detections', tone: 'blue', icon: AlertCircle },
  missing_tracks: { label: 'Missing Tracks', tone: 'blue', icon: AlertCircle },
  score_bounds: { label: 'Score Bounds', tone: 'gray', icon: Info },
  category_thresholds: { label: 'Category Threshold', tone: 'gray', icon: Info },
  roi_filtering: { label: 'ROI Filtering', tone: 'gray', icon: Info },
  ema_smoothing: { label: 'EMA Smoothing', tone: 'gray', icon: Info },
  density_trend: { label: 'Density Trend', tone: 'blue', icon: Activity },
  insufficient_observations: { label: 'Insufficient Observations', tone: 'orange', icon: AlertTriangle },
  stopped_vs_slow: { label: 'Stopped vs Slow', tone: 'orange', icon: Car },
  counting_line_crossings: { label: 'Counting Line Crossing', tone: 'blue', icon: Activity },
  duplicate_prevention: { label: 'Duplicate Prevention', tone: 'gray', icon: Info },
  source_session_reset: { label: 'Source/Session Reset', tone: 'blue', icon: Shield },
  track_history_cleanup: { label: 'Track History Cleanup', tone: 'gray', icon: Info },
  persistence_errors: { label: 'Persistence Error', tone: 'red', icon: AlertTriangle },
  api_validation: { label: 'API Validation', tone: 'red', icon: AlertTriangle },
  congestion_high: { label: 'High Congestion', tone: 'orange', icon: AlertTriangle },
  congestion_severe: { label: 'Severe Congestion', tone: 'red', icon: AlertTriangle },
  stopped_traffic: { label: 'Stopped Traffic', tone: 'red', icon: AlertTriangle },
  throughput_drop: { label: 'Throughput Drop', tone: 'orange', icon: Activity },
  density_change: { label: 'Density Change', tone: 'orange', icon: Activity },
  camera_disconnected: { label: 'Camera Disconnected', tone: 'red', icon: WifiOff },
  stale_observations: { label: 'Stale Observations', tone: 'orange', icon: Clock },
  possible_stopped_traffic: { label: 'Possible Stopped Traffic', tone: 'red', icon: AlertTriangle },
  possible_slowdown: { label: 'Possible Slowdown', tone: 'orange', icon: AlertTriangle },
};

const SEVERITY_INFO: Record<string, { label: string; tone: string }> = {
  critical: { label: 'Critical', tone: 'red' },
  warning: { label: 'Warning', tone: 'orange' },
  info: { label: 'Info', tone: 'blue' },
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

export function IncidentDetection() {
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
    pollRef.current = window.setInterval(fetchIncidents, 3000);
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
    <Card>
      <CardHeader
        icon={<AlertTriangle className="size-5" />}
        title="Incident & Anomaly Detection"
        sub="Automated detection of traffic anomalies and system issues"
        right={
          <Badge
            tone={criticalCount > 0 ? 'red' : warningCount > 0 ? 'orange' : 'gray'}
            dot
          >
            {activeIncidents.length} Active
          </Badge>
        }
      />
      <div className="p-4 sm:p-5">
        {/* Overview Metrics */}
        <div className="grid gap-4 sm:grid-cols-4 mb-6">
          <MetricCard
            label="Active Incidents"
            value={activeIncidents.length}
            icon={<AlertTriangle className="size-4" />}
            tone={activeIncidents.length > 0 ? 'red' : 'green'}
          />
          <MetricCard
            label="Critical"
            value={criticalCount}
            icon={<AlertCircle className="size-4" />}
            tone={criticalCount > 0 ? 'red' : 'green'}
          />
          <MetricCard
            label="Warning"
            value={warningCount}
            icon={<Activity className="size-4" />}
            tone={warningCount > 0 ? 'orange' : 'green'}
          />
          <MetricCard
            label="Acknowledged"
            value={acknowledgedIncidents.length}
            icon={<CheckCircle2 className="size-4" />}
            tone="gray"
          />
        </div>

        {/* Error State */}
        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-600">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Empty State */}
        {loading ? (
          <div className="flex flex-col items-center justify-center py-10 text-center text-muted-foreground">
            <RefreshCw className="size-12 animate-spin mb-3" />
            <p className="font-medium">Loading incidents...</p>
          </div>
        ) : activeIncidents.length === 0 && acknowledgedIncidents.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 text-center text-muted-foreground">
            <Shield className="size-12 opacity-50 mb-3" />
            <p className="font-medium">No incidents detected</p>
            <p className="text-sm">Traffic intelligence is operating within normal parameters.</p>
          </div>
        ) : (
          <>
            {/* Active Incidents */}
            {activeIncidents.length > 0 && (
              <div className="mb-6">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-red-600">Active Incidents</h3>
                  <span className="text-xs font-bold text-red-600">{activeIncidents.length} requiring attention</span>
                </div>
                <div className="space-y-2">
                  {activeIncidents.map((incident) => {
                    const typeInfo = INCIDENT_TYPE_INFO[incident.incident_type] || {
                      label: incident.incident_type.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase()),
                      tone: 'gray',
                      icon: Info,
                    };
                    const severityInfo = SEVERITY_INFO[incident.severity] || SEVERITY_INFO.info;
                    const TheIcon = typeInfo.icon;
                    return (
                      <div
                        key={incident.id}
                        className={`flex items-start gap-3 p-3 rounded-lg border ${incident.severity === 'critical' ? 'border-red-200 bg-red-50' : 'border-border bg-muted/30'}`}
                      >
                        <div className="flex items-center gap-2">
                          <TheIcon className={`size-4 shrink-0 ${incident.severity === 'critical' ? 'text-red-600' : 'text-orange-600'}`} />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-sm">{typeInfo.label}</span>
                              <Badge tone={severityInfo.tone as any}>
                                {severityInfo.label}
                              </Badge>
                              <span className="text-[10px] text-muted-foreground">
                                {(incident.confidence * 100).toFixed(0)}% confidence
                              </span>
                            </div>
                            <p className="mt-1 text-sm text-muted-foreground">{incident.description}</p>
                            {incident.details && Object.keys(incident.details).length > 0 && (
                              <div className="mt-2 text-[10px] text-muted-foreground font-mono">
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
                            className="text-xs font-medium text-blue-600 hover:text-blue-800 hover:underline"
                          >
                            Acknowledge
                          </button>
                        </div>
                        <div className="text-[10px] text-muted-foreground">
                          {formatDate(incident.created_at)} · {formatTime(incident.created_at)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Acknowledged Incidents */}
            {acknowledgedIncidents.length > 0 && (
              <div className="mt-6">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Acknowledged Incidents
                  </h3>
                  <span className="text-xs font-bold text-muted-foreground">{acknowledgedIncidents.length} resolved</span>
                </div>
                <div className="space-y-2">
                  {acknowledgedIncidents.map((incident) => {
                    const typeInfo = INCIDENT_TYPE_INFO[incident.incident_type] || {
                      label: incident.incident_type.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase()),
                      tone: 'gray',
                      icon: Info,
                    };
                    const TheIcon = typeInfo.icon;
                    return (
                      <div
                        key={incident.id}
                        className="flex items-center justify-between p-3 rounded-lg border border-gray-200 bg-gray-50"
                      >
                        <div className="flex items-center gap-3">
                          <TheIcon className="size-4 text-gray-400 shrink-0" />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-sm line-through">{typeInfo.label}</span>
                              <span className="text-[10px] text-gray-400">Acknowledged</span>
                            </div>
                            <p className="mt-1 text-sm text-gray-500 line-through">{incident.description}</p>
                          </div>
                          <div className="text-[10px] text-gray-400">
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
