import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent, act, cleanup, within } from '@testing-library/react';
import { EmergencyCorridorPage } from './EmergencyCorridorPage';
import { ShellProvider } from '../components/ui/Shell';
import { SimulationProvider } from '../context/SimulationContext';
import { CANDIDATE_COLORS } from '../services/emergencySimulation';
import { OSRM_FIXTURES, createOsrmMockControl, installOsrmMock } from '../tests/osrmMock';

// ---------------------------------------------------------------------------
// Leaflet mock: enough of the Leaflet API for LiveCityMap to run in jsdom while
// recording every map/layer/marker so tests can assert on what the map renders.
// ---------------------------------------------------------------------------
const leaflet = vi.hoisted(() => {
  type AnyObj = Record<string, any>;

  const state = {
    maps: [] as AnyObj[],
    markers: [] as AnyObj[],
    polylines: [] as AnyObj[],
  };

  const makeMap = (container: HTMLElement, opts: AnyObj) => {
    const handlers: Record<string, Array<(event: AnyObj) => void>> = {};
    const layers = new Set<AnyObj>();
    const map: AnyObj = {
      container,
      options: opts,
      layers,
      setView: vi.fn(() => map),
      fitBounds: vi.fn(() => map),
      panTo: vi.fn(() => map),
      setZoom: vi.fn(() => map),
      removeLayer: vi.fn((layer: AnyObj) => {
        layers.delete(layer);
        layer._removed = true;
        return map;
      }),
      remove: vi.fn(() => {
        layers.clear();
      }),
      getContainer: () => container,
      getBounds: () => ({ pad: () => ({ contains: () => true }) }),
      on: (type: string, fn: (event: AnyObj) => void) => {
        (handlers[type] ||= []).push(fn);
        return map;
      },
      off: (type: string, fn: (event: AnyObj) => void) => {
        handlers[type] = (handlers[type] || []).filter((h) => h !== fn);
        return map;
      },
      fire: (type: string, payload: AnyObj) => {
        for (const fn of [...(handlers[type] || [])]) fn(payload);
      },
    };
    state.maps.push(map);
    return map;
  };

  const makeTileLayer = (url: string, opts: AnyObj) => {
    const layer: AnyObj = {
      url,
      options: opts,
      _removed: false,
      addTo(target: AnyObj) {
        target.layers?.add(layer);
        return layer;
      },
    };
    return layer;
  };

  const makePolyline = (latlngs: unknown, opts: AnyObj) => {
    const line: AnyObj = {
      latlngs,
      options: opts,
      _removed: false,
      addTo(target: AnyObj) {
        target.layers?.add(line);
        return line;
      },
      getBounds() {
        return { mockBounds: true };
      },
      setStyle(style: AnyObj) {
        line.options = { ...line.options, ...style };
        return line;
      },
    };
    state.polylines.push(line);
    return line;
  };

  const makeMarker = (latlng: [number, number], opts: AnyObj = {}) => {
    const marker: AnyObj = {
      latlng,
      options: opts,
      icon: opts.icon,
      popup: null as string | null,
      _removed: false,
      addTo(target: AnyObj) {
        target.layers?.add(marker);
        return marker;
      },
      bindPopup(html: string) {
        marker.popup = html;
        return marker;
      },
      setLatLng(next: [number, number]) {
        marker.latlng = next;
        return marker;
      },
      setIcon(icon: AnyObj) {
        marker.icon = icon;
        return marker;
      },
      remove() {
        marker._removed = true;
      },
    };
    state.markers.push(marker);
    return marker;
  };

  const makeLayerGroup = () => {
    const group: AnyObj = {
      addTo() {
        return group;
      },
      addLayer() {
        return group;
      },
      clearLayers() {
        return group;
      },
    };
    return group;
  };

  const mockL = {
    map: makeMap,
    tileLayer: makeTileLayer,
    polyline: makePolyline,
    marker: makeMarker,
    divIcon: (opts: AnyObj) => ({ ...opts, _divIcon: true }),
    layerGroup: makeLayerGroup,
    control: {
      zoom: () => ({
        addTo() {
          return this;
        },
      }),
    },
    DomUtil: {},
  };

  return { state, mockL };
});

