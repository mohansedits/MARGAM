import type { PageId } from './Shell';

export interface PageMeta {
  title: string;
  sub: string;
  tabs: Array<{ id: string; label: string }>;
}

export const PAGE_META: Record<PageId, PageMeta> = {
  dashboard: {
    title: 'Command Centre',
    sub: 'City operations overview',
    tabs: [
      { id: 'overview', label: 'Overview' },
      { id: 'traffic-map', label: 'Traffic Map' },
      { id: 'system-status', label: 'System Status' },
      { id: 'recent-activity', label: 'Recent Activity' },
    ],
  },
  'traffic-vision': {
    title: 'AI Traffic Vision',
    sub: 'YOLOv8 video detection pipeline',
    tabs: [
      { id: 'upload', label: 'Upload Video' },
      { id: 'detection', label: 'Detection Workspace' },
      { id: 'results', label: 'Analysis Results' },
      { id: 'history', label: 'Processing History' },
    ],
  },
  'traffic-intelligence': {
    title: 'Traffic Intelligence',
    sub: 'Congestion, throughput & behavior telemetry',
    tabs: [
      { id: 'congestion', label: 'Congestion' },
      { id: 'throughput', label: 'Vehicle Throughput' },
      { id: 'behavior', label: 'Traffic Behavior' },
      { id: 'trends', label: 'Historical Trends' },
    ],
  },
  'emergency-corridor': {
    title: 'Emergency Corridor',
    sub: 'Simulated green-corridor planning',
    tabs: [
      { id: 'route-planning', label: 'Route Optimization' },
      { id: 'simulation-results', label: 'Signal Analysis' },
      { id: 'driver-copilot', label: 'AI Driver Copilot' },
    ],
  },
  incidents: {
    title: 'Incident Management',
    sub: 'Detected traffic anomalies',
    tabs: [
      { id: 'active', label: 'Active Incidents' },
      { id: 'details', label: 'Incident Details' },
      { id: 'history', label: 'Incident History' },
    ],
  },
  analytics: {
    title: 'Analytics',
    sub: 'Vehicle distribution & session reports',
    tabs: [
      { id: 'traffic-analytics', label: 'Traffic Analytics' },
      { id: 'vehicle-distribution', label: 'Vehicle Distribution' },
      { id: 'session-reports', label: 'Session Reports' },
    ],
  },
  settings: {
    title: 'Settings',
    sub: 'Runtime configuration & connectivity',
    tabs: [
      { id: 'system', label: 'System Configuration' },
      { id: 'ai-model', label: 'AI Model' },
      { id: 'backend-connection', label: 'Backend Connection' },
    ],
  },
};

export function getActiveTab(page: PageId, selected?: string): string {
  const meta = PAGE_META[page];
  if (selected && meta.tabs.some((t) => t.id === selected)) return selected;
  return meta.tabs[0].id;
}
