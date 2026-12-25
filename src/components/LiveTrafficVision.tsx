import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  Camera,
  CarFront,
  Bus,
  Bike,
  Truck,
  CircleAlert,
  CheckCircle2,
  ArrowRight,
  WifiOff,
  Wifi,
  UploadCloud,
  FileVideo,
  Loader2,
  X,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
  MapPin,
} from 'lucide-react';
import { useSim } from '../context/SimulationContext';
import { Card, CardHeader, Badge } from './ui/Card';
import { useOptionalShell } from './ui/Shell';
import { API_BASE, authHeaders, parseApiError } from '../services/apiClient';
import { cn } from '../lib/utils';

const ALLOWED_EXTENSIONS = ['.mp4', '.avi', '.mov', '.mkv', '.webm', '.mpeg', '.mpg'];
const DEFAULT_MAX_MB = 500;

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

type UploadState =
  | { phase: 'idle' }
  | { phase: 'uploading'; fileName: string; progress: number }
  | { phase: 'success'; fileName: string; source: string; message: string }
  | { phase: 'error'; message: string };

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

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function fetchWithTimeout(input: RequestInfo | URL, init: RequestInit = {}, timeoutMs = 5000) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(id);
  }
}

export function LiveTrafficVision() {
  const { currentCity } = useSim();
  const { navigateTo } = useOptionalShell();
  const [status, setStatus] = useState<VisionStatus>(emptyStatus);
  const [uploadState, setUploadState] = useState<UploadState>({ phase: 'idle' });
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [backendConnected, setBackendConnected] = useState<boolean | null>(null);
  const [dragging, setDragging] = useState(false);
  const [maxSizeMb, setMaxSizeMb] = useState(DEFAULT_MAX_MB);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [attachLocation, setAttachLocation] = useState(false);
  const [locationName, setLocationName] = useState('');
  const [resultsOpen, setResultsOpen] = useState(true);
  const fileRef = useRef<HTMLInputElement>(null);
  const xhrRef = useRef<XMLHttpRequest | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`${API_BASE}/api/performance/settings`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data?.settings?.max_upload_size_mb) {
          setMaxSizeMb(Number(data.settings.max_upload_size_mb));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
      xhrRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    let active = true;
    const checkHealth = async () => {
      try {
        const response = await fetchWithTimeout(`${API_BASE}/api/health`, {}, 3000);
        if (!response.ok) throw new Error('Health check failed');
        const data = await response.json();
        if (active) setBackendConnected(!!data?.ok);
      } catch {
        if (active) setBackendConnected(false);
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
          setError(
            err instanceof Error && err.name === 'AbortError'
              ? 'Request timed out while reaching the YOLO backend.'
              : 'Cannot reach the YOLO backend. Start it with .venv\\Scripts\\python.exe yolo_backend.py.'
          );
        }
      }
    };
    void poll();
    const id = window.setInterval(poll, 5000);
    return () => {
      active = false;
      window.clearInterval(id);
      window.clearInterval(healthId);
    };
  }, [refreshKey]);

  const validateFile = useCallback(
    (file: File): string | null => {
      const lower = file.name.toLowerCase();
      const ext = lower.slice(lower.lastIndexOf('.'));
      if (!ALLOWED_EXTENSIONS.includes(ext)) {
        return `Unsupported file type "${ext || file.type || 'unknown'}". Upload MP4, AVI, MOV, MKV, WebM, MPEG or MPG.`;
      }
      if (file.size === 0) return 'The selected file is empty. Choose a valid traffic video.';
      if (file.size > maxSizeMb * 1024 * 1024) {
        return `File is ${formatBytes(file.size)}, exceeding the ${maxSizeMb} MB backend limit.`;
      }
      return null;
    },
    [maxSizeMb]
  );

  const upload = useCallback(
    (file: File) => {
      const validationError = validateFile(file);
      if (validationError) {
        setUploadState({ phase: 'error', message: validationError });
        return;
      }
      setSelectedFile(file);
      setUploadState({ phase: 'uploading', fileName: file.name, progress: 0 });
      setError('');
      setSuccess('');

      const form = new FormData();
      form.append('file', file);
      if (attachLocation) {
        form.append('lat', String(currentCity.center[0]));
        form.append('lng', String(currentCity.center[1]));
        form.append('location_name', locationName.trim() || currentCity.name);
      }

      const xhr = new XMLHttpRequest();
      xhrRef.current = xhr;
      xhr.open('POST', `${API_BASE}/api/upload-video`);
      const headers = authHeaders();
      Object.entries(headers).forEach(([key, value]) => xhr.setRequestHeader(key, value));

      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable) {
          const pct = Math.round((event.loaded / event.total) * 100);
          setUploadState({ phase: 'uploading', fileName: file.name, progress: pct });
        }
      };

      xhr.onload = () => {
        let data: any = null;
        try {
          data = JSON.parse(xhr.responseText);
        } catch {
          data = null;
        }
        if (xhr.status >= 200 && xhr.status < 300 && data?.success) {
          const msg = data.message || 'Video loaded; YOLO tracking will run on the stream.';
          setUploadState({ phase: 'success', fileName: file.name, source: data.source || file.name, message: msg });
          setSuccess(`${data.source || file.name} loaded. YOLO detection is starting.`);
          setRefreshKey((v) => v + 1);
          setResultsOpen(true);
        } else if (xhr.status === 401) {
          setUploadState({ phase: 'error', message: 'Backend requires an API key. Enter it in Settings → Backend Connection, then retry.' });
        } else if (xhr.status === 413) {
          setUploadState({ phase: 'error', message: parseApiError(data, `Video exceeds the ${maxSizeMb} MB server upload limit.`) });
        } else {
          setUploadState({ phase: 'error', message: parseApiError(data, `Upload failed (HTTP ${xhr.status}). Check the backend logs for details.`) });
        }
      };

      xhr.onerror = () => {
        setUploadState({ phase: 'error', message: 'Cannot reach the YOLO backend. Start it locally with .venv\\Scripts\\python.exe yolo_backend.py and verify Settings → Backend Connection.' });
      };
      xhr.ontimeout = () => {
        setUploadState({ phase: 'error', message: 'Upload timed out. Try a smaller video or check backend load.' });
      };
      xhr.timeout = 10 * 60 * 1000;
      xhr.send(form);
    },
    [attachLocation, currentCity, locationName, maxSizeMb, validateFile]
  );

  const handleFile = (file?: File) => {
    if (!file) return;
    upload(file);
  };

  const resetUpload = () => {
    setSelectedFile(null);
    setUploadState({ phase: 'idle' });
    setSuccess('');
    if (fileRef.current) fileRef.current.value = '';
  };

  const busy = uploadState.phase === 'uploading';
  const counts = status.counts || emptyStatus.counts;
  const uniqueCounts = status.unique_counts || emptyStatus.unique_counts || {};
  const statTiles = [
    { label: 'Cars (current)', value: counts.car || 0, Icon: CarFront },
    { label: 'Motorcycles (current)', value: counts.motorcycle || 0, Icon: Bike },
    { label: 'Buses (current)', value: counts.bus || 0, Icon: Bus },
    { label: 'Trucks (current)', value: counts.truck || 0, Icon: Truck },
  ];

  return (
    <div className="space-y-5">
      <Card className="overflow-hidden shadow-soft">
        <CardHeader
          icon={<Camera className="size-5" />}
          title="Video Analysis Workspace"
          sub={status.running ? `Processing: ${status.source}` : `Ready for a traffic video · ${currentCity.name}`}
          right={
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={backendConnected === true ? 'success' : backendConnected === false ? 'danger' : 'muted'} dot>
                {backendConnected === true ? (
                  <span className="inline-flex items-center gap-1"><Wifi className="size-3" /> Backend Connected</span>
                ) : backendConnected === false ? (
                  <span className="inline-flex items-center gap-1"><WifiOff className="size-3" /> Backend Offline</span>
                ) : (
                  'Checking…'
                )}
              </Badge>
              <Badge tone={status.running ? 'success' : busy ? 'secondary' : 'warning'} dot>
                {status.running ? 'YOLO Active' : busy ? 'Uploading' : 'Waiting for Video'}
              </Badge>
            </div>
          }
        />

        <div className="space-y-5 p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-border fill-surface p-4">
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-primary">Processing status</p>
              <p className="mt-1 text-sm font-semibold text-foreground break-words">
                {busy ? `Uploading ${uploadState.fileName} (${uploadState.progress}%)` : status.message}
              </p>
              <p className="mt-1 text-xs text-fg-muted">
                Real vehicle detection runs on the local FastAPI + YOLOv8 backend. Results update when frames are processed.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
              <div className="rounded-lg border border-border fill-card px-3 py-2">
                <div className="text-fg-muted">FPS</div>
                <div className="font-mono font-semibold text-foreground">{status.fps || 0}</div>
              </div>
              <div className="rounded-lg border border-border fill-card px-3 py-2">
                <div className="text-fg-muted">Latency</div>
                <div className="font-mono font-semibold text-foreground">{status.latency_ms || 0} ms</div>
              </div>
              <div className="rounded-lg border border-border fill-card px-3 py-2">
                <div className="text-fg-muted">Confidence</div>
                <div className="font-mono font-semibold text-foreground">{status.confidence ?? 0}</div>
              </div>
              <div className="rounded-lg border border-border fill-card px-3 py-2 min-w-0">
                <div className="text-fg-muted">Source</div>
                <div className="max-w-[160px] truncate font-semibold text-foreground" title={status.source}>{status.source || 'No video loaded'}</div>
              </div>
            </div>
          </div>

          {error && (
            <div role="alert" className="flex items-start gap-2 rounded-lg border border-danger/30 fill-danger-surface p-3 text-sm text-danger">
              <CircleAlert className="mt-0.5 size-4 shrink-0" />
              <span className="min-w-0 break-words">{error}</span>
            </div>
          )}

          {success && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-success/30 fill-success-surface p-3 text-sm text-success">
              <CheckCircle2 className="size-4 shrink-0" />
              <span className="min-w-0 flex-1 break-words">{success}</span>
              <button type="button" onClick={() => navigateTo('traffic-vision', 'results')} className="inline-flex items-center gap-1 text-xs font-bold underline underline-offset-2">
                View session results <ArrowRight className="size-3" />
              </button>
            </div>
          )}

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-foreground">Video preview</h3>
              <span className="text-[11px] text-fg-muted">Live MJPEG stream when analysis is running</span>
            </div>
            <div className="relative overflow-hidden rounded-2xl border border-border bg-black/5 shadow-soft">
              <div className="aspect-video w-full min-h-[240px] sm:min-h-[340px] lg:min-h-[420px]">
                {status.running ? (
                  <img
                    key={refreshKey}
                    src={`${API_BASE}/api/video-feed?session=${refreshKey}`}
                    alt="Live video stream with YOLO vehicle bounding boxes"
                    className="size-full object-contain bg-slate-950"
                  />
                ) : (
                  <div className="flex size-full flex-col items-center justify-center gap-3 px-6 py-10 text-center text-fg-muted">
                    <div className="grid size-16 place-items-center rounded-2xl border border-border fill-card text-fg-muted shadow-soft">
                      <Camera className="size-8" />
                    </div>
                    <div className="max-w-lg">
                      <p className="text-base font-semibold text-foreground">No video is being processed</p>
                      <p className="mt-1 text-sm text-fg-subtle">
                        Upload a road traffic video below. After upload, the backend will run YOLO detection and the processed frames will appear here.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] text-fg-muted">
                      <span className="rounded-full border border-border fill-card px-2.5 py-1">MP4 / AVI / MOV / MKV</span>
                      <span className="rounded-full border border-border fill-card px-2.5 py-1">Up to {maxSizeMb} MB</span>
                      <span className="rounded-full border border-border fill-card px-2.5 py-1">Real YOLO output</span>
                    </div>
                  </div>
                )}
              </div>
              {status.running && (
                <div className="absolute left-3 top-3 flex items-center gap-2 rounded-lg border border-border fill-card/95 px-3 py-2 font-mono text-[11px] text-foreground shadow-soft backdrop-blur">
                  <span className="size-2 animate-pulse rounded-full bg-danger" />
                  MARGAM · YOLO INFERENCE
                </div>
              )}
            </div>
          </div>

          <div className="space-y-4 rounded-2xl border border-border fill-card p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-foreground">Upload traffic video</h3>
                <p className="mt-1 text-xs text-fg-muted">Select a file, review details, then start analysis. The backend will validate and process it.</p>
              </div>
              <Badge tone="primary" dot>Real YOLO Inference</Badge>
            </div>

            <input
              ref={fileRef}
              type="file"
              accept={`${ALLOWED_EXTENSIONS.join(',')},video/*`}
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  setSelectedFile(f);
                  setUploadState({ phase: 'idle' });
                }
                e.target.value = '';
              }}
              aria-label="Select traffic video"
            />

            <div
              onDragOver={(e) => { e.preventDefault(); if (!busy) setDragging(true); }}
              onDragLeave={(e) => { e.preventDefault(); setDragging(false); }}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                if (busy) return;
                const f = e.dataTransfer.files?.[0];
                if (f) {
                  setSelectedFile(f);
                  setUploadState({ phase: 'idle' });
                }
              }}
              className={cn(
                'flex min-h-[180px] flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-8 text-center transition-all duration-150',
                dragging ? 'border-primary fill-primary-surface' : 'border-border fill-surface hover:border-primary/40',
                busy && 'pointer-events-none opacity-80'
              )}
            >
              <div className="mb-3 grid size-12 place-items-center rounded-2xl border border-primary/20 fill-primary-surface text-primary shadow-soft">
                <UploadCloud className="size-6" />
              </div>
              <p className="text-sm font-bold text-foreground">Drag and drop a traffic video here</p>
              <p className="mt-1 text-xs text-fg-muted">or browse from your computer</p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  disabled={busy}
                  className="inline-flex items-center gap-2 rounded-lg fill-primary px-4 py-2.5 text-xs font-bold text-primary-foreground shadow-soft transition-colors hover:bg-primary-hover disabled:opacity-60"
                >
                  <FileVideo className="size-4" />
                  Browse video
                </button>
                <button
                  type="button"
                  onClick={() => selectedFile && upload(selectedFile)}
                  disabled={!selectedFile || busy}
                  className="inline-flex items-center gap-2 rounded-lg border border-border fill-card px-4 py-2.5 text-xs font-bold text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {busy ? <Loader2 className="size-4 animate-spin" /> : <ArrowRight className="size-4" />}
                  {busy ? 'Processing…' : 'Start analysis'}
                </button>
              </div>
              <p className="mt-3 text-[11px] text-fg-subtle">Supported: MP4 (H.264 recommended), AVI, MOV, MKV, WebM, MPEG, MPG · Max {maxSizeMb} MB</p>
            </div>

            <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <div className="min-w-0 rounded-xl border border-border fill-surface p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-fg-muted">Selected file</p>
                {selectedFile ? (
                  <div className="mt-2 space-y-1">
                    <p className="truncate text-sm font-semibold text-foreground" title={selectedFile.name}>{selectedFile.name}</p>
                    <p className="text-xs text-fg-muted">{formatBytes(selectedFile.size)} · {selectedFile.type || 'video file'}</p>
                  </div>
                ) : (
                  <p className="mt-2 text-sm text-fg-muted">No file selected yet.</p>
                )}
              </div>

              <div className="min-w-0 rounded-xl border border-border fill-surface p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-fg-muted">Upload / processing progress</p>
                {uploadState.phase === 'uploading' ? (
                  <div className="mt-2 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate text-fg-muted">{uploadState.fileName}</span>
                      <span className="font-mono font-semibold text-primary">{uploadState.progress}%</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full bg-primary transition-[width] duration-200" style={{ width: `${Math.max(4, uploadState.progress)}%` }} />
                    </div>
                    <p className="text-[11px] text-fg-subtle">YOLO detection begins automatically once the video is loaded.</p>
                  </div>
                ) : uploadState.phase === 'success' ? (
                  <div className="mt-2 space-y-1">
                    <p className="text-sm font-semibold text-success">Upload complete</p>
                    <p className="truncate text-xs text-fg-muted" title={uploadState.fileName}>{uploadState.fileName}</p>
                  </div>
                ) : uploadState.phase === 'error' ? (
                  <div className="mt-2 space-y-1">
                    <p className="text-sm font-semibold text-danger">Upload failed</p>
                    <p className="break-words text-xs text-fg-muted">{uploadState.message}</p>
                  </div>
                ) : (
                  <p className="mt-2 text-sm text-fg-muted">Choose a file and click “Start analysis”.</p>
                )}
              </div>
            </div>

            {uploadState.phase === 'error' && (
              <div role="alert" className="flex items-start gap-2.5 rounded-lg border border-danger/30 fill-danger-surface p-3 text-sm text-danger">
                <CircleAlert className="mt-0.5 size-4 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">Upload could not complete</p>
                  <p className="mt-0.5 break-words text-xs">{uploadState.message}</p>
                </div>
                <button type="button" onClick={resetUpload} className="rounded p-0.5 hover:bg-danger/10" aria-label="Dismiss error">
                  <X className="size-4" />
                </button>
              </div>
            )}

            <div className="rounded-lg border border-border fill-surface p-3">
              <label className="flex cursor-pointer items-start gap-2.5 text-xs font-semibold text-foreground">
                <input
                  type="checkbox"
                  checked={attachLocation}
                  disabled={busy}
                  onChange={(e) => setAttachLocation(e.target.checked)}
                  className="mt-0.5 rounded border-input"
                />
                <span className="min-w-0">
                  <span className="inline-flex items-center gap-1.5"><MapPin className="size-3.5 text-primary" />Attach camera location metadata ({currentCity.name})</span>
                  <span className="mt-0.5 block font-normal text-fg-muted">Optional. Saves the selected city coordinates with this session.</span>
                </span>
              </label>
              {attachLocation && (
                <input
                  type="text"
                  value={locationName}
                  disabled={busy}
                  onChange={(e) => setLocationName(e.target.value)}
                  placeholder={`Location label (default: ${currentCity.name})`}
                  className="mt-2 w-full rounded-lg border border-input fill-card px-3 py-2 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                />
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-[11px] text-fg-muted">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="size-3.5 text-primary" />
                Validated for type and size. Filenames are sanitized server-side.
              </span>
              <button type="button" onClick={() => navigateTo('traffic-vision', 'history')} className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline">
                View Processing History <ArrowRight className="size-3.5" />
              </button>
            </div>
          </div>
        </div>
      </Card>

      <Card className="overflow-hidden shadow-soft">
        <button
          type="button"
          onClick={() => setResultsOpen((v) => !v)}
          className="flex w-full items-center justify-between gap-3 border-b border-border px-5 py-4 text-left hover:bg-muted/40"
          aria-expanded={resultsOpen}
        >
          <div className="flex items-start gap-3 min-w-0">
            <div className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl bg-primary-surface text-primary">
              <Activity className="size-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold tracking-tight text-foreground">Detection results</h3>
              <p className="text-sm text-fg-muted">Current-frame counts, unique session totals, and model status.</p>
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center gap-2 text-xs font-semibold text-fg-muted">
            {resultsOpen ? 'Collapse' : 'Expand'}
            {resultsOpen ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
          </span>
        </button>

        {resultsOpen && (
          <div className="space-y-4 p-4 sm:p-5">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {statTiles.map(({ label, value, Icon }) => (
                <div key={label} className="min-w-0 rounded-lg border border-border fill-card p-3 shadow-soft">
                  <div className="flex items-center justify-between gap-2 text-fg-muted">
                    <span className="truncate text-xs">{label}</span>
                    <Icon className="size-4 shrink-0" />
                  </div>
                  <div className="mt-1 text-2xl font-bold tabular-nums text-foreground">{value}</div>
                  <div className="text-[11px] text-fg-muted">latest processed frame</div>
                </div>
              ))}
            </div>

            <div className="rounded-lg border border-border fill-card p-4 shadow-soft">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground">Unique vehicles observed (session)</p>
                  <p className="text-[11px] text-fg-muted">Counted once per track ID per session. Not line-crossing counts.</p>
                </div>
                <Badge tone={status.tracking_active ? 'success' : 'warning'} dot>
                  {status.tracking_active ? 'Tracking Active' : 'Tracking Unavailable'}
                </Badge>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
                {[
                  { label: 'Total Unique', value: status.unique_vehicle_count ?? 0 },
                  { label: 'Cars', value: uniqueCounts.car || 0 },
                  { label: 'Motorcycles', value: uniqueCounts.motorcycle || 0 },
                  { label: 'Buses', value: uniqueCounts.bus || 0 },
                  { label: 'Trucks', value: uniqueCounts.truck || 0 },
                  { label: 'Bicycles', value: uniqueCounts.bicycle || 0 },
                ].map((item) => (
                  <div key={item.label} className="min-w-0 rounded-lg border border-border fill-surface p-3 text-center shadow-soft">
                    <div className="truncate text-xs text-fg-muted" title={item.label}>{item.label}</div>
                    <div className="mt-1 text-lg font-bold tabular-nums text-foreground">{item.value}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-xs text-fg-muted">
              <span className="inline-flex min-w-0 items-start gap-2">
                <Activity className="mt-0.5 size-4 shrink-0" />
                <span className="break-words">{status.message}</span>
              </span>
              <span className="font-mono text-[11px] text-fg-muted break-words">
                Current: {status.vehicle_count} · Tracked now: {status.tracked_count ?? 0} · Unique: {status.unique_vehicle_count ?? 0} · Inference: {status.latency_ms} ms · {status.fps} FPS
              </span>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
