import { Bell, Siren, TriangleAlert, Info, Octagon, CircleCheck } from 'lucide-react';
import { useSim, AlertLevel } from '../context/SimulationContext';
import { Card, CardHeader, Badge } from './ui/Card';
import { cn } from '../lib/utils';

const levelMeta: Record<
  AlertLevel,
  {
    tone: BadgeToneType;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  critical: { tone: 'danger', label: 'Critical', icon: Siren },
  warning: { tone: 'warning', label: 'Warning', icon: TriangleAlert },
  info: { tone: 'primary', label: 'Info', icon: Info },
  blockage: { tone: 'danger', label: 'Road blockage', icon: Octagon },
  success: { tone: 'success', label: 'Success', icon: CircleCheck },
};

type BadgeToneType = 'primary' | 'secondary' | 'success' | 'warning' | 'danger' | 'muted' | 'outline' | 'green' | 'blue' | 'gray' | 'orange' | 'red';

export function EmergencyAlerts() {
  const { alerts } = useSim();

  return (
    <Card className="shadow-soft">
      <CardHeader
        icon={<Bell className="size-5" />}
        title="Emergency Alerts"
        right={<Badge tone="muted">{alerts.length}</Badge>}
      />

      <ul className="max-h-80 divide-y divide-border overflow-y-auto">
        {alerts.map((item) => {
          const meta = levelMeta[item.level] || levelMeta.info;
          const Icon = meta.icon;

          return (
            <li key={item.id} className="fade-up flex gap-3 px-5 py-3">
              <Icon
                className={cn(
                  'mt-0.5 size-5 shrink-0',
                  meta.tone === 'danger'
                    ? 'text-danger'
                    : meta.tone === 'warning'
                      ? 'text-warning'
                      : meta.tone === 'success'
                        ? 'text-success'
                        : 'text-primary'
                )}
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <Badge tone={meta.tone}>{meta.label}</Badge>
                  <span className="font-mono text-xs text-fg-muted">{item.time}</span>
                </div>
                <p className="mt-1 text-sm text-foreground">{item.text}</p>
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
