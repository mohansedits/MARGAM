import { useEffect, useState } from 'react';
import { Eye, Car, Bike, Bus, Truck, Gauge, AlertCircle, Activity } from 'lucide-react';
import { Card, Badge } from './ui/Card';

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
};

const VEHICLE_CLASSES = ['car', 'motorcycle', 'bus', 'truck', 'bicycle'] as const;
type VehicleClass = typeof VEHICLE_CLASSES[number];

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

export function VehicleTelemetry() {
  const [status, setStatus] = useState<VisionStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const poll = async () => {
      try {
        const response = await fetchWithTimeout(`${API_BASE}/api/status`, {}, 4000);
        if (!response.ok) throw new Error('Backend not responding');
        const data = await response.json();
        if (active) setStatus(data);
      } catch {
        if (active) setStatus(null);
      }
    };
    void poll();
    const id = window.setInterval(poll, 2000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, []);

  if (!status) {
    if (error) {
      return (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Card key="error" className="col-span-6 p-4 shadow-soft">
            <AlertCircle className="size-5 text-danger" />
            <div className="mt-2 text-sm text-danger font-medium">
              Cannot reach YOLO backend — telemetry unavailable
            </div>
            <div className="text-[11px] text-fg-muted">
              Start the Python backend at http://localhost:8000 to view real telemetry.
            </div>
          </Card>
        </div>
      );
    }
    return (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Card key="loading" className="col-span-6 p-4 shadow-soft">
          <div className="flex items-center gap-3">
            <Activity className="size-5 text-primary" />
            <span className="text-sm font-semibold text-fg-muted">Loading telemetry…</span>
          </div>
        </Card>
      </div>
    );
  }

  const counts = status.counts || {};
  const uniqueCounts = status.unique_counts || {};
  const uniqueTotal = status.unique_vehicle_count ?? 0;
  const vehicleCount = status.vehicle_count || 0;

  // Density estimate: vehicles per frame scaled to a 0-100 percentage (not real km/h)
  const densityValue = Math.min(100, Math.round((vehicleCount / 20) * 100));

  const telemetryItems = [
    {
      label: 'Vehicles Detected',
      value: vehicleCount,
      icon: Eye,
      sub: 'in latest processed frame',
    },
    {
      label: 'Unique Vehicles (Session)',
      value: uniqueTotal,
      icon: Eye,
      sub: 'counted once per track ID',
    },
    {
      label: 'Cars',
      value: counts.car || 0,
      icon: Car,
      sub: classLabels.car.toLowerCase(),
    },
    {
      label: 'Motorcycles',
      value: counts.motorcycle || 0,
      icon: Bike,
      sub: classLabels.motorcycle.toLowerCase(),
    },
    {
      label: 'Buses',
      value: counts.bus || 0,
      icon: Bus,
      sub: classLabels.bus.toLowerCase(),
    },
    {
      label: 'Trucks',
      value: counts.truck || 0,
      icon: Truck,
      sub: classLabels.truck.toLowerCase(),
    },
    {
      label: 'Bicycles',
      value: counts.bicycle || 0,
      icon: Bike,
      sub: classLabels.bicycle.toLowerCase(),
    },
    {
      label: 'Corridor Density',
      value: `${densityValue}%`,
      icon: Gauge,
      sub: 'vehicles per frame (estimate)',
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
      {telemetryItems.map((item) => {
        const Icon = item.icon;
        return (
          <Card key={item.label} className="p-4 shadow-soft">
            <Icon className="size-5 text-primary" />
            <div className="mt-2 font-mono text-3xl font-bold text-foreground">{item.value}</div>
            <div className="text-xs font-semibold text-fg-muted">{item.label}</div>
            <div className="text-[11px] text-fg-muted">{item.sub}</div>
          </Card>
        );
      })}

      <Card className="col-span-2 flex items-center justify-between p-4 sm:col-span-3 lg:col-span-6 shadow-soft">
        <span className="text-sm font-semibold text-fg-muted">
          YOLO Backend Telemetry
        </span>
        <Badge tone={status.running ? 'success' : 'warning'} dot>
          {status.running ? 'LIVE' : 'IDLE'}
        </Badge>
      </Card>

      {error && (
        <div key="error" className="col-span-6 p-4 text-sm text-danger rounded-lg border border-danger/30 fill-danger-surface">
          <AlertCircle className="mr-2 size-4 shrink-0" />
          {error}
        </div>
      )}
    </div>
  );
}
