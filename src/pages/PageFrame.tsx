import type { ReactNode } from 'react';
import { useShell, type PageId } from '../components/ui/Shell';
import { getActiveTab, PAGE_META } from '../components/ui/navigation';
import { PageTabs, PageBanner } from '../components/ui/PageTabs';

export function PageFrame({
  page,
  banner,
  simulated,
  children,
}: {
  page: PageId;
  banner?: { eyebrow: string; title: string; desc: string };
  simulated?: boolean;
  children: ReactNode;
}) {
  const { activeTabs, setActiveTab } = useShell();
  const meta = PAGE_META[page];
  const active = getActiveTab(page, activeTabs[page]);

  return (
    <div className="space-y-4">
      <PageTabs tabs={meta.tabs} active={active} onChange={(id) => setActiveTab(page, id)} />
      {banner && <PageBanner {...banner} simulated={simulated} />}
      {children}
    </div>
  );
}

export function TabContent({ active, id, children }: { active: string; id: string; children: ReactNode }) {
  return active === id ? <div className="fade-up space-y-5">{children}</div> : null;
}
