import { all, get, run } from '../db/index.js';
import { optimizeRoute } from '../services/routeOptimizer.js';
import { distanceMatrix, MODE } from '../services/googleMaps.js';
import { DEPOT } from '../db/geo.js';
import { HttpError, fail, asNumber, oneOf, required } from '../services/validate.js';

/**
 * Intelligent route optimisation (2–4 deliveries in the same area).
 * Completely independent from the delay-prediction model.
 */
export default async function routeRoutes(app) {
  const auth = { preHandler: [app.authenticate] };
  const manager = { preHandler: [app.authenticate, app.requireRole('manager', 'admin')] };

  // ------------------------------------------------- orders usable as stops
  app.get('/api/routes/candidates', auth, async (request) => {
    const q = request.query || {};
    const rows = all(
      `SELECT o.id, o.order_number, o.customer_name, o.address, o.district, o.latitude, o.longitude,
              o.status, o.promised_at, o.distance_km, o.priority, op.name AS operator_name
         FROM orders o
         LEFT JOIN delivery_operators op ON op.id = o.assigned_operator_id
        WHERE o.business_id = ?
          AND o.status NOT IN ('delivered','cancelled')
          AND o.latitude IS NOT NULL
          ${q.date ? 'AND o.order_date = ?' : ''}
        ORDER BY o.order_date DESC, o.id DESC LIMIT 200`,
      q.date ? [request.user.business_id, String(q.date)] : [request.user.business_id]
    );
    return { candidates: rows };
  });

  // ------------------------------------------------------------ optimise
  app.post('/api/routes/optimize', manager, async (request, reply) => {
    const b = request.body || {};
    const origin = b.origin || {};
    const originLat = asNumber(origin.lat ?? DEPOT.lat, 'origin.lat', { min: -90, max: 90 });
    const originLng = asNumber(origin.lng ?? DEPOT.lng, 'origin.lng', { min: -180, max: 180 });
    const originLabel = origin.label || DEPOT.label;
    const routeDate = String(b.route_date || new Date().toISOString().slice(0, 10));

    let stops = Array.isArray(b.stops) ? b.stops : [];
    if (stops.length < 1) fail(400, 'At least one destination stop is required', { field: 'stops' });
    if (stops.length > 12) fail(400, 'A single route can contain at most 12 stops', { field: 'stops' });

    // Accept either explicit coordinates or order references.
    const resolved = [];
    for (const [i, s] of stops.entries()) {
      let lat = s.lat;
      let lng = s.lng;
      let label = s.label;
      let orderId = s.order_id ?? null;
      let district = s.district ?? null;

      if (orderId) {
        const order = get(
          'SELECT * FROM orders WHERE id = ? AND business_id = ?',
          [Number(orderId), request.user.business_id]
        );
        if (!order) throw new HttpError(404, `Order ${orderId} not found`);
        if (order.latitude == null || order.longitude == null) {
          fail(400, `Order ${order.order_number} has no geographic coordinates`, { stop: i });
        }
        lat = order.latitude;
        lng = order.longitude;
        label = `${order.order_number} – ${order.customer_name}`;
        district = order.district;
      }
      if (lat == null || lng == null) fail(400, `Stop ${i} needs lat/lng or order_id`, { stop: i });
      resolved.push({
        lat: Number(lat),
        lng: Number(lng),
        label: label || `Stop ${i + 1}`,
        order_id: orderId ? Number(orderId) : null,
        district,
        priority: s.priority || null,
        promised_at: s.promised_at || null,
      });
    }

    // original = the order in which the stops were selected (manual sequence)
    const originalSequence = resolved.map((_, i) => i + 1);
    const points = [{ lat: originLat, lng: originLng, label: originLabel }, ...resolved];

    const roadMatrices = MODE === 'google' ? await distanceMatrix(points) : { mode: 'road_model' };
    const result = optimizeRoute(points, originalSequence, roadMatrices);
    const method = oneOf(b.method, ['auto', 'brute_force', 'nearest_neighbor', 'manual'], 'method') || 'auto';

    // "manual" keeps the original sequence so the UI can compare both.
    const finalOrder = method === 'manual' ? originalSequence : result.optimizedOrder;

    const stopsWithLegs = finalOrder.map((pointIdx, position) => {
      const s = resolved[pointIdx - 1];
      const leg = result.legs.find((l) => l.position === position + 1) || null;
      return {
        order: position + 1,
        original_order: pointIdx,
        order_id: s.order_id,
        label: s.label,
        district: s.district,
        lat: s.lat,
        lng: s.lng,
        promised_at: s.promised_at,
        leg_distance_km: leg ? leg.legKm : 0,
        leg_duration_min: leg ? leg.legMin : 0,
        cum_distance_km: leg ? leg.cumKm : 0,
        cum_duration_min: leg ? leg.cumMin : 0,
      };
    });

    let persisted = null;
    if (b.persist !== false) {
      const name = b.name || `Optimised route ${routeDate} (${resolved.length} stops)`;
      run(
        `INSERT INTO routes (business_id, name, route_date, origin_label, origin_latitude, origin_longitude,
            status, optimization_method, original_distance_km, optimized_distance_km, distance_saved_km,
            distance_reduction_pct, estimated_savings_min, total_duration_min, origin_order, optimized_order,
            created_by, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, datetime('now'), datetime('now'))`,
        [request.user.business_id, name, routeDate, originLabel, originLat, originLng,
          'optimized', result.method, result.originalDistanceKm, result.optimizedDistanceKm,
          result.distanceSavedKm, result.distanceReductionPct, result.timeSavedMin, result.optimizedDurationMin,
          JSON.stringify(originalSequence), JSON.stringify(finalOrder), request.user.id]
      );
      const routeId = Number(get('SELECT last_insert_rowid() AS id').id);

      run('BEGIN');
      try {
        let cumKm = 0;
        let cumMin = 0;
        stopsWithLegs.forEach((s) => {
          cumKm = Math.round((cumKm + s.leg_distance_km) * 10) / 10;
          cumMin = Math.round((cumMin + s.leg_duration_min) * 10) / 10;
          run(
            `INSERT INTO route_stops (route_id, order_id, stop_label, district, latitude, longitude,
                stop_sequence, original_sequence, leg_distance_km, leg_duration_min, cum_distance_km,
                cum_duration_min, arrival_time, stop_status, created_at)
             VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?, 'pending', datetime('now'))`,
            [routeId, s.order_id, s.label, s.district, s.lat, s.lng, s.order, s.original_order,
              s.leg_distance_km, s.leg_duration_min, cumKm, cumMin, null]
          );
        });
        // keep the assigned orders in sync
        stopsWithLegs.forEach((s) => {
          if (s.order_id) run('UPDATE orders SET status = CASE WHEN status = \'pending\' THEN \'scheduled\' ELSE status END WHERE id = ?', [s.order_id]);
        });
        run('COMMIT');
      } catch (err) {
        run('ROLLBACK');
        throw err;
      }
      persisted = get('SELECT * FROM routes WHERE id = ?', [routeId]);
    }

    return reply.code(persisted ? 201 : 200).send({
      route: persisted,
      optimization: { ...result, finalOrder },
      stops: stopsWithLegs,
      origin: { lat: originLat, lng: originLng, label: originLabel },
      comparison: {
        original_distance_km: result.originalDistanceKm,
        optimized_distance_km: result.optimizedDistanceKm,
        distance_saved_km: result.distanceSavedKm,
        distance_reduction_pct: result.distanceReductionPct,
        time_saved_min: result.timeSavedMin,
        original_duration_min: result.originalDurationMin,
        optimized_duration_min: result.optimizedDurationMin,
      },
      algorithms: result.candidates,
      distance_mode: result.distanceMode,
      method_used: method === 'manual' ? 'manual' : result.method,
      notice:
        method === 'manual'
          ? 'Manual sequence requested — the comparison below still reports what optimisation would save.'
          : undefined,
    });
  });

  // --------------------------------------------------------------- list
  app.get('/api/routes', auth, async (request) => {
    const q = request.query || {};
    const where = ['r.business_id = ?'];
    const params = [request.user.business_id];
    if (q.date) { where.push('r.route_date = ?'); params.push(String(q.date)); }
    if (q.status) { where.push('r.status = ?'); params.push(String(q.status)); }
    const rows = all(
      `SELECT r.*, (SELECT COUNT(*) FROM route_stops s WHERE s.route_id = r.id) AS stop_count,
              (SELECT COUNT(*) FROM route_stops s WHERE s.route_id = r.id AND s.stop_status = 'delivered') AS delivered_count
         FROM routes r
        WHERE ${where.join(' AND ')}
        ORDER BY r.route_date DESC, r.created_at DESC LIMIT ?`,
      [...params, Math.min(Number(q.limit) || 50, 200)]
    );
    return { routes: rows };
  });

  // ------------------------------------------------------------- detail
  app.get('/api/routes/:id', auth, async (request) => {
    const id = Number(request.params.id);
    const route = get('SELECT * FROM routes WHERE id = ? AND business_id = ?', [id, request.user.business_id]);
    if (!route) throw new HttpError(404, 'Route not found');
    const stops = all(
      `SELECT s.*, o.order_number, o.customer_name, o.customer_phone, o.status AS order_status,
              o.promised_at, o.priority
         FROM route_stops s LEFT JOIN orders o ON o.id = s.order_id
        WHERE s.route_id = ? ORDER BY s.stop_sequence`,
      [id]
    );
    return {
      route: { ...route, origin_order: parse(route.origin_order), optimized_order: parse(route.optimized_order) },
      stops,
    };
  });

  // ------------------------------------------------------- update status
  app.patch('/api/routes/:id', manager, async (request) => {
    const id = Number(request.params.id);
    if (!get('SELECT id FROM routes WHERE id = ? AND business_id = ?', [id, request.user.business_id])) {
      throw new HttpError(404, 'Route not found');
    }
    const status = oneOf(request.body?.status, ['planned', 'optimized', 'dispatched', 'completed', 'cancelled'], 'status');
    if (!status) fail(400, 'Field "status" is required', { field: 'status' });
    run('UPDATE routes SET status = ?, updated_at = datetime(\'now\') WHERE id = ?', [status, id]);
    if (status === 'completed') {
      run(
        `UPDATE deliveries SET status = 'delivered', completed_at = datetime('now'), updated_at = datetime('now')
          WHERE route_id = ? AND status IN ('scheduled','in_progress')`,
        [id]
      );
    }
    return { route: get('SELECT * FROM routes WHERE id = ?', [id]) };
  });

  // --------------------------------------------------- stop status update
  app.patch('/api/routes/:id/stops/:stopId', auth, async (request) => {
    const stopId = Number(request.params.stopId);
    const stop = get(
      `SELECT s.* FROM route_stops s JOIN routes r ON r.id = s.route_id
        WHERE s.id = ? AND r.business_id = ?`,
      [stopId, request.user.business_id]
    );
    if (!stop) throw new HttpError(404, 'Route stop not found');
    const status = oneOf(request.body?.status, ['pending', 'arrived', 'delivered', 'skipped'], 'status');
    if (!status) fail(400, 'Field "status" is required', { field: 'status' });
    run('UPDATE route_stops SET stop_status = ? WHERE id = ?', [status, stopId]);
    if (stop.order_id && status === 'delivered') {
      run(
        `UPDATE orders SET status = 'delivered', delivered_at = COALESCE(delivered_at, datetime('now')), updated_at = datetime('now')
          WHERE id = ?`,
        [stop.order_id]
      );
      run(`UPDATE deliveries SET status = 'delivered', completed_at = datetime('now'), updated_at = datetime('now') WHERE order_id = ?`, [stop.order_id]);
    }
    return { stop: get('SELECT * FROM route_stops WHERE id = ?', [stopId]) };
  });

  app.delete('/api/routes/:id', manager, async (request) => {
    const id = Number(request.params.id);
    if (!get('SELECT id FROM routes WHERE id = ? AND business_id = ?', [id, request.user.business_id])) {
      throw new HttpError(404, 'Route not found');
    }
    run('DELETE FROM routes WHERE id = ?', [id]);
    return { deleted: true, id };
  });

  // ------------------------------------------------ benchmark (feasibility)
  // Compares the algorithms on random Grand Tunis stop sets.
  app.post('/api/routes/benchmark', manager, async (request) => {
    const n = Math.min(Math.max(Number(request.body?.stops) || 3, 2), 7);
    const rounds = Math.min(Math.max(Number(request.body?.rounds) || 5, 1), 30);
    const { seededRandom, pickDistrict } = await import('../db/geo.js');
    const rng = seededRandom(Date.now() % 100000);

    const summary = {
      brute_force: { total: 0, n: 0 },
      nearest_neighbor: { total: 0, n: 0 },
      two_opt: { total: 0, n: 0 },
      manual: { total: 0, n: 0 },
    };
    for (let r = 0; r < rounds; r++) {
      const points = [{ lat: DEPOT.lat, lng: DEPOT.lng, label: 'depot' }];
      for (let i = 0; i < n; i++) {
        const d = pickDistrict(rng);
        points.push({ lat: d.lat + (rng() - 0.5) * 0.03, lng: d.lng + (rng() - 0.5) * 0.03, label: d.name });
      }
      const res = optimizeRoute(points, points.slice(1).map((_, i) => i + 1));
      res.candidates.forEach((c) => {
        const key = c.method.startsWith('brute') ? 'brute_force' : c.method.startsWith('nearest_neighbor +') ? 'two_opt' : c.method.startsWith('nearest') ? 'nearest_neighbor' : 'manual';
        summary[key].total += c.distanceKm;
        summary[key].n += 1;
      });
    }
    const avg = (k) => Math.round((summary[k].total / Math.max(1, summary[k].n)) * 100) / 100;
    const manual = avg('manual');
    const optimal = avg('brute_force');
    return {
      rounds,
      stops_per_route: n,
      average_distance_km: { manual, nearest_neighbor: avg('nearest_neighbor'), nearest_neighbor_2opt: avg('two_opt'), brute_force: optimal },
      average_saving_vs_manual_km: Math.round((manual - optimal) * 100) / 100,
      average_saving_vs_manual_pct: manual > 0 ? Math.round(((manual - optimal) / manual) * 1000) / 10 : 0,
      note: 'Benchmark over random Grand Tunis stop sets — a feasibility study (Pitstop 2), not a business result.',
    };
  });
}

function parse(v) {
  if (v == null) return null;
  if (Array.isArray(v)) return v;
  try { return JSON.parse(v); } catch { return null; }
}
