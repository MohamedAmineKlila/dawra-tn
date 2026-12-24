import { all, get, run } from '../db/index.js';
import { hashPassword, verifyPassword, signToken } from '../plugins/auth.js';
import { required, asString, HttpError, fail } from '../services/validate.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;
const PASSWORD_MIN = 8;

function publicUser(row) {
  if (!row) return null;
  const { password_hash, ...rest } = row;
  return rest;
}

export default async function authRoutes(app) {
  const publicPreHandler = { preHandler: [app.authenticate] };

  // ------------------------------------------------------------------ login
  app.post('/api/auth/login', async (request, reply) => {
    const email = asString(request.body?.email, 'email', { max: 120, pattern: EMAIL_RE }).toLowerCase();
    const password = required(request.body?.password, 'password');

    const user = get('SELECT * FROM users WHERE lower(email) = ?', [email]);
    if (!user || !verifyPassword(password, user.password_hash)) {
      throw new HttpError(401, 'Invalid email or password');
    }
    if (!user.is_active) throw new HttpError(403, 'This account has been deactivated');

    const business = get('SELECT id, name, slug, city, data_consent FROM businesses WHERE id = ?', [user.business_id]);
    run("UPDATE users SET last_login_at = datetime('now') WHERE id = ?", [user.id]);

    const token = signToken({ sub: user.id, role: user.role, businessId: user.business_id });
    return reply.send({
      token,
      user: publicUser(user),
      business,
      expiresIn: process.env.JWT_EXPIRES_IN || '12h',
    });
  });

  // ------------------------------------------------------------- register
  // Creates a new business together with its administrator account.
  app.post('/api/auth/register', async (request, reply) => {
    const businessName = asString(request.body?.businessName, 'businessName', { max: 120 });
    const name = asString(request.body?.name, 'name', { max: 120 });
    const email = asString(request.body?.email, 'email', { max: 120, pattern: EMAIL_RE }).toLowerCase();
    const password = asString(request.body?.password, 'password', { max: 200 });
    if (password.length < PASSWORD_MIN) {
      fail(400, `Password must be at least ${PASSWORD_MIN} characters`, { field: 'password' });
    }
    const phone = asString(request.body?.phone, 'phone', { max: 40, optional: true });
    const address = asString(request.body?.address, 'address', { max: 200, optional: true });
    const consent = request.body?.dataConsent === true || request.body?.dataConsent === 'true';

    if (get('SELECT id FROM users WHERE lower(email) = ?', [email])) {
      fail(409, 'An account with this email already exists', { field: 'email' });
    }

    const slug =
      businessName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'business';

    let businessId;
    try {
      run(
        `INSERT INTO businesses (name, slug, address, city, phone, email, data_consent, data_consent_at)
         VALUES (?,?,?,?,?,?,?, CASE WHEN ? = 1 THEN datetime('now') ELSE NULL END)`,
        [businessName, slug, address || null, 'Grand Tunis', phone || null, email, consent ? 1 : 0, consent ? 1 : 0]
      );
      businessId = Number(get('SELECT id FROM businesses WHERE slug = ?', [slug])?.id);
    } catch (err) {
      if (String(err.message).includes('UNIQUE')) {
        fail(409, 'A business with a similar name is already registered', { field: 'businessName' });
      }
      throw err;
    }

    run(
      `INSERT INTO users (business_id, name, email, password_hash, role, phone, avatar_color)
       VALUES (?,?,?,?,?,?,?)`,
      [businessId, name, email, hashPassword(password), 'admin', phone || null, '#0B2545']
    );
    const userId = Number(get('SELECT id FROM users WHERE lower(email) = ?', [email]).id);

    const token = signToken({ sub: userId, role: 'admin', businessId });
    return reply.code(201).send({
      token,
      user: publicUser(get('SELECT * FROM users WHERE id = ?', [userId])),
      business: get('SELECT * FROM businesses WHERE id = ?', [businessId]),
    });
  });

  // ------------------------------------------------------------------- me
  app.get('/api/auth/me', publicPreHandler, async (request) => {
    const user = get('SELECT * FROM users WHERE id = ?', [request.user.id]);
    const business = get('SELECT * FROM businesses WHERE id = ?', [user.business_id]);
    const roleCounts = all(
      `SELECT role, COUNT(*) AS count FROM users WHERE business_id = ? GROUP BY role`,
      [user.business_id]
    );
    return { user: publicUser(user), business, roleCounts };
  });

  // ------------------------------------------------------ change password
  app.post('/api/auth/change-password', publicPreHandler, async (request) => {
    const current = required(request.body?.currentPassword, 'currentPassword');
    const next = asString(request.body?.newPassword, 'newPassword', { max: 200 });
    if (next.length < PASSWORD_MIN) fail(400, `Password must be at least ${PASSWORD_MIN} characters`, { field: 'newPassword' });

    const user = get('SELECT * FROM users WHERE id = ?', [request.user.id]);
    if (!verifyPassword(current, user.password_hash)) throw new HttpError(401, 'Current password is incorrect');
    run("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?", [hashPassword(next), user.id]);
    return { ok: true, message: 'Password updated' };
  });

  // ---------------------------------------------------- profile settings
  app.patch('/api/auth/profile', publicPreHandler, async (request) => {
    const name = asString(request.body?.name, 'name', { max: 120, optional: true });
    const phone = asString(request.body?.phone, 'phone', { max: 40, optional: true });
    const avatarColor = asString(request.body?.avatar_color, 'avatar_color', { max: 20, optional: true });
    run(
      `UPDATE users SET name = COALESCE(?, name), phone = COALESCE(?, phone),
              avatar_color = COALESCE(?, avatar_color), updated_at = datetime('now')
        WHERE id = ?`,
      [name, phone, avatarColor, request.user.id]
    );
    return { user: publicUser(get('SELECT * FROM users WHERE id = ?', [request.user.id])) };
  });
}