vi.mock('leaflet', () => ({ default: leaflet.mockL }));

const mockFetch = globalThis.fetch as unknown as ReturnType<typeof vi.fn>;
let control: ReturnType<typeof createOsrmMockControl>;

function renderPage() {
  return render(
    <ShellProvider>
      <SimulationProvider>
        <EmergencyCorridorPage />
      </SimulationProvider>
    </ShellProvider>
  );
}

// --- Leaflet inspection helpers -------------------------------------------
function activeMarkers(predicate: (marker: Record<string, any>) => boolean) {
  return leaflet.state.markers.filter((m) => !m._removed && predicate(m));
}
function staticMarkers() {
  return activeMarkers((m) => m.options?.zIndexOffset === 500);
}
function signalMarkers() {
  return activeMarkers((m) => m.options?.zIndexOffset === 700);
}
function vehicleMarkers() {
  return activeMarkers((m) => m.options?.zIndexOffset === 1000);
}
function activePolylines() {
  return leaflet.state.polylines.filter((p) => !p._removed);
}
function signalStateTokens() {
  return signalMarkers().map((m) => {
    const match = /S\d+ · ([A-Z]+)/.exec(String(m.icon?.html ?? ''));
    return match ? match[1] : null;
  });
}
function fireMapClick(lat: number, lng: number) {
  leaflet.state.maps[0].fire('click', { latlng: { lat, lng } });
}

async function waitForRouteReady() {
  await waitFor(() => {
    const strip = screen.getByTestId('emergency-status');
    expect(strip.getAttribute('data-tone')).toBe('success');
    expect(strip.textContent).toContain('Route ready via OSRM');
  });
}

// ---------------------------------------------------------------------------
beforeEach(() => {
  leaflet.state.maps.length = 0;
  leaflet.state.markers.length = 0;
  leaflet.state.polylines.length = 0;
  mockFetch.mockReset();
  control = createOsrmMockControl();
  installOsrmMock(mockFetch, control);
  window.history.replaceState(null, '', '/');
});

afterEach(() => {
  cleanup();
});

