import { LiveTrafficVision } from '../components/LiveTrafficVision';
import { TrafficIntelligence } from '../components/TrafficIntelligence';
import { TrafficHistory } from '../components/TrafficHistory';
import { TrafficAnalytics } from '../components/TrafficAnalytics';
import { useShell } from '../components/ui/Shell';
import { getActiveTab } from '../components/ui/navigation';
import { PageFrame, TabContent } from './PageFrame';

export function TrafficVisionPage() {
  const { activeTabs } = useShell();
  const active = getActiveTab('traffic-vision', activeTabs['traffic-vision']);

  return (
    <PageFrame
      page="traffic-vision"
      banner={
        active === 'upload' || active === 'detection'
          ? {
              eyebrow: 'Real YOLO Pipeline',
              title: 'AI Traffic Vision Workspace',
              desc: 'Upload a road video, monitor processing, and review real vehicle detection results in one place.',
            }
          : active === 'results'
            ? {
                eyebrow: 'Real YOLO Pipeline',
                title: 'Analysis Results',
                desc: 'Vehicle distribution and congestion telemetry computed from processed frames.',
              }
            : {
                eyebrow: 'Real YOLO Pipeline',
                title: 'Processing History',
                desc: 'Persisted records of completed and active video analysis sessions.',
              }
      }
    >
      <TabContent active={active} id="upload">
        <LiveTrafficVision />
      </TabContent>

      <TabContent active={active} id="detection">
        <LiveTrafficVision />
      </TabContent>

      <TabContent active={active} id="results">
        <div className="grid gap-5 xl:grid-cols-[1fr_1fr]">
          <TrafficAnalytics section="vehicle-distribution" />
          <TrafficIntelligence view="congestion" />
        </div>
      </TabContent>

      <TabContent active={active} id="history">
        <TrafficHistory />
      </TabContent>
    </PageFrame>
  );
}
