import {
  LayoutDashboard,
  Camera,
  Activity,
  Route,
  ShieldAlert,
  BarChart3,
  Settings2,
  PanelLeftClose,
  PanelLeftOpen,
  X,
  MapPin,
  ShieldCheck,
  Server,
  ChevronRight,
  Bot,
  Map,
} from 'lucide-react';
import { useSim } from '../../context/SimulationContext';
import { useShell, type PageId } from './Shell';
import { cn } from '../../lib/utils';

const navItems: Array<{
  id: PageId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Command Centre', icon: LayoutDashboard },
  { id: 'traffic-vision', label: 'AI Traffic Vision', icon: Camera },
  { id: 'traffic-intelligence', label: 'Traffic Intelligence', icon: Activity },
  { id: 'emergency-corridor', label: 'Emergency Corridor', icon: Route },
  { id: 'incidents', label: 'Incident Management', icon: ShieldAlert },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings2 },
];

const quickLinks = [
  { label: 'Live City Map', icon: Map, page: 'dashboard' as PageId, tab: 'traffic-map' },
  { label: 'AI Driver Copilot', icon: Bot, page: 'emergency-corridor' as PageId, tab: 'driver-copilot' },
  { label: 'City & Zones', icon: MapPin, page: 'dashboard' as PageId, tab: 'traffic-map' },
  { label: 'System Status', icon: ShieldCheck, page: 'dashboard' as PageId, tab: 'system-status' },
  { label: 'Backend Server', icon: Server, page: 'settings' as PageId, tab: 'backend-connection' },
];

export function Sidebar({ mobile = false }: { mobile?: boolean }) {
  const {
    activePage,
    navigateTo,
    setSidebarOpen,
    sidebarCollapsed,
    setSidebarCollapsed,
  } = useShell();
  const { currentCity } = useSim();
  const collapsed = !mobile && sidebarCollapsed;

  return (
    <div className="flex h-full w-full flex-col overflow-hidden">
      {/* Brand header */}
      <div
        className={cn(
          'flex shrink-0 items-center border-b border-border fill-card',
          collapsed ? 'justify-center px-2 py-4' : 'gap-3 px-4 py-4'
        )}
      >
        <button
          type="button"
          onClick={() => navigateTo('dashboard', 'overview')}
          className="flex shrink-0 items-center gap-3 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          title="MARGAM Command Centre"
          aria-label="MARGAM Command Centre"
        >
          <img
            src="/assets/margam-logo-CRuc3LF_.png"
            alt="MARGAM — Emergency Response, Priority First"
            width={1536}
            height={1024}
            className={cn(
              'w-auto shrink-0 rounded-xl bg-white object-contain shadow-soft',
              collapsed ? 'h-9' : 'h-10'
            )}
          />
          {!collapsed && (
            <div className="text-left">
              <div className="text-base font-extrabold tracking-[0.12em] text-foreground">
                MARGAM
              </div>
              <div className="text-[9px] font-semibold text-primary tracking-[0.08em] uppercase">
                Traffic Intelligence
              </div>
            </div>
          )}
        </button>

        {mobile ? (
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="ml-auto rounded-lg p-1.5 text-fg-muted transition-colors hover:bg-muted hover:text-foreground"
            aria-label="Close navigation menu"
          >
            <X className="size-5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            className="ml-auto rounded-lg p-1.5 text-fg-muted transition-colors hover:bg-muted hover:text-foreground"
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="size-4" />
            ) : (
              <PanelLeftClose className="size-4" />
            )}
          </button>
        )}
      </div>

      {/* Primary navigation */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-3" aria-label="Pages">
        {!collapsed && (
          <p className="px-3 pb-2 text-[10px] font-bold uppercase tracking-wider text-fg-subtle">
            Workspace
          </p>
        )}
        <ul className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activePage === item.id;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  title={collapsed ? item.label : undefined}
                  aria-current={isActive ? 'page' : undefined}
                  className={cn(
                    'group flex w-full items-center rounded-xl border text-left text-sm font-semibold transition-all duration-150',
                    collapsed ? 'justify-center px-2 py-2.5' : 'gap-3 px-3 py-2.5',
                    isActive
                      ? 'fill-primary-surface text-primary border-primary/20 shadow-soft'
                      : 'border-transparent text-fg-muted hover:bg-muted hover:border-border hover:text-foreground'
                  )}
                >
                  <Icon
                    className={cn(
                      'size-[18px] shrink-0 transition-colors',
                      isActive ? 'text-primary' : 'text-fg-muted group-hover:text-foreground'
                    )}
                  />
                  {!collapsed && (
                    <>
                      <span className="min-w-0 flex-1 truncate">{item.label}</span>
                      {isActive && <ChevronRight className="size-3.5 shrink-0 text-primary" />}
                    </>
                  )}
                </button>
              </li>
            );
          })}
        </ul>

        {!collapsed && (
          <>
            <div className="my-4 h-px bg-border" />
            <p className="px-3 pb-2 text-[10px] font-bold uppercase tracking-wider text-fg-subtle">
              Quick Access
            </p>
            <ul className="space-y-0.5">
              {quickLinks.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.label}>
                    <button
                      type="button"
                      onClick={() => navigateTo(item.page, item.tab)}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-fg-muted transition-colors hover:bg-muted hover:text-foreground"
                    >
                      <Icon className="size-3.5 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </nav>

      {/* Footer info */}
      <div className="shrink-0 border-t border-border px-2.5 py-3">
        {!collapsed && (
          <div className="mb-2 flex items-center gap-2 rounded-lg border border-border fill-muted px-3 py-2 text-[11px] font-semibold text-fg-muted">
            <MapPin className="size-3.5 shrink-0 text-primary" />
            <span className="truncate">{currentCity.name}</span>
          </div>
        )}
        <div
          className={cn(
            'text-[10px] font-medium text-fg-subtle',
            collapsed ? 'text-center' : 'px-3'
          )}
        >
          {collapsed ? 'v2.0' : 'v2.0 · MARGAM Operations'}
        </div>
      </div>
    </div>
  );
}
