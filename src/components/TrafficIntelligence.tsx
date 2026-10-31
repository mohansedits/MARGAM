import { useEffect, useState, useCallback } from 'react';
import {
  Gauge,
  AlertTriangle,
  Activity,
  Eye,
  Car,
  Loader2,
  AlertCircle,
  Info,
  Settings,
  MapPin,
  Clock,
} from 'lucide-react';
import { Card, CardHeader, Badge, SectionHeader, MetricCard } from './ui/Card';

const API_BASE = (import.meta.env.VITE_YOLO_API_URL || 'http://localhost:8000').replace(/\/$/, '');

const CATEGORY_GAUGE_COLORS: Record<string, string> = { Low: '#22c55e', Moderate: '#f59e0b', High: '#f97316', Severe: '#ef4444', Unknown: '#64748b' };
const CATEGORY_COLORS: Record<string, string> = { Low: 'text-emerald-600 bg-emerald-100 dark:bg-emerald-900/30 dark:text-emerald-400', Moderate: 'text-amber-600 bg-amber-100 dark:bg-amber-900/30 dark:text-amber-400', High: 'text-orange-600 bg-orange-100 dark:bg-orange-900/30 dark:text-orange-400', Severe: 'text-red-600 bg-red-100 dark:bg-red-900/30 dark:text-red-400', Unknown: 'text-muted-foreground bg-muted' };

function getGaugePath(score: number): string {
  return `M100,100 L100,10 A90,90 0 0,1 ${100 + 90 * Math.sin((score / 100) * Math.PI)},${100 - 90 * Math.cos((score / 100) * Math.PI)}`;
}

function GaugeChart({ congestion }: { congestion: any | null }) {
  if (!congestion) return <div className="flex items-center justify-center h-64 text-muted-foreground">Initializing...</div>;
  const score = congestion.score;
  const path = getGaugePath(score);
  const strokeColor = congestion.category !== 'Unknown' ? CATEGORY_GAUGE_COLORS[congestion.category] : '#64748b';
  const glowColor = CATEGORY_GAUGE_COLORS[congestion.category] || '#64748b';

  return (
    <div className="flex flex-col items-center justify-center">
      <div className="relative w-64 h-64 sm:w-72 sm:h-72">
        <svg viewBox="0 0 200 200" className="w-full h-full">
          <path d="M100,100 L100,10 A90,90 0 0,1 190,100" fill="none" stroke="#e2e8f0" strokeWidth="20" />
          <path d="M190,100 A90,90 0 0,1 10,100" fill="none" stroke="#e2e8f0" strokeWidth="20" />
          <path d={path} fill="none" stroke={strokeColor} strokeWidth="20" strokeLinecap="round" style={{ filter: 'drop-shadow(0 0 8px ' + glowColor + ')' }} />
          <path d={path} fill="none" stroke={CATEGORY_GAUGE_COLORS[congestion.category] || '#64748b'} strokeWidth="20" strokeLinecap="round" opacity="0.3" />
        </svg>
      </div>
      <div className="mt-6 text-center space-y-2">
        <div className="flex items-center justify-center gap-4 text-sm">
          <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-full" style={{ backgroundColor: '#22c55e' }} /><span>Low (0-24)</span></span>
          <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-full" style={{ backgroundColor: '#f59e0b' }} /><span>Moderate (25-49)</span></span>
          <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-full" style={{ backgroundColor: '#f97316' }} /><span>High (50-74)</span></span>
          <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-full" style={{ backgroundColor: '#ef4444' }} /><span>Severe (75-100)</span></span>
        </div>
      </div>
    </div>
  );
}

