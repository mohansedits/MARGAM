import { TrafficIntelligence } from '../components/TrafficIntelligence';
import { TrafficAnalytics } from '../components/TrafficAnalytics';
import { useShell } from '../components/ui/Shell';
import { getActiveTab } from '../components/ui/navigation';
import { PageFrame, TabContent } from './PageFrame';

export function TrafficIntelligencePage() {
  const { activeTabs } = useShell();
  const active = getActiveTab('traffic-intelligence', activeTabs['traffic-intelligence']);

  return (
    <PageFrame
      page="traffic-intelligence"
      banner={
        active === 'congestion'
          ? { eyebrow: 'Detection Telemetry', title: 'Congestion Analysis', desc: 'Real-time congestion score derived from YOLO density, stopped and slow vehicle ratios.' }
          : active === 'throughput'
            ? { eyebrow: 'Detection Telemetry', title: 'Vehicle Throughput', desc: 'Virtual counting-line crossings and vehicles-per-minute estimates.' }
            : active === 'behavior'
              ? { eyebrow: 'Detection Telemetry', title: 'Traffic Behavior Signals', desc: 'Automated pattern detection from tracked vehicle observations.' }
              : { eyebrow: 'Detection Telemetry', title: 'Historical Trends', desc: 'Activity, performance and congestion trends across completed detection sessions.' }
      }
    >
      <TabContent active={active} id="congestion">
        <TrafficIntelligence view="congestion" />
      </TabContent>

      <TabContent active={active} id="throughput">
        <TrafficIntelligence view="throughput" />
      </TabContent>

      <TabContent active={active} id="behavior">
        <TrafficIntelligence view="behavior" />
      </TabContent>

      <TabContent active={active} id="trends">
        <TrafficAnalytics section="traffic-analytics" />
      </TabContent>
    </PageFrame>
  );
}
