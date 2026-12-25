import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import { Sidebar } from './Sidebar';
import { TopNav } from './TopNav';

export const PAGE_IDS = [
  'dashboard',
  'traffic-vision',
  'traffic-intelligence',
  'emergency-corridor',
  'incidents',
  'analytics',
  'settings',
] as const;

export type PageId = (typeof PAGE_IDS)[number];

interface ShellContextValue {
  sidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (collapsed: boolean) => void;
  activePage: PageId;
  setActivePage: (page: PageId) => void;
  activeTabs: Record<string, string>;
  setActiveTab: (page: PageId, tab: string) => void;
  navigateTo: (page: PageId, tab?: string) => void;
}

const ShellContext = createContext<ShellContextValue | null>(null);

function parseHash(): { page: PageId; tab?: string } | null {
  if (typeof window === 'undefined') return null;
  const raw = window.location.hash.replace(/^#\/?/, '');
  if (!raw) return null;
  const [page, tab] = raw.split('/');
  if (!PAGE_IDS.includes(page as PageId)) return null;
  return { page: page as PageId, tab };
}

export function ShellProvider({ children }: { children: ReactNode }) {
  const initial = parseHash();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [activePage, setActivePageState] = useState<PageId>(initial?.page ?? 'dashboard');
  const [activeTabs, setActiveTabs] = useState<Record<string, string>>(
    initial?.tab ? { [initial.page]: initial.tab } : {}
  );

  const setActivePage = useCallback((page: PageId) => {
    setActivePageState(page);
    if (typeof window !== 'undefined') {
      const tab = activeTabs[page];
      const nextHash = `#${page}${tab ? `/${tab}` : ''}`;
      if (window.location.hash !== nextHash) {
        window.history.replaceState(null, '', nextHash);
      }
    }
  }, [activeTabs]);

  const setActiveTab = useCallback((page: PageId, tab: string) => {
    setActiveTabs((prev) => ({ ...prev, [page]: tab }));
    if (typeof window !== 'undefined') {
      const nextHash = `#${page}/${tab}`;
      if (window.location.hash !== nextHash) {
        window.history.replaceState(null, '', nextHash);
      }
    }
  }, []);

  const navigateTo = useCallback((page: PageId, tab?: string) => {
    setActivePageState(page);
    if (tab) {
      setActiveTabs((prev) => ({ ...prev, [page]: tab }));
    }
    if (typeof window !== 'undefined') {
      const selectedTab = tab ?? activeTabs[page];
      const nextHash = `#${page}${selectedTab ? `/${selectedTab}` : ''}`;
      if (window.location.hash !== nextHash) {
        window.history.replaceState(null, '', nextHash);
      }
      if (window.matchMedia('(max-width: 1023px)').matches) {
        setSidebarOpen(false);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [activeTabs]);

  // Support browser back/forward and manual hash edits
  useEffect(() => {
    const onHashChange = () => {
      const parsed = parseHash();
      if (parsed) {
        setActivePageState(parsed.page);
        if (parsed.tab) {
          setActiveTabs((prev) => ({ ...prev, [parsed.page]: parsed.tab! }));
        }
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Close mobile drawer on Escape
  useEffect(() => {
    if (!sidebarOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSidebarOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sidebarOpen]);

  return (
    <ShellContext.Provider
      value={{
        sidebarOpen,
        setSidebarOpen,
        sidebarCollapsed,
        setSidebarCollapsed,
        activePage,
        setActivePage,
        activeTabs,
        setActiveTab,
        navigateTo,
      }}
    >
      {children}
    </ShellContext.Provider>
  );
}

export function useShell() {
  const ctx = useContext(ShellContext);
  if (!ctx) {
    throw new Error('useShell must be used within ShellProvider');
  }
  return ctx;
}

/** Safe variant for reusable components that may be rendered standalone in unit tests. */
export function useOptionalShell() {
  return useContext(ShellContext) ?? {
    sidebarOpen: false,
    setSidebarOpen: () => {},
    sidebarCollapsed: false,
    setSidebarCollapsed: () => {},
    activePage: 'dashboard' as PageId,
    setActivePage: () => {},
    activeTabs: {} as Record<string, string>,
    setActiveTab: () => {},
    navigateTo: () => {},
  };
}

export function ShellLayout({ children }: { children: ReactNode }) {
  const { sidebarOpen, setSidebarOpen, sidebarCollapsed } = useShell();

  return (
    <div className="flex min-h-screen w-full max-w-full overflow-x-clip fill-main text-foreground selection:bg-primary/20">
      {/* Desktop sidebar: static flex column, resizes main content, collapsible */}
      <aside
        aria-label="Primary navigation"
        className={`hidden shrink-0 border-r border-border fill-card transition-[width] duration-200 ease-out lg:sticky lg:top-0 lg:block lg:h-screen ${
          sidebarCollapsed ? 'lg:w-[76px]' : 'lg:w-72'
        }`}
      >
        <Sidebar />
      </aside>

      {/* Mobile / tablet drawer */}
      <aside
        aria-label="Mobile navigation"
        aria-hidden={!sidebarOpen}
        className={`fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] border-r border-border fill-card shadow-medium transition-transform duration-200 ease-out lg:hidden ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full pointer-events-none'
        }`}
      >
        <Sidebar mobile />
      </aside>

      {/* Mobile backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/25 backdrop-blur-[2px] lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Page shell */}
      <div className="flex min-h-screen min-w-0 flex-1 flex-col overflow-x-clip">
        <TopNav />
        <main className="min-w-0 flex-1">
          <div className="mx-auto w-full max-w-[1600px] px-4 py-5 sm:px-6 lg:px-8 lg:py-6">
            {children}
          </div>
        </main>
        <footer className="border-t border-border fill-card px-4 py-4 text-center text-[11px] text-fg-muted">
          MARGAM · Intelligent Traffic &amp; Emergency Response Network · YOLO Vision + Decision Support
        </footer>
      </div>
    </div>
  );
}
