/**
 * DAWRA TN - shared geographic helpers (Grand Tunis).
 * Used by the seed script, the route optimizer and distance estimation.
 */

/** Grand Tunis districts with plausible centroid coordinates. */
export const GRAND_TUNIS_DISTRICTS = [
  { name: 'Tunis',        lat: 36.8065, lng: 10.1815, weight: 14 },
  { name: 'Ariana',       lat: 36.8625, lng: 10.1956, weight: 11 },
  { name: 'Ben Arous',    lat: 36.7533, lng: 10.2189, weight: 9  },
  { name: 'Manouba',      lat: 36.8081, lng: 10.0972, weight: 7  },
  { name: 'Radès',        lat: 36.7747, lng: 10.2722, weight: 6  },
  { name: 'Ben Salem',    lat: 36.8539, lng: 10.1467, weight: 5  },
  { name: 'Ettadhamen',   lat: 36.8428, lng: 10.1736, weight: 6  },
  { name: 'Megrine',      lat: 36.8500, lng: 10.2300, weight: 5  },
  { name: 'Cherguia',     lat: 36.7933, lng: 10.2450, weight: 4  },
  { name: 'El Ouedina',   lat: 36.7900, lng: 10.1450, weight: 4  },
  { name: 'La Marsa',     lat: 36.8781, lng: 10.3247, weight: 8  },
  { name: 'Gammarth',     lat: 36.8556, lng: 10.3306, weight: 4  },
  { name: 'Le Bardo',     lat: 36.8092, lng: 10.1356, weight: 5  },
  { name: 'Sidi Bou Saïd',lat: 36.8689, lng: 10.3414, weight: 3  },
  { name: 'Carthage',     lat: 36.8533, lng: 10.3283, weight: 4  },
  { name: 'El Manar',     lat: 36.8356, lng: 10.1794, weight: 5  },
  { name: 'Ennasr',       lat: 36.8606, lng: 10.1589, weight: 4  },
  { name: 'Jbel El Oust', lat: 36.7931, lng: 10.1119, weight: 3  },
  { name: 'El Attaria',   lat: 36.8300, lng: 10.1200, weight: 3  },
  { name: 'Sidi Mediene', lat: 36.7800, lng: 10.1350, weight: 2 }
];

export const DEPOT = { label: 'Main depot (Tunis)', lat: 36.8065, lng: 10.1815 };

/** Mean road speed (km/h) used when Google Directions is unavailable (demo mode). */
export const ROAD_SPEED_KMH = 22;

/** Road factor: straight-line distance -> road distance. */
export const ROAD_FACTOR = 1.35;

/** Haversine distance in kilometres. */
export function haversineKm(aLat, aLng, bLat, bLng) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

/** Estimated road distance between two points (km). */
export function roadKm(aLat, aLng, bLat, bLng) {
  return haversineKm(aLat, aLng, bLat, bLng) * ROAD_FACTOR;
}

/** Estimated driving duration in minutes (includes a fixed handling overhead). */
export function roadMinutes(aLat, aLng, bLat, bLng, overheadMin = 3) {
  return (roadKm(aLat, aLng, bLat, bLng) / ROAD_SPEED_KMH) * 60 + overheadMin;
}

/** Pick a district using its relative weight. */
export function pickDistrict(rng) {
  const total = GRAND_TUNIS_DISTRICTS.reduce((s, d) => s + d.weight, 0);
  let r = rng() * total;
  for (const d of GRAND_TUNIS_DISTRICTS) {
    r -= d.weight;
    if (r <= 0) return d;
  }
  return GRAND_TUNIS_DISTRICTS[0];
}

/** Deterministic pseudo-random generator (mulberry32) so seeds are reproducible. */
export function seededRandom(seed = 42) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length) % arr.length];
}

export function round1(n) {
  return Math.round(n * 10) / 10;
}

/** Format a JS Date as YYYY-MM-DD. */
export function ymd(date) {
  const d = new Date(date);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Format a JS Date as SQLite datetime "YYYY-MM-DD HH:MM:SS". */
export function sqliteDateTime(date) {
  return ymd(date) + ' ' + new Date(date).toTimeString().slice(0, 8);
}
