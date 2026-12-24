/**
 * DAWRA TN - workspace bootstrap data.
 *
 * Everything created here is produced with a deterministic seed so the
 * database is reproducible across environments.
 *
 * Usage: node src/db/seed.js
 */
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { getDb, closeDb, now } from './index.js';
import {
  GRAND_TUNIS_DISTRICTS,
  DEPOT,
  seededRandom,
  pick,
  round1,
  haversineKm,
  roadKm,
  roadMinutes,
  pickDistrict,
  ymd,
} from './geo.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rng = seededRandom(20261218);

const DB = getDb();

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------
function exec(sql, params = []) {
  return DB.prepare(sql).run(...params);
}
function insert(sql, params = []) {
  return Number(DB.prepare(sql).run(...params).lastInsertRowid);
}
function del(table) {
  DB.prepare(`DELETE FROM ${table}`).run();
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const TRAFFIC = ['low', 'medium', 'high'];
const WEATHER = ['clear', 'clear', 'clear', 'cloudy', 'rain', 'storm'];
const SERVICE_TYPES = ['express', 'same_day', 'next_day'];
const VEHICLES = ['motorcycle', 'motorcycle', 'motorcycle', 'car', 'van', 'bicycle'];

const FIRST_NAMES = ['Amine', 'Sara', 'Youssef', 'Ines', 'Mohamed', 'Rania', 'Karim', 'Nadia', 'Fares', 'Mariem',
  'Hatem', 'Selma', 'Omar', 'Lina', 'Walid', 'Aya', 'Nizar', 'Hiba', 'Tarek', 'Ons',
  'Ghassen', 'Rim', 'Mehdi', 'Zayneb', 'Anis', 'Cyrine', 'Slim', 'Nour', 'Adel', 'Feriel'];
const LAST_NAMES = ['Ben Salah', 'Trabelsi', 'Gharbi', 'Hammami', 'Mabrouk', 'Jelassi', 'Khemiri', 'Ayari',
  'Bouzid', 'Mansour', 'Cherif', 'Dhaouadi', 'Zouari', 'Ferchichi', 'Lahmar', 'Saidi',
  'Makni', 'Naceur', 'Brahimi', 'Ouertani', 'Rekik', 'Sfari', 'Toumi', 'Yahiaoui'];
const STREETS = ['Avenue Habib Bourguiba', 'Rue de la Liberté', 'Avenue de la Liberté', 'Rue Ibn Khaldoun',
  'Avenue Farhat Hached', 'Rue Mongi Slim', 'Avenue 14 Janvier', 'Rue d’Espagne',
  'Avenue Habib Thameur', 'Rue Palestine', 'Avenue de Paris', 'Rue de Marseille',
  'Avenue Taieb Mhiri', 'Rue Al-Nahdha', 'Avenue Hédi Nouira', 'Rue de la Jeunesse',
  'Avenue Ouled Haffouz', 'Rue 1er Juin', 'Avenue Hédi Chaker', 'Rue de Béja'];
const NOTES = [
  'Customer asked to call before arrival.',
  'Leave with the concierge if unanswered.',
  'Fragile items – handle with care.',
  'Delivery on the ground floor, no lift.',
  'Office hours only, 09:00–17:00.',
  'Ring twice at the gate.',
  'Cod payment expected: collect cash.',
  'Repeat customer, priority handling.',
  'Building code #4412.',
  'Deliver after 18:00 only.',
];

// ---------------------------------------------------------------------------
// wipe (order matters for FKs)
// ---------------------------------------------------------------------------
[
  'pitstop_items', 'pitstops', 'notifications', 'predictions', 'deliveries',
  'route_stops', 'routes', 'data_imports', 'historical_deliveries', 'orders',
  'delivery_operators', 'customers', 'settings', 'users', 'businesses',
].forEach(del);

// ---------------------------------------------------------------------------
// businesses
// ---------------------------------------------------------------------------

const businesses = [
  {
    name: 'Marché Express Tunis', slug: 'marche-express-tunis', industry: 'Grocery & convenience retail',
    address: '12 Avenue Habib Bourguiba, Tunis', city: 'Grand Tunis', phone: '+216 71 340 210',
    email: 'contact@marche-express.tn', lat: 36.8065, lng: 10.1815, depot: 'Main depot (Tunis)',
  },
  {
    name: 'Sfax Fresh Delivery', slug: 'sfax-fresh-delivery', industry: 'Fresh produce distribution',
    address: '5 Rue Ibn Khaldoun, Ariana', city: 'Grand Tunis', phone: '+216 71 705 888',
    email: 'hello@sfaxfresh.tn', lat: 36.8625, lng: 10.1956, depot: 'Ariana depot',
  },
];

const businessIds = businesses.map((b) =>
  insert(
    `INSERT INTO businesses (name, slug, industry, address, city, phone, email, latitude, longitude, depot_label, data_consent, data_consent_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,1, datetime('now'))`,
    [b.name, b.slug, b.industry, b.address, b.city, b.phone, b.email, b.lat, b.lng, b.depot]
  )
);
const BIZ = businessIds[0];
const BIZ2 = businessIds[1];

// ---------------------------------------------------------------------------
// users (roles: admin | manager | operator)
// ---------------------------------------------------------------------------
const PASSWORD = process.env.SEED_PASSWORD || 'Dawra@2026';
const hash = bcrypt.hashSync(PASSWORD, 10);

const USERS = [
  { name: 'Mohamed Amine Klila', email: 'admin@dawra.tn', role: 'admin', phone: '+216 22 145 870', color: '#0B2545' },
  { name: 'Nour Mediouni', email: 'manager@dawra.tn', role: 'manager', phone: '+216 55 320 118', color: '#0EA5A4' },
  { name: 'Yasmine Mejri', email: 'scheduler@dawra.tn', role: 'manager', phone: '+216 98 774 205', color: '#F59E0B' },
  { name: 'Bara Whibi', email: 'routes@dawra.tn', role: 'manager', phone: '+216 20 611 447', color: '#3B82F6' },
  { name: 'Eya Rbaii', email: 'ai@dawra.tn', role: 'admin', phone: '+216 53 908 662', color: '#8B5CF6' },
  { name: 'Hatem Bouzid', email: 'operator1@dawra.tn', role: 'operator', phone: '+216 27 448 901', color: '#10B981' },
  { name: 'Rim Chérif', email: 'operator2@dawra.tn', role: 'operator', phone: '+216 52 117 733', color: '#EC4899' },
  { name: 'Mehdi Khemiri', email: 'operator3@dawra.tn', role: 'operator', phone: '+216 93 556 042', color: '#F97316' },
];

const userIds = USERS.map((u) =>
  insert(
    `INSERT INTO users (business_id, name, email, password_hash, role, phone, avatar_color, last_login_at)
     VALUES (?,?,?,?,?,?,?, datetime('now','-2 days'))`,
    [BIZ, u.name, u.email, hash, u.role, u.phone, u.color]
  )
);
// second business gets its own manager so multi-tenancy is demonstrable
insert(
  `INSERT INTO users (business_id, name, email, password_hash, role, phone, avatar_color)
   VALUES (?,?,?,?,?,?,?)`,
  [BIZ2, 'Sfax Demo Manager', 'manager2@dawra.tn', hash, 'manager', '+216 74 220 900', '#0EA5A4']
);

const OPERATOR_USER_IDS = [userIds[5], userIds[6], userIds[7]];

// ---------------------------------------------------------------------------
// customers
// ---------------------------------------------------------------------------
const customerIds = [];
const N_CUSTOMERS = 46;
for (let i = 0; i < N_CUSTOMERS; i++) {
  const d = pickDistrict(rng);
  const jitter = () => (rng() - 0.5) * 0.045;
  const name = `${pick(rng, FIRST_NAMES)} ${pick(rng, LAST_NAMES)}`;
  const street = pick(rng, STREETS);
  const address = `${1 + Math.floor(rng() * 140)} ${street}, ${d.name}`;
  const phone = `+216 ${pick(rng, ['20', '22', '25', '27', '52', '53', '55', '93', '98'])} ${String(Math.floor(rng() * 900000) + 100000)}`;
  customerIds.push(
    insert(
      `INSERT INTO customers (business_id, name, phone, email, address, district, latitude, longitude, notes)
       VALUES (?,?,?,?,?,?,?,?,?)`,
      [BIZ, name, phone, `${name.toLowerCase().replace(/[^a-z]+/g, '.').replace(/^\.|\.$/g, '')}@example.tn`,
        address, d.name, +(d.lat + jitter()).toFixed(5), +(d.lng + jitter()).toFixed(5),
        rng() < 0.3 ? pick(rng, NOTES) : null]
    )
  );
}

// ---------------------------------------------------------------------------
// delivery operators
// ---------------------------------------------------------------------------
const OPERATOR_DEFS = [
  { name: 'Hatem Bouzid', userId: OPERATOR_USER_IDS[0], vehicle: 'motorcycle', plate: '123 TUN 4587' },
  { name: 'Rim Chérif', userId: OPERATOR_USER_IDS[1], vehicle: 'car', plate: '4587 TUN 9921' },
  { name: 'Mehdi Khemiri', userId: OPERATOR_USER_IDS[2], vehicle: 'motorcycle', plate: '771 TUN 3320' },
  { name: 'Sonia Ferchichi', userId: null, vehicle: 'van', plate: '2014 TUN 6650' },
  { name: 'Walid Yahiaoui', userId: null, vehicle: 'bicycle', plate: '—' },
  { name: 'Cyrine Makni', userId: null, vehicle: 'motorcycle', plate: '882 TUN 1174' },
];
const operatorIds = OPERATOR_DEFS.map((o) =>
  insert(
    `INSERT INTO delivery_operators (business_id, user_id, name, phone, vehicle_type, vehicle_plate, max_stops_per_day, home_latitude, home_longitude)
     VALUES (?,?,?,?,?,?,?,?,?)`,
    [BIZ, o.userId, o.name, `+216 ${Math.floor(rng() * 90 + 10)} ${Math.floor(rng() * 900000 + 100000)}`,
      o.vehicle, o.plate, 10 + Math.floor(rng() * 8), DEPOT.lat, DEPOT.lng]
  )
);

// ---------------------------------------------------------------------------
// orders
// ---------------------------------------------------------------------------
const START = new Date('2026-07-01T08:00:00');
const END = new Date('2026-12-17T18:00:00');
const SPAN = END - START;

function createDuration(distanceKm, traffic, weather, items, isPeak) {
  const base = 8 + distanceKm * 2.6 + items * 0.8 + (isPeak ? 5 : 0);
  const trafficPen = { low: 0, medium: 7, high: 16 }[traffic] ?? 7;
  const weatherPen = { clear: 0, cloudy: 2, rain: 6, storm: 12 }[weather] ?? 0;
  const noise = (rng() + rng() + rng() - 1.5) * 7; // ~normal
  return Math.max(6, round1(base + trafficPen + weatherPen + noise));
}

const STATUS_POOL = [];
function weightedStatus() {
  // built once below
  return STATUS_POOL[Math.floor(rng() * STATUS_POOL.length)];
}

const N_ORDERS = 260;
const orderIds = [];
const orders = [];

for (let i = 0; i < N_ORDERS; i++) {
  const created = new Date(START.getTime() + rng() * SPAN);
  const day = created.getDay();
  const hour = 8 + Math.floor(rng() * 10); // 08:00 – 17:59
  created.setHours(hour, Math.floor(rng() * 60), 0, 0);

  const custId = pick(rng, customerIds);
  const cust = DB.prepare('SELECT * FROM customers WHERE id = ?').get(custId);
  const district = pickDistrict(rng);
  const dLat = cust.latitude ?? district.lat + (rng() - 0.5) * 0.04;
  const dLng = cust.longitude ?? district.lng + (rng() - 0.5) * 0.04;

  const distance = round1(Math.max(1.2, haversineKm(DEPOT.lat, DEPOT.lng, dLat, dLng) * 1.35 + rng() * 1.5));
  const isPeak = day === 4 || day === 5; // Fri/Sat peak in Tunisia
  const traffic = pick(rng, day === 5 ? ['high', 'high', 'medium'] : TRAFFIC);
  const weather = pick(rng, WEATHER);
  const items = 1 + Math.floor(rng() * 8);
  const duration = createDuration(distance, traffic, weather, items, isPeak);

  const service = pick(rng, SERVICE_TYPES);
  const promiseGap = service === 'express' ? 120 : service === 'same_day' ? 300 : 1440;
  const promised = new Date(created.getTime() + promiseGap * 60000);

  // status is decided from chronology + realism
  const daysOld = (END - created) / 86400000;
  let status;
  const r = rng();
  if (daysOld > 2) {
    if (r < 0.80) status = 'delivered';
    else if (r < 0.88) status = 'delayed';
    else if (r < 0.93) status = 'cancelled';
    else if (r < 0.95) status = 'pending';
    else status = 'delivered';
  } else if (daysOld > 0.5) {
    status = r < 0.45 ? 'delivered' : r < 0.6 ? 'delayed' : r < 0.8 ? 'scheduled' : 'cancelled';
  } else {
    status = r < 0.25 ? 'in_progress' : r < 0.65 ? 'scheduled' : r < 0.9 ? 'pending' : 'delivered';
  }

  let deliveredAt = null;
  if (status === 'delivered' || status === 'delayed') {
    const actual = duration + (status === 'delayed' ? Math.round(10 + rng() * 70) : Math.round((rng() - 0.5) * 22));
    deliveredAt = new Date(created.getTime() + Math.max(5, actual) * 60000);
  }

  const operatorId = status === 'pending' || status === 'cancelled'
    ? null
    : pick(rng, operatorIds);

  const orderDate = ymd(created);
  const orderNumber = `DWR-2026-${String(i + 1).padStart(4, '0')}`;
  const notes = rng() < 0.35 ? pick(rng, NOTES) : null;
  const priority = rng() < 0.08 ? 'urgent' : rng() < 0.2 ? 'high' : 'normal';

  const id = insert(
    `INSERT INTO orders (business_id, order_number, customer_id, customer_name, customer_phone, address, district,
       latitude, longitude, order_date, created_at, promised_at, delivered_at, status, priority,
       assigned_operator_id, distance_km, estimated_duration_min, cod_amount, payment_method, notes, created_by, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, datetime('now'))`,
    [BIZ, orderNumber, custId, cust.name, cust.phone, cust.address, cust.district || district.name,
      +dLat.toFixed(5), +dLng.toFixed(5), orderDate,
      created.toISOString().replace('T', ' ').slice(0, 19),
      promised.toISOString().replace('T', ' ').slice(0, 19),
      deliveredAt ? deliveredAt.toISOString().replace('T', ' ').slice(0, 19) : null,
      status, priority, operatorId, distance, duration,
      round1(rng() < 0.6 ? rng() * 80 : 0), pick(rng, ['cash', 'cash', 'online', 'card']), notes,
      pick(rng, [userIds[0], userIds[1], userIds[2]])]
  );
  orderIds.push(id);
  orders.push({ id, status, created, promised, deliveredAt, distance, duration, operatorId, district: cust.district || district.name, lat: dLat, lng: dLng, orderDate, orderNumber, customer: cust.name, priority });
}

// enrich orders with the extra prediction features (items_count, service_type)
{
  const upd = DB.prepare('UPDATE orders SET items_count = ?, service_type = ? WHERE id = ?');
  const services = ['express', 'same_day', 'same_day', 'next_day', 'next_day', 'next_day'];
  DB.exec('BEGIN');
  for (const id of orderIds) upd.run(1 + Math.floor(rng() * 8), services[Math.floor(rng() * services.length)], id);
  DB.exec('COMMIT');
}

// ---------------------------------------------------------------------------
// deliveries (execution records)
// ---------------------------------------------------------------------------
for (const o of orders) {
  if (o.status === 'pending' || o.status === 'cancelled') continue;
  const schedDate = o.orderDate;
  const startH = 8 + Math.floor(rng() * 8);
  const start = `${schedDate} ${String(startH).padStart(2, '0')}:${String(Math.floor(rng() * 60)).padStart(2, '0')}:00`;
  const statusMap = { delivered: 'delivered', delayed: 'delayed', scheduled: 'scheduled', in_progress: 'in_progress' };
  insert(
    `INSERT INTO deliveries (order_id, business_id, operator_id, scheduled_date, scheduled_start, scheduled_end,
        started_at, completed_at, status, stop_sequence, distance_km, duration_min, proof_note, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?, datetime('now'))`,
    [o.id, BIZ, o.operatorId, schedDate, start, null,
      o.status === 'in_progress' || o.status === 'delivered' || o.status === 'delayed' ? start : null,
      o.deliveredAt ? o.deliveredAt.toISOString().replace('T', ' ').slice(0, 19) : null,
      statusMap[o.status] || 'scheduled', 1 + Math.floor(rng() * 6), o.distance, o.duration,
      o.status === 'delivered' ? pick(rng, NOTES) : null]
  );
}

// ---------------------------------------------------------------------------
// routes + stops  (2–3 deliveries per route, Grand Tunis area)
// ---------------------------------------------------------------------------
function bruteForceOrder(points) {
  // points: [{lat,lng}] index 0 = origin. Returns best permutation (excluding origin).
  const n = points.length - 1;
  const rest = Array.from({ length: n }, (_, i) => i + 1);
  let best = null;
  let bestCost = Infinity;
  const permute = (arr, acc) => {
    if (arr.length === 0) {
      let total = 0;
      let prev = 0;
      for (const idx of acc) {
        total += roadKm(points[prev].lat, points[prev].lng, points[idx].lat, points[idx].lng);
        prev = idx;
      }
      if (total < bestCost) { bestCost = total; best = [...acc]; }
      return;
    }
    for (let i = 0; i < arr.length; i++) {
      permute([...arr.slice(0, i), ...arr.slice(i + 1)], [...acc, arr[i]]);
    }
  };
  permute(rest, []);
  return { order: best, cost: bestCost };
}

function routeDuration(points, seq) {
  let total = 0;
  let prev = 0;
  for (const idx of seq) {
    total += roadMinutes(points[prev].lat, points[prev].lng, points[idx].lat, points[idx].lng);
    prev = idx;
  }
  return round1(total);
}

const deliveredOrders = orders.filter((o) => o.status !== 'cancelled');
const routeCount = 24;
let routeCursor = 0;

for (let r = 0; r < routeCount && routeCursor < deliveredOrders.length; r++) {
  const nStops = pick(rng, [2, 3, 3]);
  // group orders that are geographically close (same area)
  const anchor = deliveredOrders[routeCursor];
  const group = [anchor];
  while (group.length < nStops && routeCursor + group.length < deliveredOrders.length) {
    const cand = deliveredOrders[routeCursor + group.length];
    if (haversineKm(anchor.lat, anchor.lng, cand.lat, cand.lng) < 12) group.push(cand);
    else break;
  }
  routeCursor += group.length;
  if (group.length < 2) continue;

  const routeDate = anchor.orderDate;
  const points = [{ lat: DEPOT.lat, lng: DEPOT.lng }, ...group.map((g) => ({ lat: g.lat, lng: g.lng }))];

  // original (manual) order = selection order
  const originalSeq = group.map((_, i) => i + 1);
  const origPoints = [{ lat: DEPOT.lat, lng: DEPOT.lng }, ...originalSeq.map((i) => points[i])];
  const originalDist = round1(origPoints.reduce((sum, p, i) =>
    i === 0 ? sum : sum + roadKm(origPoints[i - 1].lat, origPoints[i - 1].lng, p.lat, p.lng), 0));

  const { order: optSeq, cost } = bruteForceOrder(points);
  const optPoints = [{ lat: DEPOT.lat, lng: DEPOT.lng }, ...optSeq.map((i) => points[i])];
  const optimizedDist = round1(cost);

  const originalMinutes = routeDuration(origPoints, originalSeq);
  const optimizedMinutes = routeDuration(optPoints, optSeq);
  const savedPct = originalDist > 0 ? round1(((originalDist - optimizedDist) / originalDist) * 100) : 0;

  const method = nStops <= 4 ? 'brute_force' : 'nearest_neighbor';
  const routeId = insert(
    `INSERT INTO routes (business_id, name, route_date, origin_label, origin_latitude, origin_longitude, status,
        optimization_method, original_distance_km, optimized_distance_km, distance_saved_km, distance_reduction_pct,
        estimated_savings_min, total_duration_min, origin_order, optimized_order, created_by, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, datetime('now'), datetime('now'))`,
    [BIZ, `Route ${routeDate} – ${anchor.district} (${nStops} stops)`, routeDate, DEPOT.label, DEPOT.lat, DEPOT.lng,
      r < 6 ? 'completed' : r < 14 ? 'dispatched' : 'optimized', method,
      originalDist, optimizedDist, round1(originalDist - optimizedDist), savedPct,
      round1(originalMinutes - optimizedMinutes), optimizedMinutes,
      JSON.stringify(originalSeq), JSON.stringify(optSeq), pick(rng, [userIds[1], userIds[3]])]
  );

  let cumD = 0, cumT = 0;
  let prev = { lat: DEPOT.lat, lng: DEPOT.lng };
  optSeq.forEach((pointIdx, i) => {
    const g = group[pointIdx - 1];
    const legD = round1(roadKm(prev.lat, prev.lng, g.lat, g.lng));
    const legT = round1(roadMinutes(prev.lat, prev.lng, g.lat, g.lng));
    cumD = round1(cumD + legD);
    cumT = round1(cumT + legT);
    const arrival = new Date(new Date(`${routeDate}T09:00:00`).getTime() + cumT * 60000);
    insert(
      `INSERT INTO route_stops (route_id, order_id, stop_label, district, latitude, longitude, stop_sequence,
          original_sequence, leg_distance_km, leg_duration_min, cum_distance_km, cum_duration_min, arrival_time, stop_status, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?, datetime('now'))`,
      [routeId, g.id, `${g.customer} – ${g.district}`, g.district, g.lat, g.lng, i + 1,
        originalSeq[pointIdx - 1], legD, legT, cumD, cumT,
        arrival.toTimeString().slice(0, 5),
        g.status === 'delivered' ? 'delivered' : g.status === 'delayed' ? 'delivered' : 'pending']
    );
    prev = g;
  });
}

// ---------------------------------------------------------------------------
// AI predictions
// ---------------------------------------------------------------------------
// The authoritative predictions come from the Python AI service. For a
// self-contained seed we record a clearly-labelled transparent heuristic
// fallback (source = 'fallback'). Run `npm run predictions:backfill` while the
// AI service is running to replace them with real model output.
function heuristicRisk(o) {
  const hour = new Date(o.created).getHours();
  const dow = new Date(o.created).getDay();
  let score = 0.12;
  score += Math.min(0.28, (o.distance / 40) * 0.28);
  if (hour >= 11 && hour <= 14) score += 0.14;
  if (hour >= 16) score += 0.10;
  if (dow === 5 || dow === 6) score += 0.10; // weekend traffic
  if (o.priority === 'urgent' || o.priority === 'high') score += 0.08;
  if (o.status === 'delayed') score += 0.25;
  if (o.status === 'delivered') score -= 0.05;
  const risk = Math.min(0.97, Math.max(0.02, score + (rng() - 0.5) * 0.08));
  return Math.round(risk * 1000) / 1000;
}

for (const o of orders) {
  const p = heuristicRisk(o);
  const level = p >= 0.65 ? 'high' : p >= 0.35 ? 'medium' : 'low';
  const estDuration = round1(o.duration * (1 + p * 0.35));
  insert(
    `INSERT INTO predictions (business_id, order_id, model_version, source, delay_probability, risk_level,
        estimated_duration_min, estimated_arrival_at, delay_minutes_estimate, explanation, top_reasons, input_features, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?, datetime('now'))`,
    [BIZ, o.id, 'heuristic-fallback-v1', 'fallback', p, level, estDuration,
      new Date(o.promised.getTime() + estDuration * 60000).toISOString().replace('T', ' ').slice(0, 19),
      round1(estDuration - o.duration),
      JSON.stringify([
        { feature: 'distance_km', value: o.distance, contribution: round1((o.distance / 40) * 0.28) },
        { feature: 'hour_of_day', value: new Date(o.created).getHours(), contribution: 0.1 },
        { feature: 'day_of_week', value: DAYS[new Date(o.created).getDay()], contribution: 0.08 },
        { feature: 'priority', value: o.priority, contribution: 0.05 },
      ]),
      JSON.stringify([
        `Delivery distance of ${o.distance} km increases exposure to traffic delays.`,
        'Delivery falls inside a congested time window.',
        'Historical pattern shows slower handling on peak weekdays.',
      ]),
      JSON.stringify({ distance_km: o.distance, hour_of_day: new Date(o.created).getHours(), priority: o.priority })]
  );
}

// ---------------------------------------------------------------------------
// notifications
// ---------------------------------------------------------------------------
const delayedOrders = orders.filter((o) => o.status === 'delayed').slice(0, 8);
delayedOrders.forEach((o) => {
  insert(
    `INSERT INTO notifications (business_id, user_id, type, title, message, severity, is_read, related_order_id, created_at)
     VALUES (?,?,?,?,?,?,0,?, datetime('now', ?))`,
    [BIZ, userIds[1], 'delay_alert', `Delay detected – ${o.orderNumber}`,
      `${o.customer} (${o.district}) is running late. Distance ${o.distance} km, promised ${o.promised.toISOString().slice(0, 16).replace('T', ' ')}.`,
      'high', o.id, `-${Math.floor(rng() * 72)} hours`]
  );
});
insert(
  `INSERT INTO notifications (business_id, user_id, type, title, message, severity, is_read, created_at)
   VALUES (?,?,?,?,?,?,0, datetime('now', '-3 hours'))`,
  [BIZ, userIds[1], 'system', 'AI model ready',
    'Delay-prediction model trained and loaded. View the report in AI Predictions.', 'medium']
);
insert(
  `INSERT INTO notifications (business_id, user_id, type, title, message, severity, is_read, created_at)
   VALUES (?,?,?,?,?,?,0, datetime('now', '-1 days'))`,
  [BIZ, userIds[0], 'schedule_conflict', 'Schedule conflict resolved',
    'Operator Hatem Bouzid had overlapping stops on 2026-12-10. Re-optimised.', 'medium']
);

// ---------------------------------------------------------------------------
// historical delivery dataset (imported from the AI service when available)
// ---------------------------------------------------------------------------
const csvCandidates = [
  join(__dirname, '..', '..', '..', 'ai-service', 'data', 'historical_deliveries_clean.csv'),
  join(__dirname, '..', '..', '..', 'ai-service', 'data', 'historical_deliveries.csv'),
];
const csvPath = csvCandidates.find((p) => existsSync(p));

function parseCsv(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length);
  const header = lines[0].split(',').map((h) => h.trim());
  return lines.slice(1).map((line) => {
    const cells = [];
    let cur = '';
    let inQ = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '"') inQ = !inQ;
      else if (c === ',' && !inQ) { cells.push(cur); cur = ''; }
      else cur += c;
    }
    cells.push(cur);
    const row = {};
    header.forEach((h, i) => { row[h] = (cells[i] ?? '').trim(); });
    return row;
  });
}

