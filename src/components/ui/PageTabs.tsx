import { cn } from '../../lib/utils';

export interface TabItem {
  id: string;
  label: string;
}

export function PageTabs({
  tabs,
  active,
  onChange,
}: {
  tabs: TabItem[];
  active: string;
  onChange: (id: string) => void;
}) {
  return (
    <div
      role="tablist"
      aria-label="Section navigation"
      className="mb-5 flex max-w-full items-center gap-1 overflow-x-auto rounded-xl border border-border fill-card p-1 shadow-soft"
    >
      {tabs.map((tab) => {
        const isActive = tab.id === active;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(tab.id)}
            className={cn(
              'shrink-0 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-semibold transition-all duration-150 sm:text-sm',
              isActive
                ? 'fill-primary text-primary-foreground shadow-soft'
                : 'text-fg-muted hover:bg-muted hover:text-foreground'
            )}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}

export function PageBanner({
  eyebrow,
  title,
  desc,
  simulated,
}: {
  eyebrow: string;
  title: string;
  desc: string;
  simulated?: boolean;
}) {
  return (
    <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0 flex-1">
        <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-primary">{eyebrow}</p>
        <h2 className="text-lg font-extrabold tracking-tight text-foreground sm:text-xl break-words">{title}</h2>
        <p className="text-xs text-fg-muted sm:text-sm break-words">{desc}</p>
      </div>
      {simulated && (
        <span className="inline-flex w-fit max-w-full items-center rounded-full border border-warning/30 bg-warning-surface px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-warning">
          Simulation · Decision Support Only
        </span>
      )}
    </div>
  );
}
