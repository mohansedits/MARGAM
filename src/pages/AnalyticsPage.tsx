import { TrafficAnalytics } from '../components/TrafficAnalytics';
import { useShell } from '../components/ui/Shell';
import { getActiveTab } from '../components/ui/navigation';
import { PageFrame, TabContent } from './PageFrame';

export function AnalyticsPage() {
  const { activeTabs } = useShell();
  const active = getActiveTab('analytics', activeTabs.analytics);

  return (
    <PageFrame
      page="analytics"
      banner={
        active === 'vehicle-distribution'
          ? { eyebrow: 'Detection Analytics', title: 'Vehicle Distribution', desc: 'Class-level breakdown of real YOLO detections across selected sessions.' }
          : active === 'session-reports'
            ? { eyebrow: 'Detection Analytics', title: 'Session Reports', desc: 'Compare completed sessions and export records to CSV.' }
            : { eyebrow: 'Detection Analytics', title: 'Traffic Analytics', desc: 'Activity, processing performance and congestion trends from recorded sessions.' }
      }
    >
      <TabContent active={active} id="traffic-analytics">
        <TrafficAnalytics section="traffic-analytics" />
      </TabContent>

      <TabContent active={active} id="vehicle-distribution">
        <TrafficAnalytics section="vehicle-distribution" />
      </TabContent>

      <TabContent active={active} id="session-reports">
        <TrafficAnalytics section="session-reports" />
      </TabContent>
    </PageFrame>
  );
}
