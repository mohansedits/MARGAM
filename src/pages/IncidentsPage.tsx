import { IncidentDetection } from '../components/IncidentDetection';
import { EmergencyAlerts } from '../components/EmergencyAlerts';
import { useShell } from '../components/ui/Shell';
import { getActiveTab } from '../components/ui/navigation';
import { PageFrame, TabContent } from './PageFrame';

export function IncidentsPage() {
  const { activeTabs } = useShell();
  const active = getActiveTab('incidents', activeTabs.incidents);

  return (
    <PageFrame
      page="incidents"
      banner={
        active === 'active'
          ? { eyebrow: 'Anomaly Monitoring', title: 'Active Incidents', desc: 'Unacknowledged anomalies detected by the traffic intelligence backend.' }
          : active === 'details'
            ? { eyebrow: 'Anomaly Monitoring', title: 'Incident Details', desc: 'Full diagnostic evidence and acknowledgement controls for active incidents.' }
            : { eyebrow: 'Anomaly Monitoring', title: 'Incident History', desc: 'Acknowledged incidents archived by the backend.' }
      }
    >
      <TabContent active={active} id="active">
        <div className="grid gap-5 xl:grid-cols-[1.5fr_1fr]">
          <IncidentDetection mode="active" />
          <EmergencyAlerts />
        </div>
      </TabContent>

      <TabContent active={active} id="details">
        <IncidentDetection mode="details" />
      </TabContent>

      <TabContent active={active} id="history">
        <IncidentDetection mode="history" />
      </TabContent>
    </PageFrame>
  );
}
