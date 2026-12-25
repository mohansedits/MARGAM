import React from 'react';
import { cn } from '../../lib/utils';

export function Card({
  className,
  children,
  id,
}: {
  className?: string;
  children: React.ReactNode;
  id?: string;
}) {
  return (
    <div
      id={id}
      className={cn(
        'rounded-xl border border-border bg-card shadow-soft transition-smooth min-w-0',
        className
      )}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  icon,
  title,
  right,
  sub,
}: {
  icon?: React.ReactNode;
  title: string;
  right?: React.ReactNode;
  sub?: string;
}) {
  return (
    <div className="flex flex-col gap-3 border-b border-border px-4 py-4 sm:flex-row sm:items-start sm:justify-between sm:px-5">
      <div className="flex min-w-0 items-start gap-3">
        {icon && (
          <div className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl bg-primary-surface text-primary">
            {icon}
          </div>
        )}
        <div className="min-w-0">
          <h3 className="text-base font-bold tracking-tight text-foreground break-words">{title}</h3>
          {sub && <p className="text-sm text-fg-muted break-words">{sub}</p>}
        </div>
      </div>
      {right && <div className="flex shrink-0 flex-wrap items-center gap-2">{right}</div>}
    </div>
  );
}

export type BadgeTone =
  | 'primary'
  | 'secondary'
  | 'success'
  | 'warning'
  | 'danger'
  | 'muted'
  | 'outline'
  | 'green'
  | 'blue'
  | 'gray'
  | 'orange'
  | 'red';

const badgeToneStyles: Record<BadgeTone, string> = {
  primary: 'bg-primary text-primary-foreground border-transparent',
  secondary: 'bg-secondary text-secondary-foreground border-transparent',
  success: 'bg-success text-success-foreground border-transparent',
  green: 'bg-success text-success-foreground border-transparent',
  warning: 'bg-warning text-warning-foreground border-transparent',
  danger: 'bg-danger text-danger-foreground border-transparent',
  muted: 'bg-muted text-muted-foreground border-transparent',
  outline: 'border-border bg-transparent text-fg-muted',
  blue: 'bg-secondary-surface text-secondary border-secondary',
  gray: 'bg-muted text-muted-foreground border-transparent',
  orange: 'bg-warning-surface text-warning border-warning/30',
  red: 'bg-danger-surface text-danger border-danger/30',
};

export function Badge({
  tone = 'muted',
  children,
  dot,
  className,
}: {
  tone?: BadgeTone;
  children: React.ReactNode;
  dot?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide',
        badgeToneStyles[tone],
        className
      )}
    >
      {dot && <span className="size-1.5 shrink-0 rounded-full bg-current" />}
      <span className="min-w-0 truncate">{children}</span>
    </span>
  );
}

export function SectionHeader({
  eyebrow,
  title,
  desc,
}: {
  eyebrow: string;
  title: string;
  desc?: string;
}) {
  return (
    <div className="mb-6 max-w-2xl min-w-0">
      <p className="mb-1 text-xs font-bold uppercase tracking-[0.2em] text-primary">
        {eyebrow}
      </p>
      <h2 className="mt-0 text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl break-words">
        {title}
      </h2>
      {desc && <p className="mt-2 text-base text-fg-muted break-words">{desc}</p>}
    </div>
  );
}

export function MetricCard({
  label,
  value,
  tone,
  icon,
}: {
  label: string;
  value: React.ReactNode;
  tone?: BadgeTone;
  icon?: React.ReactNode;
}) {
  return (
    <div className="min-w-0 rounded-xl border border-border bg-card p-4 shadow-soft">
      <div className="flex min-w-0 items-center gap-2 text-xs font-bold uppercase tracking-wide text-fg-muted">
        {icon && <span className="shrink-0">{icon}</span>}
        <span className="min-w-0 truncate">{label}</span>
      </div>
      <div className="mt-2 min-w-0 text-lg font-bold text-foreground tabular-nums">
        {tone ? <Badge tone={tone}>{value}</Badge> : <span className="break-words">{value}</span>}
      </div>
    </div>
  );
}
