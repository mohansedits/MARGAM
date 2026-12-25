/**
 * Shared OSRM fetch mock used by Emergency Corridor tests.
 *
 * Returns deterministic road-route fixtures for every public OSRM request:
 *  - direct request (`alternatives=2`): a direct route + one alternative
 *  - waypoint detour requests (3 waypoints): Northern / Southern loops chosen
 *    by which side of the direct path the middle waypoint falls on.
 */

export interface OsrmMockControl {
  /** When true, OSRM requests reject like an offline network. */
  fail: boolean;
  /** When set, OSRM requests wait for this promise before responding. */
  pending: Promise<void> | null;
  /** OSRM request URLs in call order. */
  requests: string[];
  /** Non-OSRM (backend) request URLs in call order. */
  nonOsrmRequests: string[];
  /** Number of 3-waypoint detour requests served so far. */
  detourCalls: number;
}

export function createOsrmMockControl(): OsrmMockControl {
  return { fail: false, pending: null, requests: [], nonOsrmRequests: [], detourCalls: 0 };
}

type LatLng = [number, number];

interface RouteFixture {
  coordinates: LatLng[];
  distanceM: number;
  durationS: number;
  steps: number;
}

export const OSRM_FIXTURES = {
  direct: {
    coordinates: [
      [17.45, 78.38],
      [17.44, 78.4],
      [17.43, 78.42],
    ],
    distanceM: 4000,
    durationS: 480,
    steps: 4,
  },
  directAlt: {
    coordinates: [
      [17.45, 78.38],
      [17.435, 78.405],
      [17.43, 78.42],
    ],
    distanceM: 5000,
    durationS: 540,
    steps: 3,
  },
  north: {
    coordinates: [
      [17.45, 78.38],
      [17.47, 78.4],
      [17.43, 78.42],
    ],
    distanceM: 4800,
    durationS: 600,
    steps: 5,
  },
  south: {
    coordinates: [
      [17.45, 78.38],
      [17.41, 78.4],
      [17.43, 78.42],
    ],
    distanceM: 5400,
    durationS: 660,
    steps: 2,
  },
} satisfies Record<string, RouteFixture>;

function osrmBody(routes: RouteFixture[]) {
  return {
    code: 'Ok',
    routes: routes.map((route) => ({
      distance: route.distanceM,
      duration: route.durationS,
      geometry: {
        type: 'LineString',
        coordinates: route.coordinates.map(([lat, lng]) => [lng, lat]),
      },
      legs: [
        {
          steps: Array.from({ length: route.steps }, (_, index) => ({
            name: `Road ${index + 1}`,
            distance: 250,
            duration: 30,
            maneuver: { type: 'turn', modifier: index % 2 === 0 ? 'left' : 'right' },
          })),
        },
      ],
    })),
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/**
 * Build the mocked OSRM response for a request URL. Every plan fires its two
 * detour requests in a fixed order, so alternating fixtures by detour call
 * index guarantees the two loops are distinct for any origin/destination pair.
 */
export function buildOsrmResponse(url: string, detourIndex = 0): Response {
  if (url.includes('alternatives=2')) {
    return jsonResponse(osrmBody([OSRM_FIXTURES.direct, OSRM_FIXTURES.directAlt]));
  }
  const path = url.split('/route/v1/driving/')[1]?.split('?')[0] ?? '';
  const waypoints = path.split(';');
  if (waypoints.length === 3) {
    return jsonResponse(
      osrmBody([detourIndex % 2 === 0 ? OSRM_FIXTURES.north : OSRM_FIXTURES.south])
    );
  }
  return jsonResponse(osrmBody([OSRM_FIXTURES.direct]));
}

/**
 * Install the OSRM mock on a `vi.fn()` fetch mock. Non-OSRM URLs (backend API
 * calls from Signal Analysis, etc.) receive a fast 503 so they fail gracefully.
 */
export function installOsrmMock(
  mockFetch: { mockImplementation: (fn: (input: unknown, init?: RequestInit) => Promise<Response>) => unknown },
  control: OsrmMockControl
): void {
  mockFetch.mockImplementation(async (input: unknown) => {
    const url = String(input);
    if (!url.startsWith('https://router.project-osrm.org/')) {
      control.nonOsrmRequests.push(url);
      return jsonResponse({ detail: 'Backend not available in test' }, 503);
    }
    control.requests.push(url);
    if (control.pending) await control.pending;
    if (control.fail) throw new TypeError('Failed to fetch');
    const path = url.split('/route/v1/driving/')[1]?.split('?')[0] ?? '';
    const isDetour = path.split(';').length === 3;
    const detourIndex = isDetour ? control.detourCalls++ : 0;
    return buildOsrmResponse(url, detourIndex);
  });
}