let historicalCount = 0;
let historicalSource = 'none';
if (csvPath) {
  try {
    const rows = parseCsv(readFileSync(csvPath, 'utf8'));
    const insertHist = DB.prepare(
      `INSERT INTO historical_deliveries (business_id, record_id, order_created_at, promised_at, delivered_at,
          district, latitude, longitude, distance_km, day_of_week, hour_of_day, items_count, vehicle_type,
          operator_id, operator_experience_years, traffic_level, weather, is_peak_day, service_type,
          duration_min, delay_min, is_delayed, data_quality, dataset_version, source, imported_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,? , datetime('now'))` 
    );
    const num = (v) => (v === '' || v === undefined || v === null ? null : Number(v));
    DB.exec('BEGIN');
    for (const r of rows) {
      const missing = ['traffic_level', 'weather', 'distance_km'].some((k) => r[k] === '');
      insertHist.run(BIZ, r.record_id || null, r.order_created_at || null, r.promised_at || null, r.delivered_at || null,
        r.district || null, num(r.latitude), num(r.longitude), num(r.distance_km), r.day_of_week || null,
        num(r.hour_of_day), num(r.items_count), r.vehicle_type || null, r.operator_id || null,
        num(r.operator_experience_years), r.traffic_level || null, r.weather || null, num(r.is_peak_day) || 0,
        r.service_type || null, num(r.duration_min), num(r.delay_min),
        r.is_delayed === '' ? null : num(r.is_delayed), missing ? 'missing' : 'clean',
        'v1', 'ai-service-import');
      historicalCount++;
    }
    DB.exec('COMMIT');
    historicalSource = csvPath.includes('clean') ? 'ai-service-clean-csv' : 'ai-service-raw-csv';
  } catch (err) {
    try { DB.exec('ROLLBACK'); } catch { /* noop */ }
    console.warn('[seed] historical CSV import failed:', err.message);
  }
} else {
  // Fallback: generate a historical dataset directly in SQLite so the
  // application is usable even before the AI service has produced its CSV.
  const insertHist = DB.prepare(
    `INSERT INTO historical_deliveries (business_id, record_id, order_created_at, promised_at, delivered_at,
        district, latitude, longitude, distance_km, day_of_week, hour_of_day, items_count, vehicle_type,
        operator_id, operator_experience_years, traffic_level, weather, is_peak_day, service_type,
        duration_min, delay_min, is_delayed, data_quality, dataset_version, source, imported_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,? , datetime('now'))`
  );
  DB.exec('BEGIN');
  for (let i = 0; i < 600; i++) {
    const created = new Date(START.getTime() + rng() * SPAN);
    created.setHours(8 + Math.floor(rng() * 10), Math.floor(rng() * 60), 0, 0);
    const d = pickDistrict(rng);
    const distance = round1(Math.max(1, haversineKm(DEPOT.lat, DEPOT.lng, d.lat, d.lng) * 1.35 + rng() * 2));
    const traffic = rng() < 0.04 ? null : pick(rng, TRAFFIC);
    const weather = rng() < 0.04 ? null : pick(rng, WEATHER);
    const items = 1 + Math.floor(rng() * 8);
    const isPeak = created.getDay() === 5 ? 1 : 0;
    const dur = createDuration(distance, traffic ?? 'medium', weather ?? 'clear', items, isPeak);
    const service = pick(rng, SERVICE_TYPES);
    const promised = new Date(created.getTime() + (service === 'express' ? 120 : service === 'same_day' ? 300 : 1440) * 60000);
    const delay = round1(dur - (promised - created) / 60000);
    insertHist.run(BIZ, `H-${String(i + 1).padStart(4, '0')}`,
      created.toISOString().replace('T', ' ').slice(0, 19),
      promised.toISOString().replace('T', ' ').slice(0, 19),
      new Date(created.getTime() + dur * 60000).toISOString().replace('T', ' ').slice(0, 19),
      d.name, +d.lat.toFixed(5), +d.lng.toFixed(5), distance, DAYS[created.getDay()], created.getHours(),
      items, pick(rng, VEHICLES), `OP-${1 + Math.floor(rng() * 6)}`, round1(0.5 + rng() * 8),
      traffic, weather, isPeak, service, dur, delay, delay > 0 ? 1 : 0,
      traffic === null || weather === null ? 'missing' : 'clean', 'v1', 'workspace-baseline');
    historicalCount++;
  }
  DB.exec('COMMIT');
  historicalSource = 'workspace-baseline';
}

