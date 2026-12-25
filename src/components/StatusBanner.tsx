import { CircleCheck, OctagonAlert, Info } from 'lucide-react';
import { useSim } from '../context/SimulationContext';
import { cn } from '../lib/utils';

export function StatusBanner() {
  const { banner } = useSim();

  if (!banner) return null;

  const Icon =
    banner.tone === 'success' ? CircleCheck : banner.tone === 'danger' ? OctagonAlert : Info;

  return (
    <div
      role="status"
      className={cn(
        'fade-up flex items-center gap-3 rounded-xl border px-4 py-3 text-base font-bold shadow-soft transition-colors duration-300',
        banner.tone === 'success' && 'border-primary/20 fill-primary-surface text-success',
        banner.tone === 'danger' && 'border-danger/30 fill-danger-surface text-danger',
        banner.tone === 'info' && 'border-secondary/20 fill-secondary-surface text-secondary'
      )}
    >
      <Icon className="size-5 shrink-0" />
      <span>{banner.text}</span>
    </div>
  );
}
