import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { IncidentDetection } from '../components/IncidentDetection';
import { SimulationProvider } from '../context/SimulationContext';

// Mock fetch globally
const mockFetch = vi.fn() as any;
global.fetch = mockFetch;

const incidentsResponse = {
  success: true,
  incidents: [
    {
      id: 1,
      incident_type: 'high_congestion',
      severity: 'warning',
      confidence: 0.8,
      description: 'High congestion detected (score: 68/100)',
      details: { score: 68, category: 'High' },
      acknowledged: false,
      acknowledged_at: null,
      created_at: '2026-11-11T05:00:00.000000+00:00',
    },
    {
      id: 2,
      incident_type: 'camera_disconnected',
      severity: 'critical',
      confidence: 1.0,
      description: 'Video source disconnected or not running',
      details: { source: 'No video loaded', message: '' },
      acknowledged: false,
      acknowledged_at: null,
      created_at: '2026-11-11T04:30:00.000000+00:00',
    },
  ],
};

function renderWithProviders(component: React.ReactNode) {
  return render(<SimulationProvider>{component}</SimulationProvider>);
}

describe('IncidentDetection', () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  it('renders without crashing', async () => {
    mockFetch.mockResolvedValueOnce(new Response(JSON.stringify(incidentsResponse)));

    renderWithProviders(<IncidentDetection />);

    expect(screen.getByText(/Incident & Anomaly Detection/)).toBeDefined();
  });

  it('displays incidents from API', async () => {
    mockFetch.mockResolvedValueOnce(new Response(JSON.stringify(incidentsResponse)));

    renderWithProviders(<IncidentDetection />);

    await waitFor(() => {
      expect(screen.getAllByText(/High congestion detected/).length).toBeGreaterThan(0);
    });
    const cameraDisconnected = screen.getAllByText(/Camera Disconnected/);
    expect(cameraDisconnected.length).toBeGreaterThan(0);
  });

  it('has acknowledge buttons for active incidents', async () => {
    mockFetch.mockResolvedValueOnce(new Response(JSON.stringify(incidentsResponse)));

    renderWithProviders(<IncidentDetection />);

    await waitFor(() => {
      expect(screen.getAllByRole('button', { name: /Acknowledge/i }).length).toBeGreaterThan(0);
    });
    const buttons = screen.getAllByRole('button', { name: /Acknowledge/i });
    expect(buttons.length).toBeGreaterThan(0);
  });
});
