import { useEffect, useState } from 'react';
import {
  Clock,
  Video,
  Eye,
  Trash2,
  Loader2,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Car,
  Bike,
  Bus,
  Truck,
  MapPin,
  Map,
  ExternalLink
} from 'lucide-react';
import { Card, CardHeader, Badge } from './ui/Card';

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
  lat: number | null;
  lng: number | null;
  location_name: string | null;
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
};

function formatDateTime(isoString: string): string {
  try {
    const date = new Date(isoString);
    return date.toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return isoString;
  }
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
  } catch {
    return '-';
  }
}

function getClassIcon(className: string) {
  switch (className) {
    case 'car': return Car;
    case 'motorcycle': return Bike;
    case 'bus': return Bus;
    case 'truck': return Truck;
    default: return Car;
  }
}

export function TrafficHistory() {
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<SessionDetail | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const fetchSessions = async () => {
    try {
      setLoading(true);
      setError(null);
      const response = await fetch(`${API_BASE}/api/sessions`);
      if (!response.ok) throw new Error('Failed to fetch sessions');
      const data = await response.json();
      if (data.success) {
        setSessions(data.sessions);
      } else {
        throw new Error('Invalid response');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load session history');
    } finally {
      setLoading(false);
    }
  };

  const fetchSessionDetail = async (sessionId: number) => {
    try {
      const response = await fetch(`${API_BASE}/api/sessions/${sessionId}`);
      if (!response.ok) throw new Error('Failed to fetch session detail');
      const data = await response.json();
      if (data.success) {
        setDetail(data.session);
      }
    } catch (err) {
      console.error('Failed to fetch session detail:', err);
    }
  };

  const handleExpand = (sessionId: number) => {
    if (expandedId === sessionId) {
      setExpandedId(null);
      setDetail(null);
    } else {
      setExpandedId(sessionId);
      fetchSessionDetail(sessionId);
    }
  };

  const handleDelete = async (sessionId: number, event: React.MouseEvent) => {
    event.stopPropagation();
    if (!confirm('Delete this session and all its data? This cannot be undone.')) return;

    setDeletingId(sessionId);
    try {
      const response = await fetch(`${API_BASE}/api/sessions/${sessionId}`, { method: 'DELETE' });
      if (!response.ok) throw new Error('Failed to delete session');
      setSessions(sessions.filter(s => s.id !== sessionId));
      if (expandedId === sessionId) {
        setExpandedId(null);
        setDetail(null);
      }
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to delete session');
    } finally {
      setDeletingId(null);
    }
  };

  useEffect(() => {
    fetchSessions();
  }, []);

  const classColors: Record<string, string> = {
    car: 'text-blue-400',
    motorcycle: 'text-purple-400',
    bus: 'text-amber-400',
    truck: 'text-red-400',
    bicycle: 'text-green-400',
  };

  return (
    <Card className="overflow-hidden">
      <CardHeader
        icon={<Video className="size-5" />}
        title="Traffic Session History"
        sub="Persisted analysis sessions from uploaded videos and camera streams"
        right={
          <button
            onClick={fetchSessions}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-sm font-medium hover:bg-muted transition-colors disabled:opacity-60"
          >
            <Loader2 className={`size-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        }
      />

      <div className="p-4 sm:p-5 space-y-4">
        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {loading && sessions.length === 0 ? (
          <div className="flex min-h-[200px] flex-col items-center justify-center gap-3 px-6 text-center text-fg-muted">
            <Loader2 className="size-10 animate-spin text-primary" />
            <p className="font-semibold text-foreground">Loading session history...</p>
          </div>
        ) : sessions.length === 0 ? (
          <div className="flex min-h-[200px] flex-col items-center justify-center gap-3 px-6 text-center text-fg-muted">
            <Video className="size-10 opacity-60" />
            <p className="font-semibold text-foreground">No sessions recorded yet</p>
            <p className="max-w-md text-sm text-fg-subtle">
              Upload a traffic video or start a camera stream in the Traffic Intelligence section.
              Completed sessions will appear here automatically.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {sessions.map((session) => (
              <div
                key={session.id}
                className={`group rounded-lg border border-border bg-card transition-all ${
                  expandedId === session.id ? 'ring-2 ring-primary/20' : 'hover:border-primary/30'
                }`}
              >
                <div
                  role="button"
                  tabIndex={0}
                  aria-expanded={expandedId === session.id}
                  aria-label={`Toggle session ${session.source_name} details`}
                  onClick={() => handleExpand(session.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleExpand(session.id);
                    }
                  }}
                  className="w-full p-4 text-left flex items-center justify-between gap-4 outline-none focus-visible:ring-2 focus-visible:ring-primary/20 focus-visible:ring-offset-2 rounded-lg cursor-pointer"
                >
                  <div className="flex items-center gap-4 min-w-0 flex-1">
                    <div className="flex-shrink-0 w-12 h-12 rounded-lg bg-muted/50 flex items-center justify-center">
                      <Video className="size-6 text-muted-foreground" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-semibold text-foreground truncate">{session.source_name}</h3>
                        {session.video_filename && (
                          <span className="text-xs text-muted-foreground px-2 py-0.5 rounded bg-muted">
                            {session.video_filename}
                          </span>
                        )}
                        <Badge tone={session.tracking_active ? 'green' : 'orange'} dot>
                          {session.tracking_active ? 'TRACKING' : 'DETECTION ONLY'}
                        </Badge>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1">
                          <Clock className="size-3" />
                          Started: {formatDateTime(session.started_at)}
                        </span>
                        <span className="flex items-center gap-1">
                          <Clock className="size-3" />
                          Duration: {formatDuration(session.started_at, session.ended_at)}
                        </span>
                        <span className="flex items-center gap-1 text-primary">
                          <Eye className="size-3" />
                          Unique: {session.total_unique_vehicles}
                        </span>
                        <span className="flex items-center gap-1">
                          Frames: {session.total_frames_processed.toLocaleString()}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {expandedId === session.id ? (
                      <ChevronUp className="size-5 text-muted-foreground" />
                    ) : (
                      <ChevronDown className="size-5 text-muted-foreground" />
                    )}
                    <button
                      onClick={(e) => handleDelete(session.id, e)}
                      disabled={deletingId === session.id}
                      className="p-2 rounded-lg hover:bg-red-500/10 hover:text-red-400 transition-colors disabled:opacity-50"
                      title="Delete session"
                    >
                      {deletingId === session.id ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <Trash2 className="size-4" />
                      )}
                    </button>
                  </div>
                </div>

                {expandedId === session.id && detail && (
                  <div className="border-t border-border p-4 bg-muted/30 animate-in slide-in-from-top-2 duration-200">
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 mb-4">
                      {detail.counts.map((c) => {
                        const Icon = getClassIcon(c.class_name);
                        const color = classColors[c.class_name] || 'text-primary';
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

                    {detail.metrics && (
                      <div className="rounded-lg border border-border p-3 bg-muted/20">
                        <h4 className="text-sm font-semibold mb-2">Session Metrics</h4>
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
                          <div className="text-center">
                            <div className="text-lg font-bold tabular-nums">{detail.metrics.avg_fps?.toFixed(1) ?? 0}</div>
                            <div className="text-muted-foreground">Avg FPS</div>
                          </div>
                          <div className="text-center">
                            <div className="text-lg font-bold tabular-nums">{detail.metrics.avg_latency_ms?.toFixed(1) ?? 0}</div>
                            <div className="text-muted-foreground">Avg Latency (ms)</div>
                          </div>
                          <div className="text-center">
                            <div className="text-lg font-bold tabular-nums">{detail.metrics.max_fps?.toFixed(1) ?? 0}</div>
                            <div className="text-muted-foreground">Max FPS</div>
                          </div>
                          <div className="text-center">
                            <div className="text-lg font-bold tabular-nums">{detail.metrics.total_unique_vehicles ?? 0}</div>
                            <div className="text-muted-foreground">Total Unique</div>
                          </div>
                        </div>
                      </div>
                    )}

                    {(detail.lat !== null && detail.lng !== null) && (
                      <div className="rounded-lg border border-border p-3 bg-muted/20">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <MapPin className="size-4 text-primary" />
                            <span className="text-sm font-semibold">Location</span>
                          </div>
                          <a
                            href={`https://www.openstreetmap.org/?mlat=${detail.lat}&mlon=${detail.lng}#map=15/${detail.lat}/${detail.lng}`}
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
                            <div className="text-lg font-bold tabular-nums">{detail.lat.toFixed(5)}</div>
                            <div className="text-[10px] text-muted-foreground">Latitude</div>
                          </div>
                          <div className="text-center">
                            <div className="text-lg font-bold tabular-nums">{detail.lng.toFixed(5)}</div>
                            <div className="text-[10px] text-muted-foreground">Longitude</div>
                          </div>
                          {detail.location_name && (
                            <div className="col-span-2 text-center">
                              <div className="text-sm font-medium text-foreground">{detail.location_name}</div>
                              <div className="text-[10px] text-muted-foreground">Configured Location</div>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    <div className="mt-2 text-[11px] text-muted-foreground">
                      Session ID: {detail.id} ·
                      {detail.ended_at ? `Ended: ${formatDateTime(detail.ended_at)}` : 'Still active (streaming)'}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </Card>
  );
}