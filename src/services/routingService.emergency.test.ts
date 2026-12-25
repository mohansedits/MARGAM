import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  RoutingError,
  parseOsrmRoute,
  planEmergencyRoute,
  requestOsrmRoutes,
} from './routingService';

const mockFetch = globalThis.fetch as unknown as ReturnType<typeof vi.fn>;

const ORIGIN = { lat: 17.45, lng: 78.38 };
const DEST = { lat: 17.43, lng: 78.42 };

const DIRECT_COORDS: [number, number][] = [
  [17.45, 78.38],
  [17.44, 78.4],
  [17.43, 78.42],
];
const DIRECT_ALT_COORDS: [number, number][] = [
  [17.45, 78.38],
  [17.435, 78.405],
  [17.43, 78.42],
];
const NORTH_COORDS: [number, number][] = [
  [17.45, 78.38],
  [17.47, 78.4],
  [17.43, 78.42],
];
const SOUTH_COORDS: [number, number][] = [
  [17.45, 78.38],
  [17.41, 78.4],
  [17.43, 78.42],
];

interface MockRouteInput {
  coordinates: [number, number][];
  distanceM: number;
  durationS: number;
  steps?: number;
}

/** Build an OSRM-shaped JSON response from [lat, lng] route fixtures. */
function osrmOk(routes: MockRouteInput[], status = 200): Response {
  const body = {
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
          steps: Array.from({ length: route.steps ?? 1 }, (_, index) => ({
            name: `Road ${index + 1}`,
            distance: 250,
            duration: 30,
            maneuver: { type: 'turn', modifier: index % 2 === 0 ? 'left' : 'right' },
          })),
        },
      ],
    })),
  };
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function routeRequestPath(url: string): string {
  return url.split('/route/v1/driving/')[1]?.split('?')[0] ?? '';
}

/** For detour requests (3 waypoints), return the middle waypoint latitude. */
function detourWaypointLat(url: string): number {
  const waypoints = routeRequestPath(url).split(';');
  const [, lat] = waypoints[1].split(',').map(Number);
  return lat;
}

function isDirectRequest(url: string): boolean {
  return routeRequestPath(url).split(';').length === 2;
}

function hangingFetch() {
  return (_url: unknown, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      const abort = () => {
        const err = new Error('The operation was aborted.');
        err.name = 'AbortError';
        reject(err);
      };
      const signal = init?.signal;
      if (signal?.aborted) abort();
      else signal?.addEventListener('abort', abort);
    });
}

beforeEach(() => {
  mockFetch.mockReset();
});

describe('parseOsrmRoute', () => {
  it('converts GeoJSON [lng, lat] coordinates and parses distance, duration and steps', () => {
    const parsed = parseOsrmRoute({
      distance: 4000,
      duration: 480,
      geometry: {
        coordinates: [
          [78.38, 17.45],
          [78.42, 17.43],
        ],
      },
      legs: [
        {
          steps: [
            { name: 'Main Rd', distance: 100, duration: 12, maneuver: { type: 'depart' } },
            {
              name: 'Tank Bund',
              distance: 300,
              duration: 40,
              maneuver: { type: 'turn', modifier: 'left' },
            },
          ],
        },
      ],
    });
    expect(parsed).not.toBeNull();
    expect(parsed?.coordinates).toEqual([
      [17.45, 78.38],
      [17.43, 78.42],
    ]);
    expect(parsed?.distanceKm).toBe(4);
    expect(parsed?.durationMin).toBe(8);
    expect(parsed?.steps).toEqual([
      { instruction: 'depart', distanceMeters: 100, durationSeconds: 12, name: 'Main Rd' },
      { instruction: 'turn left', distanceMeters: 300, durationSeconds: 40, name: 'Tank Bund' },
    ]);
  });

  it('rejects malformed routes', () => {
    expect(parseOsrmRoute(null)).toBeNull();
    expect(parseOsrmRoute({})).toBeNull();
    expect(
      parseOsrmRoute({
        distance: 1000,
        duration: 60,
        geometry: { coordinates: [[78.38, 17.45]] },
      })
    ).toBeNull();
    expect(
      parseOsrmRoute({
        distance: 1000,
        duration: 60,
        geometry: {
          coordinates: [
            [78.38, 17.45],
            [78.42, 91],
          ],
        },
      })
    ).toBeNull();
    expect(
      parseOsrmRoute({
        distance: 1000,
        duration: 60,
        geometry: {
          coordinates: [
            [78.38, 17.45],
            [78.42, Number.NaN],
          ],
        },
      })
    ).toBeNull();
    expect(
      parseOsrmRoute({
        distance: 0,
        duration: 60,
        geometry: {
          coordinates: [
            [78.38, 17.45],
            [78.42, 17.43],
          ],
        },
      })
    ).toBeNull();
    expect(
      parseOsrmRoute({
        distance: 1000,
        duration: -5,
        geometry: {
          coordinates: [
            [78.38, 17.45],
            [78.42, 17.43],
          ],
        },
      })
    ).toBeNull();
  });
});

