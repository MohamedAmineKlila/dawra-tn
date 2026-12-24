/**
 * Authentication + authorisation plugin (JWT bearer tokens, role-based access).
 */
import fp from 'fastify-plugin';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { get } from '../db/index.js';

export const JWT_SECRET = process.env.JWT_SECRET || 'dawra-tn-dev-secret-change-me';
export const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '12h';

const ROLE_RANK = { operator: 1, manager: 2, admin: 3 };

export function hashPassword(plain) {
  return bcrypt.hashSync(plain, 10);
}

export function verifyPassword(plain, hash) {
  return bcrypt.compareSync(plain, hash);
}

export function signToken(payload) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
}

/** Decorators: request.authenticate, request.requireRole(...) */
async function authPlugin(app) {
  app.decorateRequest('user', null);

  app.decorate('authenticate', async function authenticate(request, reply) {
    const header = request.headers.authorization || '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) {
      return reply.code(401).send({ error: 'Authentication required', code: 'UNAUTHENTICATED' });
    }
    try {
      const decoded = jwt.verify(token, JWT_SECRET);
      const user = get(
        `SELECT id, business_id, name, email, role, phone, avatar_color, is_active
           FROM users WHERE id = ?`,
        [decoded.sub]
      );
      if (!user || !user.is_active) {
        return reply.code(401).send({ error: 'Account is inactive or no longer exists', code: 'UNAUTHENTICATED' });
      }
      request.user = user;
    } catch (err) {
      return reply.code(401).send({ error: 'Invalid or expired token', code: 'UNAUTHENTICATED' });
    }
  });

  /** Usage: preHandler: [app.authenticate, app.requireRole('manager','admin')] */
  app.decorate('requireRole', function requireRole(...roles) {
    return async function roleGuard(request, reply) {
      if (!request.user) {
        return reply.code(401).send({ error: 'Authentication required', code: 'UNAUTHENTICATED' });
      }
      if (!roles.includes(request.user.role)) {
        return reply.code(403).send({
          error: `Requires role: ${roles.join(' or ')}`,
          code: 'FORBIDDEN',
          yourRole: request.user.role,
        });
      }
    };
  });
}

export default fp(authPlugin, { fastify: '5.x', name: 'dawra-auth' });

export const canManage = (user) => ROLE_RANK[user?.role] >= ROLE_RANK.manager;
export const isAdmin = (user) => user?.role === 'admin';
