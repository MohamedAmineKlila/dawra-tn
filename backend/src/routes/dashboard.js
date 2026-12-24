import { all, get } from '../db/index.js';

/** Main dashboard: KPIs, charts, recent activity and alerts. */
export default async function dashboardRoutes(app) {
  const auth = { preHandler: [app.authenticate] };

  app.get('/api/dashboard/summary', auth, async (request) => {
    const b = request.user.business_id;
    const totals = get(
      `SELECT COUNT(*) AS total_deliveries,
              SUM(CASE WHEN status = 'delivered' THEN 1 ELSE 0 END) AS completed,
              SUM(CASE WHEN status IN ('pending','scheduled','in_progress') THEN 1 ELSE 0 END) AS pending,
              SUM(CASE WHEN status = 'delayed' THEN 1 ELSE 0 END) AS delayed,
              SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled,
              SUM(CASE WHEN status = 'in_progress' THEN 1 ELSE 0 END) AS in_progress,
              AVG(distance_km) AS avg_distance_km,
              SUM(COALESCE(distance_km,0)) AS total_distance_km,
              AVG(CASE WHEN status = 'delivered' AND delivered_at IS NOT NULL AND created_at IS NOT NULL
                       THEN (julianday(delivered_at) - julianday(created_at)) * 1440 END) AS avg_duration_min
         FROM orders WHERE business_id = ?`,
      [b]
    );

    const settled = (totals.completed || 0) + (totals.delayed || 0);
    const onTime = Number(
      get(
        `SELECT COUNT(*) c FROM orders
          WHERE business_id = ? AND status = 'delivered' AND delivered_at IS NOT NULL AND promised_at IS NOT NULL
            AND julianday(delivered_at) <= julianday(promised_at)`,
        [b]
      ).c
    );
    const onTimePct = settled > 0 ? Math.round((onTime / settled) * 1000) / 10 : 0;

    // ---- estimated operational savings (clearly labelled as an estimate) ----
    const settings = Object.fromEntries(all('SELECT key, value FROM settings WHERE business_id = ?', [b]).map((r) => [r.key, r.value]));
    const routeSavings = get(
      `SELECT COALESCE(SUM(distance_saved_km),0) km, COALESCE(SUM(estimated_savings_min),0) min, COUNT(*) routes
         FROM routes WHERE business_id = ? AND status <> 'cancelled'`,
      [b]
    );
    const fuelPer100 = Number(settings.avg_fuel_consumption_l_per_100km) || 4.5;
    const fuelPrice = Number(settings.fuel_price_tnd_per_liter) || 2.35;
    const hourlyCost = Number(settings.operator_hourly_cost_tnd) || 14.5;
    const savedFuelTnd = (routeSavings.km / 100) * fuelPer100 * fuelPrice;
    const savedLabourTnd = (routeSavings.min / 60) * hourlyCost;

    // ---- trend: last 8 weeks ----
    const trend = all(
      `SELECT strftime('%Y-%W', order_date) AS week,
              COUNT(*) AS total,
              SUM(CASE WHEN status = 'delivered' THEN 1 ELSE 0 END) AS completed,
              SUM(CASE WHEN status = 'delayed' THEN 1 ELSE 0 END) AS delayed
         FROM orders
        WHERE business_id = ? AND order_date >= date('now','-56 days')
        GROUP BY week ORDER BY week`,
      [b]
    );

    // ---- status split ----
    const statusSplit = all(
      'SELECT status, COUNT(*) AS count FROM orders WHERE business_id = ? GROUP BY status',
      [b]
    );

    // ---- district performance ----
    const byDistrict = all(
      `SELECT district, COUNT(*) AS total,
              SUM(CASE WHEN status='delayed' THEN 1 ELSE 0 END) AS delayed,
              ROUND(AVG(distance_km),2) AS avg_distance
         FROM orders WHERE business_id = ? AND district IS NOT NULL
        GROUP BY district HAVING total >= 3 ORDER BY total DESC LIMIT 8`,
      [b]
    );

    // ---- recent activity ----
    const recentOrders = all(
      `SELECT id, order_number, customer_name, district, status, priority, promised_at, distance_km, created_at
         FROM orders WHERE business_id = ? ORDER BY created_at DESC LIMIT 6`,
      [b]
    );
    const recentRoutes = all(
      `SELECT id, name, route_date, optimized_distance_km, distance_reduction_pct, status
         FROM routes WHERE business_id = ? ORDER BY created_at DESC LIMIT 4`,
      [b]
    );

    // ---- alerts ----
    const delayAlerts = all(
      `SELECT id, order_number, customer_name, district, promised_at, status, priority
         FROM orders
        WHERE business_id = ? AND (status = 'delayed'
              OR (promised_at IS NOT NULL AND status IN ('pending','scheduled','in_progress')
                  AND datetime(promised_at) < datetime('now')))
        ORDER BY promised_at ASC LIMIT 8`,
      [b]
    );
    const unreadNotifications = Number(
      get('SELECT COUNT(*) c FROM notifications WHERE business_id = ? AND is_read = 0', [b]).c
    );

    // ---- prediction risk distribution ----
    const riskSplit = all(
      `SELECT risk_level, COUNT(*) AS count FROM predictions
        WHERE business_id = ? AND id IN (SELECT MAX(id) FROM predictions WHERE business_id = ? GROUP BY order_id)
        GROUP BY risk_level`,
      [b, b]
    );

    const highRiskCount = riskSplit.find((r) => r.risk_level === 'high')?.count || 0;
    const mediumRiskCount = riskSplit.find((r) => r.risk_level === 'medium')?.count || 0;

    return {
      kpis: {
        total_deliveries: Number(totals.total_deliveries || 0),
        completed: Number(totals.completed || 0),
        pending: Number(totals.pending || 0),
        delayed: Number(totals.delayed || 0),
        cancelled: Number(totals.cancelled || 0),
        in_progress: Number(totals.in_progress || 0),
        on_time_pct: onTimePct,
        avg_duration_min: Math.round(Number(totals.avg_duration_min || 0) * 10) / 10,
        total_distance_km: Math.round(Number(totals.total_distance_km || 0) * 10) / 10,
        avg_distance_km: Math.round(Number(totals.avg_distance_km || 0) * 10) / 10,
        optimised_distance_saved_km: Math.round(routeSavings.km * 10) / 10,
        optimised_time_saved_min: Math.round(routeSavings.min * 10) / 10,
        routes_optimised: Number(routeSavings.routes || 0),
        estimated_savings_tnd: Math.round((savedFuelTnd + savedLabourTnd) * 100) / 100,
        savings_breakdown: {
          fuel_tnd: Math.round(savedFuelTnd * 100) / 100,
          labour_tnd: Math.round(savedLabourTnd * 100) / 100,
          disclaimer: 'Estimated from optimised-route savings × configured fuel and labour costs. Not an audited financial figure.',
        },
        high_risk_orders: Number(highRiskCount),
        medium_risk_orders: Number(mediumRiskCount),
        unread_notifications: unreadNotifications,
      },
      charts: { trend, statusSplit, byDistrict, riskSplit },
      recent: { orders: recentOrders, routes: recentRoutes },
      alerts: { delays: delayAlerts },
    };
  });

  // Recent global activity feed
  app.get('/api/dashboard/activity', auth, async (request) => {
    const b = request.user.business_id;
    const orders = all(
      `SELECT 'order' AS kind, order_number AS ref, customer_name AS label, status, created_at AS at, id
         FROM orders WHERE business_id = ? ORDER BY created_at DESC LIMIT 20`,
      [b]
    );
    const routes = all(
      `SELECT 'route' AS kind, name AS ref, route_date AS label, status, created_at AS at, id
         FROM routes WHERE business_id = ? ORDER BY created_at DESC LIMIT 20`,
      [b]
    );
    const merged = [...orders, ...routes].sort((a, z) => String(z.at).localeCompare(String(a.at))).slice(0, 14);
    return { activity: merged };
  });
}
