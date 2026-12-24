/**
 * Small request-validation helpers shared by all route modules.
 */

export class HttpError extends Error {
  constructor(statusCode, message, details) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
  }
}

export function fail(statusCode, message, details) {
  throw new HttpError(statusCode, message, details);
}

/** Assert that `value` is present and non-empty. */
export function required(value, field, { statusCode = 400 } = {}) {
  if (value === undefined || value === null || value === '' || (typeof value === 'string' && !value.trim())) {
    fail(statusCode, `Field "${field}" is required`, { field });
  }
  return typeof value === 'string' ? value.trim() : value;
}

/** Assert a value belongs to an allowed set. */
export function oneOf(value, allowed, field) {
  if (value !== undefined && value !== null && value !== '' && !allowed.includes(value)) {
    fail(400, `Field "${field}" must be one of: ${allowed.join(', ')}`, { field, allowed, received: value });
  }
  return value;
}

export function asNumber(value, field, { min, max, optional = false } = {}) {
  if (value === undefined || value === null || value === '') {
    if (optional) return null;
    fail(400, `Field "${field}" is required and must be a number`, { field });
  }
  const n = Number(value);
  if (Number.isNaN(n)) fail(400, `Field "${field}" must be a number`, { field, received: value });
  if (min !== undefined && n < min) fail(400, `Field "${field}" must be >= ${min}`, { field, received: n });
  if (max !== undefined && n > max) fail(400, `Field "${field}" must be <= ${max}`, { field, received: n });
  return n;
}

export function asString(value, field, { max = 500, optional = false, pattern } = {}) {
  if (value === undefined || value === null || value === '') {
    if (optional) return null;
    fail(400, `Field "${field}" is required`, { field });
  }
  const s = String(value).trim();
  if (s.length > max) fail(400, `Field "${field}" must be at most ${max} characters`, { field, length: s.length });
  if (pattern && !pattern.test(s)) fail(400, `Field "${field}" has an invalid format`, { field, received: s });
  return s;
}

export function asDate(value, field, { optional = false } = {}) {
  if (value === undefined || value === null || value === '') {
    if (optional) return null;
    fail(400, `Field "${field}" is required and must be a date`, { field });
  }
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) fail(400, `Field "${field}" must be a valid date`, { field, received: value });
  return d;
}

/** Clamp a query `limit` parameter. */
export function limitOf(raw, def = 100, max = 500) {
  const n = Number(raw);
  if (Number.isNaN(n) || n <= 0) return def;
  return Math.min(Math.floor(n), max);
}

export const ORDER_STATUSES = ['pending', 'scheduled', 'in_progress', 'delivered', 'delayed', 'cancelled'];
export const RISK_LEVELS = ['low', 'medium', 'high'];
