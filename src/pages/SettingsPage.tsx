import { useEffect, useState } from 'react';
import {
  Server,
  KeyRound,
  ShieldCheck,
  Wifi,
  WifiOff,
  Cpu,
  SlidersHorizontal,
  CheckCircle2,
  CircleAlert,
  RefreshCw,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Card, CardHeader, Badge } from '../components/ui/Card';

import { useShell } from '../components/ui/Shell';
import { getActiveTab, PAGE_META } from '../components/ui/navigation';
import { useSim } from '../context/SimulationContext';
import { cityPresets } from '../data/realLocations';
import { useBackendStatus } from '../hooks/useBackendStatus';
import {
  API_BASE,
  authHeaders,
  fetchJson,
  getSessionApiKey,
  setSessionApiKey,
} from '../services/apiClient';
import { PageFrame, TabContent } from './PageFrame';

function statusBadge(status: string) {
  if (status === 'connected') return <Badge tone="success" dot><span className="inline-flex items-center gap-1"><Wifi className="size-3" /> Online</span></Badge>;
  if (status === 'disconnected') return <Badge tone="danger" dot><span className="inline-flex items-center gap-1"><WifiOff className="size-3" /> Offline</span></Badge>;
  return <Badge tone="muted" dot>Checking…</Badge>;
}