describe('requestOsrmRoutes', () => {
  it('builds the public OSRM driving URL with lng,lat order and optional alternatives', async () => {
    mockFetch.mockImplementation(async () =>
      osrmOk([{ coordinates: DIRECT_COORDS, distanceM: 4000, durationS: 480 }])
    );

    const routes = await requestOsrmRoutes(
      [
        [ORIGIN.lat, ORIGIN.lng],
        [DEST.lat, DEST.lng],
      ],
      { alternatives: 2 }
    );

    expect(routes).toHaveLength(1);
    const url = String(mockFetch.mock.calls[0][0]);
    expect(url).toBe(
      'https://router.project-osrm.org/route/v1/driving/78.380000,17.450000;78.420000,17.430000?overview=full&geometries=geojson&steps=true&alternatives=2'
    );
    expect(mockFetch.mock.calls[0][1]).toMatchObject({
      headers: { Accept: 'application/json' },
    });
    expect(mockFetch.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);

    mockFetch.mockClear();
    await requestOsrmRoutes([
      [ORIGIN.lat, ORIGIN.lng],
      [DEST.lat, DEST.lng],
    ]);
    expect(String(mockFetch.mock.calls[0][0])).not.toContain('alternatives');
  });

  it('rejects invalid waypoint lists without calling fetch', async () => {
    const badInputs: Array<[number, number][]> = [
      [],
      [[17.45, 78.38]],
      [
        [Number.NaN, 78.38],
        [17.43, 78.42],
      ],
      [
        [91, 78.38],
        [17.43, 78.42],
      ],
      [
        [17.45, 78.38],
        [17.43, 181],
      ],
    ];
    for (const points of badInputs) {
      await expect(requestOsrmRoutes(points)).rejects.toMatchObject({
        name: 'RoutingError',
        code: 'invalid_request',
      });
    }
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('rejects immediately when the external signal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      requestOsrmRoutes(
        [
          [ORIGIN.lat, ORIGIN.lng],
          [DEST.lat, DEST.lng],
        ],
        { signal: controller.signal }
      )
    ).rejects.toMatchObject({ name: 'RoutingError', code: 'aborted' });
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('returns all parsed routes from a successful response', async () => {
    mockFetch.mockResolvedValue(
      osrmOk([
        { coordinates: DIRECT_COORDS, distanceM: 4000, durationS: 480, steps: 2 },
        { coordinates: DIRECT_ALT_COORDS, distanceM: 5000, durationS: 540, steps: 3 },
      ])
    );

    const routes = await requestOsrmRoutes(
      [
        [ORIGIN.lat, ORIGIN.lng],
        [DEST.lat, DEST.lng],
      ],
      { alternatives: 2 }
    );
    expect(routes).toHaveLength(2);
    expect(routes[0].distanceKm).toBe(4);
    expect(routes[0].durationMin).toBe(8);
    expect(routes[0].coordinates[0]).toEqual([17.45, 78.38]);
    expect(routes[0].steps).toHaveLength(2);
    expect(routes[1].coordinates[1]).toEqual([17.435, 78.405]);
    expect(routes[1].steps).toHaveLength(3);
  });

  it('throws typed errors for HTTP, JSON, OSRM and empty-route failures', async () => {
    const points: [number, number][] = [
      [ORIGIN.lat, ORIGIN.lng],
      [DEST.lat, DEST.lng],
    ];

    mockFetch.mockResolvedValueOnce(new Response('unavailable', { status: 503 }));
    await expect(requestOsrmRoutes(points)).rejects.toMatchObject({
      code: 'invalid_response',
      message: 'Routing service returned HTTP 503.',
    });

    mockFetch.mockResolvedValueOnce(new Response('<html>bad gateway</html>', { status: 200 }));
    await expect(requestOsrmRoutes(points)).rejects.toMatchObject({
      code: 'invalid_response',
    });

    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ code: 'NoRoute', message: 'Impossible route' }), {
        status: 200,
      })
    );
    await expect(requestOsrmRoutes(points)).rejects.toMatchObject({
      code: 'no_route',
      message: expect.stringContaining('(NoRoute)'),
    });

    mockFetch.mockResolvedValueOnce(new Response(JSON.stringify({ code: 'Ok', routes: [] })));
    await expect(requestOsrmRoutes(points)).rejects.toMatchObject({ code: 'no_route' });

    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ code: 'Ok', routes: [{ geometry: {} }] }))
    );
    await expect(requestOsrmRoutes(points)).rejects.toMatchObject({
      code: 'no_route',
      message: expect.stringContaining('usable road route'),
    });

    expect(mockFetch).toHaveBeenCalledTimes(5);
  });

  it('maps a fetch rejection to a network RoutingError', async () => {
    mockFetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(
      requestOsrmRoutes([
        [ORIGIN.lat, ORIGIN.lng],
        [DEST.lat, DEST.lng],
      ])
    ).rejects.toMatchObject({
      name: 'RoutingError',
      code: 'network',
      message: expect.stringContaining('Unable to reach the routing service'),
    });
  });

  it('aborts with a timeout RoutingError when OSRM does not respond in time', async () => {
    mockFetch.mockImplementation(hangingFetch());
    await expect(
      requestOsrmRoutes(
        [
          [ORIGIN.lat, ORIGIN.lng],
          [DEST.lat, DEST.lng],
        ],
        { timeoutMs: 25 }
      )
    ).rejects.toMatchObject({
      name: 'RoutingError',
      code: 'timeout',
      message: expect.stringContaining('timed out'),
    });
  });

  it('reports an external abort during an in-flight request as aborted', async () => {
    mockFetch.mockImplementation(hangingFetch());
    const controller = new AbortController();
    const pending = requestOsrmRoutes(
      [
        [ORIGIN.lat, ORIGIN.lng],
        [DEST.lat, DEST.lng],
      ],
      { signal: controller.signal, timeoutMs: 5000 }
    );
    await Promise.resolve();
    controller.abort();
    await expect(pending).rejects.toMatchObject({
      name: 'RoutingError',
      code: 'aborted',
    });
  });
});

