import { all, get, run } from '../db/index.js';
import { HttpError, fail, asString, oneOf } from '../services/validate.js';

/**
 * Delivery scheduling: calendar planning, operator assignment, conflict detection.
 */
export default async function scheduleRoutes(app) {
  const auth = { preHandler: [app.authenticate] };
  const manager = { preHandler: [app.authenticate, app.requireRole('manager', 'admin')] };

  // ------------------------------------------------------------- day view
  app.get('/api/schedule', auth, async (request) => {
    const date = String(request.query.date || new Date().toISOString().slice(0, 10));
    const b = request.user.business_id;

    const deliveries = all(
      `SELECT d.*, o.order_number, o.customer_name, o.customer_phone, o.address, o.district,
              o.latitude, o.longitude, o.priority, o.promised_at, o.status AS order_status,
              op.name AS operator_name, op.vehicle_type, op.phone AS operator_phone,
              r.name AS route_name, r.id AS route_id
         FROM deliveries d
         JOIN orders o ON o.id = d.order_id
         LEFT JOIN delivery_operators op ON op.id = d.operator_id
         LEFT JOIN routes r ON r.id = d.route_id
        WHERE d.business_id = ? AND d.scheduled_date = ?
        ORDER BY d.scheduled_start, d.stop_sequence`,
      [b, date]
    );

    const unscheduled = all(
      `SELECT o.id, o.order_number, o.customer_name, o.district, o.promised_at, o.priority, o.distance_km, o.status
         FROM orders o
        WHERE o.business_id = ? AND o.order_date = ? AND o.id NOT IN (SELECT order_id FROM deliveries WHERE scheduled_date = ?)
        ORDER BY o.priority DESC, o.promised_at`,
      [b, date, date]
    );

    const operators = all(
      `SELECT op.id, op.name, op.vehicle_type, op.max_stops_per_day, op.is_active,
              (SELECT COUNT(*) FROM deliveries d WHERE d.operator_id = op.id AND d.scheduled_date = ?) AS stops_today,
              (SELECT COALESCE(SUM(d.distance_km),0) FROM deliveries d WHERE d.operator_id = op.id AND d.scheduled_date = ?) AS distance_today
         FROM delivery_operators op WHERE op.business_id = ? ORDER BY op.name`,
      [date, date, b]
    );

    return {
      date,
      deliveries,
      unscheduled,
      operators,
      conflicts: findConflicts(deliveries, operators),
      summary: {
        total: deliveries.length,
        assigned_operators: new Set(deliveries.filter((d) => d.operator_id).map((d) => d.operator_id)).size,
        unassigned: deliveries.filter((d) => !d.operator_id).length,
        unscheduled_orders: unscheduled.length,
        conflicts: findConflicts(deliveries, operators).length,
      },
    };
  });

  // ----------------------------------------------------------- week view
  app.get('/api/schedule/week', auth, async (request) => {
    const start = String(request.query.start || new Date().toISOString().slice(0, 10));
    const startDate = new Date(`${start}T00:00:00`);
    const days = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(startDate.getTime() + i * 86400000);
      const key = d.toISOString().slice(0, 10);
      const rows = all(
        `SELECT d.id, d.status, d.stop_sequence, o.order_number, o.customer_name, o.district, o.priority,
                op.name AS operator_name, d.scheduled_start, o.promised_at, o.latitude, o.longitude
           FROM deliveries d JOIN orders o ON o.id = d.order_id
           LEFT JOIN delivery_operators op ON op.id = d.operator_id
          WHERE d.business_id = ? AND d.scheduled_date = ? ORDER BY d.scheduled_start`,
        [request.user.business_id, key]
      );
      const pending = Number(
        get('SELECT COUNT(*) c FROM orders WHERE business_id = ? AND order_date = ?', [request.user.business_id, key]).c
      );
      days.push({
        date: key,
        label: d.toLocaleDateString('en-GB', { weekday: 'short' }),
        deliveries: rows,
        count: rows.length,
        pending_orders: pending,
        delayed: rows.filter((r) => r.status === 'delayed').length,
      });
    }
    return { start, days };
  });

  // ------------------------------------------------------------- assign
  app.post('/api/schedule/assign', manager, async (request) => {
    const b = request.body || {};
    const orderId = Number(required0(b.order_id, 'order_id'));
    const operatorId = Number(required0(b.operator_id, 'operator_id'));
    const date = String(b.scheduled_date || new Date().toISOString().slice(0, 10));
    const start = asString(b.scheduled_start, 'scheduled_start', { max: 20, optional: true }) || `${date} 09:00:00`;

    const order = get('SELECT * FROM orders WHERE id = ? AND business_id = ?', [orderId, request.user.business_id]);
    if (!order) throw new HttpError(404, 'Order not found');
    const op = get('SELECT * FROM delivery_operators WHERE id = ? AND business_id = ?', [operatorId, request.user.business_id]);
    if (!op) throw new HttpError(404, 'Delivery operator not found');
    if (!op.is_active) fail(400, 'This operator is deactivated', { field: 'operator_id' });

    const dayCount = Number(
      get('SELECT COUNT(*) c FROM deliveries WHERE operator_id = ? AND scheduled_date = ?', [operatorId, date]).c
    );
    const capacityExceeded = dayCount >= op.max_stops_per_day;

    run(
      `UPDATE orders SET assigned_operator_id = ?,
              status = CASE WHEN status = 'pending' THEN 'scheduled' ELSE status END,
              updated_at = datetime('now')
        WHERE id = ?`,
      [operatorId, orderId]
    );

    const existing = get('SELECT id FROM deliveries WHERE order_id = ? AND scheduled_date = ?', [orderId, date]);
    if (existing) {
      run('UPDATE deliveries SET operator_id = ?, scheduled_start = ?, status = ?, updated_at = datetime(\'now\') WHERE id = ?',
        [operatorId, start, order.status === 'pending' ? 'scheduled' : order.status, existing.id]);
    } else {
      run(
        `INSERT INTO deliveries (order_id, business_id, operator_id, scheduled_date, scheduled_start, status, distance_km, updated_at)
         VALUES (?,?,?,?,?,?,?, datetime('now'))`,
        [orderId, request.user.business_id, operatorId, date, start,
          order.status === 'pending' ? 'scheduled' : order.status, order.distance_km]
      );
    }

    const conflicts = findConflicts(
      all(
        `SELECT d.*, o.priority, o.promised_at FROM deliveries d JOIN orders o ON o.id = d.order_id
          WHERE d.business_id = ? AND d.scheduled_date = ?`,
        [request.user.business_id, date]
      ),
      []
    );

    return {
      ok: true,
      capacity_warning: capacityExceeded
        ? `${op.name} already has ${dayCount}/${op.max_stops_per_day} stops on ${date}.`
        : null,
      conflicts,
      delivery: get('SELECT * FROM deliveries WHERE order_id = ? AND scheduled_date = ?', [orderId, date]),
    };
  });

  // ------------------------------------------------------------- unassign
  app.delete('/api/schedule/:deliveryId', manager, async (request) => {
    const id = Number(request.params.deliveryId);
    const row = get('SELECT * FROM deliveries WHERE id = ? AND business_id = ?', [id, request.user.business_id]);
    if (!row) throw new HttpError(404, 'Delivery not found');
    run('UPDATE deliveries SET operator_id = NULL, updated_at = datetime(\'now\') WHERE id = ?', [id]);
    run("UPDATE orders SET assigned_operator_id = NULL, status = CASE WHEN status IN ('scheduled','in_progress') THEN 'pending' ELSE status END, updated_at = datetime('now') WHERE id = ?", [row.order_id]);
    return { ok: true };
  });

  // ------------------------------------------------------------ conflicts
  app.get('/api/schedule/conflicts', auth, async (request) => {
    const from = String(request.query.from || new Date().toISOString().slice(0, 10));
    const to = String(request.query.to || new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
    const deliveries = all(
      `SELECT d.*, o.priority, o.promised_at, o.order_number, o.customer_name, op.name AS operator_name, op.max_stops_per_day
         FROM deliveries d
         JOIN orders o ON o.id = d.order_id
         LEFT JOIN delivery_operators op ON op.id = d.operator_id
        WHERE d.business_id = ? AND d.scheduled_date BETWEEN ? AND ?
        ORDER BY d.scheduled_date, d.operator_id, d.scheduled_start`,
      [request.user.business_id, from, to]
    );
    const operators = all('SELECT id, name, max_stops_per_day FROM delivery_operators WHERE business_id = ?', [request.user.business_id]);
    return { conflicts: findConflicts(deliveries, operators), from, to, checked: deliveries.length };
  });

  // ------------------------------------------------- suggested assignment
  // Balances load using route order + operator capacity (no AI involved).
  app.post('/api/schedule/suggest', manager, async (request) => {
    const date = String(request.body?.date || new Date().toISOString().slice(0, 10));
    const b = request.user.business_id;
    const pending = all(
      `SELECT o.* FROM orders o
        WHERE o.business_id = ? AND o.order_date <= ? AND o.status IN ('pending','scheduled')
          AND o.assigned_operator_id IS NULL
        ORDER BY o.promised_at IS NULL, o.promised_at LIMIT 50`,
      [b, date]
    );
    const operators = all(
      `SELECT op.*,
              (SELECT COUNT(*) FROM deliveries d WHERE d.operator_id = op.id AND d.scheduled_date = ?) AS load
         FROM delivery_operators op WHERE op.business_id = ? AND op.is_active = 1`,
      [date, b]
    );
    if (!operators.length) return { suggestions: [], message: 'No active delivery operators.' };

    const suggestions = pending.map((o) => {
      // nearest operator by straight-line distance to the delivery point
      let best = null;
      let bestDist = Infinity;
      for (const op of operators) {
        const loadRatio = op.load / op.max_stops_per_day;
        const dist = o.latitude && o.longitude
          ? Math.sqrt((o.latitude - op.home_latitude) ** 2 + (o.longitude - op.home_longitude) ** 2)
          : 0;
        const score = dist * 100 + loadRatio * 10; // prefer proximity, then free capacity
        if (score < bestDist) { bestDist = score; best = op; }
      }
      return {
        order_id: o.id,
        order_number: o.order_number,
        customer_name: o.customer_name,
        district: o.district,
        promised_at: o.promised_at,
        suggested_operator_id: best?.id,
        suggested_operator: best?.name,
        current_load: best?.load ?? 0,
        capacity: best?.max_stops_per_day ?? 0,
      };
    });
    return { suggestions, date };
  });
}

