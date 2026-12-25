import { useCallback, useEffect, useRef, useState } from 'react';
import {
  UploadCloud,
  FileVideo,
  CheckCircle2,
  CircleAlert,
  Loader2,
  X,
  ArrowRight,
  ShieldCheck,
  MapPin,
  Camera,
} from 'lucide-react';
import { Card, CardHeader, Badge } from './ui/Card';
import { useOptionalShell } from './ui/Shell';
import { useSim } from '../context/SimulationContext';
import { API_BASE, authHeaders, parseApiError } from '../services/apiClient';
import { cn } from '../lib/utils';

const ALLOWED_EXTENSIONS = ['.mp4', '.avi', '.mov', '.mkv', '.webm', '.mpeg', '.mpg'];
const DEFAULT_MAX_MB = 500;

type UploadState =
  | { phase: 'idle' }
  | { phase: 'uploading'; fileName: string; progress: number }
  | { phase: 'success'; fileName: string; source: string; message: string }
  | { phase: 'error'; message: string };

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function VideoUploadPanel() {
  const { navigateTo } = useOptionalShell();
  const { currentCity } = useSim();
  const [state, setState] = useState<UploadState>({ phase: 'idle' });
  const [dragging, setDragging] = useState(false);
  const [maxSizeMb, setMaxSizeMb] = useState(DEFAULT_MAX_MB);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [attachLocation, setAttachLocation] = useState(false);
  const [locationName, setLocationName] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const xhrRef = useRef<XMLHttpRequest | null>(null);

  // Fetch backend's actual upload limit (falls back to 500 MB)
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

  const validateFile = useCallback(
    (file: File): string | null => {
      const lower = file.name.toLowerCase();
      const ext = lower.slice(lower.lastIndexOf('.'));
      if (!ALLOWED_EXTENSIONS.includes(ext)) {
        return `Unsupported file type "${ext || file.type || 'unknown'}". Upload MP4, AVI, MOV, MKV, WebM, MPEG or MPG.`;
      }
      if (file.size === 0) {
        return 'The selected file is empty. Choose a valid traffic video.';
      }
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
        setState({ phase: 'error', message: validationError });
        return;
      }
      setSelectedFile(file);
      setState({ phase: 'uploading', fileName: file.name, progress: 0 });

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
          setState({ phase: 'uploading', fileName: file.name, progress: pct });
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
          setState({
            phase: 'success',
            fileName: file.name,
            source: data.source || file.name,
            message: data.message || 'Video loaded; YOLO tracking will run on the stream.',
          });
        } else if (xhr.status === 401) {
          setState({
            phase: 'error',
            message: 'Backend requires an API key. Enter it in Settings → Backend Connection, then retry.',
          });
        } else if (xhr.status === 413) {
          setState({
            phase: 'error',
            message: parseApiError(data, `Video exceeds the ${maxSizeMb} MB server upload limit.`),
          });
        } else {
          setState({
            phase: 'error',
            message: parseApiError(data, `Upload failed (HTTP ${xhr.status}). Check the backend logs for details.`),
          });
        }
      };

      xhr.onerror = () => {
        setState({
          phase: 'error',
          message:
            'Cannot reach the YOLO backend. Start it locally with .venv\\Scripts\\python.exe yolo_backend.py and verify Settings → Backend Connection.',
        });
      };

      xhr.ontimeout = () => {
        setState({ phase: 'error', message: 'Upload timed out. Try a smaller video or check backend load.' });
      };

      xhr.timeout = 10 * 60 * 1000; // allow large uploads
      xhr.send(form);
    },
    [attachLocation, currentCity, locationName, maxSizeMb, validateFile]
  );

  const handleFile = (file?: File) => {
    if (!file) return;
    upload(file);
  };

  const reset = () => {
    setSelectedFile(null);
    setState({ phase: 'idle' });
    if (fileRef.current) fileRef.current.value = '';
  };

  const busy = state.phase === 'uploading';

  return (
    <Card className="overflow-hidden">
      <CardHeader
        icon={<UploadCloud className="size-5" />}
        title="Upload Traffic Video"
        sub="Send a road recording to the FastAPI + YOLOv8 detection pipeline"
        right={
          <Badge tone="primary" dot>
            Real YOLO Inference
          </Badge>
        }
      />

      <div className="space-y-4 p-4 sm:p-5">
        <input
          ref={fileRef}
          type="file"
          accept={`${ALLOWED_EXTENSIONS.join(',')},video/*`}
          className="hidden"
          onChange={(e) => {
            handleFile(e.target.files?.[0]);
            e.target.value = '';
          }}
          aria-label="Select traffic video"
        />

        {/* Drag & drop zone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (!busy) setDragging(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            setDragging(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (!busy) handleFile(e.dataTransfer.files?.[0]);
          }}
          className={cn(
            'flex min-h-[210px] flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-8 text-center transition-all duration-150',
            dragging
              ? 'border-primary fill-primary-surface'
              : 'border-border fill-surface hover:border-primary/50',
            busy && 'pointer-events-none opacity-80'
          )}
        >
          {busy ? (
            <div className="flex w-full max-w-sm flex-col items-center gap-3">
              <Loader2 className="size-9 animate-spin text-primary" />
              <p className="text-sm font-bold text-foreground">Uploading &amp; loading video</p>
              <p className="max-w-full truncate text-xs text-fg-muted">{state.fileName}</p>
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary transition-[width] duration-200"
                  style={{ width: `${Math.max(4, state.progress)}%` }}
                />
              </div>
              <p className="font-mono text-xs font-semibold text-primary">{state.progress}%</p>
              <p className="text-[11px] text-fg-subtle">
                YOLO detection begins automatically once OpenCV opens the video.
              </p>
            </div>
          ) : state.phase === 'success' ? (
            <div className="flex w-full max-w-md flex-col items-center gap-2">
              <CheckCircle2 className="size-10 text-success" />
              <p className="text-sm font-bold text-foreground">Video loaded successfully</p>
              <p className="max-w-full truncate text-xs text-fg-muted">{state.fileName}</p>
              <p className="text-xs text-fg-subtle">{state.message}</p>
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() => navigateTo('traffic-vision', 'detection')}
                  className="inline-flex items-center gap-2 rounded-lg fill-primary px-4 py-2 text-xs font-bold text-primary-foreground shadow-soft transition-colors hover:bg-primary-hover"
                >
                  Open Detection Workspace
                  <ArrowRight className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={reset}
                  className="inline-flex items-center gap-2 rounded-lg border border-border fill-card px-4 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
                >
                  Upload Another Video
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="mb-3 grid size-12 place-items-center rounded-2xl border border-primary/20 fill-primary-surface text-primary shadow-soft">
                <UploadCloud className="size-6" />
              </div>
              <p className="text-sm font-bold text-foreground">
                Drag and drop a traffic video here
              </p>
              <p className="mt-1 text-xs text-fg-muted">
                or choose a file from your computer
              </p>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="mt-4 inline-flex items-center gap-2 rounded-lg fill-primary px-4 py-2.5 text-xs font-bold text-primary-foreground shadow-soft transition-colors hover:bg-primary-hover"
              >
                <FileVideo className="size-4" />
                Select Traffic Video
              </button>
              <p className="mt-3 text-[11px] text-fg-subtle">
                MP4 (H.264 recommended), AVI, MOV, MKV, WebM · up to {maxSizeMb} MB
              </p>
            </>
          )}
        </div>

        {/* Error message */}
        {state.phase === 'error' && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-danger/30 fill-danger-surface p-3 text-sm text-danger"
          >
            <CircleAlert className="mt-0.5 size-4 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">Upload could not complete</p>
              <p className="mt-0.5 text-xs break-words">{state.message}</p>
            </div>
            <button
              type="button"
              onClick={reset}
              className="rounded p-0.5 hover:bg-danger/10"
              aria-label="Dismiss error"
            >
              <X className="size-4" />
            </button>
          </div>
        )}

        {/* Optional location metadata */}
        <div className="rounded-lg border border-border fill-card p-3">
          <label className="flex cursor-pointer items-center gap-2.5 text-xs font-semibold text-foreground">
            <input
              type="checkbox"
              checked={attachLocation}
              disabled={busy}
              onChange={(e) => setAttachLocation(e.target.checked)}
              className="rounded border-input"
            />
            <MapPin className="size-3.5 text-primary" />
            Attach camera location metadata ({currentCity.name})
          </label>
          {attachLocation && (
            <input
              type="text"
              value={locationName}
              disabled={busy}
              onChange={(e) => setLocationName(e.target.value)}
              placeholder={`Location label (default: ${currentCity.name})`}
              className="mt-2 w-full rounded-lg border border-input fill-surface px-3 py-2 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-[11px] text-fg-muted">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="size-3.5 text-primary" />
            Validated for type &amp; size · filenames sanitized server-side
          </span>
          <button
            type="button"
            onClick={() => navigateTo('traffic-vision', 'history')}
            className="inline-flex items-center gap-1.5 font-semibold text-primary hover:underline"
          >
            <Camera className="size-3.5" />
            View Processing History
          </button>
        </div>
        {selectedFile && state.phase === 'success' && (
          <p className="text-[11px] text-fg-subtle">Last uploaded: {selectedFile.name}</p>
        )}
      </div>
    </Card>
  );
}
