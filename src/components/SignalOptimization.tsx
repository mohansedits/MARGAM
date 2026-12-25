import { useState, useEffect, useCallback } from 'react';
import {
  AlertTriangle,
  Activity,
  Clock,
  Gauge,
  Info,
  Shield,
  TrafficCone,
  TrendingUp,
  TrendingDown,
  Minus,
  Plus,
} from 'lucide-react';
import { Card, CardHeader, Badge, MetricCard } from './ui/Card';
import { useSim } from '../context/SimulationContext';

const API_BASE = (import.meta.env.VITE_YOLO_API_URL || 'http://localhost:8000').replace(/\/$/, '');

type SignalNode = {
  id: string;
  name: string;
  lat: number;
  lng: number;
  isGreen: boolean;
};

type CongestionData = {
  score: number;
  category: string;
  confidence: number;
  density: number;
  stopped_vehicle_ratio: number;
  slow_vehicle_ratio: number;
  density_trend: string;
  data_quality: string;
  observations_used: number;
  created_at: string;
  details: Record<string, any>;
} | null;

type CongestionHistoryEntry = {
  score: number;
  category: string;
  confidence: number;
  density: number;
  slow_ratio: number;
  stopped_ratio: number;
  density_trend: string;
  data_quality: string;
  created_at: string;
};

type SignalStrategy = {
  id: string;
  name: string;
  description: string;
  baseDelay: number;
  efficiencyFactor: number;
};

const SIGNAL_STRATEGIES: SignalStrategy[] = [
  {
    id: 'fixed-time',
    name: 'Fixed-Time',
    description: 'Fixed cycle lengths regardless of traffic conditions',
    baseDelay: 15,
    efficiencyFactor: 0.70,
  },
  {
    id: 'actuated',
    name: 'Actuated',
    description: 'Signal timing adjusts based on real-time vehicle detection',
    baseDelay: 10,
    efficiencyFactor: 0.85,
  },
  {
    id: 'adaptive',
    name: 'Adaptive',
    description: 'Real-time optimization using live congestion and queue data',
    baseDelay: 7,
    efficiencyFactor: 0.92,
  },
];

