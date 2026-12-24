import { all, get, run } from '../db/index.js';
import { predict, predictBatch, contextFromOrder, savePrediction, health, modelInfo, eda, aiBaseUrl } from '../services/aiClient.js';
import { HttpError, fail, asNumber, oneOf, RISK_LEVELS } from '../services/validate.js';

/**
 * AI delivery-delay prediction endpoints.
 * The model lives in the Python service; this module proxies, persists and
 * exposes its explanations. Nothing here fabricates a score.
 */
export default async function predictionRoutes(app) {
  const auth = { preHandler: [app.authenticate] };
  const manager = { preHandler: [app.authenticate, app.requireRole('manager', 'admin')] };

  // ------------------------------------------------------- service status
  app.get('/api/predictions/status', auth, async () => {
    const [h, info] = await Promise.all([health(), modelInfo()]);
    return {
      service_url: aiBaseUrl(),
      reachable: h.status === 'ok',
      health: h,
      model: info,
      mode: h.status === 'ok' ? 'ai_service' : 'offline_fallback',
      notice:
        h.status === 'ok'
          ? 'Live predictions served by the Python ML service.'
          : 'Python AI service unreachable — responses are labelled "fallback" and use the documented offline heuristic.',
    };
  });

  // ------------------------------------------------------ EDA / dataset
  app.get('/api/predictions/eda', auth, async () => eda());

  // --------------------------------------------------- model information
  app.get('/api/predictions/model', auth, async () => modelInfo({ fresh: true }));

  // --------------------------------------------- ad-hoc single prediction
  app.post('/api/predictions/predict', auth, async (request) => {
    const b = request.body || {};
    let context;

    if (b.order_id) {
      const order = get('SELECT * FROM orders WHERE id = ? AND business_id = ?', [Number(b.order_id), request.user.business_id]);
      if (!order) throw new HttpError(404, 'Order not found');
      context = contextFromOrder(order, { traffic_level: b.traffic_level, weather: b.weather });
    } else {
      context = {
        district: b.district || 'Tunis',
        distance_km: asNumber(b.distance_km, 'distance_km', { min: 0, max: 200 }),
        day_of_week: b.day_of_week || 'Monday',
        hour_of_day: asNumber(b.hour_of_day, 'hour_of_day', { min: 0, max: 23 }),
        order_hour: asNumber(b.order_hour ?? b.hour_of_day, 'order_hour', { min: 0, max: 23, optional: true }) ?? b.hour_of_day,
        items_count: asNumber(b.items_count, 'items_count', { min: 1, max: 200, optional: true }) ?? 1,
        vehicle_type: b.vehicle_type || 'motorcycle',
        traffic_level: b.traffic_level || null,
        weather: b.weather || null,
        is_peak_day: b.is_peak_day ? 1 : 0,
        service_type: b.service_type || 'same_day',
        operator_experience_years: asNumber(b.operator_experience_years, 'operator_experience_years', { min: 0, max: 40, optional: true }) ?? 3,
        order_created_at: b.order_created_at || new Date().toISOString(),
        promised_at: b.promised_at || null,
      };
      if (!context.order_created_at) fail(400, 'order_created_at is required when no order_id is given');
    }

    const result = await predict(context);

    // persist only for real orders
    if (b.order_id) savePrediction(request.user.business_id, Number(b.order_id), result, context);

    return {
      prediction: result,
      context,
      generated_at: new Date().toISOString(),
      disclaimer:
        result.source === 'fallback'
          ? 'AI service offline — this is the documented fallback heuristic, not a model output.'
          : 'Output of the trained scikit-learn model (bundled training dataset, see Model Report).',
    };
  });

  // ------------------------------------------------------------- listing
  app.get('/api/predictions', auth, async (request) => {
    const q = request.query || {};
    const where = ['p.business_id = ?'];
    const params = [request.user.business_id];
    if (q.risk) { where.push('p.risk_level = ?'); params.push(oneOf(q.risk, RISK_LEVELS, 'risk')); }
    if (q.source) { where.push('p.source = ?'); params.push(String(q.source)); }
    if (q.order_id) { where.push('p.order_id = ?'); params.push(Number(q.order_id)); }

    const rows = all(
      `SELECT p.*, o.order_number, o.customer_name, o.district, o.status AS order_status,
              o.promised_at, o.distance_km, o.priority
         FROM predictions p
         LEFT JOIN orders o ON o.id = p.order_id
        WHERE ${where.join(' AND ')}
        ORDER BY p.created_at DESC
        LIMIT ?`,
      [...params, Math.min(Number(q.limit) || 60, 300)]
    );
    return { predictions: rows.map((r) => ({ ...r, explanation: parse(r.explanation), top_reasons: parse(r.top_reasons) })) };
  });

  // ------------------------------------------------------- latest for all
  app.get('/api/predictions/latest', auth, async (request) => {
    const rows = all(
      `SELECT p.*, o.order_number, o.customer_name, o.district, o.status AS order_status
         FROM predictions p
         JOIN orders o ON o.id = p.order_id
        WHERE p.business_id = ? AND p.id = (SELECT MAX(p2.id) FROM predictions p2 WHERE p2.order_id = p.order_id)
        ORDER BY p.created_at DESC LIMIT 200`,
      [request.user.business_id]
    );
    return { predictions: rows.map((r) => ({ ...r, explanation: parse(r.explanation), top_reasons: parse(r.top_reasons) })) };
  });

  // ------------------------------------------------------- re-predict one
  app.post('/api/predictions/order/:orderId', manager, async (request) => {
    const orderId = Number(request.params.orderId);
    const order = get('SELECT * FROM orders WHERE id = ? AND business_id = ?', [orderId, request.user.business_id]);
    if (!order) throw new HttpError(404, 'Order not found');
    const context = contextFromOrder(order, { traffic_level: request.body?.traffic_level, weather: request.body?.weather });
    const result = await predict(context);
    const saved = savePrediction(request.user.business_id, orderId, result, context);
    return { prediction: { ...result }, stored: saved };
  });

  // --------------------------------------------------- batch back-fill
  // Runs the model over every order that has no prediction yet (or all of
  // them with ?all=true). Used by the "Sync with AI model" button.
  app.post('/api/predictions/backfill', manager, async (request) => {
    const b = request.user.business_id;
    const allFlag = request.body?.all === true || request.query?.all === 'true';
    const limit = Math.min(Number(request.body?.limit || request.query?.limit) || 200, 1000);

    const orders = allFlag
      ? all('SELECT * FROM orders WHERE business_id = ? ORDER BY id LIMIT ?', [b, limit])
      : all(
          `SELECT * FROM orders WHERE business_id = ? AND id NOT IN (SELECT order_id FROM predictions WHERE order_id IS NOT NULL)
            ORDER BY id LIMIT ?`,
          [b, limit]
        );

    if (!orders.length) return { processed: 0, message: 'Every order already has a prediction.' };

    const contexts = orders.map((o) => contextFromOrder(o));
    const batch = await predictBatch(contexts);
    const results = batch.predictions || [];

    let stored = 0;
    run('BEGIN');
    try {
      results.forEach((res, i) => {
        if (res && res.delay_probability !== undefined) {
          savePrediction(b, orders[i].id, res, contexts[i]);
          stored++;
        }
      });
      run('COMMIT');
    } catch (err) {
      run('ROLLBACK');
      throw err;
    }

    return {
      processed: orders.length,
      stored,
      source: batch.source,
      reason: batch.reason,
      notice:
        batch.source === 'fallback'
          ? 'AI service offline — fallback heuristic used and labelled in the database.'
          : 'Predictions generated by the trained model.',
    };
  });

  // ------------------------------------------------------- explanations
  app.get('/api/predictions/insights', auth, async (request) => {
    const b = request.user.business_id;
    const riskByDistrict = all(
      `SELECT o.district,
              COUNT(*) AS orders,
              ROUND(AVG(p.delay_probability),3) AS avg_risk,
              SUM(CASE WHEN p.risk_level = 'high' THEN 1 ELSE 0 END) AS high_risk
         FROM predictions p JOIN orders o ON o.id = p.order_id
        WHERE p.business_id = ? AND p.id = (SELECT MAX(p2.id) FROM predictions p2 WHERE p2.order_id = p.order_id)
        GROUP BY o.district HAVING orders >= 3
        ORDER BY avg_risk DESC LIMIT 10`,
      [b]
    );
    const riskByHour = all(
      `SELECT CAST(strftime('%H', o.created_at) AS INTEGER) AS hour,
              COUNT(*) AS orders, ROUND(AVG(p.delay_probability),3) AS avg_risk
         FROM predictions p JOIN orders o ON o.id = p.order_id
        WHERE p.business_id = ? AND p.id = (SELECT MAX(p2.id) FROM predictions p2 WHERE p2.order_id = p.order_id)
        GROUP BY hour ORDER BY hour`,
      [b]
    );
    const riskByDistance = all(
      `SELECT CASE WHEN o.distance_km < 3 THEN '< 3 km'
                   WHEN o.distance_km < 8 THEN '3–8 km'
                   WHEN o.distance_km < 15 THEN '8–15 km'
                   ELSE '15 km +' END AS bucket,
              COUNT(*) AS orders, ROUND(AVG(p.delay_probability),3) AS avg_risk
         FROM predictions p JOIN orders o ON o.id = p.order_id
        WHERE p.business_id = ? AND p.id = (SELECT MAX(p2.id) FROM predictions p2 WHERE p2.order_id = p.order_id)
        GROUP BY bucket ORDER BY orders DESC`,
      [b]
    );
    return { riskByDistrict, riskByHour, riskByDistance };
  });
}

function parse(json) {
  if (json == null) return null;
  if (typeof json === 'object') return json;
  try { return JSON.parse(json); } catch { return null; }
}
