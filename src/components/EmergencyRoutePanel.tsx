import { useState } from 'react';
import {
  Siren,
  Ambulance,
  Building2,
  TrafficCone,
  Route as RouteIcon,
  Clock,
  Navigation,
  Zap,
  Gauge,
  Timer,
  Activity,
  CheckCircle2,
  Bot,
  Volume2,
  ArrowRight,
} from 'lucide-react';
import { useSim } from '../context/SimulationContext';
import { Card, CardHeader, Badge, MetricCard } from './ui/Card';

export function EmergencyRoutePanel() {
  const {
    phase,
    rerouted,
    routeCoordinates,
    analyzing,
    heavyTraffic,
    corridor,
    destPoint,
    distanceKm,
    speedKmh,
    setSpeedKmh,
    remainingDistanceKm,
    activeEtaSeconds,
    arrivalClockTime,
    simPace,
    setSimPace,
    progressPercent,
    startRoute,
  } = useSim();

  const [showSpeedControls, setShowSpeedControls] = useState(false);

  const routeStatus =
    phase === 'arrived'
      ? { text: 'ARRIVED', tone: 'success' as const }
      : phase === 'running'
        ? { text: rerouted ? 'REROUTED DETOUR' : 'ACTIVE CORRIDOR', tone: 'success' as const }
        : routeCoordinates && routeCoordinates.length > 0
          ? { text: 'OPTIMIZED', tone: 'primary' as const }
          : analyzing
            ? { text: 'CALCULATING', tone: 'primary' as const }
            : { text: 'STANDBY', tone: 'muted' as const };

  const trafficLabel = heavyTraffic ? 'CONGESTED' : corridor ? 'CLEARED' : 'MODERATE';

  // Format seconds into MM:SS
  const formatStopwatch = (totalSec: number) => {
    if (phase === 'arrived') return { mins: '00', secs: '00' };
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return {
      mins: String(mins).padStart(2, '0'),
      secs: String(secs).padStart(2, '0'),
    };
  };

  const { mins, secs } = formatStopwatch(activeEtaSeconds);

  // Reasonable urban emergency speeds
  const speedPresets = [
    { label: 'Congested', speed: 22 },
    { label: 'Normal Flow', speed: 34 },
    { label: 'Green Wave', speed: 48 },
    { label: 'Express Priority', speed: 60 },
  ];

  const paceOptions = [
    { label: '1x Smooth', value: 1 },
    { label: '2x Brisk', value: 2 },
    { label: '4x Fast', value: 4 },
  ];

  return (
    <Card id="emergency-route" className="overflow-hidden shadow-soft">
      <CardHeader
        icon={<Siren className="size-5" />}
        title="Emergency Route Operations"
        sub="Live telemetry & clearance coordinator"
        right={
          <Badge tone={routeStatus.tone} dot>
            {routeStatus.text}
          </Badge>
        }
      />

      {/* Primary Estimated Arrival Time (ETA) Live Counter Card */}
      <div className="border-b border-border fill-card p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-fg-muted">
            <Timer className="size-4 text-primary" />
            <span>Estimated Arrival Time (ETA)</span>
          </div>
          {phase === 'running' ? (
            <span className="flex items-center gap-1.5 rounded-full border border-primary/20 fill-primary-surface px-2 py-0.5 text-[10px] font-extrabold text-primary">
              <span className="size-2 animate-ping rounded-full bg-primary" />
              Live Countdown
            </span>
          ) : phase === 'arrived' ? (
            <span className="flex items-center gap-1 rounded-full border border-success/20 fill-success-surface px-2 py-0.5 text-[10px] font-extrabold text-success">
              <CheckCircle2 className="size-3" />
              Delivered
            </span>
          ) : (
            <span className="rounded-full border border-border fill-card px-2 py-0.5 text-[10px] font-bold text-fg-muted">
              Standby
            </span>
          )}
        </div>

        {/* Large Digital Stopwatch Display */}
        <div className="mt-3 flex items-center justify-center gap-2">
          {/* Minutes Box */}
          <div className="flex flex-col items-center">
            <div className="flex min-w-[76px] items-center justify-center rounded-xl border border-border fill-card p-3 py-2 text-center shadow-soft">
              <span className="font-mono text-3xl sm:text-4xl font-extrabold tracking-tight text-foreground">
                {mins}
              </span>
            </div>
            <span className="mt-1 text-[10px] font-extrabold tracking-widest text-fg-muted uppercase">
              Minutes
            </span>
          </div>

          <span className="text-3xl font-black text-primary pb-4 animate-pulse">:</span>

          {/* Seconds Box */}
          <div className="flex flex-col items-center">
            <div className="flex min-w-[76px] items-center justify-center rounded-xl border border-border fill-card p-3 py-2 text-center shadow-soft">
              <span className="font-mono text-3xl sm:text-4xl font-extrabold tracking-tight text-primary">
                {secs}
              </span>
            </div>
            <span className="mt-1 text-[10px] font-extrabold tracking-widest text-fg-muted uppercase">
              Seconds
            </span>
          </div>
        </div>

        {/* Duration Formula Breakdown based on Active Distance & Speed */}
        <div className="mt-3 rounded-xl border border-border fill-card p-3 shadow-soft text-xs">
          <div className="flex items-center justify-between text-fg-muted">
            <span className="flex items-center gap-1 font-semibold">
              <Gauge className="size-3 text-primary" />
              Speed: <b className="text-foreground">{speedKmh} km/h</b>
            </span>
            <span className="flex items-center gap-1 font-semibold">
              <Navigation className="size-3 text-primary" />
              Remaining: <b className="text-foreground">{remainingDistanceKm} km</b>
            </span>
            <span className="flex items-center gap-1 font-semibold">
              <Clock className="size-3 text-primary" />
              Target: <b className="text-foreground font-mono">{arrivalClockTime}</b>
            </span>
          </div>

          {/* Transit Progress Bar */}
          <div className="mt-2">
            <div className="flex items-center justify-between text-[10px] font-bold text-fg-muted mb-1">
              <span>Route Progress</span>
              <span className="font-mono text-primary">{Math.round(progressPercent * 100)}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-border">
              <div
                className="h-full bg-primary transition-colors duration-300"
                style={{ width: `${Math.round(progressPercent * 100)}%` }}
              />
            </div>
          </div>

          {/* Formula Explanation */}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5 border-t border-border/60 pt-1.5 text-[10px] text-fg-muted">
            <span>
              Model: <code className="font-mono text-foreground font-semibold">{remainingDistanceKm} km @ {speedKmh} km/h + junction buffer</code>
            </span>
            <button
              onClick={() => setShowSpeedControls(!showSpeedControls)}
              className="text-primary font-bold hover:underline cursor-pointer"
            >
              {showSpeedControls ? 'Hide Calibration' : 'Calibrate Speed & Pace'}
            </button>
          </div>
        </div>

        {/* Interactive Speed & Simulation Pace Calibration */}
        {showSpeedControls && (
          <div className="mt-2.5 space-y-2.5 rounded-xl border border-border fill-card p-3 shadow-soft text-xs">
            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-bold text-foreground">
                  Transit Velocity (recalculates realistic ETA):
                </span>
                <span className="text-[10px] font-mono text-primary font-bold">{speedKmh} km/h</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {speedPresets.map((preset) => (
                  <button
                    key={preset.label}
                    onClick={() => setSpeedKmh(preset.speed)}
                    className={`rounded-lg px-2 py-1.5 text-center text-[11px] font-bold transition-colors cursor-pointer border border-transparent ${
                      speedKmh === preset.speed
                        ? 'fill-primary text-primary-foreground shadow-soft'
                        : 'fill-card text-fg-muted hover:bg-muted hover:text-foreground hover:border-border'
                    }`}
                  >
                    <div>{preset.speed} km/h</div>
                    <div className="text-[9px] opacity-80">{preset.label}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="border-t border-border/60 pt-2">
              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-bold text-foreground">
                  Simulation Playback Pace:
                </span>
                <span className="text-[10px] text-fg-muted">
                  {simPace === 1 ? 'Realistic ~55s run' : simPace === 2 ? 'Brisk ~28s run' : 'Fast ~14s run'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {paceOptions.map((opt) => (
                  <button
                    key={opt.label}
                    onClick={() => setSimPace(opt.value)}
                    className={`rounded-lg px-2 py-1 text-center text-[11px] font-bold transition-colors cursor-pointer border border-transparent ${
                      simPace === opt.value
                        ? 'fill-primary text-primary-foreground shadow-soft'
                        : 'fill-card text-fg-muted hover:bg-muted hover:text-foreground hover:border-border'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Secondary Operational Metrics Grid */}
      <div className="grid grid-cols-2 gap-2.5 p-4">
        <MetricCard
          label="Unit"
          icon={<Ambulance className="size-3.5" />}
          value="AMBULANCE-01 (ALS)"
        />
        <MetricCard
          label="Hospital Destination"
          icon={<Building2 className="size-3.5" />}
          value={<span className="truncate block text-foreground" title={destPoint.name}>{destPoint.name}</span>}
        />
        <MetricCard
          label="Corridor Traffic"
          icon={<TrafficCone className="size-3.5" />}
          value={trafficLabel}
          tone={trafficLabel === 'CLEARED' ? 'success' : trafficLabel === 'CONGESTED' ? 'warning' : 'primary'}
        />
        <MetricCard
          label="Corridor State"
          icon={<RouteIcon className="size-3.5" />}
          value={routeStatus.text}
          tone={routeStatus.tone}
        />
        <MetricCard
          label="Total Path"
          icon={<Navigation className="size-3.5" />}
          value={
            <span className="font-mono text-2xl font-bold text-foreground">
              {distanceKm.toFixed(1)} km
            </span>
          }
        />
        <MetricCard
          label="Active Velocity"
          icon={<Activity className="size-3.5" />}
          value={
            <span className="font-mono text-2xl font-bold text-primary">
              {speedKmh} <span className="text-sm font-normal text-fg-muted">km/h</span>
            </span>
          }
        />
      </div>

      {/* AI Driver Instruction Teaser */}
      <div className="px-4 pb-3">
        <a
          href="#driver-guidance"
          className="group block rounded-xl border border-primary/20 fill-primary-surface p-3 transition-colors hover:border-primary/40 hover:bg-primary/40"
        >
          <div className="flex items-center justify-between text-[11px] font-extrabold uppercase tracking-wider text-primary">
            <span className="flex items-center gap-1.5">
              <Bot className="size-3.5" />
              <span>AI Driver Copilot Guidance</span>
            </span>
            <span className="flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
              <span>View HUD</span>
              <ArrowRight className="size-3" />
            </span>
          </div>
          <p className="mt-1.5 text-xs font-semibold text-foreground line-clamp-2">
            {rerouted
              ? 'Detour active: execute safe maneuver onto bypass arterial.'
              : corridor
                ? `Hold center corridor at ${speedKmh} km/h. Automated Green Wave engaged.`
                : `Defensive emergency heading toward ${destPoint.name}. Siren active.`}
          </p>
        </a>
      </div>

      {/* Dispatch Trigger Button */}
      <div className="px-4 pb-4">
        <button
          onClick={startRoute}
          disabled={phase === 'running'}
          className="flex w-full items-center justify-center gap-2 rounded-xl fill-primary text-primary-foreground shadow-soft transition-colors hover:bg-primary/90 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
        >
          <Zap className="size-5" />
          {phase === 'running'
            ? 'AMBULANCE EN ROUTE'
            : phase === 'arrived'
              ? 'PATIENT TRANSFERRED — RESET'
              : 'ENGAGE EMERGENCY CORRIDOR'}
        </button>
      </div>
    </Card>
  );
}