async function fetchCongestion(): Promise<CongestionData> {
  try {
    const res = await fetch(`${API_BASE}/api/traffic/congestion`, {
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data.success && data.congestion) {
      return data.congestion as CongestionData;
    }
    return null;
  } catch {
    return null;
  }
}

async function fetchCongestionHistory(): Promise<CongestionHistoryEntry[]> {
  try {
    const res = await fetch(`${API_BASE}/api/traffic/history?limit=50`, {
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return [];
    const data = await res.json();
    if (data.success && data.history) {
      return data.history as CongestionHistoryEntry[];
    }
    return [];
  } catch {
    return [];
  }
}

async function fetchStatus(): Promise<any> {
  try {
    const res = await fetch(`${API_BASE}/api/status`, {
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data;
  } catch {
    return null;
  }
}

function estimateDelay(
  signalCount: number,
  congestionScore: number,
  strategy: SignalStrategy
): number {
  const baseDelay = signalCount * strategy.baseDelay;
  const congestionPenalty = (congestionScore / 100) * signalCount * 8;
  const totalDelay = (baseDelay + congestionPenalty) / strategy.efficiencyFactor;
  return Math.round(totalDelay);
}

function estimateQueueLength(
  congestionScore: number,
  signalCount: number
): number {
  const vehiclesPerSignal = (congestionScore / 100) * 8;
  return Math.round(vehiclesPerSignal * signalCount);
}

function scoreStrategy(
  delay: number,
  congestionScore: number,
  efficiencyFactor: number,
  weights: { time: number; congestion: number; reliability: number }
): number {
  const timeScore = Math.max(0, 100 - delay * 2);
  const congestionScoreNorm = Math.max(0, 100 - congestionScore);
  const reliabilityScore = efficiencyFactor * 100;
  return Math.round(
    weights.time * timeScore +
      weights.congestion * congestionScoreNorm +
      weights.reliability * reliabilityScore
  );
}

export function SignalOptimization() {
  const { signalsOnRoute, corridor, heavyTraffic, routeCoordinates, distanceKm } = useSim();

  const [congestion, setCongestion] = useState<CongestionData>(null);
  const [congestionHistory, setCongestionHistory] = useState<CongestionHistoryEntry[]>([]);
  const [backendStatus, setBackendStatus] = useState<any>(null);
  const [selectedStrategyId, setSelectedStrategyId] = useState<string>('actuated');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchAllData = useCallback(async () => {
    setLoading(true);
    try {
      const [cData, hData, sData] = await Promise.all([
        fetchCongestion(),
        fetchCongestionHistory(),
        fetchStatus(),
      ]);
      setCongestion(cData);
      setCongestionHistory(hData);
      setBackendStatus(sData);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch signal optimization data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAllData();
  }, [fetchAllData]);

  const signalCount = signalsOnRoute.length;
  const congestionScore = congestion ? congestion.score : 0;
  const congestionCategory = congestion ? congestion.category : 'Unknown';
  const congestionConfidence = congestion ? congestion.confidence : 0;
  const dataQuality = congestion ? congestion.data_quality : 'unknown';
  const density = congestion ? congestion.density : 0;
  const stoppedRatio = congestion ? congestion.stopped_vehicle_ratio : 0;
  const slowRatio = congestion ? congestion.slow_vehicle_ratio : 0;
  const densityTrend = congestion ? congestion.density_trend : 'unknown';
  const observationsUsed = congestion ? congestion.observations_used : 0;
  const congestionCreatedAt = congestion ? congestion.created_at : null;

  const congestionStale =
    !congestion ||
    (Date.now() - new Date(congestion.created_at).getTime()) / 60000 > 5;

  const selectedStrategy = SIGNAL_STRATEGIES.find((s) => s.id === selectedStrategyId) || SIGNAL_STRATEGIES[1];

  const currentDelay = estimateDelay(signalCount, congestionScore, selectedStrategy);
  const queueLength = estimateQueueLength(congestionScore, signalCount);

  const strategyResults = SIGNAL_STRATEGIES.map((s) => ({
    ...s,
    delay: estimateDelay(signalCount, congestionScore, s),
    queueLength: estimateQueueLength(congestionScore, signalCount),
  }));

  const bestStrategy = strategyResults.reduce((best, s) => (s.delay < best.delay ? s : best), strategyResults[0]);

  const potentialSavings = Math.max(0, currentDelay - bestStrategy.delay);

  const historicalScores = congestionHistory.map((h) => h.score);
  const avgHistoricalCongestion =
    historicalScores.length > 0
      ? historicalScores.reduce((a, b) => a + b, 0) / historicalScores.length
      : congestionScore;

  const historicalStrategyPerformance = SIGNAL_STRATEGIES.map((s) => ({
    ...s,
    avgDelay: estimateDelay(signalCount, avgHistoricalCongestion, s),
  }));

  const historicalBest = historicalStrategyPerformance.reduce(
    (best, s) => (s.avgDelay < best.avgDelay ? s : best),
    historicalStrategyPerformance[0]
  );

  const vehicleCount = backendStatus?.vehicle_count ?? 0;
  const uniqueVehicleCount = backendStatus?.unique_vehicle_count ?? 0;
  const backendCounts = backendStatus?.counts ?? {};
  const backendUniqueCounts = backendStatus?.unique_counts ?? {};

  return (
    <Card className="shadow-soft">
      <CardHeader
        icon={<TrafficCone className="size-5" />}
        title="Traffic Signal Optimization"
        sub="Signal timing recommendations for signalized intersections along the route"
        right={
          <Badge tone={corridor ? 'success' : 'warning'} dot>
            {corridor ? 'GREEN CORRIDOR ACTIVE' : 'STANDBY'}
          </Badge>
        }
      />
      <div className="p-4 sm:p-5">
        {/* Disclaimer */}
        <div className="mb-6 rounded-lg border border-warning/30 fill-warning-surface p-3">
          <div className="flex items-start gap-2 text-[10px] text-warning">
            <Shield className="size-3.5" />
            <span>
              Decision-Support Tool. Recommendations are based on simulation models and available traffic data.
              No actual signal-control commands are issued or sent to roadside equipment.
            </span>
          </div>
        </div>

        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-lg border border-danger/30 fill-danger-surface p-3 text-sm text-danger">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Traffic Volume Summary */}
        <div className="mb-6">
          <h3 className="text-xs font-bold uppercase tracking-wider text-fg-muted mb-3">Traffic Volume Summary</h3>
          <div className="grid gap-3 sm:grid-cols-6">
            <MetricCard
              label="Vehicles (Current Frame)"
              value={vehicleCount}
              icon={<Activity className="size-4" />}
            />
            <MetricCard
              label="Unique Vehicles (Session)"
              value={uniqueVehicleCount}
              icon={<Activity className="size-4" />}
            />
            <MetricCard
              label="Cars"
              value={backendCounts.car ?? 0}
              icon={<Activity className="size-4" />}
            />
            <MetricCard
              label="Motorcycles"
              value={backendCounts.motorcycle ?? 0}
              icon={<Activity className="size-4" />}
            />
            <MetricCard
              label="Buses"
              value={backendCounts.bus ?? 0}
              icon={<Activity className="size-4" />}
            />
            <MetricCard
              label="Trucks"
              value={backendCounts.truck ?? 0}
              icon={<Activity className="size-4" />}
            />
            <MetricCard
              label="Bicycles"
              value={backendCounts.bicycle ?? 0}
              icon={<Activity className="size-4" />}
            />
            <MetricCard
              label="Signalized Intersections"
              value={signalCount}
              icon={<Activity className="size-4" />}
            />
          </div>
          <p className="mt-2 text-[10px] text-fg-muted">
            Vehicle counts come from live YOLO detection on the active video source. Unique vehicles are counted once
            per track ID per session.
          </p>
        </div>

        {/* Signal Overview */}
        <div className="grid gap-4 sm:grid-cols-4 mb-6">
          <MetricCard
            label="Congestion Score"
            value={congestionScore.toFixed(0)}
            icon={<Gauge className="size-4" />}
            tone={
              congestionScore >= 75
                ? 'danger'
                : congestionScore >= 50
                  ? 'warning'
                  : congestionScore >= 25
                    ? 'muted'
                    : 'success'
            }
          />
          <MetricCard
            label="Current Delay Estimate"
            value={currentDelay + 's'}
            icon={<Clock className="size-4" />}
          />
          <MetricCard
            label="Estimated Queue Length"
            value={queueLength + ' vehicles'}
            icon={<TrafficCone className="size-4" />}
            tone={queueLength > 20 ? 'danger' : queueLength > 10 ? 'warning' : 'success'}
          />
          <MetricCard
            label="Potential Savings"
            value={potentialSavings + 's'}
            icon={<Activity className="size-4" />}
            tone={potentialSavings > 0 ? 'success' : 'muted'}
          />
        </div>

        {/* Signalized Intersections Along Route */}
        <div className="mb-6">
          <h3 className="text-xs font-bold uppercase tracking-wider text-fg-muted mb-3">Signalized Intersections ({signalCount})</h3>
          <div className="space-y-2">
            {signalsOnRoute.map((signal) => {
              const state = signal.state ?? (signal.isGreen ? 'green' : 'red');
              const stateLabel = state.toUpperCase();
              const tone = state === 'green' ? 'success' : state === 'yellow' ? 'warning' : 'danger';
              const dotClass =
                state === 'green' ? 'bg-success' : state === 'yellow' ? 'bg-warning' : 'bg-danger';
              const textClass =
                state === 'green'
                  ? 'text-success'
                  : state === 'yellow'
                    ? 'text-warning'
                    : 'text-danger';
              const actionLabel =
                state === 'green' ? 'CLEAR' : state === 'yellow' ? 'CAUTION' : 'STOP';
              return (
                <div
                  key={signal.id}
                  className="flex items-center justify-between gap-2 p-3 rounded-lg border border-border fill-card shadow-soft"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className={`w-2 h-2 shrink-0 rounded-full ${dotClass}`}></span>
                      <span className="font-medium text-sm truncate">{signal.name}</span>
                    </div>
                    <span className={`text-xs font-bold ${textClass}`}>{stateLabel}</span>
                    {signal.preempted && (
                      <span className="text-[10px] font-semibold text-fg-muted">preempted</span>
                    )}
                  </div>
                  <Badge tone={tone} dot>
                    {actionLabel}
                  </Badge>
                </div>
              );
            })}
            {signalsOnRoute.length === 0 && (
              <p className="rounded-lg border border-dashed border-border fill-surface p-3 text-xs text-fg-muted">
                No simulated signals on the active route. Plan a route with OSRM to populate signal
                markers.
              </p>
            )}
          </div>
          <p className="mt-2 text-[10px] text-fg-muted">
            Signal states are simulated for demonstration. Real signal state would come from connected traffic
            controller data or computer-vision observation of signal heads.
          </p>
        </div>

        {/* Signal Phase Strategy Comparison */}
        <div className="mb-6">
          <h3 className="text-xs font-bold uppercase tracking-wider text-fg-muted mb-3">Signal Phase Strategy Comparison</h3>
          <p className="text-[10px] text-fg-muted mb-3">
            Estimated delay at {signalCount} signalized intersections under current congestion conditions
            (score: {congestionScore.toFixed(0)} / 100, category: {congestionCategory}).
          </p>
          <div className="space-y-2">
            {strategyResults.map((s) => {
              const isBest = s === bestStrategy;
              const isSelected = s.id === selectedStrategyId;
              const borderClass = isSelected ? 'border-primary fill-primary-surface' : 'border-border fill-card hover:bg-muted hover:border-border';
              return (
                <div
                  key={s.id}
                  className={`flex items-center justify-between p-3 rounded-lg border ${borderClass} cursor-pointer`}
                >
                  <div className="flex items-center gap-3">
                    <span className="font-medium">{s.name}</span>
                    <span className="text-xs text-fg-muted">{s.description}</span>
                  </div>
                  <div className="flex items-center gap-4">
                    <span className="text-[10px] text-fg-muted">{s.delay}s est. delay</span>
                    <span className="text-[10px] text-fg-muted">{s.queueLength} veh. queue</span>
                    <span className="text-xs font-mono font-bold">
                      {isBest ? 'BEST' : isSelected ? 'SELECTED' : ''}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Active Strategy Selector */}
        <div className="mb-6">
          <h3 className="text-xs font-bold uppercase tracking-wider text-fg-muted mb-3">Active Signal Strategy</h3>
          <div className="grid gap-2 sm:grid-cols-3">
            {SIGNAL_STRATEGIES.map((s) => (
              <button
                key={s.id}
                onClick={() => setSelectedStrategyId(s.id)}
                className={`rounded-lg border p-3 text-center text-xs font-bold transition-colors cursor-pointer border-transparent ${
                  selectedStrategyId === s.id
                    ? 'fill-primary-surface text-primary shadow-soft'
                    : 'fill-card text-fg-muted hover:bg-muted hover:border-border border-border'
                }`}
              >
                <div className="text-[11px]">{s.name}</div>
                <div className="text-[10px] text-fg-muted mt-1">{estimateDelay(signalCount, congestionScore, s)}s est. delay</div>
              </button>
            ))}
          </div>
          <p className="mt-2 text-[10px] text-fg-muted">Selected: {selectedStrategy.name} — {selectedStrategy.description}</p>
        </div>

        {/* Historical Performance Comparison */}
        <div className="mb-6">
          <h3 className="text-xs font-bold uppercase tracking-wider text-fg-muted mb-3">Historical Performance Comparison</h3>
          <p className="text-[10px] text-fg-muted mb-3">
            Average delay under each strategy using {congestionHistory.length} historical congestion observations
            (average historical congestion score: {avgHistoricalCongestion.toFixed(0)} / 100).
          </p>
          <div className="space-y-2">
            {historicalStrategyPerformance.map((s) => {
              const isHistoricalBest = s === historicalBest;
              return (
                <div
                  key={s.id}
                  className="flex items-center justify-between p-3 rounded-lg border border-border fill-muted shadow-soft"
                >
                  <div className="flex items-center gap-3">
                    <span className="font-medium">{s.name}</span>
                    <span className="text-xs text-fg-muted">{s.description}</span>
                  </div>
                  <div className="flex items-center gap-4">
                    <span className="text-[10px] text-fg-muted">{s.avgDelay}s avg. delay</span>
                    <span className="text-xs font-mono font-bold">
                      {isHistoricalBest ? 'BEST HISTORICAL' : ''}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
          <p className="mt-2 text-[10px] text-fg-muted">
            Historical comparison uses congestion scores from {congestionHistory.length} past congestion observations. Current
            congestion score: {congestionScore.toFixed(0)} / 100 ({congestionCategory}).
          </p>
        </div>

        {/* Recommendation */}
        <div className="mb-6 rounded-lg border border-primary/20 fill-primary-surface p-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-primary mb-2">Recommendation</h3>
          <div className="flex items-start gap-3">
            <Shield className="size-4 text-secondary" />
            <div className="flex-1">
              <div className="font-medium text-foreground">
                Recommended strategy: <span className="font-bold">{bestStrategy.name}</span>
              </div>
              <div className="text-sm text-fg-muted">
                {bestStrategy.description}. Estimated delay: {bestStrategy.delay}s at {signalCount} signalized
                intersections with current congestion score of {congestionScore.toFixed(0)} / 100.
              </div>
              {potentialSavings > 0 && (
                <div className="mt-1 text-xs text-success font-medium">
                  Potential delay reduction vs. current strategy: {potentialSavings}s
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Data Quality Notice */}
        {(congestionStale || congestionConfidence < 0.5) && (
          <div className="mt-4 rounded-lg border border-warning/30 fill-warning-surface p-3">
            <div className="flex items-center gap-2 text-[10px] text-warning">
              <Info className="size-3.5" />
              <span>
                {congestionStale
                  ? 'Congestion data is stale (&gt;5 min). Recommendations may not reflect current conditions.'
                  : 'Low confidence in congestion data. Recommendations should be treated with caution.'}
              </span>
            </div>
          </div>
        )}

        {/* Model Assumptions */}
        <div className="mt-4 rounded-lg border border-primary/20 fill-primary-surface p-3">
          <div className="flex items-start gap-2 text-[10px] text-primary">
            <Info className="size-3.5" />
            <span>Model Assumptions</span>
          </div>
          <ul className="mt-2 text-[10px] text-fg-muted space-y-1 list-disc pl-4">
            <li>Delay model: {signalCount} signals × base delay + congestion penalty ÷ strategy efficiency</li>
            <li>Queue length estimate: congestion score / 100 × 8 vehicles per signal × {signalCount} signals</li>
            <li>Congestion score is from global traffic intelligence (not location-specific per intersection)</li>
            <li>Efficiency factors: Fixed-Time 70%, Actuated 85%, Adaptive 92%</li>
            <li>Historical comparison uses {congestionHistory.length} past congestion observations</li>
            <li>No actual traffic signal controllers are connected or controlled — no commands are sent</li>
          </ul>
        </div>
      </div>
    </Card>
  );
}
