import { useEffect, useState, useMemo, useCallback } from 'react';
import {
  Car, Bike, Bus, Truck, Clock, Eye, Activity, Loader2, AlertCircle, AlertTriangle,
  Calendar, Filter, ChevronDown, ChevronUp, RefreshCw, Download,
  MapPin, ExternalLink, Video, Camera
} from 'lucide-react';
import {
  BarChart, Bar, LineChart, Line, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
  PolarGrid, PolarAngleAxis, PolarRadiusAxis
} from 'recharts';
import { Card, CardHeader, Badge, SectionHeader, MetricCard } from './ui/Card';

const API_BASE = (import.meta.env.VITE_YOLO_API_URL || 'http://localhost:8000').replace(/\/$/, '');

type SessionSummary = {
  id: number;
  source_name: string;
  video_filename: string | null;
  started_at: string;
  ended_at: string | null;
  total_frames_processed: number;
  tracking_active: number;
  total_unique_vehicles: number;
};

type SessionDetail = SessionSummary & {
  counts: Array<{ class_name: string; current_count: number; unique_count: number }>;
  metrics?: {
    avg_fps: number;
    avg_latency_ms: number;
    max_fps: number;
    min_fps: number;
    total_unique_vehicles: number;
  };
  lat: number | null;
  lng: number | null;
  location_name: string | null;
};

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
};

const VEHICLE_CLASSES = ['car', 'motorcycle', 'bus', 'truck', 'bicycle'] as const;
type VehicleClass = typeof VEHICLE_CLASSES[number];

const classColors: Record<VehicleClass, string> = {
  car: '#0D9488',         // primary teal
  motorcycle: '#7C3AED',  // purple
  bus: '#D97706',         // amber
  truck: '#DC2626',       // red
  bicycle: '#16A34A',     // green
};

const classIcons: Record<VehicleClass, React.ElementType> = {
  car: Car,
  motorcycle: Bike,
  bus: Bus,
  truck: Truck,
  bicycle: Bike,
};

const classLabels: Record<VehicleClass, string> = {
  car: 'Cars',
  motorcycle: 'Motorcycles',
  bus: 'Buses',
  truck: 'Trucks',
  bicycle: 'Bicycles',
};

function formatDateTime(isoString: string): string {
  try {
    const date = new Date(isoString);
    return date.toLocaleString(undefined, {
      year: 'numeric', month: 'short', day: 'numeric',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
  } catch { return isoString; }
}

function formatDate(isoString: string): string {
  try {
    const date = new Date(isoString);
    return date.toLocaleDateString(undefined, {
      year: 'numeric', month: 'short', day: 'numeric',
    });
  } catch { return isoString; }
}

function formatDuration(startedAt: string, endedAt: string | null): string {
  try {
    const start = new Date(startedAt).getTime();
    const end = endedAt ? new Date(endedAt).getTime() : Date.now();
    const diff = end - start;
    const minutes = Math.floor(diff / 60000);
    const seconds = Math.floor((diff % 60000) / 1000);
    if (minutes > 0) return `${minutes}m ${seconds}s`;
    return `${seconds}s`;
  } catch { return '-'; }
}

function getSessionSourceType(session: SessionSummary): 'video' | 'camera' {
  return session.video_filename ? 'video' : 'camera';
}

function sumUniqueAcrossSessions(sessions: SessionSummary[]): number {
  return sessions.reduce((sum, s) => sum + (s.total_unique_vehicles || 0), 0);
}

function aggregateClassCounts(sessions: SessionDetail[], useUnique: boolean): Record<VehicleClass, number> {
  const totals: Record<VehicleClass, number> = {
    car: 0, motorcycle: 0, bus: 0, truck: 0, bicycle: 0,
  };
  sessions?.forEach(session => {
    session.counts?.forEach(c => {
      const key = c.class_name as VehicleClass;
      if (key in totals) {
        totals[key] += useUnique ? (c.unique_count ?? 0) : (c.current_count ?? 0);
      }
    });
  });
  return totals;
}

async function fetchWithTimeout(input: RequestInfo | URL, init: RequestInit = {}, timeoutMs = 8000) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(input, { ...init, signal: controller.signal });
    return res;
  } finally { clearTimeout(id); }
}

export type AnalyticsSection = 'all' | 'traffic-analytics' | 'vehicle-distribution' | 'session-reports';

