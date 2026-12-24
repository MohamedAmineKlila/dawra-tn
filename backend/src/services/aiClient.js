/**
 * Client for the Python AI delay-prediction service (Flask, default :5001).
 *
 * The Node backend NEVER invents predictions: if the AI service is unreachable
 * it answers with an explicit `fallback` payload so the UI can label it.
 */
import { get, all } from '../db/index.js';

const AI_URL = (process.env.AI_SERVICE_URL || 'http://127.0.0.1:5001').replace(/\/$/, '');
let cachedInfo = null;
let cachedAt = 0;

export function aiBaseUrl() {
  return AI_URL;
}

async function call(path, { method = 'GET', body, timeoutMs = 8000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${AI_URL}${path}`, {
      method,
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* non-JSON */ }
    if (!res.ok) {
      const err = new Error(json?.error || `AI service returned ${res.status}`);
      err.status = res.status;
      err.payload = json;
      throw err;
    }
    return json;
  } finally {
    clearTimeout(timer);
  }
}

/** Health probe with a short timeout so the API stays responsive when the service is down. */
export async function health(timeoutMs = 1500) {
  try {
    return await call('/health', { timeoutMs });
  } catch (err) {
    return { status: 'unreachable', model_loaded: false, error: err.message, url: AI_URL };
  }
}

export async function modelInfo({ fresh = false } = {}) {
  const nowTs = Date.now();
  if (!fresh && cachedInfo && nowTs - cachedAt < 60_000) return cachedInfo;
  try {
    cachedInfo = await call('/model/info', { timeoutMs: 4000 });
    cachedAt = nowTs;
    return cachedInfo;
  } catch (err) {
    return { available: false, error: err.message, url: AI_URL };
  }
}

export async function eda() {
  try {
    return await call('/eda', { timeoutMs: 8000 });
  } catch (err) {
    return { available: false, error: err.message, url: AI_URL };
  }
}

/**
 * Ask the model for a delay prediction on one order-like context.
 * Always returns a structured object; `source` is 'ai_service' or 'fallback'.
 */
export async function predict(context) {
  try {
    const res = await call('/predict', { method: 'POST', body: context, timeoutMs: 10_000 });
    return { source: 'ai_service', ...res };
  } catch (err) {
    return { source: 'fallback', ...heuristicFallback(context), reason: err.message };
  }
}

export async function predictBatch(contexts) {
  try {
    const res = await call('/predict/batch', { method: 'POST', body: { predictions: contexts }, timeoutMs: 20_000 });
    return { source: 'ai_service', ...res };
  } catch (err) {
    return {
      source: 'fallback',
      predictions: contexts.map((c) => ({ ...c, ...heuristicFallback(c) })),
      reason: err.message,
    };
  }
}

/**
 * Transparent, documented heuristic used ONLY when the Python service is down.
 * It is deliberately simple and is always labelled `source: 'fallback'`.
 * Thresholds mirror the model's documented cut-offs (0.35 / 0.65).
 */
export function heuristicFallback(ctx) {
  const distance = Number(ctx.distance_km) || 0;
  const hour = Number(ctx.hour_of_day ?? (ctx.order_created_at ? new Date(ctx.order_created_at).getHours() : 12));
  const dow = ctx.day_of_week
    ? ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].indexOf(ctx.day_of_week)
    : new Date(ctx.order_created_at || Date.now()).getDay();

  let score = 0.12;
  score += Math.min(0.28, (distance / 40) * 0.28);
  if (hour >= 11 && hour <= 14) score += 0.14;
  if (hour >= 16) score += 0.1;
  if (dow === 5 || dow === 6) score += 0.1;
  if (ctx.traffic_level === 'high') score += 0.1;
  if (ctx.weather === 'rain') score += 0.08;
  if (ctx.weather === 'storm') score += 0.14;
  if (ctx.is_peak_day) score += 0.06;

  const delayProbability = Math.min(0.97, Math.max(0.02, Math.round(score * 1000) / 1000));
  const risk_level = delayProbability >= 0.65 ? 'high' : delayProbability >= 0.35 ? 'medium' : 'low';
  const estimatedDurationMin = Math.round((8 + distance * 2.6 + (Number(ctx.items_count) || 1) * 0.8) * 10) / 10;

  return {
    delay_probability: delayProbability,
    risk_level,
    estimated_duration_min: estimatedDurationMin,
    delay_minutes_estimate: Math.round(delayProbability * 25),
    model_version: 'heuristic-fallback-v1',
    explanation: [
      { feature: 'distance_km', value: distance, contribution: Math.min(0.28, (distance / 40) * 0.28) },
      { feature: 'hour_of_day', value: hour, contribution: hour >= 11 && hour <= 14 ? 0.14 : 0 },
      { feature: 'day_of_week', value: dow, contribution: dow === 5 || dow === 6 ? 0.1 : 0 },
      { feature: 'traffic_level', value: ctx.traffic_level ?? null, contribution: ctx.traffic_level === 'high' ? 0.1 : 0 },
    ],
    top_reasons: [
      'Offline fallback heuristic — the Python AI service was not reachable.',
      `Delivery distance of ${distance || '—'} km increases exposure to traffic delays.`,
      'Delivery falls inside a congested time window.',
    ],
    fallback: true,
  };
}

/** Build the model input from an order row + optional live context. */
export function contextFromOrder(order, { traffic_level = null, weather = null } = {}) {
  const created = order.created_at ? new Date(`${order.created_at.replace(' ', 'T')}Z`) : new Date();
  const hour = Number.isFinite(created.getHours()) ? created.getHours() : 12;
  const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  return {
    order_id: order.id,
    order_number: order.order_number,
    district: order.district,
    distance_km: order.distance_km ?? 0,
    day_of_week: dayNames[created.getDay()],
    hour_of_day: hour,
    order_hour: hour,
    items_count: order.items_count ?? 1,
    vehicle_type: order.vehicle_type || 'motorcycle',
    traffic_level,
    weather,
    is_peak_day: created.getDay() === 5 || created.getDay() === 6 ? 1 : 0,
    service_type: order.service_type || 'same_day',
    operator_experience_years: order.operator_experience_years ?? 3,
    order_created_at: order.created_at,
    promised_at: order.promised_at,
    priority: order.priority,
  };
}

/** Persist a prediction row and return it. */
export function savePrediction(businessId, orderId, result, inputFeatures) {
  const row = get(
    `INSERT INTO predictions (business_id, order_id, model_version, source, delay_probability, risk_level,
        estimated_duration_min, estimated_arrival_at, delay_minutes_estimate, explanation, top_reasons,
        input_features, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?, datetime('now'))
     RETURNING *`,
    [
      businessId,
      orderId ?? null,
      result.model_version || 'unknown',
      result.source === 'fallback' ? 'fallback' : 'ai_service',
      Number(result.delay_probability),
      result.risk_level,
      result.estimated_duration_min ?? null,
      result.estimated_arrival_at ?? null,
      result.delay_minutes_estimate ?? null,
      JSON.stringify(result.explanation || []),
      JSON.stringify(result.top_reasons || []),
      JSON.stringify(inputFeatures || {}),
    ]
  );
  return row;
}

/** Read the most recent prediction for a set of orders (batch UI helper). */
export function latestPredictions(orderIds) {
  if (!orderIds?.length) return [];
  const placeholders = orderIds.map(() => '?').join(',');
  return all(
    `SELECT p.* FROM predictions p
      WHERE p.order_id IN (${placeholders})
        AND p.id = (SELECT MAX(p2.id) FROM predictions p2 WHERE p2.order_id = p.order_id)`,
    orderIds
  );
}

export default { health, modelInfo, eda, predict, predictBatch, heuristicFallback, contextFromOrder, aiBaseUrl, latestPredictions };
