import { all, get, run } from '../db/index.js';
import { required, asString, asNumber, oneOf, HttpError, fail, limitOf, ORDER_STATUSES } from '../services/validate.js';
import { DEPOT, roadKm, round1 } from '../db/geo.js';

const STATUS_FLOW = {
  pending: ['scheduled', 'in_progress', 'cancelled'],
  scheduled: ['in_progress', 'pending', 'cancelled'],
  in_progress: ['delivered', 'delayed', 'cancelled'],
  delayed: ['delivered', 'in_progress', 'cancelled'],
  delivered: [],
  cancelled: ['pending'],
};

function rowToOrder(row) {
  if (!row) return row;
  return {
    ...row,
    reference: row.order_number || `#${row.id}`,
    distance_km: row.distance_km ?? null,
    risk_level: row.risk_level ?? null,
    delay_probability: row.delay_probability ?? null,
  };
}

export default async function orderRoutes(app) {
  const auth = { preHandler: [app.authenticate] };
  const manager = { preHandler: [app.authenticate, app.requireRole('manager', 'admin')] };

  // ------------------------------------------------------------- list
  app.get('/api/orders', auth, async (request) => {
    const q = request.query || {};
    const where = ['o.business_id = ?'];
    const params = [request.user.business_id];

    if (q.status) {
      const statuses = String(q.status).split(',').filter((s) => ORDER_STATUSES.includes(s));
      if (statuses.length) {
        where.push(`o.status IN (${statuses.map(() => '?').join(',')})`);
        params.push(...statuses);
      }
    }
    if (q.search) {
      where.push('(o.order_number LIKE ? OR o.customer_name LIKE ? OR o.customer_phone LIKE ? OR o.address LIKE ?)');
      const like = `%${q.search}%`;
      params.push(like, like, like, like);
    }
    if (q.from) { where.push('o.order_date >= ?'); params.push(String(q.from)); }
    if (q.to) { where.push('o.order_date <= ?'); params.push(String(q.to)); }
    if (q.operator_id) { where.push('o.assigned_operator_id = ?'); params.push(Number(q.operator_id)); }
    if (q.priority) { where.push('o.priority = ?'); params.push(String(q.priority)); }
    if (q.district) { where.push('o.district = ?'); params.push(String(q.district)); }
    if (q.unassigned === 'true') where.push('o.assigned_operator_id IS NULL');
    if (q.risk && ['low', 'medium', 'high'].includes(String(q.risk))) {
      where.push('p.risk_level = ?');
      params.push(String(q.risk));
    }

    const limit = limitOf(q.limit, 100, 500);
    const offset = Math.max(0, Number(q.offset) || 0);
    const sortMap = {
      created: 'o.created_at DESC',
      newest: 'o.created_at DESC',
      oldest: 'o.created_at ASC',
      promised: 'o.promised_at ASC',
      status: 'o.status ASC',
      distance: 'o.distance_km DESC',
      risk: `CASE p.risk_level WHEN 'high' THEN 0 WHEN 'medium' THEN 1 WHEN 'low' THEN 2 ELSE 3 END, o.created_at DESC`,
    };
    const orderBy = sortMap[q.sort] || 'o.created_at DESC';

    const rows = all(
      `SELECT o.*,
              op.name AS operator_name, op.vehicle_type AS operator_vehicle,
              p.risk_level, p.delay_probability, p.source AS prediction_source,
              (SELECT COUNT(*) FROM route_stops rs WHERE rs.order_id = o.id) AS route_stops
         FROM orders o
         LEFT JOIN delivery_operators op ON op.id = o.assigned_operator_id
         LEFT JOIN predictions p ON p.id = (SELECT MAX(p2.id) FROM predictions p2 WHERE p2.order_id = o.id)
        WHERE ${where.join(' AND ')}
        ORDER BY ${orderBy}
        LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    const [{ total }] = all(
      `SELECT COUNT(*) AS total
         FROM orders o
         LEFT JOIN predictions p ON p.id = (SELECT MAX(p2.id) FROM predictions p2 WHERE p2.order_id = o.id)
        WHERE ${where.join(' AND ')}`,
      params
    );

    return { orders: rows.map(rowToOrder), total, limit, offset };
  });

  // ---------------------------------------------------------- statistics
  app.get('/api/orders/stats', auth, async (request) => {
    const b = request.user.business_id;
    const row = get(
      `SELECT COUNT(*) AS total,
              SUM(CASE WHEN status = 'delivered' THEN 1 ELSE 0 END) AS delivered,
              SUM(CASE WHEN status = 'delayed' THEN 1 ELSE 0 END) AS delayed,
              SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending,
              SUM(CASE WHEN status = 'scheduled' THEN 1 ELSE 0 END) AS scheduled,
              SUM(CASE WHEN status = 'in_progress' THEN 1 ELSE 0 END) AS in_progress,
              SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled,
              SUM(CASE WHEN status = 'delivered' AND promised_at IS NOT NULL
                        AND delivered_at <= promised_at THEN 1 ELSE 0 END) AS on_time,
              SUM(CASE WHEN status = 'delivered' THEN 1 ELSE 0 END) AS delivered_total,
              AVG(distance_km) AS avg_distance,
              AVG(CASE WHEN delivered_at IS NOT NULL AND promised_at IS NOT NULL
                       THEN (julianday(delivered_at) - julianday(promised_at)) * 1440 END) AS avg_lateness_min
         FROM orders WHERE business_id = ?`,
      [b]
    );

    const total = row.total || 0;
    const delayed = row.delayed || 0;
    const deliveredTotal = row.delivered_total || 0;
    return {
      total,
      by_status: {
        pending: row.pending || 0,
        scheduled: row.scheduled || 0,
        in_progress: row.in_progress || 0,
        delivered: row.delivered || 0,
        delayed: row.delayed || 0,
        cancelled: row.cancelled || 0,
      },
      delivered_total: deliveredTotal,
      on_time: row.on_time || 0,
      on_time_pct: deliveredTotal ? Math.round(((row.on_time || 0) / deliveredTotal) * 1000) / 10 : 0,
      delay_rate_pct: total ? Math.round((delayed / total) * 1000) / 10 : 0,
      avg_distance_km: row.avg_distance != null ? Math.round(row.avg_distance * 10) / 10 : null,
      avg_lateness_min: row.avg_lateness_min != null ? Math.round(row.avg_lateness_min * 10) / 10 : null,
      disclaimer: 'On-time % is computed from delivered orders that had a promised time; delay rate is delayed ÷ all orders.',
    };
  });

  // --------------------------------------------------------------- create
  app.post('/api/orders', manager, async (request, reply) => {
    const body = request.body || {};
    const customerName = asString(body.customer_name ?? body.customerName, 'customer_name', { max: 120 });
    const customerPhone = asString(body.customer_phone ?? body.customerPhone, 'customer_phone', { max: 40, optional: true });
    const address = asString(body.address, 'address', { max: 250 });
    const district = asString(body.district, 'district', { max: 80, optional: true });
    const latitude = asNumber(body.latitude, 'latitude', { min: -90, max: 90, optional: true });
    const longitude = asNumber(body.longitude, 'longitude', { min: -180, max: 180, optional: true });
    const orderDate = asString(body.order_date ?? body.orderDate, 'order_date', { max: 20 }) ||
      new Date().toISOString().slice(0, 10);
    const promisedAt = asString(body.promised_at ?? body.promisedAt, 'promised_at', { max: 40, optional: true });
    const status = oneOf(body.status, ORDER_STATUSES, 'status') || 'pending';
    const priority = oneOf(body.priority, ['low', 'normal', 'high', 'urgent'], 'priority') || 'normal';
    const operatorId = body.assigned_operator_id ?? body.operator_id ?? null;
    const notes = asString(body.notes, 'notes', { max: 1000, optional: true });
    const paymentMethod = oneOf(body.payment_method, ['cash', 'card', 'online'], 'payment_method') || 'cash';
    const codAmount = asNumber(body.cod_amount, 'cod_amount', { min: 0, optional: true }) || 0;
    const itemsCount = asNumber(body.items_count, 'items_count', { min: 1, max: 200, optional: true }) || 1;

    if (operatorId) {
      const op = get('SELECT id FROM delivery_operators WHERE id = ? AND business_id = ?', [Number(operatorId), request.user.business_id]);
      if (!op) fail(404, 'Delivery operator not found', { field: 'assigned_operator_id' });
    }

    // Distance from the depot when coordinates are known (used by the optimizer)
    let distanceKm = body.distance_km != null ? asNumber(body.distance_km, 'distance_km', { min: 0 }) : null;
    if (distanceKm == null && latitude != null && longitude != null) {
      distanceKm = round1(roadKm(DEPOT.lat, DEPOT.lng, latitude, longitude));
    }

    const seq = Number(get('SELECT COUNT(*) c FROM orders WHERE business_id = ?', [request.user.business_id]).c) + 1;
    const orderNumber = body.order_number || `DWR-${new Date().getFullYear()}-${String(seq).padStart(4, '0')}`;

    try {
      run(
        `INSERT INTO orders (business_id, order_number, customer_name, customer_phone, address, district,
            latitude, longitude, order_date, created_at, promised_at, status, priority, assigned_operator_id,
            distance_km, cod_amount, payment_method, notes, items_count, created_by, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?, datetime('now'), ?,?,?,?,?,?,?,?,?,?, datetime('now'))`,
        [request.user.business_id, orderNumber, customerName, customerPhone, address, district,
          latitude, longitude, orderDate, promisedAt, status, priority,
          operatorId ? Number(operatorId) : null, distanceKm, codAmount, paymentMethod, notes, itemsCount,
          request.user.id]
      );
    } catch (err) {
      if (String(err.message).includes('UNIQUE')) fail(409, 'Order number already exists', { field: 'order_number' });
      throw err;
    }

    const id = Number(get('SELECT id FROM orders WHERE order_number = ? AND business_id = ?', [orderNumber, request.user.business_id]).id);
    // Mirror into the deliveries table so scheduling/tracking work immediately
    if (status !== 'pending' && status !== 'cancelled') {
      run(
        `INSERT INTO deliveries (order_id, business_id, operator_id, scheduled_date, status, distance_km, duration_min, updated_at)
         VALUES (?,?,?,?,?, ?, ?, datetime('now'))`,
        [id, request.user.business_id, operatorId ? Number(operatorId) : null, orderDate, status, distanceKm, null]
      );
    }
    return reply.code(201).send({ order: rowToOrder(get('SELECT * FROM orders WHERE id = ?', [id])) });
  });

  // ----------------------------------------------------------------- read
  app.get('/api/orders/:id', auth, async (request) => {
    const id = Number(request.params.id);
    const order = get(
      `SELECT o.*, op.name AS operator_name, op.phone AS operator_phone, op.vehicle_type AS operator_vehicle,
              c.id AS customer_ref_id, c.name AS customer_ref_name
         FROM orders o
         LEFT JOIN delivery_operators op ON op.id = o.assigned_operator_id
         LEFT JOIN customers c ON c.id = o.customer_id
        WHERE o.id = ? AND o.business_id = ?`,
      [id, request.user.business_id]
    );
    if (!order) throw new HttpError(404, 'Order not found');

    const predictions = all(
      'SELECT * FROM predictions WHERE order_id = ? ORDER BY created_at DESC LIMIT 10', [id]
    );
    const deliveries = all('SELECT * FROM deliveries WHERE order_id = ? ORDER BY created_at DESC', [id]);
    const stops = all(
      `SELECT rs.*, r.name AS route_name, r.route_date
         FROM route_stops rs JOIN routes r ON r.id = rs.route_id
        WHERE rs.order_id = ? ORDER BY r.route_date DESC, rs.stop_sequence`,
      [id]
    );
    const timeline = buildTimeline(order);

    return { order: rowToOrder(order), predictions, deliveries, stops, timeline };
  });

  // ---------------------------------------------------------------- update
  app.patch('/api/orders/:id', manager, async (request) => {
    const id = Number(request.params.id);
    const existing = get('SELECT * FROM orders WHERE id = ? AND business_id = ?', [id, request.user.business_id]);
    if (!existing) throw new HttpError(404, 'Order not found');
    const b = request.body || {};

    const fields = {};
    if (b.customer_name !== undefined) fields.customer_name = asString(b.customer_name, 'customer_name', { max: 120 });
    if (b.customer_phone !== undefined) fields.customer_phone = asString(b.customer_phone, 'customer_phone', { max: 40, optional: true });
    if (b.address !== undefined) fields.address = asString(b.address, 'address', { max: 250 });
    if (b.district !== undefined) fields.district = asString(b.district, 'district', { max: 80, optional: true });
    if (b.latitude !== undefined) fields.latitude = asNumber(b.latitude, 'latitude', { min: -90, max: 90, optional: true });
    if (b.longitude !== undefined) fields.longitude = asNumber(b.longitude, 'longitude', { min: -180, max: 180, optional: true });
    if (b.order_date !== undefined) fields.order_date = asString(b.order_date, 'order_date', { max: 20 });
    if (b.promised_at !== undefined) fields.promised_at = asString(b.promised_at, 'promised_at', { max: 40, optional: true });
    if (b.status !== undefined) fields.status = oneOf(b.status, ORDER_STATUSES, 'status');
    if (b.priority !== undefined) fields.priority = oneOf(b.priority, ['low', 'normal', 'high', 'urgent'], 'priority');
    if (b.notes !== undefined) fields.notes = asString(b.notes, 'notes', { max: 1000, optional: true });
    if (b.cod_amount !== undefined) fields.cod_amount = asNumber(b.cod_amount, 'cod_amount', { min: 0, optional: true });
    if (b.payment_method !== undefined) fields.payment_method = oneOf(b.payment_method, ['cash', 'card', 'online'], 'payment_method');
    if (b.assigned_operator_id !== undefined) {
      const opId = b.assigned_operator_id ? Number(b.assigned_operator_id) : null;
      if (opId && !get('SELECT id FROM delivery_operators WHERE id = ? AND business_id = ?', [opId, request.user.business_id])) {
        fail(404, 'Delivery operator not found', { field: 'assigned_operator_id' });
      }
      fields.assigned_operator_id = opId;
    }
    if (b.distance_km !== undefined) fields.distance_km = asNumber(b.distance_km, 'distance_km', { min: 0, optional: true });

    if (Object.keys(fields).length === 0) fail(400, 'No updatable fields supplied');

    const keys = Object.keys(fields);
    run(
      `UPDATE orders SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = datetime('now')
        WHERE id = ? AND business_id = ?`,
      [...keys.map((k) => fields[k]), id, request.user.business_id]
    );
    return { order: rowToOrder(get('SELECT * FROM orders WHERE id = ?', [id])) };
  });

  // ------------------------------------------------------- status change
  app.post('/api/orders/:id/status', auth, async (request) => {
    const id = Number(request.params.id);
    const order = get('SELECT * FROM orders WHERE id = ? AND business_id = ?', [id, request.user.business_id]);
    if (!order) throw new HttpError(404, 'Order not found');

    const next = oneOf(request.body?.status, ORDER_STATUSES, 'status');
    if (!next) fail(400, 'Field "status" is required', { field: 'status' });

    // Operators may only move orders they are assigned to.
    if (request.user.role === 'operator') {
      const op = get('SELECT id FROM delivery_operators WHERE user_id = ?', [request.user.id]);
      if (!op || op.id !== order.assigned_operator_id) {
        throw new HttpError(403, 'You can only update deliveries assigned to you');
      }
      if (!['in_progress', 'delivered', 'delayed'].includes(next)) {
        throw new HttpError(403, 'Operators may only set in_progress, delivered or delayed');
      }
    } else if (request.user.role === 'manager' || request.user.role === 'admin') {
      const allowed = STATUS_FLOW[order.status] || [];
      if (next !== order.status && !allowed.includes(next) && !request.query.force) {
        fail(400, `Invalid transition ${order.status} → ${next}. Allowed: ${allowed.join(', ') || 'none'}`, {
          from: order.status,
          to: next,
          allowed,
        });
      }
    }

    const deliveredAt = next === 'delivered' ? new Date().toISOString().replace('T', ' ').slice(0, 19) : order.delivered_at;
    run(
      `UPDATE orders SET status = ?, delivered_at = ?, updated_at = datetime('now') WHERE id = ?`,
      [next, deliveredAt, id]
    );
    run(
      `UPDATE deliveries SET status = ?, completed_at = COALESCE(?, completed_at), updated_at = datetime('now')
        WHERE order_id = ?`,
      [next === 'delayed' ? 'delayed' : next, deliveredAt, id]
    );

    if (next === 'delayed') {
      run(
        `INSERT INTO notifications (business_id, type, title, message, severity, related_order_id, created_at)
         VALUES (?,?,?,?,?,?, datetime('now'))`,
        [order.business_id, 'delay_alert', `Delay confirmed – ${order.order_number}`,
          `${order.customer_name} (${order.district || 'unknown district'}) marked as delayed.`,
          'high', id]
      );
    }

    return { order: rowToOrder(get('SELECT * FROM orders WHERE id = ?', [id])) };
  });

  // ---------------------------------------------------------------- delete
  app.delete('/api/orders/:id', manager, async (request) => {
    const id = Number(request.params.id);
    const order = get('SELECT * FROM orders WHERE id = ? AND business_id = ?', [id, request.user.business_id]);
    if (!order) throw new HttpError(404, 'Order not found');
    if (order.status === 'delivered' && !request.query.force) {
      fail(400, 'Delivered orders cannot be deleted without ?force=true', { status: order.status });
    }
    run('DELETE FROM orders WHERE id = ? AND business_id = ?', [id, request.user.business_id]);
    return { deleted: true, id };
  });
}

function buildTimeline(order) {
  const items = [{ label: 'Order created', at: order.created_at, done: true }];
  if (order.promised_at) items.push({ label: 'Promised delivery window', at: order.promised_at, done: false, future: true });
  if (['scheduled', 'in_progress', 'delivered', 'delayed'].includes(order.status)) {
    items.push({ label: 'Scheduled', at: order.order_date, done: true });
  }
  if (['in_progress', 'delivered', 'delayed'].includes(order.status)) {
    items.push({ label: 'Out for delivery', at: order.order_date, done: true });
  }
  if (order.delivered_at) items.push({ label: 'Delivered', at: order.delivered_at, done: true });
  if (order.status === 'cancelled') items.push({ label: 'Cancelled', at: order.updated_at, done: true, cancelled: true });
  return items;
}
