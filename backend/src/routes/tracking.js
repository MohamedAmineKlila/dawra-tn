import { all, get, run } from '../db/index.js';
import { HttpError, fail, oneOf, ORDER_STATUSES } from '../services/validate.js';

/**
 * Delivery tracking / monitoring.
 *
 * NOTE ON LIVE GPS: this module exposes scheduled positions, current status and
 * the delivery progress recorded by operators. It does NOT stream real-time GPS
 * coordinates, and the UI says so explicitly.
 */
export default async function trackingRoutes(app) {
  const auth = { preHandler: [app.authenticate] };

  // ---------------------------------------------------------- overview
  app.get('/api/tracking/overview', auth, async (request) => {
    const b = request.user.business_id;
    const date = request.query.date ? String(request.query.date) : new Date().toISOString().slice(0, 10);

    const active = all(
      `SELECT d.id AS delivery_id, d.status, d.scheduled_date, d.scheduled_start, d.stop_sequence,
              d.distance_km, d.duration_min, d.started_at, d.completed_at,
              o.id AS order_id, o.order_number, o.customer_name, o.customer_phone, o.address, o.district,
              o.latitude, o.longitude, o.priority, o.promised_at, o.status AS order_status,
              op.id AS operator_id, op.name AS operator_name, op.vehicle_type, op.phone AS operator_phone,
              r.id AS route_id, r.name AS route_name
         FROM deliveries d
         JOIN orders o ON o.id = d.order_id
         LEFT JOIN delivery_operators op ON op.id = d.operator_id
         LEFT JOIN routes r ON r.id = d.route_id
        WHERE d.business_id = ? AND d.scheduled_date = ? AND d.status NOT IN ('delivered','cancelled','failed')
        ORDER BY d.scheduled_start`,
      [b, date]
    );

    const allActive = all(
      `SELECT d.id AS delivery_id, d.status, d.scheduled_date, d.distance_km,
              o.id AS order_id, o.order_number, o.customer_name, o.district, o.latitude, o.longitude,
              o.promised_at, o.priority, op.name AS operator_name
         FROM deliveries d JOIN orders o ON o.id = d.order_id
         LEFT JOIN delivery_operators op ON op.id = d.operator_id
        WHERE d.business_id = ? AND d.status IN ('scheduled','in_progress','delayed')
        ORDER BY d.scheduled_date, d.scheduled_start LIMIT 300`,
      [b]
    );

    const delayed = allActive.filter((d) => d.status === 'delayed' || (d.promised_at && new Date(d.promised_at.replace(' ', 'T')) < new Date() && d.status !== 'delivered'));

    const operatorsLive = all(
      `SELECT op.id, op.name, op.vehicle_type, op.is_active,
              SUM(CASE WHEN d.status = 'in_progress' THEN 1 ELSE 0 END) AS in_progress,
              SUM(CASE WHEN d.status = 'scheduled' THEN 1 ELSE 0 END) AS scheduled,
              SUM(CASE WHEN d.status = 'delayed' THEN 1 ELSE 0 END) AS delayed,
              COUNT(d.id) AS total_today
         FROM delivery_operators op
         LEFT JOIN deliveries d ON d.operator_id = op.id AND d.scheduled_date = ?
        WHERE op.business_id = ?
        GROUP BY op.id ORDER BY op.name`,
      [date, b]
    );

    return {
      date,
      mode: 'status_monitoring',
      disclaimer:
        'Status monitoring based on operator updates and the planned schedule — not live GPS telemetry.',
      active: allActive,
      today: active,
      delayed,
      operators: operatorsLive,
      summary: {
        active: allActive.length,
        in_progress: allActive.filter((d) => d.status === 'in_progress').length,
        scheduled: allActive.filter((d) => d.status === 'scheduled').length,
        delayed: delayed.length,
        delivered_today: Number(
          get("SELECT COUNT(*) c FROM deliveries WHERE business_id = ? AND scheduled_date = ? AND status = 'delivered'", [b, date]).c
        ),
      },
    };
  });

  // ------------------------------------------------------- history
  app.get('/api/tracking/history', auth, async (request) => {
    const q = request.query || {};
    const where = ['d.business_id = ?', "d.status IN ('delivered','delayed','failed','cancelled')"];
    const params = [request.user.business_id];
    if (q.from) { where.push('d.scheduled_date >= ?'); params.push(String(q.from)); }
    if (q.to) { where.push('d.scheduled_date <= ?'); params.push(String(q.to)); }
    if (q.operator_id) { where.push('d.operator_id = ?'); params.push(Number(q.operator_id)); }
    if (q.status) { where.push('d.status = ?'); params.push(String(q.status)); }

    const rows = all(
      `SELECT d.*, o.order_number, o.customer_name, o.district, o.promised_at, o.delivered_at,
              op.name AS operator_name
         FROM deliveries d
         JOIN orders o ON o.id = d.order_id
         LEFT JOIN delivery_operators op ON op.id = d.operator_id
        WHERE ${where.join(' AND ')}
        ORDER BY d.scheduled_date DESC, d.completed_at DESC
        LIMIT ?`,
      [...params, Math.min(Number(q.limit) || 100, 400)]
    );
    return { history: rows, total: rows.length };
  });

  // -------------------------------------------------- operator view (self)
  app.get('/api/tracking/mine', auth, async (request) => {
    if (request.user.role !== 'operator') {
      return { deliveries: [], message: 'This endpoint is for delivery operators.' };
    }
    const op = get('SELECT * FROM delivery_operators WHERE user_id = ?', [request.user.id]);
    if (!op) return { deliveries: [] };
    const date = request.query.date ? String(request.query.date) : new Date().toISOString().slice(0, 10);
    const deliveries = all(
      `SELECT d.id AS delivery_id, d.status, d.scheduled_start, d.stop_sequence, d.distance_km,
              o.id AS order_id, o.order_number, o.customer_name, o.customer_phone, o.address, o.district,
              o.latitude, o.longitude, o.promised_at, o.priority, o.notes, o.cod_amount
         FROM deliveries d JOIN orders o ON o.id = d.order_id
        WHERE d.operator_id = ? AND d.scheduled_date = ?
        ORDER BY d.scheduled_start, d.stop_sequence`,
      [op.id, date]
    );
    const past = all(
      `SELECT d.id AS delivery_id, d.status, d.scheduled_date, o.order_number, o.customer_name, o.district,
              o.delivered_at, o.promised_at
         FROM deliveries d JOIN orders o ON o.id = d.order_id
        WHERE d.operator_id = ? AND d.scheduled_date < ?
        ORDER BY d.scheduled_date DESC LIMIT 25`,
      [op.id, date]
    );
    return { operator: op, date, deliveries, past };
  });

  // --------------------------------------------- operator status update
  app.post('/api/tracking/:orderId/status', auth, async (request) => {
    const orderId = Number(request.params.orderId);
    const order = get('SELECT * FROM orders WHERE id = ? AND business_id = ?', [orderId, request.user.business_id]);
    if (!order) throw new HttpError(404, 'Order not found');

    const next = oneOf(request.body?.status, ['in_progress', 'delivered', 'delayed', 'failed'], 'status');
    if (!next) fail(400, 'Field "status" is required', { field: 'status' });

    if (request.user.role === 'operator') {
      const op = get('SELECT id FROM delivery_operators WHERE user_id = ?', [request.user.id]);
      if (!op || op.id !== order.assigned_operator_id) {
        throw new HttpError(403, 'You can only update deliveries assigned to you');
      }
    } else if (request.user.role !== 'manager' && request.user.role !== 'admin') {
      throw new HttpError(403, 'Not allowed');
    }

    const orderStatus = next === 'failed' ? 'cancelled' : next === 'in_progress' ? 'in_progress' : next;
    const completedAt = next === 'delivered' ? new Date().toISOString().replace('T', ' ').slice(0, 19) : order.delivered_at;
    const startedAt = next === 'in_progress' ? new Date().toISOString().replace('T', ' ').slice(0, 19) : null;

    run(
      `UPDATE orders SET status = ?, delivered_at = COALESCE(?, delivered_at), updated_at = datetime('now') WHERE id = ?`,
      [orderStatus, completedAt, orderId]
    );
    run(
      `UPDATE deliveries SET status = ?, started_at = COALESCE(?, started_at), completed_at = COALESCE(?, completed_at), updated_at = datetime('now')
        WHERE order_id = ?`,
      [next, startedAt, completedAt, orderId]
    );

    if (next === 'delayed' || next === 'failed') {
      run(
        `INSERT INTO notifications (business_id, type, title, message, severity, related_order_id, created_at)
         VALUES (?,?,?,?,?,?, datetime('now'))`,
        [order.business_id, 'delay_alert',
          `${next === 'failed' ? 'Failed' : 'Delayed'} delivery – ${order.order_number}`,
          `${order.customer_name} (${order.district || 'n/a'}) reported as ${next} by ${request.user.name}.`,
          'high', orderId]
      );
    }

    return {
      ok: true,
      order: get('SELECT id, status, delivered_at FROM orders WHERE id = ?', [orderId]),
      delivery: get('SELECT id, status, started_at, completed_at FROM deliveries WHERE order_id = ?', [orderId]),
    };
  });

  // ------------------------------------------------------- recent events
  app.get('/api/tracking/events', auth, async (request) => {
    const rows = all(
      `SELECT n.id, n.type, n.title, n.message, n.severity, n.is_read, n.created_at, o.order_number
         FROM notifications n LEFT JOIN orders o ON o.id = n.related_order_id
        WHERE n.business_id = ? ORDER BY n.created_at DESC LIMIT 40`,
      [request.user.business_id]
    );
    return { events: rows };
  });
}
