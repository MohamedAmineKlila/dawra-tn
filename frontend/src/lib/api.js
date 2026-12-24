/**
 * Tiny typed fetch wrapper for the DAWRA TN API.
 * - attaches the JWT
 * - normalises errors into { message, status, details }
 * - never swallows failures silently
 */
const BASE = import.meta.env.VITE_API_URL || '';

export class ApiError extends Error {
  constructor(message, status, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

export function getToken() {
  return localStorage.getItem('dawra_token') || '';
}

export function setToken(token) {
  if (token) localStorage.setItem('dawra_token', token);
  else localStorage.removeItem('dawra_token');
}

async function request(method, path, { body, headers = {}, raw = false, query } = {}) {
  let url = `${BASE}${path}`;
  if (query) {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== '') params.append(k, v);
    }
    const qs = params.toString();
    if (qs) url += (url.includes('?') ? '&' : '?') + qs;
  }

  const token = getToken();
  const init = {
    method,
    headers: {
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
  };
  if (body !== undefined) init.body = typeof body === 'string' ? body : JSON.stringify(body);

  let res;
  try {
    res = await fetch(url, init);
  } catch {
    throw new ApiError('Cannot reach the DAWRA TN API. Is the backend running on port 4000?', 0);
  }

  if (raw) {
    if (!res.ok) throw new ApiError(`Request failed (${res.status})`, res.status);
    return { blob: await res.blob(), headers: res.headers };
  }

  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }

  if (!res.ok) {
    if (res.status === 401 && getToken()) {
      setToken('');
      if (!location.pathname.startsWith('/login')) {
        location.href = `/login?next=${encodeURIComponent(location.pathname)}`;
      }
    }
    throw new ApiError(data?.error || `Request failed (${res.status})`, res.status, data?.details);
  }
  return data;
}

export const api = {
  get: (path, query) => request('GET', path, { query }),
  post: (path, body, opts = {}) => request('POST', path, { body, ...opts }),
  patch: (path, body, opts = {}) => request('PATCH', path, { body, ...opts }),
  put: (path, body, opts = {}) => request('PUT', path, { body, ...opts }),
  del: (path, opts = {}) => request('DELETE', path, opts),
  raw: (path, query) => request('GET', path, { query, raw: true }),
};

export default api;