describe('planEmergencyRoute (OSRM only)', () => {
  it('combines direct OSRM alternatives with accepted waypoint detours', async () => {
    const requestedUrls: string[] = [];
    mockFetch.mockImplementation(async (input: unknown) => {
      const url = String(input);
      requestedUrls.push(url);
      if (isDirectRequest(url)) {
        return osrmOk([
          { coordinates: DIRECT_COORDS, distanceM: 4000, durationS: 480, steps: 4 },
          { coordinates: DIRECT_ALT_COORDS, distanceM: 5000, durationS: 540, steps: 5 },
        ]);
      }
      // Waypoint latitude identifies which side of the direct path the loop is on.
      if (detourWaypointLat(url) > 17.44) {
        return osrmOk([{ coordinates: NORTH_COORDS, distanceM: 4800, durationS: 600 }]);
      }
      return osrmOk([{ coordinates: SOUTH_COORDS, distanceM: 5400, durationS: 660 }]);
    });

    const plan = await planEmergencyRoute(ORIGIN, DEST);

    expect(plan.directKm).toBe(4);
    expect(plan.rejectedDetours).toBe(0);
    expect(plan.candidates).toHaveLength(4);

    const byId = Object.fromEntries(plan.candidates.map((c) => [c.id, c]));
    expect(Object.keys(byId).sort()).toEqual([
      'detour-north',
      'detour-south',
      'direct-0',
      'direct-1',
    ]);
    expect(byId['direct-0']).toMatchObject({
      label: 'Direct route',
      kind: 'direct',
      distanceKm: 4,
      durationMin: 8,
    });
    expect(byId['direct-0'].steps).toHaveLength(4);
    expect(byId['direct-1']).toMatchObject({
      label: 'Direct alternative 1',
      kind: 'direct',
      distanceKm: 5,
    });
    expect(byId['detour-north']).toMatchObject({
      label: 'Northern loop',
      kind: 'detour',
      distanceKm: 4.8,
      durationMin: 10,
    });
    expect(byId['detour-south']).toMatchObject({
      label: 'Southern loop',
      kind: 'detour',
      distanceKm: 5.4,
    });

    // One direct request (alternatives=2) plus two single-route detour requests.
    expect(requestedUrls).toHaveLength(3);
    const directUrl = requestedUrls.find(isDirectRequest)!;
    expect(directUrl).toContain('alternatives=2');
    expect(directUrl).toContain('78.380000,17.450000;78.420000,17.430000');

    const detourUrls = requestedUrls.filter((url) => !isDirectRequest(url));
    expect(detourUrls).toHaveLength(2);
    for (const url of detourUrls) {
      expect(url).not.toContain('alternatives');
      const waypoints = routeRequestPath(url).split(';');
      expect(waypoints).toHaveLength(3);
      expect(waypoints[0]).toBe('78.380000,17.450000');
      expect(waypoints[2]).toBe('78.420000,17.430000');
      expect(waypoints[1]).not.toBe(waypoints[0]);
      expect(waypoints[1]).not.toBe(waypoints[2]);
    }
  });

  it('discards detours shorter than 1.01x or longer than 2.4x the direct route', async () => {
    mockFetch.mockImplementation(async (input: unknown) => {
      const url = String(input);
      if (isDirectRequest(url)) {
        return osrmOk([{ coordinates: DIRECT_COORDS, distanceM: 4000, durationS: 480 }]);
      }
      if (detourWaypointLat(url) > 17.44) {
        // 9.7 km / 4.0 km = 2.425x -> too long
        return osrmOk([{ coordinates: NORTH_COORDS, distanceM: 9700, durationS: 1200 }]);
      }
      // 4.02 km / 4.0 km = 1.005x -> not meaningfully different from direct
      return osrmOk([{ coordinates: SOUTH_COORDS, distanceM: 4020, durationS: 490 }]);
    });

    const plan = await planEmergencyRoute(ORIGIN, DEST);
    expect(plan.candidates.map((c) => c.id)).toEqual(['direct-0']);
    expect(plan.rejectedDetours).toBe(2);
  });

  it('rejects detours whose geometry duplicates an existing candidate and dedupes direct alternatives', async () => {
    mockFetch.mockImplementation(async (input: unknown) => {
      const url = String(input);
      if (isDirectRequest(url)) {
        return osrmOk([
          { coordinates: DIRECT_COORDS, distanceM: 4000, durationS: 480 },
          // Same geometry as direct-0 -> duplicates the direct candidate.
          { coordinates: DIRECT_COORDS, distanceM: 4600, durationS: 520 },
        ]);
      }
      if (detourWaypointLat(url) > 17.44) {
        return osrmOk([{ coordinates: NORTH_COORDS, distanceM: 5000, durationS: 600 }]);
      }
      // Ratio is valid (4.8 / 4.0) but the geometry equals direct-0.
      return osrmOk([{ coordinates: DIRECT_COORDS, distanceM: 4800, durationS: 590 }]);
    });

    const plan = await planEmergencyRoute(ORIGIN, DEST);
    expect(plan.candidates.map((c) => c.id)).toEqual(['direct-0', 'detour-north']);
    expect(plan.rejectedDetours).toBe(1);
  });

  it('treats detour request failures as non-fatal', async () => {
    mockFetch.mockImplementation(async (input: unknown) => {
      const url = String(input);
      if (isDirectRequest(url)) {
        return osrmOk([{ coordinates: DIRECT_COORDS, distanceM: 4000, durationS: 480 }]);
      }
      if (detourWaypointLat(url) > 17.44) {
        return osrmOk([{ coordinates: NORTH_COORDS, distanceM: 4900, durationS: 590 }]);
      }
      throw new TypeError('Failed to fetch');
    });

    const plan = await planEmergencyRoute(ORIGIN, DEST);
    expect(plan.candidates.map((c) => c.id)).toEqual(['direct-0', 'detour-north']);
    expect(plan.rejectedDetours).toBe(1);
  });

  it('skips detours when origin and destination are effectively identical', async () => {
    mockFetch.mockResolvedValue(
      osrmOk([{ coordinates: DIRECT_COORDS, distanceM: 4000, durationS: 480 }])
    );
    const plan = await planEmergencyRoute({ lat: 17.44, lng: 78.4 }, { lat: 17.44, lng: 78.4 });
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(plan.candidates.map((c) => c.id)).toEqual(['direct-0']);
    expect(plan.rejectedDetours).toBe(0);
  });

  it('throws a RoutingError instead of returning a geometric fallback when the direct request fails', async () => {
    mockFetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const networkFailure = planEmergencyRoute(ORIGIN, DEST);
    await expect(networkFailure).rejects.toBeInstanceOf(RoutingError);
    await expect(networkFailure).rejects.toMatchObject({ code: 'network' });
    // Only the direct request was attempted; no detours, no fallback route.
    expect(mockFetch).toHaveBeenCalledTimes(1);

    mockFetch.mockReset();
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ code: 'NoRoute', message: 'No segment' }), { status: 200 })
    );
    await expect(planEmergencyRoute(ORIGIN, DEST)).rejects.toMatchObject({
      name: 'RoutingError',
      code: 'no_route',
    });
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('surfaces an external abort during detour planning', async () => {
    const controller = new AbortController();
    mockFetch.mockImplementation(async (input: unknown, init?: RequestInit) => {
      const url = String(input);
      if (isDirectRequest(url)) {
        return osrmOk([{ coordinates: DIRECT_COORDS, distanceM: 4000, durationS: 480 }]);
      }
      // Abort while the detour requests are in flight.
      controller.abort();
      return hangingFetch()(url, init);
    });

    await expect(
      planEmergencyRoute(ORIGIN, DEST, { signal: controller.signal })
    ).rejects.toMatchObject({ name: 'RoutingError', code: 'aborted' });
  });
});