describe('EmergencyCorridorPage', () => {
  it('keeps controls visible while the first OSRM plan loads and then shows routes, signals and candidates', async () => {
    let release!: () => void;
    control.pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    renderPage();

    // Sidebar is mounted immediately. Start is enabled while the initial plan
    // loads (the action awaits the in-flight request); Pause/Stop stay disabled.
    const sidebar = within(screen.getByTestId('emergency-control-column'));
    expect(sidebar.getByLabelText('Starting location')).toBeTruthy();
    expect(sidebar.getByLabelText('Destination location')).toBeTruthy();
    expect(sidebar.getByRole('button', { name: 'Ambulance' }).getAttribute('aria-pressed')).toBe(
      'true'
    );
    expect(sidebar.getByRole('button', { name: 'Fire Brigade' })).toBeTruthy();
    expect(sidebar.getByRole('button', { name: 'Police' })).toBeTruthy();

    await waitFor(() => {
      const strip = screen.getByTestId('emergency-status');
      expect(strip.textContent).toContain('Calculating route with OSRM');
    });
    const startButton = sidebar.getByRole('button', {
      name: /start emergency/i,
    }) as HTMLButtonElement;
    expect(startButton.disabled).toBe(false);
    expect(
      sidebar.getByText('Planning with OSRM — Start Emergency will wait for the route.')
    ).toBeTruthy();
    expect(
      (sidebar.getByRole('button', { name: 'Pause' }) as HTMLButtonElement).disabled
    ).toBe(true);
    expect(
      (sidebar.getByRole('button', { name: /stop simulation/i }) as HTMLButtonElement).disabled
    ).toBe(true);
    expect(vehicleMarkers()).toHaveLength(0);

    // Let OSRM answer.
    await act(async () => {
      release();
    });
    await waitForRouteReady();

    expect(startButton.disabled).toBe(false);
    const strip = screen.getByTestId('emergency-status');
    expect(strip.textContent).toContain('4.0 km');
    expect(strip.textContent).toContain('min corridor ETA (simulated)');

    // One direct request (alternatives=2) + two waypoint detours.
    expect(control.requests).toHaveLength(3);
    const detourRequests = control.requests.filter(
      (url) => (url.split('/route/v1/driving/')[1]?.split('?')[0] ?? '').split(';').length === 3
    );
    expect(detourRequests).toHaveLength(2);

    // Map: selected polyline follows OSRM geometry; 3 dashed alternatives; glow line.
    const lines = activePolylines();
    expect(lines).toHaveLength(5);
    const selectedLine = lines.find((l) => l.options.weight === 5)!;
    expect(selectedLine).toBeTruthy();
    expect(selectedLine.options.dashArray).toBeUndefined();
    expect(selectedLine.options.color).toBe('#16a34a');
    expect(selectedLine.latlngs).toEqual(OSRM_FIXTURES.direct.coordinates);
    expect(lines.find((l) => l.options.weight === 12)!.latlngs).toEqual(
      OSRM_FIXTURES.direct.coordinates
    );
    const alternatives = lines.filter((l) => l.options.dashArray === '8 8');
    expect(alternatives).toHaveLength(3);
    expect(alternatives.map((l) => l.latlngs)).toEqual(
      expect.arrayContaining([
        OSRM_FIXTURES.directAlt.coordinates,
        OSRM_FIXTURES.north.coordinates,
        OSRM_FIXTURES.south.coordinates,
      ])
    );

    // Static start/destination markers exist and are labelled.
    const statics = staticMarkers();
    expect(statics).toHaveLength(2);
    expect(statics.some((m) => String(m.icon.html).includes('Start · '))).toBe(true);
    expect(statics.some((m) => String(m.icon.html).includes('Destination · '))).toBe(true);

    // 3 simulated signals (4.0 km) in the normal red/yellow/green cycle.
    expect(signalMarkers()).toHaveLength(3);
    expect(signalStateTokens()).toEqual(['RED', 'YELLOW', 'GREEN']);
    for (const signal of signalMarkers()) {
      expect(signal.popup).toContain('(simulated)');
      expect(signal.popup).toContain('normal cycle');
      expect(signal.popup).toContain('km along route');
    }
    expect(vehicleMarkers()).toHaveLength(0);

    // Route Optimization panel: 4 ranked candidates, best one recommended + selected.
    const candidateGroup = screen.getByRole('group', { name: 'Route candidates' });
    const candidates = within(candidateGroup).getAllByRole('button');
    expect(candidates).toHaveLength(4);
    expect(candidates[0].getAttribute('aria-pressed')).toBe('true');
    expect(candidates[0].textContent).toContain('Direct route');
    expect(candidates[0].textContent).toContain('Recommended');
    expect(candidates[0].textContent).toContain('Selected');
    expect(candidates[0].textContent).toContain('4.0 km');
    expect(screen.getByText('Road geometry: OSRM')).toBeTruthy();
    expect(screen.getByText('Time saved (simulated)')).toBeTruthy();
  });

  it('lets the user pick the destination by default and the start location on demand via map clicks', async () => {
    renderPage();
    await waitForRouteReady();

    const map = leaflet.state.maps[0];
    // The on-map overlay defaults to Destination picking.
    const overlayDest = screen.getByRole('button', { name: 'Destination' });
    const overlayStart = screen.getByRole('button', { name: 'Start location' });
    expect(overlayDest.getAttribute('aria-pressed')).toBe('true');
    expect(overlayStart.getAttribute('aria-pressed')).toBe('false');

    // Click 1 (default): sets the destination.
    const beforeDest = control.requests.length;
    await act(async () => {
      map.fire('click', { latlng: { lat: 17.4123, lng: 78.4321 } });
    });
    await waitFor(() => expect(control.requests.length).toBe(beforeDest + 3));
    await waitForRouteReady();

    const destSelect = screen.getByLabelText('Destination location') as HTMLSelectElement;
    expect(destSelect.selectedOptions[0].textContent).toBe(
      'Dropped destination (17.4123, 78.4321) (map pick)'
    );
    const startSelect = screen.getByLabelText('Starting location') as HTMLSelectElement;
    expect(startSelect.selectedOptions[0].textContent).not.toContain('map pick');
    const destMarker = staticMarkers().find((m) =>
      String(m.icon.html).includes('Destination · ')
    )!;
    expect(destMarker.icon.html).toContain('Destination · Dropped destination (17.4123, 78.4321)');
    expect(destMarker.latlng).toEqual([17.4123, 78.4321]);

    // Choose "Start location" on the map overlay, then click to set the start.
    fireEvent.click(overlayStart);
    expect(overlayStart.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText(/drop the vehicle start location/i)).toBeTruthy();

    const beforeStart = control.requests.length;
    await act(async () => {
      map.fire('click', { latlng: { lat: 17.4611, lng: 78.3912 } });
    });
    await waitFor(() => expect(control.requests.length).toBe(beforeStart + 3));
    await waitForRouteReady();

    // Picking is single-shot: destination becomes the default click target again.
    const startSelectAfter = screen.getByLabelText('Starting location') as HTMLSelectElement;
    expect(startSelectAfter.selectedOptions[0].textContent).toBe(
      'Dropped start (17.4611, 78.3912) (map pick)'
    );
    expect(screen.getByRole('button', { name: 'Destination' }).getAttribute('aria-pressed')).toBe(
      'true'
    );
    expect(
      screen.getByRole('button', { name: 'Start location' }).getAttribute('aria-pressed')
    ).toBe('false');
    const startMarker = staticMarkers().find((m) => String(m.icon.html).includes('Start · '))!;
    expect(startMarker.icon.html).toContain('Start · Dropped start (17.4611, 78.3912)');
    expect(startMarker.latlng).toEqual([17.4611, 78.3912]);
    // Destination stays where it was picked.
    expect(
      (screen.getByLabelText('Destination location') as HTMLSelectElement).selectedOptions[0]
        .textContent
    ).toBe('Dropped destination (17.4123, 78.4321) (map pick)');

    // Sidebar pick buttons mirror the map overlay state.
    const sidebar = within(screen.getByTestId('emergency-control-column'));
    expect(
      sidebar.getByRole('button', { name: /pick destination on map/i }).getAttribute('aria-pressed')
    ).toBe('true');
    const requestsBeforeToggle = control.requests.length;
    fireEvent.click(sidebar.getByRole('button', { name: /set start on map/i }));
    expect(
      sidebar.getByRole('button', { name: /set start on map/i }).getAttribute('aria-pressed')
    ).toBe('true');
    expect(control.requests.length).toBe(requestsBeforeToggle);
  });

  it.each<[string, string, string]>([
    ['Ambulance', 'AMBULANCE-01', '#dc2626'],
    ['Fire Brigade', 'FIRE-01', '#ea580c'],
    ['Police', 'POLICE-01', '#2563eb'],
  ])(
    'runs the complete %s flow through start, pause, resume, stop and reset',
    async (vehicleLabel, unitName, vehicleColor) => {
      renderPage();
      await waitForRouteReady();

      const sidebar = within(screen.getByTestId('emergency-control-column'));
      const strip = () => screen.getByTestId('emergency-status');
      const startButton = () =>
        sidebar.getByRole('button', { name: /start emergency/i }) as HTMLButtonElement;

      // Select the vehicle type.
      const vehicleButton = sidebar.getByRole('button', { name: vehicleLabel });
      fireEvent.click(vehicleButton);
      expect(vehicleButton.getAttribute('aria-pressed')).toBe('true');
      expect(sidebar.getByText(unitName)).toBeTruthy();

      // Start Emergency becomes en route with the corridor active.
      fireEvent.click(startButton());
      await waitFor(() => {
        expect(strip().getAttribute('data-tone')).toBe('success');
        expect(strip().textContent).toContain(
          `${unitName} en route — simulated green corridor active.`
        );
      });
      expect(startButton().disabled).toBe(true);

      // Every simulated signal on the route is preempted green.
      expect(signalMarkers()).toHaveLength(3);
      expect(signalStateTokens()).toEqual(['GREEN', 'GREEN', 'GREEN']);
      for (const sig of signalMarkers()) {
        expect(sig.popup).toContain('GREEN — preempted by green corridor');
      }

      // Vehicle marker follows the route with the unit chip and moving pulse.
      let vehicles = vehicleMarkers();
      expect(vehicles).toHaveLength(1);
      expect(vehicles[0].icon.html).toContain('osm-emergency-vehicle-chassis');
      expect(vehicles[0].icon.html).toContain(unitName);
      expect(vehicles[0].icon.html).toContain(vehicleColor);
      expect(vehicles[0].icon.html).toContain('vehicle-pulse');
      expect(screen.getByTestId('vehicle-position').textContent).toMatch(/^\d+\.\d{5}, \d+\.\d{5}$/);
      expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toMatch(/^\d+$/);

      // Controls and candidate selection are locked while running.
      for (const label of ['Ambulance', 'Fire Brigade', 'Police']) {
        expect(
          (sidebar.getByRole('button', { name: label }) as HTMLButtonElement).disabled
        ).toBe(true);
      }
      expect((sidebar.getByLabelText('Starting location') as HTMLSelectElement).disabled).toBe(
        true
      );
      expect((sidebar.getByLabelText('Destination location') as HTMLSelectElement).disabled).toBe(
        true
      );
      expect(
        (sidebar.getByRole('button', { name: /heavy traffic/i }) as HTMLButtonElement).disabled
      ).toBe(true);
      expect(
        (sidebar.getByRole('button', { name: /set start on map/i }) as HTMLButtonElement).disabled
      ).toBe(true);
      expect(
        (screen.getByRole('button', { name: 'Destination' }) as HTMLButtonElement).disabled
      ).toBe(true);
      const candidates = within(screen.getByRole('group', { name: 'Route candidates' })).getAllByRole(
        'button'
      );
      expect(candidates.every((b) => (b as HTMLButtonElement).disabled)).toBe(true);

      // Pause holds the corridor/green signals and stops the moving pulse.
      fireEvent.click(sidebar.getByRole('button', { name: 'Pause' }));
      await waitFor(() => {
        expect(strip().getAttribute('data-tone')).toBe('warning');
        expect(strip().textContent).toContain(`${unitName} paused at`);
      });
      expect(strip().textContent).toContain('corridor and simulated green signals are held');
      expect(signalStateTokens()).toEqual(['GREEN', 'GREEN', 'GREEN']);
      vehicles = vehicleMarkers();
      expect(vehicles).toHaveLength(1);
      expect(vehicles[0].icon.html).not.toContain('vehicle-pulse');
      expect(vehicles[0].icon.html).toContain(unitName);

      // Resume continues the run.
      fireEvent.click(sidebar.getByRole('button', { name: 'Resume' }));
      await waitFor(() => {
        expect(strip().textContent).toContain(
          `${unitName} en route — simulated green corridor active.`
        );
      });
      expect(vehicleMarkers()[0].icon.html).toContain('vehicle-pulse');

      // Stop restores simulated signals to their normal cycle and unlocks controls.
      fireEvent.click(sidebar.getByRole('button', { name: /stop simulation/i }));
      await waitFor(() => {
        expect(strip().getAttribute('data-tone')).toBe('warning');
        expect(strip().textContent).toContain(`${unitName} stopped at`);
      });
      expect(strip().textContent).toContain('simulated signals restored');
      expect(signalStateTokens()).toEqual(['RED', 'YELLOW', 'GREEN']);
      for (const sig of signalMarkers()) {
        expect(sig.popup).toContain('normal cycle');
        expect(sig.popup).not.toContain('preempted');
      }
      expect(vehicleMarkers()[0].icon.html).not.toContain('vehicle-pulse');
      expect(startButton().disabled).toBe(false);
      expect(
        (sidebar.getByRole('button', { name: vehicleLabel }) as HTMLButtonElement).disabled
      ).toBe(false);

      // Start Emergency resumes from the stopped point.
      fireEvent.click(startButton());
      await waitFor(() => {
        expect(strip().textContent).toContain(
          `${unitName} en route — simulated green corridor active.`
        );
      });
      expect(signalStateTokens()).toEqual(['GREEN', 'GREEN', 'GREEN']);

      // Reset clears the run, removes the vehicle marker and re-plans with OSRM.
      const requestsBeforeReset = control.requests.length;
      fireEvent.click(sidebar.getByRole('button', { name: /^reset$/i }));
      await waitFor(() => expect(control.requests.length).toBe(requestsBeforeReset + 3));
      await waitForRouteReady();
      expect(strip().textContent).toContain('Route ready via OSRM');
      expect(signalStateTokens()).toEqual(['RED', 'YELLOW', 'GREEN']);
      expect(vehicleMarkers()).toHaveLength(0);
      expect(sidebar.getByRole('button', { name: vehicleLabel }).getAttribute('aria-pressed')).toBe(
        'true'
      );
      expect(sidebar.getByText(unitName)).toBeTruthy();
      expect(startButton().disabled).toBe(false);
    }
  );

  it('reports OSRM failures, clears the route/signals and blocks Start until Retry succeeds', async () => {
    renderPage();
    await waitForRouteReady();
    const sidebar = within(screen.getByTestId('emergency-control-column'));
    const startButton = () =>
      sidebar.getByRole('button', { name: /start emergency/i }) as HTMLButtonElement;

    control.fail = true;
    const requestsBeforeFailure = control.requests.length;
    await act(async () => {
      fireMapClick(17.42, 78.41);
    });

    await waitFor(() => {
      const strip = screen.getByTestId('emergency-status');
      expect(strip.getAttribute('data-tone')).toBe('danger');
    });
    const strip = screen.getByTestId('emergency-status');
    expect(strip.getAttribute('role')).toBe('alert');
    expect(strip.textContent).toContain(
      'Routing failed — Unable to reach the routing service'
    );
    // Only the direct request was attempted; no detours, no geometric fallback.
    expect(control.requests.length).toBe(requestsBeforeFailure + 1);

    expect(startButton().disabled).toBe(true);
    expect(sidebar.getByRole('alert').textContent).toContain('Routing failed');
    expect(activePolylines()).toHaveLength(0);
    expect(signalMarkers()).toHaveLength(0);
    expect(vehicleMarkers()).toHaveLength(0);
    // Start/destination markers remain so the user can still adjust the points.
    expect(staticMarkers()).toHaveLength(2);
    expect(screen.getByText('Unable to calculate a route')).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Route candidates' })).toBeNull();
    // The map legend no longer lists the vehicle as an active route unit.
    expect(screen.queryByText('AMBULANCE-01 (simulated)')).toBeNull();

    // Retry from the sidebar once OSRM is reachable again.
    control.fail = false;
    const retry = sidebar.getByRole('button', { name: /retry routing/i });
    fireEvent.click(retry);
    await waitFor(() => {
      expect(screen.getByTestId('emergency-status').getAttribute('data-tone')).toBe('success');
      expect(startButton().disabled).toBe(false);
    });
    expect(screen.getByTestId('emergency-status').textContent).toContain('Route ready via OSRM');
    expect(activePolylines()).toHaveLength(5);
    expect(signalMarkers()).toHaveLength(3);
    expect(vehicleMarkers()).toHaveLength(0);
    expect(screen.getByRole('group', { name: 'Route candidates' })).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();

    // The mapped destination is the one that was retried.
    expect(
      (screen.getByLabelText('Destination location') as HTMLSelectElement).selectedOptions[0]
        .textContent
    ).toBe('Dropped destination (17.4200, 78.4100) (map pick)');

    // A run can now be started and reset cleanly.
    fireEvent.click(startButton());
    await waitFor(() =>
      expect(screen.getByTestId('emergency-status').textContent).toContain(
        'AMBULANCE-01 en route — simulated green corridor active.'
      )
    );
    fireEvent.click(sidebar.getByRole('button', { name: /^reset$/i }));
    await waitForRouteReady();
  });

  it('re-ranks on heavy traffic without refetching, swaps the map route on selection and renders the analysis tabs', async () => {
    renderPage();
    await waitForRouteReady();
    const sidebar = within(screen.getByTestId('emergency-control-column'));
    const requestsBefore = control.requests.length;

    // Heavy traffic re-scores candidates locally (no new OSRM request).
    const heavyButton = sidebar.getByRole('button', { name: /heavy traffic congestion/i });
    expect(heavyButton.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(heavyButton);
    expect(heavyButton.getAttribute('aria-pressed')).toBe('true');
    expect(control.requests.length).toBe(requestsBefore);
    expect(screen.getByTestId('emergency-status').textContent).toContain(
      'heavy traffic (simulated)'
    );
    expect(screen.getAllByText('Heavy Traffic (Sim)').length).toBeGreaterThan(0);

    // Select a different candidate: map polyline and signals follow the new geometry.
    const candidateGroup = screen.getByRole('group', { name: 'Route candidates' });
    const candidateButtons = within(candidateGroup).getAllByRole('button');
    expect(candidateButtons).toHaveLength(4);
    const altButton = candidateButtons.find((b) =>
      b.textContent?.includes('Direct alternative 1')
    )!;
    expect(altButton).toBeTruthy();
    fireEvent.click(altButton);
    expect(altButton.getAttribute('aria-pressed')).toBe('true');
    expect(control.requests.length).toBe(requestsBefore);
    expect(screen.getByTestId('emergency-status').textContent).toContain('5.0 km');

    const selectedLine = activePolylines().find((l) => l.options.weight === 5)!;
    expect(selectedLine).toBeTruthy();
    expect(selectedLine.latlngs).toEqual(OSRM_FIXTURES.directAlt.coordinates);
    expect(CANDIDATE_COLORS).toContain(selectedLine.options.color);
    expect(selectedLine.options.color).not.toBe('#16a34a');
    // 5.0 km -> 4 simulated signals, back in the normal cycle after selection.
    expect(signalMarkers()).toHaveLength(4);
    expect(signalStateTokens()).toEqual(['RED', 'YELLOW', 'GREEN', 'RED']);
    // 3 alternatives now shown as dashed lines (the original selected route is one of them).
    expect(activePolylines().filter((l) => l.options.dashArray === '8 8')).toHaveLength(3);
    expect(
      activePolylines()
        .filter((l) => l.options.dashArray === '8 8')
        .some((l) => JSON.stringify(l.latlngs) === JSON.stringify(OSRM_FIXTURES.direct.coordinates))
    ).toBe(true);

    // Signal Analysis tab renders the signal rows with red/yellow/green states.
    fireEvent.click(screen.getByRole('tab', { name: 'Signal Analysis' }));
    await waitFor(() => {
      expect(screen.getByText('Signalized Intersections (4)')).toBeTruthy();
    });
    expect(screen.getByText('Signal 1')).toBeTruthy();
    expect(screen.getByText('Signal 4')).toBeTruthy();
    expect(screen.getAllByText('STOP').length).toBeGreaterThan(0);
    expect(screen.getAllByText('CAUTION').length).toBeGreaterThan(0);
    expect(screen.getAllByText('CLEAR').length).toBeGreaterThan(0);
    // Backend endpoints are unavailable in this test (503) and handled gracefully.
    expect(screen.getByText('Traffic Signal Optimization')).toBeTruthy();

    // AI Driver Copilot tab renders without errors.
    fireEvent.click(screen.getByRole('tab', { name: 'AI Driver Copilot' }));
    await waitFor(() => {
      expect(screen.getByText('AI Driver Instruction & Tactical Copilot')).toBeTruthy();
    });

    // Returning to Route Optimization keeps live route state.
    fireEvent.click(screen.getByRole('tab', { name: 'Route Optimization' }));
    await waitFor(() => {
      expect(screen.getByRole('group', { name: 'Route candidates' })).toBeTruthy();
    });
    expect(control.nonOsrmRequests.length).toBeGreaterThanOrEqual(3);
  });
});