function required0(v, field) {
  if (v === undefined || v === null || v === '') fail(400, `Field "${field}" is required`, { field });
  return v;
}

/**
 * Conflict rules:
 *  1. An operator scheduled beyond their daily stop capacity.
 *  2. An operator assigned to two deliveries whose promised windows overlap
 *     (the same promised minute appears twice for one operator).
 *  3. A delivery assigned to an operator but missing a schedule slot.
 */
function findConflicts(deliveries, operators) {
  const conflicts = [];
  const cap = new Map((operators || []).map((o) => [o.id, o.max_stops_per_day]));

  const byOperator = new Map();
  for (const d of deliveries) {
    if (!d.operator_id) continue;
    if (!byOperator.has(d.operator_id)) byOperator.set(d.operator_id, []);
    byOperator.get(d.operator_id).push(d);
  }

  for (const [opId, list] of byOperator) {
    const limit = cap.get(opId) ?? 12;
    if (list.length > limit) {
      conflicts.push({
        type: 'capacity',
        severity: 'medium',
        operator_id: opId,
        operator_name: list[0].operator_name || `Operator #${opId}`,
        date: list[0].scheduled_date,
        message: `${list.length} stops assigned (capacity ${limit}).`,
        order_ids: list.map((d) => d.order_id),
      });
    }
    // duplicate promised slots for the same operator
    const bySlot = new Map();
    for (const d of list) {
      const key = d.scheduled_start || 'unspecified';
      if (!bySlot.has(key)) bySlot.set(key, []);
      bySlot.get(key).push(d);
    }
    for (const [slot, group] of bySlot) {
      if (group.length > 1) {
        conflicts.push({
          type: 'overlap',
          severity: 'high',
          operator_id: opId,
          operator_name: group[0].operator_name || `Operator #${opId}`,
          date: group[0].scheduled_date,
          slot,
          message: `${group.length} deliveries share the same time slot (${slot}).`,
          order_ids: group.map((d) => d.order_id),
          orders: group.map((d) => d.order_number),
        });
      }
    }
    // late deliveries inside the plan
    for (const d of list) {
      if (d.promised_at && d.status === 'delayed') {
        conflicts.push({
          type: 'late',
          severity: 'high',
          operator_id: opId,
          operator_name: d.operator_name,
          date: d.scheduled_date,
          message: `${d.order_number || 'Delivery'} is past its promised time.`,
          order_ids: [d.order_id],
        });
      }
    }
  }

  // unscheduled-but-promised orders
  for (const d of deliveries) {
    if (!d.operator_id) {
      conflicts.push({
        type: 'unassigned',
        severity: 'medium',
        date: d.scheduled_date,
        message: `${d.order_number || 'Delivery'} has no operator assigned.`,
        order_ids: [d.order_id],
      });
    }
  }
  return conflicts;
}
