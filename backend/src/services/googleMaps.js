/**
 * Google Maps service.
 *
 * Two modes, selected by the GOOGLE_MAPS_API_KEY environment variable:
 *   - "google" : live Google calls — Places API (New) for geocoding and the
 *                Routes API (New) for directions / distance-matrix.
 *   - "demo"   : no key available -> deterministic road-model estimates from
 *                `routeOptimizer` + an SVG map rendered by the frontend.
 *
 * The mode is always reported to the UI so the application never pretends an
 * external service is working when it is not.
 */
import { DEPOT, ROAD_FACTOR, ROAD_SPEED_KMH, roadKm, roadMinutes } from '../db/geo.js';

const API_KEY = process.env.GOOGLE_MAPS_API_KEY || '';
export const MODE = API_KEY ? 'google' : 'demo';
export const mapsConfig = {
  mode: MODE,
  apiKeyPresent: Boolean(API_KEY),
  // The browser needs the key too; it is injected through the /api/config endpoint.
  browserKey: API_KEY,
  note:
    MODE === 'google'
      ? 'Google Maps: Places API (New) geocoding and Routes API (New) directions are enabled.'
      : 'No GOOGLE_MAPS_API_KEY configured — running in clearly-labelled DEMO MODE with a road-model estimate and an SVG map of Grand Tunis.',
};

async function googleJson(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(url, { signal: controller.signal, ...options });
    const json = await res.json();
    return { ok: res.ok, json };
  } finally {
    clearTimeout(timer);
  }
}

/** Geocode a free-text address via Places API (New) -> {lat, lng, formattedAddress} */
export async function geocode(address) {
  if (MODE !== 'google') {
    // Demo mode: no geocoder. Return null so callers fall back to stored coordinates.
    return { mode: 'demo', result: null, message: 'Geocoding requires a GOOGLE_MAPS_API_KEY (demo mode).' };
  }
  try {
    const { ok, json } = await googleJson('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': API_KEY,
        'X-Goog-FieldMask': 'places.displayName,places.formattedAddress,places.location',
      },
      body: JSON.stringify({ textQuery: address }),
    });
    const place = json?.places?.[0];
    if (!ok || !place?.location) {
      return { mode: 'google', result: null, message: json?.error?.message || 'No matching place found.' };
    }
    return {
      mode: 'google',
      result: {
        lat: place.location.latitude,
        lng: place.location.longitude,
        formattedAddress: place.formattedAddress || place.displayName || address,
      },
    };
  } catch {
    return { mode: 'google', result: null, message: 'Places geocoding unavailable for this query.' };
  }
}

/**
 * Directions between two points.
 * Returns { mode, distanceKm, durationMin, polyline }.
 */
export async function directions(origin, destination) {
  const fallback = () => {
    const d = roadKm(origin.lat, origin.lng, destination.lat, destination.lng);
    const t = roadMinutes(origin.lat, origin.lng, destination.lat, destination.lng);
    return {
      mode: MODE === 'google' ? 'demo_fallback' : 'demo',
      distanceKm: Math.round(d * 10) / 10,
      durationMin: Math.round(t * 10) / 10,
      polyline: `${origin.lat},${origin.lng}|${destination.lat},${destination.lng}`,
      estimated: true,
      note:
        MODE === 'google'
          ? 'Routes API unavailable for this leg — road-model estimate used.'
          : 'Demo mode: haversine distance × road factor, average urban speed.',
    };
  };

  if (MODE !== 'google') return fallback();

  try {
    const { ok, json } = await googleJson('https://routes.googleapis.com/directions/v2:computeRoutes', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': API_KEY,
        'X-Goog-FieldMask': 'routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline',
      },
      body: JSON.stringify({
        origin: { location: { latLng: { latitude: origin.lat, longitude: origin.lng } } },
        destination: { location: { latLng: { latitude: destination.lat, longitude: destination.lng } } },
        travelMode: 'DRIVE',
      }),
    });
    const route = json?.routes?.[0];
    if (!ok || !route?.distanceMeters) return fallback();
    return {
      mode: 'google',
      distanceKm: Math.round((route.distanceMeters / 1000) * 10) / 10,
      durationMin: Math.round((parseFloat(route.duration || '0') / 60) * 10) / 10,
      polyline: route.polyline?.encodedPolyline || `${origin.lat},${origin.lng}|${destination.lat},${destination.lng}`,
      estimated: false,
    };
  } catch {
    return fallback();
  }
}

/**
 * Batch distance + duration matrix. Used by the optimizer for real road
 * distances when a key is available; otherwise the road model is used
 * (identical interface). Calls are bounded-concurrency so a 3-stop route
 * completes in a couple of seconds.
 */
export async function distanceMatrix(points, { concurrency = 6 } = {}) {
  const n = points.length;
  const matrix = Array.from({ length: n }, () => Array(n).fill(0));
  const durationMatrix = Array.from({ length: n }, () => Array(n).fill(0));
  const tasks = [];
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (i !== j) tasks.push([i, j]);
    }
  }

  let cursor = 0;
  const worker = async () => {
    while (cursor < tasks.length) {
      const [i, j] = tasks[cursor++];
      if (MODE === 'google') {
        const res = await directions(points[i], points[j]);
        matrix[i][j] = res.distanceKm;
        durationMatrix[i][j] = res.durationMin;
      } else {
        matrix[i][j] = Math.round(roadKm(points[i].lat, points[i].lng, points[j].lat, points[j].lng) * 10) / 10;
        durationMatrix[i][j] = Math.round(roadMinutes(points[i].lat, points[i].lng, points[j].lat, points[j].lng) * 10) / 10;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, tasks.length || 1) }, worker));

  return { mode: MODE, matrix, durationMatrix, speedKmh: ROAD_SPEED_KMH, roadFactor: ROAD_FACTOR };
}

export default { MODE, mapsConfig, geocode, directions, distanceMatrix, DEPOT };