insert(
  `INSERT INTO data_imports (business_id, filename, total_rows, valid_rows, invalid_rows, duplicates, status, report_json, anonymized, created_by, created_at)
   VALUES (?,?,?,?,?,?,?,?,1,?, datetime('now','-1 days'))`,
  [BIZ, csvPath ? csvPath.split(/[\\/]/).pop() : 'historical_deliveries_seed.csv',
    historicalCount, historicalCount, 0, 0, 'completed',
    JSON.stringify({ source: historicalSource, note: 'Historical dataset. Columns validated against the AI service schema.' }),
    userIds[0]]
);

// ---------------------------------------------------------------------------
// Dawra Development Journey - the four project pitstops
// ---------------------------------------------------------------------------
const PITSTOPS = [
  {
    number: 1, code: 'PITSTOP_1', title: 'Problem Definition & Verification',
    objective: 'Define and verify the real delivery-planning problem faced by Tunisian SMBs in Grand Tunis.',
    status: 'completed', progress: 100,
    items: [
      ['objective', 'Identify delivery-planning difficulties', 'Unoptimised routes, unpredictable delays, weak planning and unnecessary operating cost.', 'done', 1, 'docs/pitstop-1-problem-definition.md'],
      ['objective', 'Define target users', 'Business owners/managers, delivery managers, delivery operators and administrators.', 'done', 2, 'docs/pitstop-1-problem-definition.md'],
      ['activity', 'Stakeholder & operations review', 'Mapped the manual planning workflow: phone orders → paper list → ad-hoc route → driver calls.', 'done', 3, 'docs/pitstop-1-problem-definition.md'],
      ['activity', 'Scope and objectives workshop', 'Fixed the initial scope to Grand Tunis and 2–3 stops per optimised route.', 'done', 4, 'docs/pitstop-1-problem-definition.md'],
      ['activity', 'Data requirements definition', 'Specified 21 fields per historical record plus authorisation for anonymised use.', 'done', 5, 'docs/pitstop-1-problem-definition.md'],
      ['activity', 'Consent & confidentiality protocol', 'Documented written business authorisation, field-level anonymisation and retention rules.', 'done', 6, 'docs/pitstop-1-problem-definition.md'],
      ['deliverable', 'Problem definition document', 'Signed-off problem statement and success criteria.', 'done', 7, 'docs/pitstop-1-problem-definition.md'],
      ['deliverable', 'Requirements specification', 'Functional + non-functional requirements for the 9 application modules.', 'done', 8, 'docs/pitstop-1-problem-definition.md'],
      ['validation', 'Problem verified with operators', 'Validation: requirements reviewed against 3 documented operator interviews.', 'done', 9, 'docs/pitstop-1-problem-definition.md'],
      ['evidence', 'Pitstop 1 evidence', 'Requirement traceability matrix and data-consent template.', 'done', 10, 'docs/'],
    ],
  },
  {
    number: 2, code: 'PITSTOP_2', title: 'Problem Validation & AI Experimentation',
    objective: 'Validate the identified problem and investigate the feasibility of AI delay prediction and route optimisation.',
    status: 'completed', progress: 100,
    items: [
      ['objective', 'Analyse the historical delivery dataset', '≈600 records analysed: distributions, delay rate, feature correlations.', 'done', 1, 'ai-service/reports/PITSTOP_2_DATASET_ANALYSIS.md'],
      ['activity', 'Data cleaning & preprocessing', 'Deduplication, type coercion, missing-value handling, impossible-row removal, district normalisation.', 'done', 2, 'ai-service/src/cleaning.py'],
      ['activity', 'Exploratory data analysis', 'Delay rate by district, hour, weekday, traffic and weather; duration distributions.', 'done', 3, 'ai-service/src/eda.py'],
      ['activity', 'Feature engineering', 'Cyclical hour/day encoding, distance bins, one-hot categoricals, promise gap.', 'done', 4, 'ai-service/src/features.py'],
      ['activity', 'Initial ML experiments', 'Logistic Regression, Random Forest, Gradient Boosting vs. Dummy baseline on a chronological split.', 'done', 5, 'ai-service/src/train.py'],
      ['activity', 'Route optimisation feasibility study', 'Nearest Neighbour vs. brute-force permutation benchmark for 2–4 stops.', 'done', 6, 'backend/src/services/routeOptimizer.js'],
      ['deliverable', 'Data-quality report', 'Rows in/out, per-column missingness, duplicates and invalid records removed.', 'done', 7, 'ai-service/reports/PITSTOP_2_DATASET_ANALYSIS.md'],
      ['deliverable', 'Exploratory visualisations', 'EDA charts exported to ai-service/artifacts/.', 'done', 8, 'ai-service/artifacts/'],
      ['deliverable', 'Initial model experiments & evaluation', 'Honest metric table produced by running the training script.', 'done', 9, 'ai-service/reports/MODEL_EVALUATION.md'],
      ['validation', 'Preliminary model accepted', 'Validation: chosen model beats the dummy baseline on ROC-AUC with no data leakage.', 'done', 10, 'ai-service/reports/MODEL_EVALUATION.md'],
      ['evidence', 'Pitstop 2 evidence', 'model_report.json + EDA artifacts.', 'done', 11, 'ai-service/artifacts/model_report.json'],
    ],
  },
  {
    number: 3, code: 'PITSTOP_3', title: 'Prototype Development',
    objective: 'Transform the validated concept into a functional Dawra TN prototype on the agreed stack.',
    status: 'in_progress', progress: 85,
    items: [
      ['objective', 'Build the 9 agreed application modules', 'Vue.js frontend, Fastify API, SQLite database, Python ML service, Google Maps.', 'in_progress', 1, 'README.md'],
      ['activity', 'Authentication & user management', 'JWT auth, bcrypt hashing, role-based access (admin / manager / operator).', 'done', 2, 'backend/src/routes/auth.js'],
      ['activity', 'Business, customer & operator management', 'Profiles, CRUD and validation.', 'done', 3, 'backend/src/routes/business.js'],
      ['activity', 'Order management', 'Full CRUD, search/filter, status transitions, validation.', 'done', 4, 'backend/src/routes/orders.js'],
      ['activity', 'AI delay prediction integration', 'Node → Python service proxy, risk badges, explanations, fallback labelling.', 'done', 5, 'backend/src/routes/predictions.js'],
      ['activity', 'Route optimisation (2–3 stops)', 'Brute-force + nearest-neighbour, comparison metrics, map visualisation.', 'done', 6, 'backend/src/routes/routes.js'],
      ['activity', 'Scheduling, tracking, history, analytics', 'Calendar planner, conflict detection, status updates, historical data module.', 'in_progress', 7, 'backend/src/routes/'],
      ['activity', 'Dashboard & visualisation', 'KPI cards, interactive charts, alerts, recent activity.', 'done', 8, 'frontend/src/pages/DashboardView.vue'],
      ['deliverable', 'Working application', 'Frontend + backend + database + AI service running together.', 'in_progress', 9, 'README.md'],
      ['deliverable', 'Initial testing report', 'API workflow tests + documented results.', 'in_progress', 10, 'docs/TESTING.md'],
      ['validation', 'Prototype demonstration', 'Validation: every navigation item wired to a real endpoint (no dead buttons).', 'in_progress', 11, 'docs/API.md'],
      ['evidence', 'Pitstop 3 evidence', 'Application screenshots in screenshots/ and the final presentation.', 'in_progress', 12, 'screenshots/'],
    ],
  },
  {
    number: 4, code: 'PITSTOP_4', title: 'Final Validation & Business Readiness',
    objective: 'Evaluate the prototype with representative users and assess practical business value.',
    status: 'not_started', progress: 0,
    items: [
      ['objective', 'Evaluate the AI prediction model', 'Compare predicted vs. observed delays on held-out records.', 'pending', 1, 'ai-service/reports/MODEL_EVALUATION.md'],
      ['objective', 'Evaluate route optimisation results', 'Original vs. optimised distance and time for representative routes.', 'pending', 2, 'docs/pitstop-4-business-readiness.md'],
      ['activity', 'User testing with representative users', 'Task-based usability sessions with managers and operators.', 'pending', 3, 'docs/TESTING.md'],
      ['activity', 'Usability & feedback collection', 'Structured questionnaire + observation notes.', 'pending', 4, 'docs/pitstop-4-business-readiness.md'],
      ['activity', 'Limitations & improvement analysis', 'Technical constraints, data gaps, integration limits.', 'pending', 5, 'docs/pitstop-4-business-readiness.md'],
      ['deliverable', 'Final testing report', 'Test cases, results, defects and fixes.', 'pending', 6, 'docs/TESTING.md'],
      ['deliverable', 'Business impact assessment', 'Distance/time reductions measured from real optimisation runs (clearly labelled).', 'pending', 7, 'docs/pitstop-4-business-readiness.md'],
      ['deliverable', 'Deployment & future recommendations', 'Hosting, rollout and next-feature recommendations.', 'pending', 8, 'docs/pitstop-4-business-readiness.md'],
      ['validation', 'Final readiness assessment', 'Validation: go/no-go decision against the Pitstop 1 success criteria.', 'pending', 9, 'docs/pitstop-4-business-readiness.md'],
      ['evidence', 'Pitstop 4 evidence', 'Testing results, model metrics and route comparison tables.', 'pending', 10, 'docs/'],
    ],
  },
];