function CongestionMetrics({ congestion }: { congestion: any }) {
  if (!congestion) return null;
  const confidenceValue = String((congestion.confidence ?? 0) * 100) + '%';
  const confidenceTone = congestion.confidence > 0.7 ? 'green' : congestion.confidence > 0.4 ? 'orange' : 'gray';
  const densityValue = String((congestion.density ?? 0).toFixed(2)) + ' veh/unit';
  const observationsValue = congestion.observations_used ?? 0;
  const stoppedPct = String((congestion.stopped_vehicle_ratio ?? 0) * 100) + '%';
  const slowPct = String((congestion.slow_vehicle_ratio ?? 0) * 100) + '%';
  const movingPct = String(Math.max(0, 100 - (congestion.stopped_vehicle_ratio + congestion.slow_vehicle_ratio) * 100).toFixed(0)) + '%';
  const densityTrend = congestion.density_trend ?? 'stable';

  return (
    <div className="w-full lg:w-80 space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <MetricCard label="Confidence" value={confidenceValue} icon={<Activity className="size-4" />} tone={confidenceTone} />
        <MetricCard label="Data Quality" value={congestion.data_quality ?? 'unknown'} icon={<Info className="size-4" />} />
        <MetricCard label="Density" value={densityValue} icon={<Car className="size-4" />} />
        <MetricCard label="Observations" value={observationsValue} icon={<Eye className="size-4" />} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 mt-4">
        <div className="rounded-lg border border-border p-3"><div className="flex items-center gap-2 text-xs text-muted-foreground mb-1"><span className="w-2 h-2 rounded-full bg-red-500" /><span>Stopped Ratio</span></div><div className="text-2xl font-bold tabular-nums text-red-600">{stoppedPct}</div></div>
        <div className="rounded-lg border border-border p-3"><div className="flex items-center gap-2 text-xs text-muted-foreground mb-1"><span className="w-2 h-2 rounded-full bg-orange-500" /><span>Slow Ratio</span></div><div className="text-2xl font-bold tabular-nums text-orange-600">{slowPct}</div></div>
        <div className="rounded-lg border border-border p-3"><div className="flex items-center gap-2 text-xs text-muted-foreground mb-1"><span className="w-2 h-2 rounded-full bg-emerald-500" /><span>Moving</span></div><div className="text-2xl font-bold tabular-nums text-emerald-600">{movingPct}</div></div>
        <div className="rounded-lg border border-border p-3"><div className="flex items-center gap-2 text-xs text-muted-foreground mb-1"><span className="w-2 h-2 rounded-full bg-blue-500" /><span>Density Trend</span></div><div className="text-2xl font-bold tabular-nums"><span className="text-blue-600">{densityTrend}</span></div></div>
      </div>
      <div className="mt-4 p-3 rounded-lg border border-border bg-muted/30">
        <h4 className="text-sm font-semibold mb-2">Congestion Factors</h4>
        <div className="grid gap-2 sm:grid-cols-3 text-xs">
          <div className="flex justify-between"><span className="text-muted-foreground">Density Weight</span><span className="font-medium">40%</span></div>
          <div className="flex justify-between"><span className="text-muted-foreground">Stopped Weight</span><span className="font-medium">35%</span></div>
          <div className="flex justify-between"><span className="text-muted-foreground">Slow Weight</span><span className="font-medium">25%</span></div>
        </div>
        <p className="mt-2 text-[11px] text-muted-foreground">Score = 0.4xDensity + 0.35xStopped% + 0.25xSlow%. Smoothed with EMA (a=0.3). Not calibrated to real km/h.</p>
      </div>
    </div>
  );
}

