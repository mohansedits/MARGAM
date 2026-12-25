import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json());

const apiKey = process.env.GEMINI_API_KEY;
let aiClient: GoogleGenAI | null = null;
if (apiKey && apiKey !== 'MY_GEMINI_API_KEY') {
  try {
    aiClient = new GoogleGenAI({ apiKey });
  } catch (err) {
    console.warn('Failed to initialize GoogleGenAI with key:', err);
  }
}

// POST /api/driver-guidance - AI Emergency Ambulance Driver Copilot
app.post('/api/driver-guidance', async (req, res) => {
  try {
    const {
      origin = 'Origin Station',
      destination = 'Emergency Hospital',
      distanceKm = 5.2,
      remainingDistanceKm = 4.1,
      speedKmh = 65,
      etaMin = 6,
      corridorActive = true,
      heavyTraffic = false,
      blocked = false,
      priority = 'Critical (Code Red)',
      queryType = 'tactical_briefing',
      driverQuestion = '',
      currentPhase = 'running',
    } = req.body;

    if (aiClient) {
      try {
        const prompt = `You are MARGAM AI Copilot, a high-priority emergency vehicle navigation and tactical driving advisory system communicating directly with the driver and paramedic of AMBULANCE-01.
Current situation:
- Origin: ${origin}
- Destination: ${destination}
- Road distance remaining: ${remainingDistanceKm} km (out of ${distanceKm} km total)
- Current speed: ${speedKmh} km/h
- ETA to hospital: ${etaMin} minutes
- Transit Phase: ${currentPhase}
- Green signal corridor: ${corridorActive ? 'ENGAGED & PREEMPTING SIGNALS' : 'STANDBY'}
- Traffic congestion: ${heavyTraffic ? 'HIGH CONGESTION' : 'MODERATE / MANAGED'}
- Incident / Blockage on path: ${blocked ? 'ROAD INCIDENT DETECTED - DETOUR ENGAGED' : 'PATH CLEAR'}
- Patient Priority: ${priority}
- Request type: ${queryType}
${driverQuestion ? `- Driver's specific radio question: "${driverQuestion}"` : ''}

Provide a JSON object with:
1. "primaryDirective": One concise, urgent, tactical command for the driver (maximum 15 words, e.g. "Maintain center lane at 65 km/h; upcoming intersection S-2 is holding green.")
2. "speedAdvisory": Recommended transit speed advice (e.g. "Optimal speed 65 km/h â€” clear corridor ahead" or "Reduce to 40 km/h for detour curve")
3. "lanePositioning": Best lane choice (e.g. "Hold center-left lane to bypass bus lane merge")
4. "hazardAlert": Immediate road hazard, merge warning, or pedestrian zone
5. "patientStabilityNote": Clinical transit advice for driver (smooth linear braking, G-force avoidance)
6. "spokenCallout": A natural, spoken audio announcement for hands-free driver audio dispatch (under 25 words).
7. "turnInstructions": An array of 3 to 5 chronological step maneuvers for the driver along this route. Each item must have:
   - "instruction": concise driving direction (e.g. "Depart station via Main Arterial", "Continue straight through Green Wave junction S-2", "Take right bypass onto Expressway", "Decelerate smoothly at Hospital Emergency Bay 2")
   - "distance": string distance (e.g. "300m", "1.2 km", "400m")
   - "action": one of "depart" | "straight" | "turn-left" | "turn-right" | "detour" | "arrive"
${driverQuestion ? '8. "driverAnswer": Direct, helpful in-vehicle answer to the driver\'s question (under 30 words).' : ''}

Respond ONLY with valid JSON.`;

        const geminiPromise = aiClient.models.generateContent({
          model: 'gemini-3.8-flash',
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            temperature: 0.2,
          },
        });
        const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 4500));
        const response: any = await Promise.race([geminiPromise, timeoutPromise]);

        if (response && response.text) {
          try {
            const parsed = JSON.parse(response.text);
            return res.json({ success: true, guidance: parsed, source: 'gemini' });
          } catch {
            // Fall through to fallback
          }
        }
      } catch (geminiErr) {
        console.warn('Gemini request failed, using tactical engine fallback:', geminiErr);
      }
    }

    // High-quality situational tactical fallback
    const fallbackGuidance = {
      primaryDirective: blocked
        ? 'Detour active: Turn right into Parallel Express Avenue in 150m to bypass blockage.'
        : corridorActive
        ? `Maintain center corridor at ${speedKmh} km/h. Traffic signals preempted green to ${destination}.`
        : `Navigate arterial corridor toward ${destination}. Siren active, maintain defensive clearance.`,
      speedAdvisory: blocked
        ? 'Decelerate to 45 km/h through detour transition curve.'
        : corridorActive
        ? `Optimal emergency cruise at ${speedKmh} km/h â€” green wave active.`
        : 'Hold 50 km/h due to cross-traffic awareness.',
      lanePositioning: 'Maintain center lane to ensure visibility for merging civilian traffic.',
      hazardAlert: blocked
        ? 'Caution: Incident response vehicles operating on previous main lane.'
        : heavyTraffic
        ? 'Civilian vehicles yielding to right shoulder at upcoming flyover.'
        : 'All major intersection signals holding green for AMBULANCE-01.',
      patientStabilityNote: 'Maintain smooth linear braking when approaching hospital trauma intake bay.',
      spokenCallout: blocked
        ? `Driver alert: Detour engaged around road obstruction. Proceed at 45 km per hour into bypass.`
        : `Green corridor engaged to ${destination}. Clear for ${speedKmh} kilometers per hour.`,
      turnInstructions: [
        {
          instruction: `Depart origin from ${origin} with sirens and optical beacons active`,
          distance: '200m',
          action: 'depart',
        },
        {
          instruction: blocked
            ? 'Execute detour: Veer right onto Secondary Ring Arterial'
            : 'Pass through Signal Node S-1 with preemption active',
          distance: '850m',
          action: blocked ? 'detour' : 'straight',
        },
        {
          instruction: corridorActive
            ? 'Maintain corridor alignment through automated Green Wave zone'
            : 'Proceed with defensive horn at major intersection',
          distance: '1.4 km',
          action: 'straight',
        },
        {
          instruction: `Arrive at ${destination} Trauma Care Center Intake Bay 2`,
          distance: '300m',
          action: 'arrive',
        },
      ],
      driverAnswer: driverQuestion
        ? `Advisory for "${driverQuestion}": Emergency corridor has highest preemption priority. Maintain active speed and defensive horn clearance.`
        : undefined,
    };

    return res.json({ success: true, guidance: fallbackGuidance, source: 'local_engine' });
  } catch (error) {
    console.error('Driver guidance error:', error);
    return res.status(500).json({
      success: false,
      error: 'Failed to generate guidance',
    });
  }
});

function getDistanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

// POST /api/compute-route - Route computation with OSRM fallback (no API key required)
app.post('/api/compute-route', async (req, res) => {
  try {
    const { startLat, startLng, endLat, endLng, avoidPoint } = req.body;

    if (!startLat || !startLng || !endLat || !endLng) {
      return res.status(400).json({ success: false, error: 'Missing coordinates' });
    }

    // External map-routing API removed; OSRM road geometry is used below.

    // OSRM route (free, no API key required)
    try {
      const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${Number(startLng)},${Number(startLat)};${Number(endLng)},${Number(endLat)}?overview=full&geometries=geojson&steps=true`;

      const osrmRes = await fetch(osrmUrl, {
        signal: AbortSignal.timeout(8000),
      });

      if (osrmRes.ok) {
        const osrmData = await osrmRes.json();
        if (osrmData.routes && osrmData.routes.length > 0) {
          const route = osrmData.routes[0];
          const coords: [number, number][] = route.geometry.coordinates.map(
            (c: [number, number]) => [c[1], c[0]] as [number, number]
          );
          const distKm = Math.round((route.distance / 1000) * 10) / 10;
          const durationMin = Math.max(1, Math.round((route.duration / 60)));

          const steps: Array<{
            instruction: string;
            distanceMeters: number;
            durationSeconds: number;
            name: string;
          }> = [];

          if (route.legs) {
            for (const leg of route.legs) {
              if (leg.steps) {
                for (const s of leg.steps) {
                  steps.push({
                    instruction: s.maneuver?.type
                      ? `${String(s.maneuver.type).toUpperCase()}: ${s.name || 'Proceed straight'}`
                      : s.name || 'Proceed',
                    distanceMeters: Math.round(s.distance),
                    durationSeconds: Math.round(s.duration),
                    name: s.name || 'Road',
                  });
                }
              }
            }
          }

          return res.json({
            success: true,
            source: 'osrm',
            coordinates: coords,
            distanceKm: distKm,
            durationMin,
            steps,
            description: 'OSRM Driving Route',
            label: 'osrm_driving',
          });
        }
      }
    } catch (osrmErr) {
      console.warn('OSRM fallback failed:', osrmErr);
    }

    return res.status(503).json({
      success: false,
      error: 'Routing unavailable. OSRM route service could not be reached and no fallback route was produced.',
    });
  } catch (err: any) {
    console.error('Error in /api/compute-route:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
});

// Configure Vite in development
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const port = parseInt(process.env.PORT || '3000', 10);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`MARGAM Full-Stack Server running on port ${port}`);
  });
}

startServer();

