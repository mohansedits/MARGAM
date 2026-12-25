import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { TrafficIntelligence } from '../components/TrafficIntelligence';

// Mock fetch globally
const mockFetch = vi.fn() as any;
global.fetch = mockFetch;

const successResponse = {
  success: true,
  data: {
    congestion: {
      score: 45,
      category: 'Moderate',
      confidence: 0.85,
      density: 12.5,
      stopped_vehicle_ratio: 0.15,
      slow_vehicle_ratio: 0.25,
      density_trend: 'stable',
      data_quality: 'good',
      observations_used: 30,
    },
    behavior_signals: [],
    throughput: null,
    frame_buffer_size: 30,
    active_tracks: 12,
    counting_line_configured: false,
    roi_configured: false,
    session_id: 1,
    uptime_seconds: 3600,
  },
};

describe('TrafficIntelligence', () => {
  it('renders without crashing', async () => {
    mockFetch.mockResolvedValueOnce(new Response(JSON.stringify(successResponse)));

    render(<TrafficIntelligence />);

    // Should render without crashing
    expect(screen.getByText(/Traffic Intelligence/)).toBeDefined();
    expect(screen.getByText(/Current Congestion Estimate/)).toBeDefined();
  });

  it('displays congestion score and category from API data', async () => {
    const dataWithScore = {
      ...successResponse,
      data: { ...successResponse.data, congestion: { ...successResponse.data.congestion, score: 75, category: 'High' } },
    };
    mockFetch.mockResolvedValueOnce(new Response(JSON.stringify(dataWithScore)));

    render(<TrafficIntelligence />);

    // Wait for async data to load
    await waitFor(() => {
      expect(screen.getByText(/Score: 75\/100/)).toBeDefined();
    });
    expect(screen.getByText(/Score: 75\/100/)).toBeDefined();
  });
});