export function BackendConnectionCard({ compact = false }: { compact?: boolean }) {
  const status = useBackendStatus();
  const [keyInput, setKeyInput] = useState(() => getSessionApiKey());
  const [savedNotice, setSavedNotice] = useState('');
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [testing, setTesting] = useState(false);

  const saveKey = () => {
    setSessionApiKey(keyInput);
    setSavedNotice(keyInput.trim() ? 'API key saved in this browser tab only (sessionStorage).' : 'API key cleared from this browser tab.');
    setTestResult(null);
  };

  const clearKey = () => {
    setKeyInput('');
    setSessionApiKey('');
    setSavedNotice('API key cleared from this browser tab.');
    setTestResult(null);
  };

  const testConnection = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const data = await fetchJson<{ ok?: boolean; service?: string }>('/api/health', {}, 4000);
      setTestResult({ ok: true, message: `Connected to ${data?.service || 'MARGAM YOLO API'}` });
    } catch (err) {
      setTestResult({ ok: false, message: err instanceof Error ? err.message : 'Connection failed.' });
    } finally {
      setTesting(false);
    }
  };

  return (
    <Card className="shadow-soft">
      <CardHeader
        icon={<Server className="size-5" />}
        title="Backend Connection"
        sub="FastAPI + YOLOv8 service configuration"
        right={statusBadge(status)}
      />
      <div className="space-y-4 p-4 sm:p-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-border fill-surface p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-fg-muted">API Base URL</p>
            <p className="mt-1 break-all font-mono text-xs font-semibold text-foreground">{API_BASE}</p>
          </div>
          <div className="rounded-lg border border-border fill-surface p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-fg-muted">Health Check</p>
            <p className="mt-1 break-all font-mono text-xs font-semibold text-foreground">{API_BASE}/api/health</p>
          </div>
        </div>

        {!compact && (
          <>
            <div className="rounded-lg border border-border fill-card p-3 sm:p-4">
              <label htmlFor="margam-api-key" className="flex items-center gap-2 text-xs font-bold text-foreground">
                <KeyRound className="size-4 text-primary" />
                Backend API Key (optional)
              </label>
              <p className="mt-1 text-[11px] text-fg-muted">
                Only needed when the backend is started with <code className="font-mono">MARGAM_API_KEY</code>.
                Stored in this tab&apos;s <code className="font-mono">sessionStorage</code> and sent as <code className="font-mono">X-API-Key</code> on write requests.
                Never placed in source code or <code className="font-mono">VITE_</code> variables.
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <input
                  id="margam-api-key"
                  type="password"
                  autoComplete="off"
                  value={keyInput}
                  onChange={(e) => setKeyInput(e.target.value)}
                  placeholder="Enter operator-supplied key"
                  className="min-w-[200px] flex-1 rounded-lg border border-input fill-surface px-3 py-2 font-mono text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                />
                <button
                  type="button"
                  onClick={saveKey}
                  className="rounded-lg fill-primary px-3.5 py-2 text-xs font-bold text-primary-foreground shadow-soft transition-colors hover:bg-primary-hover"
                >
                  Save for this tab
                </button>
                <button
                  type="button"
                  onClick={clearKey}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border fill-card px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
                >
                  <Trash2 className="size-3.5" />
                  Clear
                </button>
              </div>
              {savedNotice && <p className="mt-2 text-[11px] text-success">{savedNotice}</p>}
            </div>

            <div className="rounded-lg border border-border fill-muted p-3">
              <p className="text-xs font-semibold text-foreground">Start the backend locally</p>
              <pre className="mt-1.5 overflow-x-auto font-mono text-[11px] text-fg-muted">.venv\Scripts\python.exe yolo_backend.py</pre>
              <p className="mt-1.5 text-[11px] text-fg-muted">
                To point the frontend at another host, set <code className="font-mono">VITE_YOLO_API_URL</code> in a local <code className="font-mono">.env</code> file (no secrets).
              </p>
            </div>
          </>
        )}

        <div className="flex flex-wrap items-center gap-3 border-t border-border pt-3">
          <button
            type="button"
            onClick={() => void testConnection()}
            disabled={testing}
            className="inline-flex items-center gap-2 rounded-lg border border-border fill-card px-3.5 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-muted disabled:opacity-60"
          >
            <RefreshCw className={`size-3.5 ${testing ? 'animate-spin' : ''}`} />
            {testing ? 'Testing…' : 'Test Connection'}
          </button>
          {testResult && (
            <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${testResult.ok ? 'text-success' : 'text-danger'}`}>
              {testResult.ok ? <CheckCircle2 className="size-4" /> : <CircleAlert className="size-4" />}
              {testResult.message}
            </span>
          )}
        </div>
      </div>
    </Card>
  );
}

export function SettingsPage() {
  const { activeTabs, setActiveTab } = useShell();
  const active = getActiveTab('settings', activeTabs.settings);
  const { currentCity, selectCity, soundEnabled, setSoundEnabled } = useSim();
  const [sampleRate, setSampleRate] = useState<number>(3);
  const [perfMessage, setPerfMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [savingPerf, setSavingPerf] = useState(false);
  const [modelStatus, setModelStatus] = useState<any | null>(null);

  useEffect(() => {
    let live = true;
    fetch(`${API_BASE}/api/performance/settings`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (live && data?.settings?.frame_sample_rate) {
          setSampleRate(Number(data.settings.frame_sample_rate));
        }
      })
      .catch(() => {});
    return () => { live = false; };
  }, []);

  useEffect(() => {
    if (active !== 'ai-model') return;
    let live = true;
    fetch(`${API_BASE}/api/status`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => { if (live) setModelStatus(data); })
      .catch(() => { if (live) setModelStatus(null); });
    return () => { live = false; };
  }, [active]);

  const savePerf = async () => {
    setSavingPerf(true);
    setPerfMessage(null);
    try {
      const form = new FormData();
      form.append('frame_sample_rate', String(sampleRate));
      const data = await fetchJson<{ success?: boolean; message?: string }>(
        '/api/performance/settings',
        { method: 'POST', body: form, headers: authHeaders() },
        6000
      );
      setPerfMessage({ ok: !!data?.success, text: data?.message || 'Frame sample rate updated.' });
    } catch (err) {
      setPerfMessage({ ok: false, text: err instanceof Error ? err.message : 'Could not update settings.' });
    } finally {
      setSavingPerf(false);
    }
  };

  return (
    <PageFrame
      page="settings"
      banner={{
        eyebrow: 'Runtime Configuration',
        title: PAGE_META.settings.tabs.find((t) => t.id === active)?.label || 'Settings',
        desc: 'Configure city presets, YOLO processing options and backend connectivity.',
      }}
    >
      <TabContent active={active} id="system">
        <div className="grid gap-5 lg:grid-cols-2">
          <Card className="shadow-soft">
            <CardHeader icon={<SlidersHorizontal className="size-5" />} title="City & Interface" sub="Presets and local preferences" />
            <div className="space-y-4 p-4 sm:p-5">
              <div>
                <label htmlFor="city-select" className="block text-xs font-bold text-foreground">Active city preset</label>
                <select
                  id="city-select"
                  value={currentCity.id}
                  onChange={(e) => selectCity(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-input fill-surface px-3 py-2 text-xs font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  {Object.values(cityPresets).map((city) => (
                    <option key={city.id} value={city.id}>{city.name}</option>
                  ))}
                </select>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-border fill-surface p-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                  {soundEnabled ? <Volume2 className="size-4 text-primary" /> : <VolumeX className="size-4 text-fg-muted" />}
                  Audio callouts
                </div>
                <button
                  type="button"
                  onClick={() => setSoundEnabled(!soundEnabled)}
                  className="rounded-lg border border-border fill-card px-3 py-1.5 text-xs font-bold text-primary transition-colors hover:bg-muted"
                >
                  {soundEnabled ? 'Enabled' : 'Muted'}
                </button>
              </div>
              <div>
                <label htmlFor="frame-sample-rate" className="block text-xs font-bold text-foreground">
                  YOLO frame sample rate <span className="font-normal text-fg-muted">(process every Nth frame)</span>
                </label>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <input
                    id="frame-sample-rate"
                    type="number"
                    min={1}
                    max={60}
                    value={sampleRate}
                    onChange={(e) => setSampleRate(Number(e.target.value))}
                    className="w-24 rounded-lg border border-input fill-surface px-3 py-2 font-mono text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                  />
                  <button
                    type="button"
                    onClick={() => void savePerf()}
                    disabled={savingPerf || sampleRate < 1 || sampleRate > 60}
                    className="rounded-lg fill-primary px-4 py-2 text-xs font-bold text-primary-foreground shadow-soft transition-colors hover:bg-primary-hover disabled:opacity-60"
                  >
                    {savingPerf ? 'Saving…' : 'Save to backend'}
                  </button>
                </div>
                {perfMessage && (
                  <p className={`mt-2 text-xs font-semibold ${perfMessage.ok ? 'text-success' : 'text-danger'}`}>{perfMessage.text}</p>
                )}
              </div>
            </div>
          </Card>

          <Card className="shadow-soft">
            <CardHeader icon={<ShieldCheck className="size-5" />} title="Data & Provenance" sub="What is real and what is simulated" />
            <div className="space-y-3 p-4 sm:p-5 text-xs text-fg-muted">
              <p><strong className="text-foreground">Real YOLO detection:</strong> vehicle counts, bounding boxes, confidence, unique track IDs and congestion metrics come from uploaded videos processed by the local FastAPI + YOLOv8 backend.</p>
              <p><strong className="text-foreground">Simulated operations:</strong> emergency routing, ambulance movement, signal preemption and driver copilot guidance are decision-support simulations on real road geometry. They are not live dispatch instructions.</p>
              <p><strong className="text-foreground">Credentials:</strong> API keys are never stored in browser source or <code className="font-mono">VITE_</code> variables. Optional operator keys stay in tab sessionStorage only.</p>
            </div>
          </Card>
        </div>
      </TabContent>

      <TabContent active={active} id="ai-model">
        <div className="grid gap-5 lg:grid-cols-2">
          <Card className="shadow-soft">
            <CardHeader
              icon={<Cpu className="size-5" />}
              title="YOLOv8 Detection Model"
              sub="Local inference configuration"
              right={<Badge tone="primary" dot>Real Inference</Badge>}
            />
            <div className="space-y-3 p-4 sm:p-5 text-xs text-fg-muted">
              <p>Model weights are loaded from <code className="font-mono">yolov8n.pt</code> in the backend working directory (override with <code className="font-mono">YOLO_MODEL</code>).</p>
              <p>Detected road-user classes: car, motorcycle, bus, truck, bicycle. Tracking uses Ultralytics ByteTrack; unique counting is once per track ID per session.</p>
              <p>Inference runs at the configured frame sample rate with bounding boxes and confidence labels drawn on the stream.</p>
              <div className="rounded-lg border border-border fill-surface p-3">
                <p className="font-semibold text-foreground">Current backend status</p>
                {modelStatus ? (
                  <div className="mt-2 grid grid-cols-2 gap-2 font-mono text-[11px]">
                    <span>Running: {String(modelStatus.running ?? false)}</span>
                    <span>Source: {modelStatus.source || 'None'}</span>
                    <span>FPS: {modelStatus.fps ?? 0}</span>
                    <span>Latency: {modelStatus.latency_ms ?? 0} ms</span>
                    <span>Confidence: {modelStatus.confidence ?? 0}</span>
                    <span>Tracking: {String(modelStatus.tracking_active ?? false)}</span>
                  </div>
                ) : (
                  <p className="mt-1 text-[11px] text-danger">Backend status unavailable. Start yolo_backend.py to load the model.</p>
                )}
              </div>
            </div>
          </Card>
          <BackendConnectionCard compact />
        </div>
      </TabContent>

      <TabContent active={active} id="backend-connection">
        <BackendConnectionCard />
      </TabContent>
    </PageFrame>
  );
}