for (const p of PITSTOPS) {
  const pitstopId = insert(
    `INSERT INTO pitstops (pitstop_number, code, title, objective, status, progress, started_at, completed_at, updated_at)
     VALUES (?,?,?,?,?,?, datetime('now','-60 days'), ?, datetime('now'))`,
    [p.number, p.code, p.title, p.objective, p.status, p.progress,
      p.status === 'completed' ? now() : null]
  );
  for (const [category, title, detail, status, sort, ref] of p.items) {
    insert(
      `INSERT INTO pitstop_items (pitstop_id, category, title, detail, status, sort_order, reference, updated_at)
       VALUES (?,?,?,?,?,?,?, datetime('now'))`,
      [pitstopId, category, title, detail, status, sort, ref]
    );
  }
}

// ---------------------------------------------------------------------------
// settings
// ---------------------------------------------------------------------------
[
  ['ai_service_url', process.env.AI_SERVICE_URL || 'http://127.0.0.1:5001'],
  ['google_maps_api_key', process.env.GOOGLE_MAPS_API_KEY || ''],
  ['maps_mode', process.env.GOOGLE_MAPS_API_KEY ? 'google' : 'demo'],
  ['avg_fuel_consumption_l_per_100km', '4.5'],
  ['fuel_price_tnd_per_liter', '2.35'],
  ['operator_hourly_cost_tnd', '14.5'],
  ['risk_threshold_low', '0.35'],
  ['risk_threshold_high', '0.65'],
  ['default_depot_lat', String(DEPOT.lat)],
  ['default_depot_lng', String(DEPOT.lng)],
].forEach(([k, v]) => {
  insert('INSERT OR REPLACE INTO settings (business_id, key, value, updated_at) VALUES (?,?,?, datetime(\'now\'))',
    [BIZ, k, v]);
});

