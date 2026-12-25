/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { SimulationProvider } from './context/SimulationContext';
import { ShellProvider, ShellLayout, useShell } from './components/ui/Shell';
import { DashboardPage } from './pages/DashboardPage';
import { TrafficVisionPage } from './pages/TrafficVisionPage';
import { TrafficIntelligencePage } from './pages/TrafficIntelligencePage';
import { EmergencyCorridorPage } from './pages/EmergencyCorridorPage';
import { IncidentsPage } from './pages/IncidentsPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { SettingsPage } from './pages/SettingsPage';

function ActivePage() {
  const { activePage } = useShell();
  switch (activePage) {
    case 'traffic-vision':
      return <TrafficVisionPage />;
    case 'traffic-intelligence':
      return <TrafficIntelligencePage />;
    case 'emergency-corridor':
      return <EmergencyCorridorPage />;
    case 'incidents':
      return <IncidentsPage />;
    case 'analytics':
      return <AnalyticsPage />;
    case 'settings':
      return <SettingsPage />;
    case 'dashboard':
    default:
      return <DashboardPage />;
  }
}

export default function App() {
  return (
    <ShellProvider>
      <SimulationProvider>
        <ShellLayout>
          <ActivePage />
        </ShellLayout>
      </SimulationProvider>
    </ShellProvider>
  );
}
