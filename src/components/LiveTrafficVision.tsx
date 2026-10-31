import { useEffect, useRef, useState } from 'react';
import { Camera, Upload, Activity, CarFront, Bus, Bike, Truck, CircleAlert, WifiOff, Wifi } from 'lucide-react';
import { useSim } from '../context/SimulationContext';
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
};

const emptyStatus: VisionStatus = {
  running: false,
  source: 'No video loaded',
  vehicle_count: 0,
  counts: { car: 0, motorcycle: 0, bus: 0, truck: 0, bicycle: 0 },
  fps: 0,
  latency_ms: 0,
  confidence: 0.35,
  message: 'Start the Python YOLO backend, then upload a traffic video.',
  tracking_active: false,
  tracked_count: 0,
  unique_vehicle_count: 0,
  unique_counts: { car: 0, motorcycle: 0, bus: 0, truck: 0, bicycle: 0 },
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

export function LiveTrafficVision() {
  const { currentCity } = useSim();
  const [status, setStatus] = useState<VisionStatus>(emptyStatus);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [backendConnected, setBackendConnected] = useState<boolean | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    const checkHealth = async () => {
      try {
        const response = await fetchWithTimeout(`${API_BASE}/api/health`, {}, 3000);
        if (!response.ok) throw new Error('Health check failed');
        const data = await response.json();
        if (active) {
          setBackendConnected(!!data?.ok);
        }
      } catch {
        if (active) {
          setBackendConnected(false);
        }
      }
    };
    void checkHealth();
    const healthId = window.setInterval(checkHealth, 5000);

    const poll = async () => {
      try {
        const response = await fetchWithTimeout(`${API_BASE}/api/status`, {}, 4000);
        if (!response.ok) throw new Error('YOLO backend is not responding.');
        const data = await response.json();
        if (active) {
          setStatus(data);
          setError('');
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error && err.name === 'AbortError'
            ? 'Request timed out while reaching the YOLO backend.'
            : 'Cannot reach the YOLO backend. Start it with the commands in README_YOLO.md.');
        }
      }
    };
    void poll();
    const id = window.setInterval(poll, 1200);
    return () => {
      active = false;
      window.clearInterval(id);
      window.clearInterval(healthId);
    };
  }, [refreshKey]);

  const uploadVideo = async (file?: File) => {
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const body = new FormData();
      body.append('file', file);
      const response = await fetch(`${API_BASE}/api/upload-video`, { method: 'POST', body });
      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || 'Video upload failed.');
      setRefreshKey((v) => v + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not upload video.');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const counts = status.counts || emptyStatus.counts;
  const uniqueCounts = status.unique_counts || emptyStatus.unique_counts || {};
  const statTiles = [
    { label: 'Cars (current)', value: counts.car || 0, Icon: CarFront },
    { label: 'Motorcycles (current)', value: counts.motorcycle || 0, Icon: Bike },
    { label: 'Buses (current)', value: counts.bus || 0, Icon: Bus },
    { label: 'Trucks (current)', value: counts.truck || 0, Icon: Truck },
  ];

  return (
    <Card className="overflow-hidden">
      <CardHeader
        icon={<Camera className="size-5" />}
        title="Live Traffic Vision Stream"
        sub={status.running ? `YOLO processed video · ${status.source}` : `Waiting for video · ${currentCity.name}`}
        right={
          <div className="flex items-center gap-2">
            <Badge tone={backendConnected === true ? 'green' : backendConnected === false ? 'red' : 'orange'} dot>
              {backendConnected === true ? <span className="inline-flex items-center gap-1"><Wifi className="size-3" /> CONNECTED</span> : backendConnected === false ? <span className="inline-flex items-center gap-1"><WifiOff className="size-3" /> DISCONNECTED</span> : 'CHECKING...'}
            </Badge>
            <Badge tone={status.running ? 'green' : 'orange'} dot>
              {status.running ? 'YOLO ACTIVE' : 'WAITING FOR VIDEO'}
            </Badge>
          </div>
        }
      />

      <div className="space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-3">
          <input
            ref={fileRef}
            type="file"
            accept="video/mp4,video/avi,video/quicktime,video/x-matroska,video/webm,.mp4,.avi,.mov,.mkv,.webm,.mpeg,.mpg"
            className="hidden"
            onChange={(event) => void uploadVideo(event.target.files?.[0])}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={uploading}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-60"
          >
            <Upload className="size-4" />
            {uploading ? 'Uploading video…' : 'Upload traffic video'}
          </button>
          <span className="text-xs text-muted-foreground">MP4 / AVI / MOV / MKV · max 500 MB</span>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-600">
            <CircleAlert className="mt-0.5 size-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="relative overflow-hidden rounded-lg bg-slate-950">
          {status.running ? (
            <img
              key={refreshKey}
              src={`${API_BASE}/api/video-feed?session=${refreshKey}`}
              alt="Live video stream with YOLO vehicle bounding boxes"
              className="block max-h-[600px] min-h-[220px] w-full object-contain"
            />
          ) : (
            <div className="flex min-h-[260px] flex-col items-center justify-center gap-3 px-6 text-center text-slate-300">
              <Camera className="size-10 opacity-70" />
              <p className="font-semibold">Real YOLO video will appear here</p>
              <p className="max-w-md text-sm text-slate-400">
                Start the Python backend and upload a road recording. Detected vehicles will receive bounding boxes and confidence labels.
              </p>
            </div>
          )}
          {status.running && (
            <div className="absolute left-3 top-3 flex items-center gap-2 rounded bg-black/70 px-3 py-2 font-mono text-xs text-white">
              <span className="size-2 animate-pulse rounded-full bg-red-500" />
              MARGAM · YOLO INFERENCE
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {statTiles.map(({ label, value, Icon }) => (
            <div key={label} className="rounded-lg border border-border p-3">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-xs">{label}</span>
                <Icon className="size-4" />
              </div>
              <div className="mt-1 text-2xl font-bold tabular-nums">{value}</div>
              <div className="text-[11px] text-muted-foreground">in latest processed frame</div>
            </div>
          ))}
        </div>

        <div className="rounded-lg border border-border p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-sm font-semibold">Unique vehicles observed (session)</span>
            <Badge tone={status.tracking_active ? 'green' : 'orange'} dot>
              {status.tracking_active ? 'TRACKING ACTIVE' : 'TRACKING UNAVAILABLE'}
            </Badge>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
            <div className="rounded-md bg-muted/40 p-2 text-center">
              <div className="text-xs text-muted-foreground">Total Unique</div>
              <div className="text-lg font-bold tabular-nums">{status.unique_vehicle_count ?? 0}</div>
            </div>
            <div className="rounded-md bg-muted/40 p-2 text-center">
              <div className="text-xs text-muted-foreground">Cars</div>
              <div className="text-lg font-bold tabular-nums">{uniqueCounts.car || 0}</div>
            </div>
            <div className="rounded-md bg-muted/40 p-2 text-center">
              <div className="text-xs text-muted-foreground">Motorcycles</div>
              <div className="text-lg font-bold tabular-nums">{uniqueCounts.motorcycle || 0}</div>
            </div>
            <div className="rounded-md bg-muted/40 p-2 text-center">
              <div className="text-xs text-muted-foreground">Buses</div>
              <div className="text-lg font-bold tabular-nums">{uniqueCounts.bus || 0}</div>
            </div>
            <div className="rounded-md bg-muted/40 p-2 text-center">
              <div className="text-xs text-muted-foreground">Trucks</div>
              <div className="text-lg font-bold tabular-nums">{uniqueCounts.truck || 0}</div>
            </div>
            <div className="rounded-md bg-muted/40 p-2 text-center">
              <div className="text-xs text-muted-foreground">Bicycles</div>
              <div className="text-lg font-bold tabular-nums">{uniqueCounts.bicycle || 0}</div>
            </div>
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground">Counted once per track ID per session. Not line-crossing counts.</div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-2"><Activity className="size-4" /> {status.message}</span>
          <span className="font-mono">
            Current: {status.vehicle_count} · Tracked now: {status.tracked_count ?? 0} · Unique: {status.unique_vehicle_count ?? 0} · Inference: {status.latency_ms} ms · {status.fps} FPS
          </span>
        </div>
      </div>
    </Card>
  );
}