function BehaviorSignals({ signals }: { signals: any[] }) {
  if (signals.length === 0) return (
    <div className="flex min-h-[120px] flex-col items-center justify-center gap-3 text-center text-muted-foreground"><AlertTriangle className="size-10 opacity-50" /><p>No behavior signals detected</p><p className="text-sm">Waiting for sufficient observations...</p></div>
  );
  return (
    <div className="space-y-3">
      {signals.map((signal, idx) => (
        <div key={signal.signal + '-' + idx} className="flex items-start gap-3 p-3 rounded-lg border border-border bg-muted/30">
          <div className="flex-shrink-0 mt-0.5"><AlertTriangle className="size-5" /></div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-medium capitalize">{signal.signal.replace(/_/g, ' ')}</span>
              <Badge tone="gray">{String((signal.confidence * 100).toFixed(0)) + '% confidence'}</Badge>
              <span className="text-[10px] text-muted-foreground">{signal.data_quality} quality</span>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">{signal.description}</p>
            {signal.details && Object.keys(signal.details).length > 0 && (
              <div className="mt-2 text-[11px] text-muted-foreground font-mono">
                {Object.entries(signal.details).map(([k, v]) => (
                  <div key={k}>{k}: {typeof v === 'number' ? v.toFixed(2) : String(v)}</div>
                ))}
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function ThroughputDisplay({ throughput, status }: { throughput: any; status: any }) {
  if (!throughput) {
    return (
      <div className="flex min-h-[150px] flex-col items-center justify-center gap-3 text-center text-muted-foreground">
        <Activity className="size-10 opacity-50" />
        <p className="font-medium">No throughput data available</p>
        <p className="text-sm text-muted-foreground max-w-md">
          Configure a virtual counting line to measure vehicle throughput.
          {status?.counting_line_configured ? ' Line is configured but no crossings detected yet.' : ' No counting line configured.'}
        </p>
      </div>
    );
  }

  const windowSec = String(throughput.measurement_window_seconds.toFixed(0)) + 's';

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard label="Vehicles/Min" value={throughput.vehicles_per_minute.toFixed(1)} icon={<Activity className="size-4" />} tone="green" />
        <MetricCard label="Total Crossings" value={throughput.total_crossings} icon={<Activity className="size-4" />} />
        <MetricCard label="Unique Tracks" value={throughput.unique_tracks_crossed} icon={<Eye className="size-4" />} />
        <MetricCard label="Window" value={windowSec} icon={<Clock className="size-4" />} />
      </div>
      {Object.keys(throughput.crossings_by_class).length > 0 && (
        <div className="rounded-lg border border-border p-4">
          <h4 className="text-sm font-semibold mb-3">Crossings by Class</h4>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {Object.entries(throughput.crossings_by_class as Record<string, number>).map(([cls, count]) => (
              <div key={cls} className="flex items-center justify-between p-2 rounded-lg bg-muted/40">
                <span className="flex items-center gap-2 text-sm"><Car className="size-4" style={{color: '#0ea5e9'}} /><span className="capitalize">{cls}</span></span>
                <span className="text-lg font-bold tabular-nums">{count}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="mt-4 p-3 rounded-lg border border-amber-200 bg-amber-50 text-sm text-amber-800"><strong>Extrapolation Note:</strong> {throughput.extrapolation_note}</div>
      {!status?.counting_line_configured && (
        <div className="mt-4 p-4 rounded-lg border border-border bg-muted/30">
          <div className="flex items-center gap-2"><Info className="size-5 text-info" /><div><p className="font-medium">Counting line not configured</p><p className="text-sm text-muted-foreground">Set a virtual counting line via the API to enable throughput measurement. Use POST /api/traffic/counting-line with normalized coordinates (0-1).</p></div></div>
        </div>
      )}
    </div>
  );
}

function DataQualityInfo({ status }: { status: any }) {
  return (
    <Card>
      <CardHeader icon={<Info className="size-5" />} title="Data Quality & Session Info" sub="Observation quality and session metadata">
      </CardHeader>
      <div className="p-4 sm:p-5">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-border p-3"><div className="flex items-center gap-2 text-muted-foreground mb-1"><Eye className="size-4" /><span>Frame Buffer</span></div><div className="text-2xl font-bold tabular-nums">{status?.frame_buffer_size ?? 0}</div><div className="text-xs text-muted-foreground">frames in buffer</div></div>
          <div className="rounded-lg border border-border p-3"><div className="flex items-center gap-2 text-muted-foreground mb-1"><Car className="size-4" /><span>Active Tracks</span></div><div className="text-2xl font-bold tabular-nums">{status?.active_tracks ?? 0}</div><div className="text-xs text-muted-foreground">currently tracked</div></div>
          <div className="rounded-lg border border-border p-3"><div className="flex items-center gap-2 text-muted-foreground mb-1"><MapPin className="size-4" /><span>Counting Line</span></div><div className="text-2xl font-bold tabular-nums text-emerald-600">{status?.counting_line_configured ? 'Configured' : 'Not Set'}</div></div>
          <div className="rounded-lg border border-border p-3"><div className="flex items-center gap-2 text-muted-foreground mb-1"><Settings className="size-4" /><span>ROI</span></div><div className="text-2xl font-bold tabular-nums text-emerald-600">{status?.roi_configured ? 'Configured' : 'Default'}</div></div>
          <div className="rounded-lg border border-border p-3 sm:col-span-2"><div className="flex items-center gap-2 text-muted-foreground mb-1"><Activity className="size-4" /><span>Session Uptime</span></div><div className="text-2xl font-bold tabular-nums">{status?.uptime_seconds ?? 0}s</div></div>
          <div className="rounded-lg border border-border p-3 sm:col-span-2"><div className="flex items-center gap-2 text-muted-foreground mb-1"><MapPin className="size-4" /><span>Session ID</span></div><div className="text-2xl font-bold tabular-nums text-primary">{status?.session_id ?? 'None'}</div></div>
        </div>
      </div>
    </Card>
  );
}

export function TrafficIntelligence() {
  const [status, setStatus] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchStatus = useCallback(async () => {
    try {
      const response = await fetch(API_BASE + '/api/traffic/status');
      if (!response.ok) throw new Error('Failed to fetch traffic status');
      const data = await response.json();
      if (data.success) {
        setStatus(data.data);
      } else {
        throw new Error('Invalid response');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load traffic intelligence');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStatus();
    const interval = setInterval(fetchStatus, 2000);
    return () => clearInterval(interval);
  }, [fetchStatus]);

  const congestion = status?.congestion;
  const signals = status?.behavior_signals || [];
  const throughput = status?.throughput;

  const gaugeSub = congestion
    ? 'Score: ' + congestion.score + '/100 \u00b7 Confidence: ' + String((congestion.confidence * 100).toFixed(0)) + '% \u00b7 ' + congestion.data_quality + ' quality'
    : 'Initializing...';
  const badgeRight = congestion && (
    <Badge tone={congestion.category.toLowerCase() as any} dot>
      {congestion.category}
    </Badge>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-6">
        <div>
          <SectionHeader eyebrow="Traffic Intelligence" title="Congestion Analysis & Traffic Behavior" desc="Real-time congestion estimation, behavior analysis, and throughput metrics from live YOLO tracking." />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button onClick={() => window.location.reload()} className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium hover:bg-muted transition-colors">
            <Loader2 className="size-4" />
            Refresh
          </button>
        </div>
      </div>
      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-600 mb-4">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <Card>
        <CardHeader icon={<Gauge className="size-5" />} title="Current Congestion Estimate" sub={gaugeSub} right={badgeRight}>
        </CardHeader>
        <div className="p-4 sm:p-5">
          <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
            <GaugeChart congestion={congestion} />
            <CongestionMetrics congestion={congestion} />
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader icon={<AlertTriangle className="size-5" />} title="Traffic Behavior Signals" sub="Automated detection of traffic patterns and anomalies">
        </CardHeader>
        <div className="p-4 sm:p-5">
          <BehaviorSignals signals={signals} />
        </div>
      </Card>

      <Card>
        <CardHeader icon={<Activity className="size-5" />} title="Vehicle Throughput" sub="Virtual line crossing counts (requires counting line configuration)">
        </CardHeader>
        <div className="p-4 sm:p-5">
          <ThroughputDisplay throughput={throughput} status={status} />
        </div>
      </Card>

      <DataQualityInfo status={status} />
    </div>
  );
}