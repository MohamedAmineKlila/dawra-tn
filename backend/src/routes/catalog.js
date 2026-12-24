import { all, get, run } from '../db/index.js';
import { required, asString, asNumber, oneOf, HttpError, fail, limitOf } from '../services/validate.js';

/** Customers + delivery operators (business & customer management). */
export default async function catalogRoutes(app) {
  const auth = { preHandler: [app.authenticate] };
  const manager = { preHandler: [app.authenticate, app.requireRole('manager', 'admin')] };

  // ------------------------------------------------------------ customers
  app.get('/api/customers', auth, async (request) => {
    const q = request.query || {};
    const where = ['business_id = ?'];
    const params = [request.user.business_id];
    if (q.search) {
      where.push('(name LIKE ? OR phone LIKE ? OR address LIKE ? OR district LIKE ?)');
      const like = `%${q.search}%`;
      params.push(like, like, like, like);
    }
    const rows = all(
      `SELECT c.*,
              (SELECT COUNT(*) FROM orders o WHERE o.customer_id = c.id) AS order_count,
              (SELECT MAX(o.order_date) FROM orders o WHERE o.customer_id = c.id) AS last_order_date
         FROM customers c
        WHERE ${where.join(' AND ')}
        ORDER BY c.name LIMIT ?`,
      [...params, limitOf(q.limit, 100, 500)]
    );
    return { customers: rows };
  });

  app.post('/api/customers', manager, async (request, reply) => {
    const b = request.body || {};
    const name = asString(b.name, 'name', { max: 120 });
    const phone = asString(b.phone, 'phone', { max: 40, optional: true });
    const email = asString(b.email, 'email', { max: 120, optional: true });
    const address = asString(b.address, 'address', { max: 250 });
    const district = asString(b.district, 'district', { max: 80, optional: true });
    const latitude = asNumber(b.latitude, 'latitude', { min: -90, max: 90, optional: true });
    const longitude = asNumber(b.longitude, 'longitude', { min: -180, max: 180, optional: true });
    const notes = asString(b.notes, 'notes', { max: 800, optional: true });

    run(
      `INSERT INTO customers (business_id, name, phone, email, address, district, latitude, longitude, notes)
       VALUES (?,?,?,?,?,?,?,?,?)`,
      [request.user.business_id, name, phone, email, address, district, latitude, longitude, notes]
    );
    const id = Number(get('SELECT last_insert_rowid() AS id').id);
    return reply.code(201).send({ customer: get('SELECT * FROM customers WHERE id = ?', [id]) });
  });

  app.patch('/api/customers/:id', manager, async (request) => {
    const id = Number(request.params.id);
    if (!get('SELECT id FROM customers WHERE id = ? AND business_id = ?', [id, request.user.business_id])) {
      throw new HttpError(404, 'Customer not found');
    }
    const b = request.body || {};
    const map = { name: 'name', phone: 'phone', email: 'email', address: 'address', district: 'district', notes: 'notes' };
    const sets = [];
    const params = [];
    for (const [key, col] of Object.entries(map)) {
      if (b[key] !== undefined) {
        sets.push(`${col} = ?`);
        params.push(asString(b[key], key, { max: key === 'notes' ? 800 : 250, optional: key !== 'name' }));
      }
    }
    if (b.latitude !== undefined) { sets.push('latitude = ?'); params.push(asNumber(b.latitude, 'latitude', { min: -90, max: 90, optional: true })); }
    if (b.longitude !== undefined) { sets.push('longitude = ?'); params.push(asNumber(b.longitude, 'longitude', { min: -180, max: 180, optional: true })); }
    if (!sets.length) fail(400, 'No updatable fields supplied');
    run(`UPDATE customers SET ${sets.join(', ')}, updated_at = datetime('now') WHERE id = ?`, [...params, id]);
    return { customer: get('SELECT * FROM customers WHERE id = ?', [id]) };
  });

  app.delete('/api/customers/:id', manager, async (request) => {
    const id = Number(request.params.id);
    if (!get('SELECT id FROM customers WHERE id = ? AND business_id = ?', [id, request.user.business_id])) {
      throw new HttpError(404, 'Customer not found');
    }
    run('DELETE FROM customers WHERE id = ?', [id]);
    return { deleted: true, id };
  });

  // ----------------------------------------------------------- operators
  app.get('/api/operators', auth, async (request) => {
    const rows = all(
      `SELECT op.*, u.email AS user_email,
              (SELECT COUNT(*) FROM orders o WHERE o.assigned_operator_id = op.id AND o.status IN ('pending','scheduled','in_progress')) AS active_orders,
              (SELECT COUNT(*) FROM orders o WHERE o.assigned_operator_id = op.id AND o.status = 'delivered') AS delivered_orders,
              (SELECT ROUND(AVG(CASE WHEN o.delivered_at IS NOT NULL AND o.promised_at IS NOT NULL
                        THEN (julianday(o.delivered_at) - julianday(o.promised_at)) * 1440 END),1)
                 FROM orders o WHERE o.assigned_operator_id = op.id) AS avg_lateness_min
         FROM delivery_operators op
         LEFT JOIN users u ON u.id = op.user_id
        WHERE op.business_id = ?
        ORDER BY op.name`,
      [request.user.business_id]
    );
    return { operators: rows };
  });

  app.post('/api/operators', manager, async (request, reply) => {
    const b = request.body || {};
    const name = asString(b.name, 'name', { max: 120 });
    const phone = asString(b.phone, 'phone', { max: 40, optional: true });
    const vehicle = oneOf(b.vehicle_type, ['motorcycle', 'car', 'van', 'bicycle'], 'vehicle_type') || 'motorcycle';
    const plate = asString(b.vehicle_plate, 'vehicle_plate', { max: 40, optional: true });
    const maxStops = asNumber(b.max_stops_per_day, 'max_stops_per_day', { min: 1, max: 60, optional: true }) || 12;

    run(
      `INSERT INTO delivery_operators (business_id, name, phone, vehicle_type, vehicle_plate, max_stops_per_day)
       VALUES (?,?,?,?,?,?)`,
      [request.user.business_id, name, phone, vehicle, plate, maxStops]
    );
    const id = Number(get('SELECT last_insert_rowid() AS id').id);
    return reply.code(201).send({ operator: get('SELECT * FROM delivery_operators WHERE id = ?', [id]) });
  });

  app.patch('/api/operators/:id', manager, async (request) => {
    const id = Number(request.params.id);
    if (!get('SELECT id FROM delivery_operators WHERE id = ? AND business_id = ?', [id, request.user.business_id])) {
      throw new HttpError(404, 'Operator not found');
    }
    const b = request.body || {};
    const sets = [];
    const params = [];
    if (b.name !== undefined) { sets.push('name = ?'); params.push(asString(b.name, 'name', { max: 120 })); }
    if (b.phone !== undefined) { sets.push('phone = ?'); params.push(asString(b.phone, 'phone', { max: 40, optional: true })); }
    if (b.vehicle_type !== undefined) { sets.push('vehicle_type = ?'); params.push(oneOf(b.vehicle_type, ['motorcycle', 'car', 'van', 'bicycle'], 'vehicle_type')); }
    if (b.vehicle_plate !== undefined) { sets.push('vehicle_plate = ?'); params.push(asString(b.vehicle_plate, 'vehicle_plate', { max: 40, optional: true })); }
    if (b.max_stops_per_day !== undefined) { sets.push('max_stops_per_day = ?'); params.push(asNumber(b.max_stops_per_day, 'max_stops_per_day', { min: 1, max: 60 })); }
    if (b.is_active !== undefined) { sets.push('is_active = ?'); params.push(b.is_active ? 1 : 0); }
    if (!sets.length) fail(400, 'No updatable fields supplied');
    run(`UPDATE delivery_operators SET ${sets.join(', ')} WHERE id = ?`, [...params, id]);
    return { operator: get('SELECT * FROM delivery_operators WHERE id = ?', [id]) };
  });

  app.delete('/api/operators/:id', manager, async (request) => {
    const id = Number(request.params.id);
    const used = Number(get('SELECT COUNT(*) c FROM orders WHERE assigned_operator_id = ?', [id]).c);
    if (used > 0) {
      // Soft delete keeps historical deliveries intact.
      run('UPDATE delivery_operators SET is_active = 0 WHERE id = ?', [id]);
      return { deactivated: true, id, activeOrders: used, message: 'Operator has deliveries — deactivated instead of deleted.' };
    }
    run('DELETE FROM delivery_operators WHERE id = ? AND business_id = ?', [id, request.user.business_id]);
    return { deleted: true, id };
  });
}
