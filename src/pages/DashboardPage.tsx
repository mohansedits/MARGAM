import { DashboardHeader } from '../components/dashboard/DashboardHeader';
import { DashboardOverview } from '../components/dashboard/DashboardOverview';
import { WorkflowProgressBar } from '../components/WorkflowProgressBar';
import { StatusBanner } from '../components/StatusBanner';
import { CommandCenter } from '../components/CommandCenter';
import { LiveCityMap } from '../components/LiveCityMap';
import { VehicleTelemetry } from '../components/VehicleTelemetry';
import { EmergencyAlerts } from '../components/EmergencyAlerts';
import { TrafficHistory } from '../components/TrafficHistory';
import { IncidentDetection } from '../components/IncidentDetection';
import { useBackendStatus } from '../hooks/useBackendStatus';
import { useShell } from '../components/ui/Shell';
import { getActiveTab } from '../components/ui/navigation';
import { Badge, Card, CardHeader } from '../components/ui/Card';
import { Activity, Server, Wifi, WifiOff, Clock } from 'lucide-react';
import { PageFrame, TabContent } from './PageFrame';
import { BackendConnectionCard } from './SettingsPage';

export function DashboardPage() {
  const { activeTabs } = useShell();
  const active = getActiveTab('dashboard', activeTabs.dashboard);
  const backendStatus = useBackendStatus();

  return (
    <PageFrame
      page="dashboard"
      banner={
        active === 'traffic-map'
          ? { eyebrow: 'Live Operations', title: 'City Traffic Map', desc: 'Real road geometry with simulated emergency-corridor vehicle movement.' }
          : active === 'system-status'
            ? { eyebrow: 'Operations Health', title: 'System Status', desc: 'Backend connectivity, YOLO stream status and operational alerts.' }
            : active === 'recent-activity'
              ? { eyebrow: 'Operations Log', title: 'Recent Activity', desc: 'Processed detection sessions and archived incident records.' }
              : { eyebrow: 'Command Centre', title: 'City Operations Overview', desc: 'Live YOLO vehicle detection and city-wide decision support.' }
      }
      simulated={active === 'traffic-map'}
    >
      <TabContent active={active} id="overview">
        <DashboardHeader />
        <WorkflowProgressBar />
        <StatusBanner />
        <DashboardOverview />
        <div className="grid gap-5 lg:grid-cols-[1.65fr_1fr]">
          <CommandCenter />
          <div className="space-y-5">
            <EmergencyAlerts />
            <Card className="shadow-soft">
              <CardHeader
                icon={<Server className="size-5" />}
                title="Backend Connectivity"
                sub="FastAPI + YOLOv8 detection service"
                right={
                  <Badge
                    tone={backendStatus === 'connected' ? 'success' : backendStatus === 'disconnected' ? 'danger' : 'muted'}
                    dot
                  >
                    {backendStatus === 'connected' ? 'Online' : backendStatus === 'disconnected' ? 'Offline' : 'Checking'}
                  </Badge>
                }
              />
              <div className="p-4 sm:p-5 text-xs text-fg-muted">
                {backendStatus === 'connected'
                  ? 'The YOLO backend is reachable. Upload a traffic video from AI Traffic Vision to start real vehicle detection.'
                  : 'Start the Python backend locally (.venv\\Scripts\\python.exe yolo_backend.py), then check Settings → Backend Connection.'}
              </div>
            </Card>
          </div>
        </div>
      </TabContent>

      <TabContent active={active} id="traffic-map">
        <LiveCityMap />
      </TabContent>

      <TabContent active={active} id="system-status">
        <StatusBanner />
        <div className="grid gap-5 lg:grid-cols-2">
          <VehicleTelemetry />
          <EmergencyAlerts />
        </div>
        <BackendConnectionCard compact />
      </TabContent>

      <TabContent active={active} id="recent-activity">
        <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
          <TrafficHistory />
          <IncidentDetection mode="history" />
        </div>
        <Card className="shadow-soft">
          <CardHeader icon={<Clock className="size-5" />} title="Operational Notes" sub="Data provenance" />
          <div className="p-4 sm:p-5 flex flex-wrap gap-4 text-xs text-fg-muted">
            <span className="inline-flex items-center gap-1.5"><Activity className="size-3.5 text-primary" /> Detection counts come from real YOLO inference on uploaded videos.</span>
            <span className="inline-flex items-center gap-1.5"><Wifi className="size-3.5 text-success" /> Health checks poll /api/health every 5 seconds.</span>
            <span className="inline-flex items-center gap-1.5"><WifiOff className="size-3.5 text-warning" /> Offline backend means no new detections, not zero traffic.</span>
          </div>
        </Card>
      </TabContent>
    </PageFrame>
  );
}
