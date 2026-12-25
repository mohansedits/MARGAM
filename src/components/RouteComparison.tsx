import { useState, useEffect, useCallback } from 'react';
import {
  Navigation,
  Shield,
  AlertTriangle,
  Info,
} from 'lucide-react';
import { Card, CardHeader, Badge, MetricCard } from './ui/Card';
import { useSim } from '../context/SimulationContext';
import { fetchRealRoute } from '../services/routingService';

const API_BASE = (import.meta.env.VITE_YOLO_API_URL || 'http://localhost:8000').replace(/\/$/, '');

const CONGESTION_COLORS: Record<string, string> = {
  Low: '#16A34A',
  Moderate: '#D97706',
  High: '#DC2626',
  Severe: '#DC2626',
  Unknown: '#64748B',
};

const CONGESTION_LABELS: Record<string, string> = {
  Low: 'Low',
  Moderate: 'Moderate',
  High: 'High',
  Severe: 'Severe',
  Unknown: 'Unknown',
};

const SCORING_WEIGHTS = {
  travelTime: 0.4,
  distance: 0.25,
  congestion: 0.35,
};

async function fetchCongestion(): Promise<{
  score: number;
  category: string;
  confidence: number;
  data_quality: string;
  created_at: string;
} | null> {
  try {
    const res = await fetch(`${API_BASE}/api/traffic/congestion`, {
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data.success && data.congestion) {
      return data.congestion;
    }
    return null;
  } catch {
    return null;
  }
}

function scoreRoute(
  route: any,
  allRoutes: any[],
  weights: typeof SCORING_WEIGHTS
): { score: number; reason: string } {
  const maxTime = Math.max(...allRoutes.map((r) => r.durationMin), 1);
  const maxDist = Math.max(...allRoutes.map((r) => r.distanceKm), 1);

  const timeScore = ((maxTime - route.durationMin) / maxTime) * 100;
  const distScore = ((maxDist - route.distanceKm) / maxDist) * 100;
  const congScore =
    route.congestionScore !== null ? 100 - route.congestionScore : 50;

  const weighted =
    weights.travelTime * timeScore +
    weights.distance * distScore +
    weights.congestion * congScore;

  let reason = '';
  if (route.rank === 1) {
    const reasons: string[] = [];
    if (route.durationMin === Math.min(...allRoutes.map((r) => r.durationMin))) {
      reasons.push('fastest travel time');
    }
    if (route.distanceKm === Math.min(...allRoutes.map((r) => r.distanceKm))) {
      reasons.push('shortest distance');
    }
    if (route.congestionScore !== null && route.congestionScore <= 25) {
      reasons.push('light congestion');
    }
    reason =
      reasons.length > 0 ? `Recommended: ${reasons.join(', ')}.` : 'Balanced option.';
  } else {
    reason = 'Alternative route.';
  }

  return { score: Math.round(weighted), reason };
}

export function RouteComparison() {
  const {
    startPoint,
    destPoint,
    routeCoordinates,
    distanceKm,
    etaMin: simDurationMin,
  } = useSim();

  const [alternatives, setAlternatives] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [weights, setWeights] = useState<typeof SCORING_WEIGHTS>({ ...SCORING_WEIGHTS });

  const computeAlternatives = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const fetched: any[] = [];

      // Route 1: Server compute-route (OSRM road geometry / fallback)
      try {
        const r1 = await fetchRealRoute(startPoint.lat, startPoint.lng, destPoint.lat, destPoint.lng);
        fetched.push({
          id: 'route-1',
          label: 'Primary Route',
          description: r1.label || 'Server-computed route',
          coordinates: r1.coordinates,
          distanceKm: r1.distanceKm,
          durationMin: r1.durationMin,
          steps: r1.steps,
          source: r1.source,
          labelText: r1.label,
          congestionScore: null,
          congestionCategory: null,
          congestionConfidence: null,
          congestionDataQuality: null,
          congestionTimestamp: null,
          score: 0,
          rank: 0,
          reason: '',
          dataStale: false,
        });
      } catch {}

      // Route 2: Detour alternative
      try {
        const midLat = (startPoint.lat + destPoint.lat) / 2;
        const midLng = (startPoint.lng + destPoint.lng) / 2;
        const detourLat = midLat - (destPoint.lng - startPoint.lng) * 0.2;
        const detourLng = midLng + (destPoint.lat - startPoint.lat) * 0.2;
        const r2 = await fetchRealRoute(startPoint.lat, startPoint.lng, detourLat, detourLng);
        const r2b = await fetchRealRoute(detourLat, detourLng, destPoint.lat, destPoint.lng);
        fetched.push({
          id: 'route-2',
          label: 'Scenic Detour',
          description: 'Longer route via alternate arterial',
          coordinates: [...r2.coordinates, ...r2b.coordinates.slice(1)],
          distanceKm: r2.distanceKm + r2b.distanceKm,
          durationMin: r2.durationMin + r2b.durationMin,
          steps: [...r2.steps, ...r2b.steps],
          source: 'fallback',
          labelText: 'detour_alternative',
          congestionScore: null,
          congestionCategory: null,
          congestionConfidence: null,
          congestionDataQuality: null,
          congestionTimestamp: null,
          score: 0,
          rank: 0,
          reason: '',
          dataStale: false,
        });
      } catch {}

      // Route 3: Simulation baseline
      if (routeCoordinates && routeCoordinates.length > 0) {
        fetched.push({
          id: 'route-3',
          label: 'Simulation Baseline',
          description: 'Pre-computed simulation route',
          coordinates: routeCoordinates,
          distanceKm,
          durationMin: simDurationMin,
          steps: [],
          source: 'fallback',
          labelText: 'simulation_baseline',
          congestionScore: null,
          congestionCategory: null,
          congestionConfidence: null,
          congestionDataQuality: null,
          congestionTimestamp: null,
          score: 0,
          rank: 0,
          reason: '',
          dataStale: false,
        });
      }

      const congestion = await fetchCongestion();

      const withCongestion = fetched.map((r) => ({
        ...r,
        congestionScore: congestion?.score ?? null,
        congestionCategory: congestion?.category ?? null,
        congestionConfidence: congestion?.confidence ?? null,
        congestionDataQuality: congestion?.data_quality ?? null,
        congestionTimestamp: congestion?.created_at ?? null,
        dataStale:
          !congestion ||
          (Date.now() - new Date(congestion.created_at).getTime()) / 60000 > 5,
      }));

      const scored = withCongestion.map((r) => scoreRoute(r, withCongestion, weights));
      const ranked = withCongestion.map((r, idx) => ({
        ...r,
        score: scored[idx].score,
        reason: scored[idx].reason,
      }));

      ranked.sort((a, b) => b.score - a.score);
      ranked.forEach((r, idx) => {
        r.rank = idx + 1;
      });

      setAlternatives(ranked);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to compute route alternatives');
    } finally {
      setLoading(false);
    }
  }, [
    startPoint,
    destPoint,
    routeCoordinates,
    distanceKm,
    simDurationMin,
    weights,
  ]);

  useEffect(() => {
    computeAlternatives();
  }, [computeAlternatives]);

  const isRunning = alternatives.length > 0;

  return (
    <Card className="shadow-soft">
      <CardHeader
        icon={<Shield className="size-5" />}
        title="Route Alternative Comparison"
        sub="Multi-route analysis with congestion-aware ranking"
        right={
          <div className="flex items-center gap-2">
            <Badge
              tone={loading ? 'warning' : isRunning ? 'success' : 'muted'}
              dot
            >
              {loading ? 'Computingâ€¦' : `${alternatives.length} routes`}
            </Badge>
          </div>
        }
      />
      <div className="p-4 sm:p-5">
        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-lg border border-danger/30 fill-danger-surface p-3 text-sm text-danger">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {alternatives.length === 0 && !loading && !error && (
          <div className="flex flex-col items-center justify-center py-10 text-center text-fg-muted">
            <Navigation className="size-12 opacity-50 mb-3" />
            <p className="font-medium text-foreground">No route alternatives available</p>
            <p className="text-sm">Set origin and destination in the routing panel to compute alternatives.</p>
          </div>
        )}

        {alternatives.length > 0 && (
          <div>
            <div className="mb-6">
              <h3 className="text-xs font-bold uppercase tracking-wider text-fg-muted mb-3">
                Ranking Weights (configurable)
              </h3>
              <div className="grid gap-2 sm:grid-cols-3">
                {['travelTime', 'distance', 'congestion'].map((key) => (
                  <div key={key} className="rounded-lg border border-border fill-card p-3 shadow-soft">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-medium text-foreground">
                        {key.charAt(0).toUpperCase() + key.slice(1)}
                      </span>
                      <span className="text-[10px] font-mono text-primary font-bold">
                        {Math.round((weights as any)[key] * 100)}%
                      </span>
                    </div>
                    <div className="h-1 bg-border rounded-full overflow-hidden">
                      <div
                        className="h-full bg-primary rounded-full transition-colors duration-300"
                        style={{ width: `${(weights as any)[key] * 100}%` }}
                      ></div>
                    </div>
                  </div>
                ))}
                <p className="mt-2 text-[10px] text-fg-muted">
                  Adjust weights to change route ranking. Scores are normalized 0â€“100 per factor.
                </p>
              </div>

              <div className="space-y-3">
                {alternatives.map((route) => (
                  <div
                    key={route.id}
                    className={`rounded-lg border p-4 transition-colors ${
                      route.rank === 1
                        ? 'border-primary fill-primary-surface shadow-soft ring-1 ring-primary/20'
                        : 'border-border fill-card hover:bg-muted hover:border-border'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3 mb-2">
                      <div className="flex items-center gap-2">
                        <Badge
                          tone={route.rank === 1 ? 'success' : 'muted'}
                          dot
                        >
                          #{route.rank}
                        </Badge>
                        <span className={`font-bold text-lg ${route.rank === 1 ? 'text-primary' : 'text-foreground'}`}>
                          {route.label}
                        </span>
                        {route.labelText && (
                          <Badge tone="primary">
                            {route.labelText}
                          </Badge>
                        )}
                      </div>
                      <div className="text-right">
                        <div className="font-mono text-sm font-bold text-foreground">
                          {route.durationMin} min
                        </div>
                        <div className="text-[10px] text-fg-muted">
                          {route.distanceKm} km
                        </div>
                      </div>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-4 mb-3">
                      <div className="rounded-lg border border-border fill-card p-2 shadow-soft">
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[10px] text-fg-muted">Distance</span>
                          <span className="text-[11px] font-mono font-bold text-foreground">
                            {route.distanceKm.toFixed(1)} km
                          </span>
                        </div>
                        <div className="text-[10px] text-fg-muted">
                          {((route.distanceKm / Math.max(...alternatives.map((a) => a.distanceKm))) * 100).toFixed(0)}% of max
                        </div>
                      </div>
                      <div className="rounded-lg border border-border fill-card p-2 shadow-soft">
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[10px] text-fg-muted">ETA</span>
                          <span className="text-[11px] font-mono font-bold text-foreground">
                            {route.durationMin} min
                          </span>
                        </div>
                        <div className="text-[10px] text-fg-muted">
                          {((route.durationMin / Math.max(...alternatives.map((a) => a.durationMin))) * 100).toFixed(0)}% of max
                        </div>
                      </div>
                      <div className="rounded-lg border border-border fill-card p-2 shadow-soft">
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[10px] text-fg-muted">Congestion</span>
                          <span className="text-[11px] font-mono font-bold text-foreground">
                            {route.congestionScore !== null ? route.congestionScore.toFixed(0) : 'â€”'}
                          </span>
                        </div>
                        <div className="text-[10px] font-medium">
                          {route.congestionCategory
                            ? CONGESTION_LABELS[route.congestionCategory] || route.congestionCategory
                            : 'No data'}
                        </div>
                      </div>
                      <div className="rounded-lg border border-border fill-card p-2 shadow-soft">
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[10px] text-fg-muted">Score</span>
                          <span className="text-[11px] font-mono font-bold text-primary">
                            {route.score}
                          </span>
                        </div>
                        <div className="text-[10px] text-fg-muted">/ 100</div>
                      </div>
                    </div>

                    <div className="mb-2">
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-[10px] font-semibold text-fg-muted">
                          Why this route?
                        </span>
                        <Badge tone={route.rank === 1 ? 'success' : 'muted'} dot>
                          Rank #{route.rank}
                        </Badge>
                      </div>
                      <p className="text-xs text-fg-muted italic">{route.reason}</p>
                    </div>

                    {route.dataStale && (
                      <div className="mt-2 rounded-lg border border-warning/30 fill-warning-surface p-2">
                        <div className="flex items-center gap-2 text-[10px] text-warning">
                          <AlertTriangle className="size-3.5" />
                          <span>
                            Congestion data is stale (&gt;5 min). Route ranking may not reflect current conditions.
                          </span>
                        </div>
                      </div>
                    )}
                    {!route.congestionScore && !route.dataStale && (
                      <div className="mt-2 rounded-lg border border-primary/20 fill-primary-surface p-2">
                        <div className="flex items-center gap-2 text-[10px] text-primary">
                          <Info className="size-3.5" />
                          <span>
                            Using global congestion indicator. Location-specific traffic observations not yet available
                            for this route's intersections.
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                ))}

                <div className="mt-6 rounded-lg border border-border fill-card p-4 shadow-soft">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-fg-muted mb-3">
                    Operational Route Summary
                  </h3>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div>
                      <div className="text-[10px] text-fg-muted">Recommended Route</div>
                      <div className="font-bold text-foreground">{alternatives[0].label}</div>
                      <div className="text-[10px] text-fg-muted">
                        {alternatives[0].durationMin} min Â· {alternatives[0].distanceKm.toFixed(1)} km
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-fg-muted">Congestion Context</div>
                      <div className="font-bold text-foreground">
                        {alternatives[0].congestionCategory
                          ? CONGESTION_LABELS[alternatives[0].congestionCategory]
                          : 'No data'}
                      </div>
                      <div className="text-[10px] text-fg-muted">
                        Score: {alternatives[0].score}/100
                      </div>
                    </div>
                  </div>
                  <p className="mt-3 text-[10px] text-fg-muted">
                    This is a decision-support tool. Route recommendations are based on configurable weights and available
                    traffic data. Always verify road conditions before dispatching emergency vehicles.
                  </p>
                </div>
              </div>
            </div>
          </div>
          )}
        </div>
      </Card>
  );
}

