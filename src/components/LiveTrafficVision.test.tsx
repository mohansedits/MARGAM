import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { LiveTrafficVision } from '../components/LiveTrafficVision';
import { SimulationProvider } from '../context/SimulationContext';

// Mock fetch globally
const mockFetch = vi.fn() as any;
global.fetch = mockFetch;

const statusResponse = {
  running: true,
  source: 'videoplayback.mp4',
  vehicle_count: 5,
  counts: { car: 3, motorcycle: 1, bus: 0, truck: 1, bicycle: 0 },
  fps: 15.5,
  latency_ms: 45,
  confidence: 0.85,
  message: 'YOLO is tracking and counting vehicles.',
  tracking_active: true,
  tracked_count: 5,
  unique_vehicle_count: 8,
  unique_counts: { car: 4, motorcycle: 2, bus: 0, truck: 2, bicycle: 0 },
};

function renderWithProviders(component: React.ReactNode) {
  return render(<SimulationProvider>{component}</SimulationProvider>);
}

function mockApi(overrides?: { healthOk?: boolean; status?: any; perf?: any }) {
  mockFetch.mockImplementation((input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('/api/health')) {
      if (overrides?.healthOk === false) return Promise.reject(new Error('Failed to fetch'));
      return Promise.resolve(new Response(JSON.stringify({ ok: true, service: 'MARGAM YOLO API' })));
    }
    if (url.includes('/api/performance/settings')) {
      return Promise.resolve(new Response(JSON.stringify(overrides?.perf ?? { settings: { max_upload_size_mb: 500 } })));
    }
    if (url.includes('/api/status')) {
      if (overrides?.status === 'error') return Promise.reject(new Error('Failed to fetch'));
      return Promise.resolve(new Response(JSON.stringify(overrides?.status ?? statusResponse)));
    }
    return Promise.resolve(new Response(JSON.stringify({})));
  });
}

describe('LiveTrafficVision', () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  it('renders without crashing', async () => {
    mockApi();
    renderWithProviders(<LiveTrafficVision />);
    expect(screen.getByText(/Video Analysis Workspace/)).toBeDefined();
  });

  it('displays YOLO detection status from backend', async () => {
    mockApi();
    renderWithProviders(<LiveTrafficVision />);

    await waitFor(() => {
      expect(screen.getByText(/YOLO Active/)).toBeDefined();
    });
    const connected = screen.getAllByText(/Connected/);
    expect(connected.length).toBeGreaterThan(0);
  });

  it('shows disconnected state when backend is unreachable', async () => {
    mockFetch.mockRejectedValue(new Error('Failed to fetch'));
    renderWithProviders(<LiveTrafficVision />);

    await waitFor(() => {
      const disconnected = screen.getAllByText(/Backend Offline|Disconnected/);
      expect(disconnected.length).toBeGreaterThan(0);
    });
  });
});