export function TrafficAnalytics({ section = 'all' }: { section?: AnalyticsSection }) {
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [liveStatus, setLiveStatus] = useState<VisionStatus | null>(null);
  const [congestionData, setCongestionData] = useState<{ score: number; category: string; confidence: number; density: number; density_trend: string; data_quality: string; observations_used: number; stopped_vehicle_ratio: number; slow_vehicle_ratio: number; timestamp: string } | null>(null);
  const [congestionHistory, setCongestionHistory] = useState<Array<{ score: number; category: string; confidence: number; density: number; slow_ratio: number; stopped_ratio: number; density_trend: string; data_quality: string; created_at: string }>>([]);
  const [behaviorSignals, setBehaviorSignals] = useState<Array<{ signal: string; confidence: number; description: string; data_quality: string; timestamp: string; details: any }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedSessions, setSelectedSessions] = useState<Set<number>>(new Set());
  const [dateRange, setDateRange] = useState<{ from: Date | null; to: Date | null }>({ from: null, to: null });
  const [sourceFilter, setSourceFilter] = useState<'all' | 'video' | 'camera'>('all');
  const [viewMode, setViewMode] = useState<'live' | 'historical' | 'comparison'>('historical');
  const [expandedSession, setExpandedSession] = useState<SessionDetail | null>(null);
  const [detailSessions, setDetailSessions] = useState<Map<number, SessionDetail>>(new Map());

  const fetchSessions = useCallback(async () => {
    try {
      const response = await fetchWithTimeout(`${API_BASE}/api/sessions`);
      if (!response.ok) throw new Error('Failed to fetch sessions');
      const data = await response.json();
      if (data.success) setSessions(data.sessions);
      else throw new Error('Invalid response');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load sessions');
    } finally { setLoading(false); }
  }, []);

  const fetchLiveStatus = useCallback(async () => {
    try {
      const response = await fetchWithTimeout(`${API_BASE}/api/status`, {}, 4000);
      if (!response.ok) throw new Error('Backend not responding');
      const data = await response.json();
      setLiveStatus(data);
    } catch { /* ignore - live status is optional */ }
  }, []);

  const fetchCongestionData = useCallback(async () => {
    try {
      const response = await fetchWithTimeout(`${API_BASE}/api/traffic/congestion`, {}, 4000);
      if (!response.ok) throw new Error('Failed to fetch congestion');
      const data = await response.json();
      if (data.success && data.congestion) {
        setCongestionData(data.congestion);
      } else {
        setCongestionData(null);
      }
    } catch { /* ignore - congestion is optional */ }
  }, []);

  const fetchCongestionHistory = useCallback(async () => {
    try {
      const response = await fetchWithTimeout(`${API_BASE}/api/traffic/history?limit=100`, {}, 4000);
      if (!response.ok) throw new Error('Failed to fetch congestion history');
      const data = await response.json();
      if (data.success && data.history) {
        setCongestionHistory(data.history);
      }
    } catch { /* ignore - history is optional */ }
  }, []);

  const fetchBehaviorSignals = useCallback(async () => {
    try {
      const response = await fetchWithTimeout(`${API_BASE}/api/traffic/behavior`, {}, 4000);
      if (!response.ok) throw new Error('Failed to fetch behavior signals');
      const data = await response.json();
      if (data.success && data.signals) {
        setBehaviorSignals(data.signals);
      }
    } catch { /* ignore - behavior signals are optional */ }
  }, []);

  useEffect(() => {
    fetchSessions();
    fetchLiveStatus();
    fetchCongestionData();
    fetchCongestionHistory();
    fetchBehaviorSignals();
    const interval = setInterval(() => {
      fetchLiveStatus();
      fetchCongestionData();
      fetchBehaviorSignals();
    }, 10000);
    return () => clearInterval(interval);
  }, [fetchSessions, fetchLiveStatus, fetchCongestionData, fetchCongestionHistory, fetchBehaviorSignals]);

  // Fetch detail data for selected sessions
  useEffect(() => {
    const idsToFetch = Array.from(selectedSessions);
    if (idsToFetch.length === 0) {
      setDetailSessions(new Map());
      return;
    }

    let cancelled = false;

    const fetchDetails = async () => {
      for (const id of idsToFetch) {
        if (cancelled) break;

        // Check if already loaded using functional update
        let alreadyLoaded = false;
        await new Promise<void>(resolve => {
          setDetailSessions(prev => {
            if (prev.has(id)) {
              alreadyLoaded = true;
            }
            resolve();
            return prev;
          });
        });
        if (alreadyLoaded) continue;

        try {
          const response = await fetchWithTimeout(`${API_BASE}/api/sessions/${id}`);
          if (!response.ok) continue;
          const data = await response.json();
          if (data.success && data.session) {
            if (!cancelled) {
              setDetailSessions(prev => {
                const next = new Map(prev);
                next.set(id, data.session);
                return next;
              });
            }
          }
        } catch (err) {
          console.error(`Failed to fetch session detail for ${id}:`, err);
        }
      }
    };

    fetchDetails();
    return () => { cancelled = true; };
  }, [selectedSessions]);

  const filteredSessions = useMemo(() => {
    return sessions.filter(s => {
      if (sourceFilter !== 'all') {
        const type = getSessionSourceType(s);
        if (type !== sourceFilter) return false;
      }
      if (dateRange.from && new Date(s.started_at) < dateRange.from) return false;
      if (dateRange.to && new Date(s.started_at) > dateRange.to) return false;
      return true;
    });
  }, [sessions, sourceFilter, dateRange]);

  const totalSessions = filteredSessions.length;
  const totalUniqueAllSessions = sumUniqueAcrossSessions(filteredSessions);
  const availableCategories = VEHICLE_CLASSES.length;

  const currentSession = liveStatus?.running ? {
    vehicleCount: liveStatus.vehicle_count || 0,
    uniqueCount: liveStatus.unique_vehicle_count || 0,
    trackedCount: liveStatus.tracked_count || 0,
    fps: liveStatus.fps || 0,
    latency: liveStatus.latency_ms || 0,
    counts: liveStatus.counts || {},
    uniqueCounts: liveStatus.unique_counts || {},
  } : null;

  const historicalClassTotals = useMemo(() => {
    const sessionsForTotals = selectedSessions.size === 0
      ? filteredSessions.slice(0, 5)
      : filteredSessions.filter(s => selectedSessions.has(s.id));

    const detailSessionsArray = sessionsForTotals
      .map(s => detailSessions.get(s.id))
      .filter(Boolean) as SessionDetail[];

    return aggregateClassCounts(detailSessionsArray, true);
  }, [filteredSessions, selectedSessions, detailSessions.size]);

  const currentClassCounts = useMemo(() => {
    if (!currentSession) return VEHICLE_CLASSES.reduce((acc, k) => ({ ...acc, [k]: 0 }), {} as Record<VehicleClass, number>);
    const result: Record<VehicleClass, number> = { car: 0, motorcycle: 0, bus: 0, truck: 0, bicycle: 0 };
    Object.entries(currentSession.counts ?? {}).forEach(([k, v]) => {
      if (k in result) result[k as VehicleClass] = Number(v);
    });
    return result;
  }, [currentSession]);

  const currentUniqueCounts = useMemo(() => {
    if (!currentSession) return VEHICLE_CLASSES.reduce((acc, k) => ({ ...acc, [k]: 0 }), {} as Record<VehicleClass, number>);
    const result: Record<VehicleClass, number> = { car: 0, motorcycle: 0, bus: 0, truck: 0, bicycle: 0 };
    Object.entries(currentSession.uniqueCounts ?? {}).forEach(([k, v]) => {
      if (k in result) result[k as VehicleClass] = Number(v);
    });
    return result;
  }, [currentSession]);

  const historicalSessionsForChart = useMemo(() => {
    return filteredSessions
      .slice()
      .reverse()
      .map(s => ({
        id: s.id,
        label: `${formatDate(s.started_at)} #${s.id}`,
        source: getSessionSourceType(s),
        unique: s.total_unique_vehicles || 0,
        frames: s.total_frames_processed || 0,
      }));
  }, [filteredSessions]);

  const selectedSessionsForComparison = useMemo(() => {
    if (selectedSessions.size === 0) return historicalSessionsForChart.slice(0, 5);
    return filteredSessions
      .filter(s => selectedSessions.has(s.id))
      .map(s => ({
        id: s.id,
        label: `#${s.id} ${formatDate(s.started_at)}`,
        source: getSessionSourceType(s),
        unique: s.total_unique_vehicles || 0,
      }));
  }, [selectedSessions, filteredSessions, historicalSessionsForChart]);

  const performanceData = useMemo(() => {
    return filteredSessions
      .slice()
      .reverse()
      .map(s => {
        const detail = detailSessions.get(s.id);
        const fps = detail?.metrics?.avg_fps ?? 0;
        const latency = detail?.metrics?.avg_latency_ms ?? 0;
        return {
          label: formatDate(s.started_at),
          fps,
          latency,
        };
      })
      .filter(d => d.fps > 0 || d.latency > 0);
  }, [filteredSessions, detailSessions.size]);

  const handleSessionToggle = (id: number) => {
    setSelectedSessions(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAll = () => {
    if (selectedSessions.size === filteredSessions.length) {
      setSelectedSessions(new Set());
    } else {
      setSelectedSessions(new Set(filteredSessions.map(s => s.id)));
    }
  };

  const handleExpand = async (sessionId: number) => {
    if (expandedSession?.id === sessionId) {
      setExpandedSession(null);
      return;
    }
    try {
      const response = await fetchWithTimeout(`${API_BASE}/api/sessions/${sessionId}`);
      if (!response.ok) throw new Error('Failed to fetch session detail');
      const data = await response.json();
      if (data.success) setExpandedSession(data.session);
    } catch (err) {
      console.error('Failed to fetch session detail:', err);
    }
  };

  const handleRefresh = () => {
    fetchSessions();
    fetchLiveStatus();
  };

  const handleDateRangeChange = (from: Date | null, to: Date | null) => {
    setDateRange({ from, to });
  };

  const clearFilters = () => {
    setDateRange({ from: null, to: null });
    setSourceFilter('all');
    setSelectedSessions(new Set());
  };

  const exportSessionsToCSV = () => {
    if (filteredSessions.length === 0) return;
    const headers = ['Session ID', 'Source', 'Video Filename', 'Started At', 'Ended At', 'Duration (s)', 'Total Frames', 'Tracking Active', 'Unique Vehicles', 'Location Name'];
    const rows = filteredSessions.map((s) => {
      const start = new Date(s.started_at).getTime();
      const end = s.ended_at ? new Date(s.ended_at).getTime() : Date.now();
      const duration = Math.floor((end - start) / 1000);
      return [
        s.id,
        s.video_filename ? 'video' : 'camera',
        s.video_filename || '',
        s.started_at,
        s.ended_at || '',
        duration,
        s.total_frames_processed,
        s.tracking_active ? 'YES' : 'NO',
        s.total_unique_vehicles,
        (s as any).location_name || '',
      ];
    });
    const csvContent = [headers.join(','), ...rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `margam-sessions-${new Date().toISOString().slice(0,10)}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const hasAnyFilters = dateRange.from || dateRange.to || sourceFilter !== 'all' || selectedSessions.size > 0;

  const showOverview = section === 'all' || section === 'traffic-analytics';
  const showDistribution = section === 'all' || section === 'vehicle-distribution';
  const showComparison = section === 'all' || section === 'session-reports';
  const showActivity = section === 'all' || section === 'traffic-analytics';
  const showPerformance = section === 'all' || section === 'traffic-analytics';
  const showCongestion = section === 'all' || section === 'traffic-analytics';
  const showSessions = section === 'all' || section === 'session-reports';
  const chartGridCols = section === 'all' || section === 'traffic-analytics' ? 'lg:grid-cols-2' : 'lg:grid-cols-1';

  return (
    <div className="space-y-6">
      {/* Header with controls */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-6">
        <div>
          {section === 'all' ? (
            <SectionHeader
              eyebrow="Analytics Dashboard"
              title="Traffic Intelligence Analytics"
              desc="Real-time and historical vehicle detection analysis from recorded sessions."
            />
          ) : (
            <SectionHeader
              eyebrow="Analytics Dashboard"
              title={section === 'vehicle-distribution' ? 'Vehicle Distribution by Class' : section === 'session-reports' ? 'Session Reports & Comparison' : 'Traffic Activity & Trends'}
              desc="Real-time and historical vehicle detection analysis from recorded sessions."
            />
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
          <select
            value={viewMode}
            onChange={e => setViewMode(e.target.value as typeof viewMode)}
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium focus:ring-2 focus:ring-primary"
            aria-label="View mode"
          >
            <option value="historical">Historical Overview</option>
            <option value="comparison">Session Comparison</option>
            <option value="live">Live Session</option>
          </select>
          <select
            value={sourceFilter}
            onChange={e => setSourceFilter(e.target.value as typeof sourceFilter)}
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium focus:ring-2 focus:ring-primary"
            aria-label="Source type filter"
          >
            <option value="all">All Sources</option>
            <option value="video">Uploaded Videos</option>
            <option value="camera">Camera Streams</option>
          </select>
          <div className="flex items-center gap-2">
            <Calendar className="size-4 text-muted-foreground" />
            <input
              type="date"
              value={dateRange.from?.toISOString().split('T')[0] || ''}
              onChange={e => handleDateRangeChange(e.target.value ? new Date(e.target.value) : null, dateRange.to)}
              className="rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium w-36 focus:ring-2 focus:ring-primary"
              aria-label="From date"
            />
            <span className="text-muted-foreground">–</span>
            <input
              type="date"
              value={dateRange.to?.toISOString().split('T')[0] || ''}
              onChange={e => handleDateRangeChange(dateRange.from, e.target.value ? new Date(e.target.value) : null)}
              className="rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium w-36 focus:ring-2 focus:ring-primary"
              aria-label="To date"
            />
          </div>
          {hasAnyFilters && (
            <button
              onClick={clearFilters}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            >
              <Filter className="size-3.5" />
              Clear filters
            </button>
          )}
          <button
            onClick={handleRefresh}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium hover:bg-muted transition-colors disabled:opacity-60"
          >
            <RefreshCw className={`size-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-danger/30 fill-danger-surface p-3 text-sm text-danger mb-4 shadow-soft">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Overview Metrics */}
      {showOverview && (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Current Vehicles (Frame)"
          value={currentSession?.vehicleCount ?? 0}
          icon={<Car className="size-4 text-primary" />}
          tone={currentSession ? 'green' : 'gray'}
        />
        <MetricCard
          label="Unique Vehicles (Live Session)"
          value={currentSession?.uniqueCount ?? 0}
          icon={<Eye className="size-4 text-primary" />}
          tone={currentSession && currentSession.uniqueCount > 0 ? 'green' : 'gray'}
        />
        <MetricCard
          label="Completed Sessions"
          value={totalSessions}
          icon={<Activity className="size-4 text-primary" />}
        />
        <MetricCard
          label="Total Unique (Sum of Sessions)"
          value={totalUniqueAllSessions}
          icon={<Eye className="size-4 text-primary" />}
        />
        {currentSession && (
          <>
            <MetricCard
              label="Processing FPS (Live)"
              value={currentSession.fps.toFixed(1)}
              icon={<Activity className="size-4 text-primary" />}
            />
            <MetricCard
              label="Inference Latency (Live)"
              value={`${currentSession.latency.toFixed(1)} ms`}
              icon={<Clock className="size-4 text-primary" />}
            />
          </>
        )}
        <MetricCard
          label="Vehicle Categories"
          value={availableCategories}
          icon={<Car className="size-4 text-primary" />}
        />
        <MetricCard
          label="Avg Session FPS (Historical)"
          value={
            performanceData.length > 0
              ? (performanceData.reduce((a, b) => a + b.fps, 0) / performanceData.length).toFixed(1)
              : '—'
          }
          icon={<Activity className="size-4 text-primary" />}
        />
        {congestionData && (
          <>
            <MetricCard
              label="Congestion Score (Live)"
              value={congestionData.score.toFixed(0)}
              icon={<Activity className="size-4 text-primary" />}
              tone={congestionData.score >= 75 ? 'red' : congestionData.score >= 50 ? 'orange' : congestionData.score >= 25 ? 'gray' : 'green'}
            />
            <MetricCard
              label="Congestion Category"
              value={congestionData.category}
              icon={<Activity className="size-4 text-primary" />}
              tone={congestionData.score >= 75 ? 'red' : congestionData.score >= 50 ? 'orange' : congestionData.score >= 25 ? 'gray' : 'green'}
            />
          </>
        )}
      </div>
      )}

      {/* Charts */}
      <div className={`grid gap-6 ${chartGridCols}`}>
        {/* Vehicle Distribution Chart */}
        {showDistribution && (<Card>
          <CardHeader
            icon={<Car className="size-5" />}
            title="Vehicle Distribution by Class"
            sub={viewMode === 'live' ? 'Current live session frame counts' : 'Historical unique vehicle totals per class'}
          />
          <div className="p-4 sm:p-5 h-[300px]">
            {viewMode === 'live' && currentSession ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={VEHICLE_CLASSES.map(cls => ({
                  class: classLabels[cls],
                  count: currentClassCounts[cls] || 0,
                  color: classColors[cls],
                }))} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis type="number" tick={{ fontSize: 12 }} />
                  <YAxis type="category" dataKey="class" width={80} tick={{ fontSize: 12 }} />
                  <Tooltip formatter={(value: any) => [Number(value ?? 0), 'vehicles']} />
                  <Bar dataKey="count" radius={[0, 4, 4, 0]}>
                    {VEHICLE_CLASSES.map((cls, i) => (
                      <Cell key={cls} fill={classColors[cls]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={VEHICLE_CLASSES
                      .filter(cls => (historicalClassTotals[cls] || 0) > 0)
                      .map(cls => ({
                        name: classLabels[cls],
                        value: historicalClassTotals[cls] || 0,
                        color: classColors[cls],
                      }))}
                    cx="50%" cy="50%" innerRadius={60} outerRadius={100}
                    dataKey="value" nameKey="name" label={({ name, percent }) => `${name} ${((percent ?? 0) * 100).toFixed(1)}%`}
                    labelLine={false}
                  >
                    {VEHICLE_CLASSES.map(cls => (
                      <Cell key={cls} fill={classColors[cls]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(value: any) => [Number(value ?? 0), 'unique vehicles']} />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            )}
            {Object.values(historicalClassTotals).every(v => v === 0) && !currentSession && (
              <div className="flex h-full items-center justify-center text-fg-muted">
                No vehicle data available for selected filters
              </div>
            )}
          </div>
        </Card>
        )}

        {/* Session Comparison */}
        {showComparison && (<Card>
          <CardHeader
            icon={<Activity className="size-5" />}
            title="Session Comparison"
            sub="Unique vehicles observed per session (select sessions to compare)"
          />
          <div className="p-4 sm:p-5 h-[300px]">
            {selectedSessionsForComparison.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={selectedSessionsForComparison} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis type="number" tick={{ fontSize: 12 }} />
                  <YAxis type="category" dataKey="label" width={140} tick={{ fontSize: 12 }} />
                  <Tooltip formatter={(value: any) => [Number(value ?? 0), 'unique vehicles']} />
                  <Legend />
                  <Bar dataKey="unique" fill="#0D9488" radius={[0, 4, 4, 0]} name="Unique Vehicles" />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-fg-muted">
                Select sessions from the table below to compare
              </div>
            )}
          </div>
        </Card>
        )}

        {/* Traffic Activity Over Time (Session Level) */}
        {showActivity && (<Card className="lg:col-span-2">
          <CardHeader
            icon={<Clock className="size-5" />}
            title="Traffic Activity Over Time"
            sub="Unique vehicles per completed session (session-level granularity)"
          />
          <div className="p-4 sm:p-5 h-[300px]">
            {historicalSessionsForChart.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={historicalSessionsForChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip
                    formatter={(value: any, name: string | number | undefined) => [
                      Number(value ?? 0),
                      name === 'unique' ? 'Unique Vehicles' : 'Frames Processed'
                    ]}
                  />
                  <Legend />
                  <Line
                    type="monotone"
                    dataKey="unique"
                    stroke="#0D9488"
                    strokeWidth={2}
                    dot={{ fill: '#0D9488', strokeWidth: 2 }}
                    name="Unique Vehicles"
                    activeDot={{ r: 6 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="frames"
                    stroke="#7C3AED"
                    strokeWidth={2}
                    dot={{ fill: '#7C3AED', strokeWidth: 2 }}
                    name="Frames Processed"
                    activeDot={{ r: 6 }}
                    yAxisId="right"
                  />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-fg-muted">
                No historical sessions available
              </div>
            )}
          </div>
        </Card>
        )}

        {/* Processing Performance */}
        {showPerformance && (<Card className="lg:col-span-2">
          <CardHeader
            icon={<Activity className="size-5" />}
            title="Processing Performance"
            sub="Average FPS and inference latency per session"
          />
          <div className="p-4 sm:p-5 h-[300px]">
            {performanceData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={performanceData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis yAxisId="left" tick={{ fontSize: 12 }} />
                  <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 12 }} />
                  <Tooltip
                    formatter={(value: any, name: string | number | undefined) => [
                      Number(value ?? 0),
                      name === 'fps' ? 'FPS' : 'Latency (ms)'
                    ]}
                  />
                  <Legend />
                  <Line
                    yAxisId="left"
                    type="monotone"
                    dataKey="fps"
                    stroke="#0D9488"
                    strokeWidth={2}
                    dot={{ fill: '#0D9488', strokeWidth: 2 }}
                    name="Avg FPS"
                    activeDot={{ r: 6 }}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="latency"
                    stroke="#D97706"
                    strokeWidth={2}
                    dot={{ fill: '#D97706', strokeWidth: 2 }}
                    name="Avg Latency (ms)"
                    activeDot={{ r: 6 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-fg-muted">
                No performance metrics available (requires completed sessions with metrics)
              </div>
            )}
          </div>
        </Card>
        )}

        {/* Congestion Trend */}
        {showCongestion && (<Card className="lg:col-span-2">
          <CardHeader
            icon={<Activity className="size-5" />}
            title="Congestion Trend"
            sub="Historical congestion scores from traffic intelligence observations"
          />
          <div className="p-4 sm:p-5 h-[300px]">
            {congestionHistory.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={congestionHistory.map((h, i) => ({
                  label: `T${i + 1}`,
                  score: h.score,
                  category: h.category,
                }))}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
                  <Tooltip formatter={(value: any) => [Number(value ?? 0).toFixed(0), 'Score']} />
                  <Legend />
                  <Line
                    type="monotone"
                    dataKey="score"
                    stroke="#0D9488"
                    strokeWidth={2}
                    dot={{ fill: '#0D9488', strokeWidth: 2 }}
                    name="Congestion Score"
                    activeDot={{ r: 6 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-fg-muted">
                No congestion history available
              </div>
            )}
          </div>
        </Card>
        )}
      </div>

      {/* Sessions Table */}
      {showSessions && (<Card>
        <CardHeader
          icon={<Activity className="size-5" />}
          title="Recent Sessions"
          sub={`${filteredSessions.length} session${filteredSessions.length !== 1 ? 's' : ''} found`}
          right={
            <div className="flex items-center gap-2">
              {selectedSessions.size > 0 && (
                <Badge tone="blue">
                  {selectedSessions.size} selected for comparison
                </Badge>
              )}
              {selectedSessions.size < filteredSessions.length && filteredSessions.length > 0 && (
                <button
                  onClick={handleSelectAll}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-sm font-medium hover:bg-muted transition-colors"
                >
                  <ChevronDown className="size-3.5" />
                  Select All
                </button>
              )}
              <button
                onClick={exportSessionsToCSV}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-sm font-medium hover:bg-muted transition-colors"
              >
                <Download className="size-3.5" />
                CSV
              </button>
            </div>
          }
        />
        <div className="p-4 sm:p-5">
          {loading && sessions.length === 0 ? (
            <div className="flex min-h-[200px] flex-col items-center justify-center gap-3 px-6 text-center text-fg-muted">
              <Loader2 className="size-10 animate-spin text-primary" />
              <p className="font-semibold text-foreground">Loading sessions...</p>
            </div>
          ) : filteredSessions.length === 0 ? (
            <div className="flex min-h-[200px] flex-col items-center justify-center gap-3 px-6 text-center text-fg-muted">
              <Activity className="size-10 opacity-60" />
              <p className="font-semibold text-foreground">No sessions found</p>
              <p className="max-w-md text-sm text-fg-subtle">
                {hasAnyFilters ? 'Try adjusting your filters.' : 'Upload a traffic video or start a camera stream. Completed sessions will appear here.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm" role="grid">
                <thead>
                  <tr className="border-b border-border text-left text-muted-foreground">
                    <th className="pb-3 pr-4 w-10"><input type="checkbox" checked={selectedSessions.size === filteredSessions.length && filteredSessions.length > 0} onChange={handleSelectAll} aria-label="Select all sessions" /></th>
                    <th className="pb-3 pr-4">Session</th>
                    <th className="pb-3 pr-4">Source</th>
                    <th className="pb-3 pr-4">Started</th>
                    <th className="pb-3 pr-4">Duration</th>
                    <th className="pb-3 pr-4 text-right">Unique Vehicles</th>
                    <th className="pb-3 pr-4 text-right">Frames</th>
                    <th className="pb-3 pr-4 text-right">Tracking</th>
                    <th className="pb-3">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSessions.map((session) => (
                    <tr
                      key={session.id}
                      className={`border-b border-border/50 transition-colors hover:bg-muted/30 ${selectedSessions.has(session.id) ? 'fill-primary-surface' : ''}`}
                      onClick={() => handleSessionToggle(session.id)}
                      style={{ cursor: 'pointer' }}
                    >
                      <td className="py-3 pr-4">
                        <input
                          type="checkbox"
                          checked={selectedSessions.has(session.id)}
                          onChange={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); handleSessionToggle(session.id); }}
                          aria-label={`Select session ${session.id}`}
                        />
                      </td>
                      <td className="py-3 pr-4 font-mono text-primary">#{session.id}</td>
                      <td className="py-3 pr-4">
                        <div className="flex items-center gap-2">
                          {session.video_filename ? (
                            <Video className="size-4 text-muted-foreground" />
                          ) : (
                            <Camera className="size-4 text-muted-foreground" />
                          )}
                          <span>{session.video_filename || 'Camera Stream'}</span>
                        </div>
                      </td>
                      <td className="py-3 pr-4 whitespace-nowrap">{formatDateTime(session.started_at)}</td>
                      <td className="py-3 pr-4 whitespace-nowrap text-muted-foreground">{formatDuration(session.started_at, session.ended_at)}</td>
                      <td className="py-3 pr-4 text-right font-bold tabular-nums text-primary">{session.total_unique_vehicles}</td>
                      <td className="py-3 pr-4 text-right text-muted-foreground tabular-nums">{session.total_frames_processed.toLocaleString()}</td>
                      <td className="py-3 pr-4 text-right">
                        <Badge tone={session.tracking_active ? 'green' : 'orange'} dot>
                          {session.tracking_active ? 'ON' : 'OFF'}
                        </Badge>
                      </td>
                      <td className="py-3 pr-4">
                        <button
                          onClick={e => { e.stopPropagation(); handleExpand(session.id); }}
                          className="inline-flex items-center gap-1 rounded-lg border border-border fill-card px-2.5 py-1.5 text-xs font-medium hover:bg-muted transition-colors shadow-soft"
                          aria-label={`View details for session ${session.id}`}
                        >
                          <ChevronDown className="size-3.5" />
                          Details
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Expanded Session Detail */}
          {expandedSession && (
            <div className="mt-6 border-t border-border pt-6 animate-in slide-in-from-top-2 duration-200">
              <div className="flex items-center justify-between mb-4">
                <h4 className="font-semibold">Session #{expandedSession.id} Details</h4>
                <button
                  onClick={() => setExpandedSession(null)}
                  className="p-1 rounded-lg hover:bg-muted transition-colors"
                >
                  <ChevronUp className="size-4" />
                </button>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 mb-4">
                {expandedSession.counts?.map((c) => {
                  const cls = c.class_name as VehicleClass;
                  const Icon = classIcons[cls] || Car;
                  const color = classColors[cls] || 'text-primary';
                  return (
                    <div key={c.class_name} className="rounded-lg border border-border p-3">
                      <div className="flex items-center gap-2 text-muted-foreground">
                        <Icon className={`size-4 ${color}`} />
                        <span className="text-xs font-medium capitalize">{c.class_name}</span>
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                        <div className="text-center">
                          <div className="text-lg font-bold tabular-nums">{c.current_count}</div>
                          <div className="text-[10px] text-muted-foreground">Last Frame</div>
                        </div>
                        <div className="text-center">
                          <div className="text-lg font-bold tabular-nums">{c.unique_count}</div>
                          <div className="text-[10px] text-muted-foreground">Unique (Session)</div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
              {expandedSession.metrics && (
                <div className="rounded-lg border border-border p-3 fill-muted shadow-soft">
                  <h5 className="text-sm font-semibold mb-2">Session Metrics</h5>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
                    <div className="text-center">
                      <div className="text-lg font-bold tabular-nums">{expandedSession.metrics.avg_fps?.toFixed(1) ?? 0}</div>
                      <div className="text-muted-foreground">Avg FPS</div>
                    </div>
                    <div className="text-center">
                      <div className="text-lg font-bold tabular-nums">{expandedSession.metrics.avg_latency_ms?.toFixed(1) ?? 0}</div>
                      <div className="text-muted-foreground">Avg Latency (ms)</div>
                    </div>
                    <div className="text-center">
                      <div className="text-lg font-bold tabular-nums">{expandedSession.metrics.max_fps?.toFixed(1) ?? 0}</div>
                      <div className="text-muted-foreground">Max FPS</div>
                    </div>
                    <div className="text-center">
                      <div className="text-lg font-bold tabular-nums">{expandedSession.metrics.total_unique_vehicles ?? 0}</div>
                      <div className="text-muted-foreground">Total Unique</div>
                    </div>
                  </div>
                </div>
              )}

              {(expandedSession.lat !== null && expandedSession.lng !== null) && (
                <div className="rounded-lg border border-border p-3 fill-muted shadow-soft">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <MapPin className="size-4 text-primary" />
                      <span className="text-sm font-semibold">Location</span>
                    </div>
                    <a
                      href={`https://www.openstreetmap.org/?mlat=${expandedSession.lat}&mlon=${expandedSession.lng}#map=15/${expandedSession.lat}/${expandedSession.lng}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-border fill-card px-3 py-1.5 text-sm font-medium hover:bg-muted transition-colors shadow-soft"
                    >
                      <ExternalLink className="size-3.5" />
                      View on Map
                    </a>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                    <div className="text-center">
                      <div className="text-lg font-bold tabular-nums">{expandedSession.lat.toFixed(5)}</div>
                      <div className="text-[10px] text-muted-foreground">Latitude</div>
                    </div>
                    <div className="text-center">
                      <div className="text-lg font-bold tabular-nums">{expandedSession.lng.toFixed(5)}</div>
                      <div className="text-[10px] text-muted-foreground">Longitude</div>
                    </div>
                    {expandedSession.location_name && (
                      <div className="col-span-2 text-center">
                        <div className="text-sm font-medium text-foreground">{expandedSession.location_name}</div>
                        <div className="text-[10px] text-muted-foreground">Configured Location</div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Behavior Signals */}
              {behaviorSignals.length > 0 && (
                <div className="rounded-lg border border-border p-3 fill-muted shadow-soft">
                  <h5 className="text-sm font-semibold mb-2">Behavior Signals</h5>
                  <div className="space-y-2">
                    {behaviorSignals.map((signal, idx) => (
                      <div key={idx} className="flex items-start gap-2 p-2 rounded-lg border border-border/50 fill-muted shadow-soft">
                        <AlertTriangle className="size-4 text-warning shrink-0 mt-0.5" />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 text-xs">
                            <span className="font-medium capitalize">{signal.signal.replace(/_/g, ' ')}</span>
                            <span className="text-[10px] text-muted-foreground">{signal.data_quality} quality</span>
                          </div>
                          <p className="text-[11px] text-muted-foreground">{signal.description}</p>
                          {signal.confidence > 0 && (
                            <span className="text-[10px] text-muted-foreground">Confidence: {(signal.confidence * 100).toFixed(0)}%</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="mt-2 text-[11px] text-muted-foreground">
                Session ID: {expandedSession.id} ·
                {expandedSession.ended_at ? `Ended: ${formatDateTime(expandedSession.ended_at)}` : 'Still active'}
              </div>
            </div>
          )}
        </div>
      </Card>
      )}

      {/* Traffic Intelligence panel is available on its own workspace tab */}
    </div>
  );
}