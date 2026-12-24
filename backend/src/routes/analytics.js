import { all, get } from '../db/index.js';

/** Performance analytics: interactive business visualisations. */
export default async function analyticsRoutes(app) {
  const auth = { preHandler: [app.authenticate] };

  app.get('/api/analytics/overview', auth, async (request) => {
    const b = request.user.business_id;
    const from = request.query.from ? String(request.query.from) : '2000-01-01';
    const to = request.query.to ? String(request.query.to) : '2100-01-01';

    const success = get(
      `SELECT COUNT(*) AS total,
              SUM(CASE WHEN status = 'delivered' THEN 1 ELSE 0 END) AS delivered,
              SUM(CASE WHEN status = 'delayed' THEN 1 ELSE 0 END) AS delayed,
              SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled,
              SUM(CASE WHEN status IN ('pending','scheduled','in_progress') THEN 1 ELSE 0 END) AS open
         FROM orders WHERE business_id = ? AND order_date BETWEEN ? AND ?`,
      [b, from, to]
    );
    const settled = Number(success.delivered) + Number(success.delayed);
    const successRate = settled ? Math.round((Number(success.delivered) / settled) * 1000) / 10 : 0;

    const durationStats = get(
      `SELECT ROUND(AVG(dur),1) AS avg, ROUND(MIN(dur),1) AS min, ROUND(MAX(dur),1) AS max,
              COUNT(*) AS n
         FROM (SELECT (julianday(delivered_at) - julianday(created_at)) * 1440 AS dur
                 FROM orders WHERE business_id = ? AND delivered_at IS NOT NULL AND order_date BETWEEN ? AND ?)`,
      [b, from, to]
    );

    const distanceStats = get(
      `SELECT ROUND(AVG(distance_km),2) AS avg, ROUND(SUM(distance_km),1) AS total, COUNT(*) AS n
         FROM orders WHERE business_id = ? AND distance_km IS NOT NULL AND order_date BETWEEN ? AND ?`,
      [b, from, to]
    );

    // delay distribution buckets
    const delayDistribution = all(
      `SELECT CASE
                 WHEN lateness <= 0 THEN 'On time'
                 WHEN lateness <= 15 THEN '1–15 min late'
                 WHEN lateness <= 45 THEN '16–45 min late'
                 WHEN lateness <= 90 THEN '46–90 min late'
                 ELSE '90+ min late'
               END AS bucket,
              COUNT(*) AS count
         FROM (SELECT (julianday(delivered_at) - julianday(promised_at)) * 1440 AS lateness
                 FROM orders
                WHERE business_id = ? AND delivered_at IS NOT NULL AND promised_at IS NOT NULL
                  AND order_date BETWEEN ? AND ?)
        GROUP BY bucket ORDER BY count DESC`,
      [b, from, to]
    );

    // performance over time (per ISO week)
    const overTime = all(
      `SELECT strftime('%Y-%W', order_date) AS period,
              COUNT(*) AS total,
              SUM(CASE WHEN status='delivered' THEN 1 ELSE 0 END) AS delivered,
              SUM(CASE WHEN status='delayed' THEN 1 ELSE 0 END) AS delayed,
              ROUND(AVG(distance_km),2) AS avg_distance,
              ROUND(AVG((julianday(delivered_at) - julianday(created_at)) * 1440),1) AS avg_duration
         FROM orders WHERE business_id = ? AND order_date BETWEEN ? AND ?
        GROUP BY period ORDER BY period`,
      [b, from, to]
    );

    // geographic distribution
    const geographic = all(
      `SELECT district, COUNT(*) AS count,
              SUM(CASE WHEN status='delayed' THEN 1 ELSE 0 END) AS delayed,
              ROUND(AVG(distance_km),2) AS avg_distance,
              ROUND(AVG(latitude),5) AS avg_lat, ROUND(AVG(longitude),5) AS avg_lng
         FROM orders WHERE business_id = ? AND district IS NOT NULL AND order_date BETWEEN ? AND ?
        GROUP BY district ORDER BY count DESC`,
      [b, from, to]
    );

    // operator comparison
    const operators = all(
      `SELECT op.name, op.vehicle_type,
              COUNT(o.id) AS total,
              SUM(CASE WHEN o.status='delivered' THEN 1 ELSE 0 END) AS delivered,
              SUM(CASE WHEN o.status='delayed' THEN 1 ELSE 0 END) AS delayed,
              ROUND(AVG(o.distance_km),2) AS avg_distance,
              ROUND(AVG(CASE WHEN o.delivered_at IS NOT NULL AND o.promised_at IS NOT NULL
                        THEN (julianday(o.delivered_at) - julianday(o.promised_at)) * 1440 END),1) AS avg_lateness_min
         FROM delivery_operators op
         LEFT JOIN orders o ON o.assigned_operator_id = op.id AND o.order_date BETWEEN ? AND ?
        WHERE op.business_id = ?
        GROUP BY op.id ORDER BY total DESC`,
      [from, to, b]
    );

    // route optimisation savings
    const routeSavings = all(
      `SELECT route_date, original_distance_km, optimized_distance_km, distance_saved_km,
              distance_reduction_pct, estimated_savings_min, optimization_method, name
         FROM routes WHERE business_id = ? AND route_date BETWEEN ? AND ?
        ORDER BY route_date DESC LIMIT 60`,
      [b, from, to]
    );
    const agg = get(
      `SELECT COUNT(*) AS routes, ROUND(SUM(original_distance_km),1) AS original_km,
              ROUND(SUM(optimized_distance_km),1) AS optimized_km,
              ROUND(SUM(distance_saved_km),1) AS saved_km,
              ROUND(SUM(estimated_savings_min),1) AS saved_min
         FROM routes WHERE business_id = ? AND route_date BETWEEN ? AND ? AND status <> 'cancelled'`,
      [b, from, to]
    );
    const savedPct = agg.original_km > 0 ? Math.round((agg.saved_km / agg.original_km) * 1000) / 10 : 0;

    // delay risk vs outcome (model evaluation inside the product)
    const riskVsOutcome = all(
      `SELECT p.risk_level,
              COUNT(*) AS predictions,
              SUM(CASE WHEN o.status = 'delayed' THEN 1 ELSE 0 END) AS actually_delayed,
              ROUND(AVG(p.delay_probability),3) AS avg_predicted_risk
         FROM predictions p JOIN orders o ON o.id = p.order_id
        WHERE p.business_id = ? AND p.id = (SELECT MAX(p2.id) FROM predictions p2 WHERE p2.order_id = p.order_id)
        GROUP BY p.risk_level`,
      [b]
    );

    // savings estimate
    const settings = Object.fromEntries(all('SELECT key, value FROM settings WHERE business_id = ?', [b]).map((r) => [r.key, r.value]));
    const fuelTnd = ((agg.saved_km || 0) / 100) * (Number(settings.avg_fuel_consumption_l_per_100km) || 4.5) * (Number(settings.fuel_price_tnd_per_liter) || 2.35);
    const labourTnd = ((agg.saved_min || 0) / 60) * (Number(settings.operator_hourly_cost_tnd) || 14.5);

    return {
      range: { from, to },
      success: { ...success, success_rate_pct: successRate, settled },
      duration: durationStats,
      distance: distanceStats,
      delayDistribution,
      overTime,
      geographic,
      operators,
      routes: {
        list: routeSavings,
        aggregate: { ...agg, distance_reduction_pct: savedPct },
        estimated_savings_tnd: Math.round((fuelTnd + labourTnd) * 100) / 100,
        breakdown: { fuel_tnd: Math.round(fuelTnd * 100) / 100, labour_tnd: Math.round(labourTnd * 100) / 100 },
        disclaimer: 'Estimated from route savings × configured unit costs. An estimate, not an audited financial figure.',
      },
      riskVsOutcome,
    };
  });

  // KPI trend used by the analytics page
  app.get('/api/analytics/kpis', auth, async (request) => {
    const b = request.user.business_id;
    const days = Math.min(Number(request.query.days) || 90, 365);
    const rows = all(
      `SELECT order_date AS date,
              COUNT(*) AS orders,
              SUM(CASE WHEN status='delivered' THEN 1 ELSE 0 END) AS delivered,
              SUM(CASE WHEN status='delayed' THEN 1 ELSE 0 END) AS delayed,
              ROUND(AVG(distance_km),2) AS avg_distance
         FROM orders
        WHERE business_id = ? AND order_date >= date('now', ?)
        GROUP BY order_date ORDER BY order_date`,
      [b, `-${days} days`]
    );
    // rolling on-time percentage
    let deliveredCount = 0;
    let onTime = 0;
    const withRate = rows.map((r) => {
      deliveredCount += r.delivered;
      return r;
    });
    const onTimeRows = all(
      `SELECT order_date, COUNT(*) AS on_time
         FROM orders
        WHERE business_id = ? AND order_date >= date('now', ?) AND status='delivered'
          AND delivered_at IS NOT NULL AND promised_at IS NOT NULL
          AND julianday(delivered_at) <= julianday(promised_at)
        GROUP BY order_date`,
      [b, `-${days} days`]
    );
    const onTimeMap = Object.fromEntries(onTimeRows.map((r) => [r.order_date, r.on_time]));
    return {
      series: withRate.map((r) => ({
        ...r,
        on_time: onTimeMap[r.date] || 0,
        on_time_pct: r.delivered ? Math.round(((onTimeMap[r.date] || 0) / r.delivered) * 1000) / 10 : null,
      })),
      note: 'daily aggregates for the selected window',
    };
  });

  // Dataset-level EDA used by the analytics page (from the Python service)
  app.get('/api/analytics/dataset', auth, async (request) => {
    const b = request.user.business_id;
    const durationBuckets = all(
      `SELECT CASE WHEN duration_min < 15 THEN '< 15 min'
                   WHEN duration_min < 30 THEN '15–30 min'
                   WHEN duration_min < 60 THEN '30–60 min'
                   ELSE '60+ min' END AS bucket,
              COUNT(*) AS count
         FROM historical_deliveries WHERE business_id = ? AND duration_min IS NOT NULL
        GROUP BY bucket ORDER BY count DESC`,
      [b]
    );
    const distanceBuckets = all(
      `SELECT CASE WHEN distance_km < 3 THEN '< 3 km'
                   WHEN distance_km < 8 THEN '3–8 km'
                   WHEN distance_km < 15 THEN '8–15 km'
                   ELSE '15+ km' END AS bucket,
              COUNT(*) AS count
         FROM historical_deliveries WHERE business_id = ? AND distance_km IS NOT NULL
        GROUP BY bucket ORDER BY count DESC`,
      [b]
    );
    const delayByService = all(
      `SELECT service_type, COUNT(*) AS count, SUM(is_delayed) AS delayed,
              ROUND(AVG(duration_min),1) AS avg_duration
         FROM historical_deliveries WHERE business_id = ? AND service_type IS NOT NULL
        GROUP BY service_type ORDER BY count DESC`,
      [b]
    );
    return { durationBuckets, distanceBuckets, delayByService };
  });
}