// ---------------------------------------------------------------------------
console.log('--------------------------------------------------------------------');
console.log('DAWRA TN seed complete');console.log('--------------------------------------------------------------------');
console.log(`  businesses      : ${businessIds.length}`);
console.log(`  users           : ${USERS.length + 1}  (password: ${PASSWORD})`);
console.log(`  customers       : ${customerIds.length}`);
console.log(`  operators       : ${operatorIds.length}`);
console.log(`  orders          : ${orderIds.length}`);
console.log(`  deliveries      : ${DB.prepare('SELECT COUNT(*) c FROM deliveries').get().c}`);
console.log(`  routes          : ${DB.prepare('SELECT COUNT(*) c FROM routes').get().c}`);
console.log(`  route stops     : ${DB.prepare('SELECT COUNT(*) c FROM route_stops').get().c}`);
console.log(`  predictions     : ${DB.prepare('SELECT COUNT(*) c FROM predictions').get().c}`);
console.log(`  historical rows : ${historicalCount} (source: ${historicalSource})`);
console.log(`  notifications   : ${DB.prepare('SELECT COUNT(*) c FROM notifications').get().c}`);
console.log(`  pitstops/items  : ${DB.prepare('SELECT COUNT(*) c FROM pitstops').get().c}/${DB.prepare('SELECT COUNT(*) c FROM pitstop_items').get().c}`);
console.log('--------------------------------------------------------------------');
console.log('Login: admin@dawra.tn / Dawra@2026   (also manager@, operator1@)');
console.log('--------------------------------------------------------------------');

closeDb();
