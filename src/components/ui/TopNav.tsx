import { useState } from 'react';
import { Menu, X, Volume2, VolumeX, ChevronDown } from 'lucide-react';
import { useSim } from '../../context/SimulationContext';
import { useShell } from './Shell';
import { getActiveTab, PAGE_META } from './navigation';
import { useBackendStatus, type BackendStatus } from '../../hooks/useBackendStatus';
import { cn } from '../../lib/utils';

function statusMeta(status: BackendStatus) {
  switch (status) {
    case 'connected':
      return { label: 'BACKEND ONLINE', className: 'text-success' };
    case 'disconnected':
      return { label: 'BACKEND OFFLINE', className: 'text-danger' };
    case 'unknown':
    default:
      return { label: 'CONNECTING…', className: 'text-fg-muted' };
  }
}

export function TopNav() {
  const [mobileUserOpen, setMobileUserOpen] = useState(false);
  const { sidebarOpen, setSidebarOpen, activePage, activeTabs, navigateTo } = useShell();
  const { soundEnabled, setSoundEnabled } = useSim();
  const backendStatus = useBackendStatus();

  const current = PAGE_META[activePage];
  const currentTabId = getActiveTab(activePage, activeTabs[activePage]);
  const currentTabLabel = current.tabs.find((t) => t.id === currentTabId)?.label ?? '';
  const meta = statusMeta(backendStatus);

  return (
    <header className="sticky top-0 z-30 h-14 border-b border-border fill-card/90 backdrop-blur-md">
      <div className="flex h-full w-full items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        {/* Left: mobile menu + brand + page / tab title */}
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="rounded-lg p-2 text-fg-muted transition-colors hover:bg-muted hover:text-foreground lg:hidden"
            aria-label={sidebarOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={sidebarOpen}
          >
            {sidebarOpen ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>

          <button
            type="button"
            onClick={() => navigateTo('dashboard', 'overview')}
            className="flex shrink-0 items-center rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden"
            title="MARGAM Command Centre"
            aria-label="MARGAM Command Centre"
          >
            <img
              src="/assets/margam-logo-CRuc3LF_.png"
              alt="MARGAM — Emergency Response, Priority First"
              width={1536}
              height={1024}
              className="h-8 w-auto rounded-lg bg-white object-contain shadow-soft"
            />
          </button>

          <div className="flex min-w-0 flex-col">
            <div className="flex min-w-0 items-center gap-2">
              <h1 className="truncate text-sm font-extrabold tracking-tight text-foreground">
                {current.title}
              </h1>
              <span className="hidden text-fg-subtle sm:inline">/</span>
              <span className="hidden truncate text-xs font-semibold text-primary sm:inline">
                {currentTabLabel}
              </span>
            </div>
            <p className="hidden truncate text-[10px] font-medium text-fg-muted tracking-wide sm:block">
              {current.sub}
            </p>
          </div>
        </div>

        {/* Right: status + actions */}
        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          {/* Backend connection status (real, polled) */}
          <div className="hidden items-center gap-2 rounded-full border border-border fill-muted px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider sm:flex">
            <span
              className={cn(
                'relative flex size-2',
                backendStatus === 'connected'
                  ? 'bg-success'
                  : backendStatus === 'disconnected'
                    ? 'bg-danger'
                    : 'bg-fg-muted'
              )}
            >
              {backendStatus === 'connected' && (
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-50" />
              )}
              <span className="relative inline-flex size-2 rounded-full bg-current" />
            </span>
            <span className={meta.className}>{meta.label}</span>
          </div>

          {/* Sound toggle */}
          <button
            type="button"
            onClick={() => setSoundEnabled(!soundEnabled)}
            className="hidden items-center gap-2 rounded-lg border border-border fill-card px-2.5 py-1.5 text-xs font-semibold text-fg-muted transition-colors hover:bg-muted hover:text-foreground sm:flex"
            title={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
            aria-label={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
          >
            {soundEnabled ? (
              <Volume2 className="size-3.5 text-primary" />
            ) : (
              <VolumeX className="size-3.5 text-fg-muted" />
            )}
            <span className="hidden md:inline">{soundEnabled ? 'Audio On' : 'Muted'}</span>
          </button>

          {/* Mobile actions */}
          <button
            type="button"
            onClick={() => setMobileUserOpen((p) => !p)}
            className="rounded-lg p-2 text-fg-muted transition-colors hover:bg-muted hover:text-foreground sm:hidden"
            aria-label="Actions"
            aria-expanded={mobileUserOpen}
          >
            <ChevronDown className="size-5" />
          </button>
        </div>
      </div>

      {/* Mobile actions drawer */}
      {mobileUserOpen && (
        <div className="absolute right-4 top-14 z-50 w-48 rounded-xl border border-border fill-card py-2 shadow-medium sm:hidden">
          <button
            type="button"
            onClick={() => {
              setSoundEnabled(!soundEnabled);
              setMobileUserOpen(false);
            }}
            className="flex w-full items-center gap-3 px-3 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-muted"
          >
            {soundEnabled ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
            <span>{soundEnabled ? 'Mute Audio' : 'Enable Audio'}</span>
          </button>
          <div className="my-1 h-px bg-border" />
          <button
            type="button"
            onClick={() => {
              navigateTo('dashboard', 'system-status');
              setMobileUserOpen(false);
            }}
            className="flex w-full items-center gap-3 px-3 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-muted"
          >
            <span>System Status</span>
          </button>
        </div>
      )}
    </header>
  );
}
