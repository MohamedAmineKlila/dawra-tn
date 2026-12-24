import { all, get, run } from '../db/index.js';
import { hashPassword } from '../plugins/auth.js';
import { required, asString, oneOf, HttpError, fail } from '../services/validate.js';
import { mapsConfig } from '../services/googleMaps.js';

/** Administration: users, business profile, settings, notifications,
 *  the Dawra Development Journey (4 pitstops) and public config. */
export default async function adminRoutes(app) {
  const auth = { preHandler: [app.authenticate] };
  const manager = { preHandler: [app.authenticate, app.requireRole('manager', 'admin')] };
  const adminOnly = { preHandler: [app.authenticate, app.requireRole('admin')] };

  // ------------------------------------------------------------- config
  // Public (unauthenticated) so the Vue app can bootstrap Maps + AI settings.
  app.get('/api/config', async () => ({
    app: 'DAWRA TN',
    version: '1.0.0',
    tagline: 'Smarter Routes. Faster Deliveries. Better Business.',
    maps: {
      mode: mapsConfig.mode,
      apiKeyPresent: mapsConfig.apiKeyPresent,
      browserKey: mapsConfig.browserKey || null,
      note: mapsConfig.note,
    },
    demo_mode: mapsConfig.mode !== 'google',
  }));

  // -------------------------------------------------------------- users
  app.get('/api/users', manager, async (request) => {
    const rows = all(
      `SELECT u.id, u.name, u.email, u.role, u.phone, u.avatar_color, u.is_active, u.last_login_at, u.created_at,
              (SELECT COUNT(*) FROM orders o WHERE o.assigned_operator_id = (SELECT id FROM delivery_operators WHERE user_id = u.id)) AS assigned_orders
         FROM users u WHERE u.business_id = ? ORDER BY u.role, u.name`,
      [request.user.business_id]
    );
    return { users: rows };
  });

  app.post('/api/users', adminOnly, async (request, reply) => {
    const b = request.body || {};
    const name = asString(b.name, 'name', { max: 120 });
    const email = asString(b.email, 'email', { max: 120 }).toLowerCase();
    const role = oneOf(b.role, ['admin', 'manager', 'operator'], 'role') || 'manager';
    const phone = asString(b.phone, 'phone', { max: 40, optional: true });
    const password = asString(b.password, 'password', { max: 200 });
    if (password.length < 8) fail(400, 'Password must be at least 8 characters', { field: 'password' });
    if (get('SELECT id FROM users WHERE business_id = ? AND lower(email) = ?', [request.user.business_id, email])) {
      fail(409, 'A user with this email already exists', { field: 'email' });
    }
    run(
      `INSERT INTO users (business_id, name, email, password_hash, role, phone, avatar_color)
       VALUES (?,?,?,?,?,?,?)`,
      [request.user.business_id, name, email, hashPassword(password), role, phone || null, '#0EA5A4']
    );
    const id = Number(get('SELECT last_insert_rowid() AS id').id);
    return reply.code(201).send({ user: get('SELECT id, name, email, role, phone, is_active FROM users WHERE id = ?', [id]) });
  });

  app.patch('/api/users/:id', adminOnly, async (request) => {
    const id = Number(request.params.id);
    const target = get('SELECT * FROM users WHERE id = ? AND business_id = ?', [id, request.user.business_id]);
    if (!target) throw new HttpError(404, 'User not found');
    const b = request.body || {};
    const sets = [];
    const params = [];
    if (b.name !== undefined) { sets.push('name = ?'); params.push(asString(b.name, 'name', { max: 120 })); }
    if (b.role !== undefined) { sets.push('role = ?'); params.push(oneOf(b.role, ['admin', 'manager', 'operator'], 'role')); }
    if (b.phone !== undefined) { sets.push('phone = ?'); params.push(asString(b.phone, 'phone', { max: 40, optional: true })); }
    if (b.is_active !== undefined) {
      if (id === request.user.id) fail(400, 'You cannot deactivate your own account', {});
      sets.push('is_active = ?'); params.push(b.is_active ? 1 : 0);
    }
    if (b.password) {
      const pw = asString(b.password, 'password', { max: 200 });
      if (pw.length < 8) fail(400, 'Password must be at least 8 characters', { field: 'password' });
      sets.push('password_hash = ?'); params.push(hashPassword(pw));
    }
    if (!sets.length) fail(400, 'No updatable fields supplied');
    run(`UPDATE users SET ${sets.join(', ')}, updated_at = datetime('now') WHERE id = ?`, [...params, id]);
    return { user: get('SELECT id, name, email, role, phone, is_active FROM users WHERE id = ?', [id]) };
  });

  app.delete('/api/users/:id', adminOnly, async (request) => {
    const id = Number(request.params.id);
    if (id === request.user.id) fail(400, 'You cannot delete your own account', {});
    if (!get('SELECT id FROM users WHERE id = ? AND business_id = ?', [id, request.user.business_id])) {
      throw new HttpError(404, 'User not found');
    }
    run('DELETE FROM users WHERE id = ?', [id]);
    return { deleted: true, id };
  });

  // ---------------------------------------------------------- business
  app.get('/api/business', auth, async (request) => {
    const business = get('SELECT * FROM businesses WHERE id = ?', [request.user.business_id]);
    const counts = {
      users: Number(get('SELECT COUNT(*) c FROM users WHERE business_id = ?', [business.id]).c),
      customers: Number(get('SELECT COUNT(*) c FROM customers WHERE business_id = ?', [business.id]).c),
      operators: Number(get('SELECT COUNT(*) c FROM delivery_operators WHERE business_id = ?', [business.id]).c),
      orders: Number(get('SELECT COUNT(*) c FROM orders WHERE business_id = ?', [business.id]).c),
      routes: Number(get('SELECT COUNT(*) c FROM routes WHERE business_id = ?', [business.id]).c),
      historical_records: Number(get('SELECT COUNT(*) c FROM historical_deliveries WHERE business_id = ?', [business.id]).c),
    };
    return { business, counts };
  });

  app.patch('/api/business', manager, async (request) => {
    const b = request.body || {};
    const sets = [];
    const params = [];
    if (b.name !== undefined) { sets.push('name = ?'); params.push(asString(b.name, 'name', { max: 120 })); }
    if (b.industry !== undefined) { sets.push('industry = ?'); params.push(asString(b.industry, 'industry', { max: 120, optional: true })); }
    if (b.address !== undefined) { sets.push('address = ?'); params.push(asString(b.address, 'address', { max: 200, optional: true })); }
    if (b.phone !== undefined) { sets.push('phone = ?'); params.push(asString(b.phone, 'phone', { max: 40, optional: true })); }
    if (b.email !== undefined) { sets.push('email = ?'); params.push(asString(b.email, 'email', { max: 120, optional: true })); }
    if (b.depot_label !== undefined) { sets.push('depot_label = ?'); params.push(asString(b.depot_label, 'depot_label', { max: 120, optional: true })); }
    if (b.latitude !== undefined) { sets.push('latitude = ?'); params.push(Number(b.latitude)); }
    if (b.longitude !== undefined) { sets.push('longitude = ?'); params.push(Number(b.longitude)); }
    if (b.data_consent !== undefined) {
      sets.push('data_consent = ?');
      params.push(b.data_consent ? 1 : 0);
      sets.push("data_consent_at = CASE WHEN ? = 1 THEN datetime('now') ELSE NULL END");
      params.push(b.data_consent ? 1 : 0);
    }
    if (!sets.length) fail(400, 'No updatable fields supplied');
    run(`UPDATE businesses SET ${sets.join(', ')}, updated_at = datetime('now') WHERE id = ?`, [...params, request.user.business_id]);
    return { business: get('SELECT * FROM businesses WHERE id = ?', [request.user.business_id]) };
  });

  // ---------------------------------------------------------- settings
  app.get('/api/settings', auth, async (request) => {
    const rows = all('SELECT key, value, updated_at FROM settings WHERE business_id = ? ORDER BY key', [request.user.business_id]);
    return { settings: Object.fromEntries(rows.map((r) => [r.key, r.value])), meta: rows };
  });

  app.put('/api/settings', manager, async (request) => {
    const incoming = request.body?.settings || {};
    const stmt = get;
    for (const [key, value] of Object.entries(incoming)) {
      if (!/^[a-z0-9_.]{1,80}$/i.test(key)) fail(400, `Invalid setting key "${key}"`, { key });
      run(
        `INSERT INTO settings (business_id, key, value, updated_at) VALUES (?,?,?, datetime('now'))
           ON CONFLICT(business_id, key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
        [request.user.business_id, key, value == null ? null : String(value)]
      );
    }
    void stmt;
    const rows = all('SELECT key, value FROM settings WHERE business_id = ?', [request.user.business_id]);
    return { settings: Object.fromEntries(rows.map((r) => [r.key, r.value])), updated: Object.keys(incoming).length };
  });

  // ----------------------------------------------------- notifications
  app.get('/api/notifications', auth, async (request) => {
    const rows = all(
      `SELECT n.*, o.order_number FROM notifications n
         LEFT JOIN orders o ON o.id = n.related_order_id
        WHERE n.business_id = ? AND (n.user_id IS NULL OR n.user_id = ?)
        ORDER BY n.created_at DESC LIMIT 60`,
      [request.user.business_id, request.user.id]
    );
    const unread = rows.filter((r) => !r.is_read).length;
    return { notifications: rows, unread };
  });

  app.post('/api/notifications/:id/read', auth, async (request) => {
    run('UPDATE notifications SET is_read = 1 WHERE id = ? AND business_id = ?', [Number(request.params.id), request.user.business_id]);
    return { ok: true };
  });

  app.post('/api/notifications/read-all', auth, async (request) => {
    run('UPDATE notifications SET is_read = 1 WHERE business_id = ?', [request.user.business_id]);
    return { ok: true };
  });

  // ------------------------------------------ Dawra Development Journey
  app.get('/api/pitstops', auth, async () => {
    const pitstops = all('SELECT * FROM pitstops ORDER BY pitstop_number');
    const items = all('SELECT * FROM pitstop_items ORDER BY pitstop_id, category, sort_order');
    return {
      pitstops: pitstops.map((p) => ({
        ...p,
        items: items.filter((i) => i.pitstop_id === p.id),
        counts: {
          total: items.filter((i) => i.pitstop_id === p.id).length,
          done: items.filter((i) => i.pitstop_id === p.id && i.status === 'done').length,
        },
      })),
      methodology: 'DAWRA TN is delivered through four sequential project pitstops.',
    };
  });

  // Admins can update pitstop progress (status, progress %, started/completed dates).
  app.patch('/api/pitstops/:id', adminOnly, async (request) => {
    const id = Number(request.params.id);
    const pit = get('SELECT * FROM pitstops WHERE id = ?', [id]);
    if (!pit) throw new HttpError(404, 'Pitstop not found');
    const b = request.body || {};
    const status = oneOf(b.status, ['not_started', 'in_progress', 'completed'], 'status');
    const progress = b.progress !== undefined ? Math.max(0, Math.min(100, Number(b.progress))) : pit.progress;

    const sets = ['status = COALESCE(?, status)', 'progress = ?', "updated_at = datetime('now')"];
    const params = [status ?? null, progress];
    if (status === 'completed' && pit.status !== 'completed') {
      sets.push("completed_at = datetime('now')");
    }
    if (status && status !== 'not_started' && !pit.started_at) {
      sets.push("started_at = COALESCE(started_at, datetime('now'))");
    }
    run(`UPDATE pitstops SET ${sets.join(', ')} WHERE id = ?`, [...params, id]);
    return { pitstop: get('SELECT * FROM pitstops WHERE id = ?', [id]) };
  });

  app.patch('/api/pitstops/:id/items/:itemId', adminOnly, async (request) => {
    const itemId = Number(request.params.itemId);
    const item = get('SELECT * FROM pitstop_items WHERE id = ? AND pitstop_id = ?', [itemId, Number(request.params.id)]);
    if (!item) throw new HttpError(404, 'Pitstop item not found');
    const status = oneOf(request.body?.status, ['pending', 'in_progress', 'done'], 'status');
    if (!status) fail(400, 'Field "status" is required', { field: 'status' });
    run("UPDATE pitstop_items SET status = ?, updated_at = datetime('now') WHERE id = ?", [status, itemId]);

    // Recompute the parent pitstop progress from its items.
    const pit = get('SELECT id FROM pitstops WHERE id = ?', [Number(request.params.id)]);
    const stats = get(
      `SELECT COUNT(*) AS total, SUM(CASE WHEN status='done' THEN 1 ELSE 0 END) AS done
         FROM pitstop_items WHERE pitstop_id = ?`,
      [pit.id]
    );
    const pct = stats.total ? Math.round((stats.done / stats.total) * 100) : 0;
    const newStatus = pct === 100 ? 'completed' : pct > 0 ? 'in_progress' : 'not_started';
    run(
      `UPDATE pitstops SET progress = ?, status = ?, updated_at = datetime('now'),
              completed_at = CASE WHEN ? = 100 THEN COALESCE(completed_at, datetime('now')) ELSE completed_at END
        WHERE id = ?`,
      [pct, newStatus, pct, pit.id]
    );
    return {
      item: get('SELECT * FROM pitstop_items WHERE id = ?', [itemId]),
      pitstop: get('SELECT * FROM pitstops WHERE id = ?', [pit.id]),
    };
  });

  // ------------------------------------------------------- health check
  app.get('/api/health', async () => ({
    status: 'ok',
    service: 'dawra-tn-api',
    time: new Date().toISOString(),
    database: 'sqlite:connected',
    version: '1.0.0',
  }));
}
