import { EmergencyControlSidebar } from '../components/emergency/EmergencyControlSidebar';
import { EmergencyStatusStrip } from '../components/emergency/EmergencyStatusStrip';
import { RouteOptimizationPanel } from '../components/emergency/RouteOptimizationPanel';
import { VehicleTrackingPanel } from '../components/emergency/VehicleTrackingPanel';
import { LiveCityMap } from '../components/LiveCityMap';
import { SignalOptimization } from '../components/SignalOptimization';
import { AIDriverCopilot } from '../components/AIDriverCopilot';
import { useShell } from '../components/ui/Shell';
import { getActiveTab, PAGE_META } from '../components/ui/navigation';
import { PageTabs } from '../components/ui/PageTabs';

export function EmergencyCorridorPage() {
  const { activeTabs, setActiveTab } = useShell();
  const active = getActiveTab('emergency-corridor', activeTabs['emergency-corridor']);
  const meta = PAGE_META['emergency-corridor'];

  return (
    <div className="emergency-scope grid min-w-0 items-start gap-5 lg:grid-cols-[320px_minmax(0,1fr)] xl:grid-cols-[352px_minmax(0,1fr)]">
      {/* Persistent control sidebar (sticky on desktop, stacked above the map on mobile) */}
      <div
        data-testid="emergency-control-column"
        className="min-w-0 lg:sticky lg:top-[4.5rem] lg:max-h-[calc(100vh-5.5rem)] lg:overflow-y-auto lg:overscroll-contain lg:pr-1"
      >
        <EmergencyControlSidebar />
      </div>

      {/* Workspace: context banner, map, tracking HUD and secondary analysis tabs */}
      <div className="min-w-0 space-y-4">
        <EmergencyStatusStrip />
        <LiveCityMap variant="emergency" />
        <VehicleTrackingPanel />

        <div className="min-w-0 pt-1">
          <PageTabs
            tabs={meta.tabs}
            active={active}
            onChange={(id) => setActiveTab('emergency-corridor', id)}
          />
          <div className="fade-up space-y-5">
            {active === 'route-planning' && <RouteOptimizationPanel />}
            {active === 'simulation-results' && <SignalOptimization />}
            {active === 'driver-copilot' && <AIDriverCopilot />}
          </div>
        </div>
      </div>
    </div>
  );
}
