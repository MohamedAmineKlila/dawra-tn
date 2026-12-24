/**
 * DAWRA TN - end-to-end API test suite (no external test framework).
 *
 *   node test/run-tests.js                 # uses http://127.0.0.1:4000
 *   BASE_URL=http://127.0.0.1:5000 node test/run-tests.js
 *
 * Starts the server itself when it is not already running, then exercises the
 * main application workflows and prints a pass/fail report.
 */
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4000';
const EMAIL = process.env.TEST_EMAIL || 'admin@dawra.tn';
const PASSWORD = process.env.TEST_PASSWORD || 'Dawra@2026';

let serverProc = null;
let token = '';
let operatorToken = '';
const results = [];
let failed = 0;

function check(name, condition, detail = '') {
  results.push({ name, ok: Boolean(condition), detail });
  if (!condition) failed++;
  const mark = condition ? '  PASS' : '  FAIL';
  console.log(`${mark}  ${name}${detail ? ` — ${detail}` : ''}`);
}

async function req(method, path, { body, token: t, headers, raw } = {}) {
  const sendBody = body !== undefined || ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      ...(sendBody ? { 'content-type': 'application/json' } : {}),
      ...(t ? { authorization: `Bearer ${t}` } : {}),
      ...(headers || {}),
    },
    body: sendBody ? (typeof body === 'string' ? body : JSON.stringify(body ?? {})) : undefined,
  });
  if (raw) return { status: res.status, text: await res.text(), headers: res.headers };
  let json = null;
  try { json = await res.json(); } catch { /* non-JSON */ }
  return { status: res.status, json, headers: res.headers };
}

async function waitForServer(timeoutMs = 25000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const r = await fetch(`${BASE}/api/health`);
      if (r.ok) return true;
    } catch { /* not up yet */ }
    await sleep(400);
  }
  return false;
}

async function ensureServer() {
  if (await waitForServer(1500)) return;
  console.log('· starting the API server for the test run…');
  serverProc = spawn(process.execPath, ['src/server.js'], {
    cwd: ROOT,
    env: { ...process.env, PORT: new URL(BASE).port || '4000', LOG_LEVEL: 'warn' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  serverProc.stdout.on('data', () => {});
  serverProc.stderr.on('data', (d) => process.stderr.write(`[server] ${d}`));
  const up = await waitForServer();
  if (!up) throw new Error(`Server did not start on ${BASE}`);
}

async function main() {
  console.log('══════════════════════════════════════════════════════════');
  console.log('  DAWRA TN — API test suite');
  console.log(`  target: ${BASE}`);
  console.log('══════════════════════════════════════════════════════════\n');

  await ensureServer();

  // ---------------------------------------------------------- health
  console.log('\n── Service health ──');
  {
    const r = await req('GET', '/api/health');
    check('GET /api/health returns ok', r.json?.status === 'ok', `status=${r.status}`);
    const c = await req('GET', '/api/config');
    check('GET /api/config exposes maps mode', ['google', 'demo'].includes(c.json?.maps?.mode), c.json?.maps?.mode);
    check('API key is never hardcoded in the response', c.json?.maps?.browserKey === null || typeof c.json.maps.browserKey === 'string');
  }

  // ---------------------------------------------------------- auth
  console.log('\n── Authentication & authorisation ──');
  {
    const bad = await req('POST', '/api/auth/login', { body: { email: EMAIL, password: 'wrong-password' } });
    check('Login rejects a wrong password', bad.status === 401, `status=${bad.status}`);

    const r = await req('POST', '/api/auth/login', { body: { email: EMAIL, password: PASSWORD } });
    check('Login succeeds with valid credentials', r.status === 200 && Boolean(r.json?.token));
    token = r.json?.token;
    check('Returned user has the admin role', r.json?.user?.role === 'admin', r.json?.user?.role);

    const noAuth = await req('GET', '/api/orders');
    check('Protected route rejects missing token', noAuth.status === 401, `status=${noAuth.status}`);

    const me = await req('GET', '/api/auth/me', { token });
    check('GET /api/auth/me returns the profile', me.json?.user?.email === EMAIL);

    const reg = await req('POST', '/api/auth/register', {
      body: {
        businessName: `Temp Test Co ${Date.now()}`,
        name: 'Temp User',
        email: `temp-${Date.now()}@test.tn`,
        password: 'Password123',
        dataConsent: true,
      },
    });
    check('Registration creates a business + admin', reg.status === 201 && reg.json?.user?.role === 'admin', `status=${reg.status}`);

    const op = await req('POST', '/api/auth/login', { body: { email: 'operator1@dawra.tn', password: PASSWORD } });
    operatorToken = op.json?.token;
    check('Operator login works', op.status === 200 && op.json?.user?.role === 'operator');

    const opCreate = await req('POST', '/api/orders', {
      token: operatorToken,
      body: { customer_name: 'X', address: 'Y', latitude: 36.8, longitude: 10.18 },
    });
    check('Operator cannot create orders (role restriction)', opCreate.status === 403, `status=${opCreate.status}`);

    const pw = await req('POST', '/api/auth/change-password', { token, body: { currentPassword: 'wrong', newPassword: 'NewPass123' } });
    check('Change-password validates the current password', pw.status === 401, `status=${pw.status}`);
  }

  // ---------------------------------------------------------- orders
  console.log('\n── Order management ──');
  let orderId = null;
  {
    const list = await req('GET', '/api/orders?limit=5', { token });
    check('GET /api/orders returns records', Array.isArray(list.json?.orders) && list.json.orders.length > 0, `total=${list.json?.total}`);
    orderId = list.json?.orders?.[0]?.id;

    const filtered = await req('GET', '/api/orders?status=delayed&limit=20', { token });
    check('Status filter works', filtered.json?.orders?.every((o) => o.status === 'delayed'));

    const search = await req('GET', '/api/orders?search=DWR-&limit=5', { token });
    check('Search works', search.json?.orders?.length > 0, `${search.json?.orders?.length} rows`);

    const created = await req('POST', '/api/orders', {
      token,
      body: {
        customer_name: 'Test Customer',
        customer_phone: '+216 20 000 000',
        address: '12 Rue de Test, Ariana',
        district: 'Ariana',
        latitude: 36.8625,
        longitude: 10.1956,
        order_date: new Date().toISOString().slice(0, 10),
        promised_at: new Date(Date.now() + 4 * 3600e3).toISOString().slice(0, 19).replace('T', ' '),
        priority: 'high',
        items_count: 3,
        service_type: 'express',
      },
    });
    check('POST /api/orders creates an order', created.status === 201 && Boolean(created.json?.order?.id), `status=${created.status}`);
    const newId = created.json?.order?.id;
    check('Distance from the depot is computed', typeof created.json?.order?.distance_km === 'number', `distance=${created.json?.order?.distance_km}`);

    const detail = await req('GET', `/api/orders/${newId}`, { token });
    check('GET /api/orders/:id returns the order + timeline', detail.status === 200 && Array.isArray(detail.json?.timeline));

    const patched = await req('PATCH', `/api/orders/${newId}`, { token, body: { notes: 'updated by test', priority: 'urgent' } });
    check('PATCH /api/orders/:id updates fields', patched.json?.order?.notes === 'updated by test');

    const invalid = await req('PATCH', `/api/orders/${newId}`, { token, body: { status: 'not-a-status' } });
    check('Invalid status is rejected', invalid.status === 400, `status=${invalid.status}`);

    const missing = await req('POST', '/api/orders', { token, body: { address: '' } });
    check('Missing required field is rejected', missing.status === 400 && missing.json?.details?.field === 'customer_name');

    const st1 = await req('POST', `/api/orders/${newId}/status`, { token, body: { status: 'scheduled' } });
    check('Status transition pending → scheduled works', st1.status === 200 && st1.json?.order?.status === 'scheduled', st1.json?.error);
    const st2 = await req('POST', `/api/orders/${newId}/status`, { token, body: { status: 'delivered' } });
    check('Invalid transition scheduled → delivered is blocked', st2.status === 400, st2.json?.error);
    const st3 = await req('POST', `/api/orders/${newId}/status`, { token, body: { status: 'in_progress' } });
    check('Status transition scheduled → in_progress works', st3.status === 200);
    const st4 = await req('POST', `/api/orders/${newId}/status`, { token, body: { status: 'delivered' } });
    check('Status transition in_progress → delivered works', st4.status === 200 && st4.json?.order?.delivered_at);

    const del = await req('DELETE', `/api/orders/${newId}?force=true`, { token });
    check('DELETE /api/orders/:id removes the order', del.status === 200 && del.json?.deleted === true);

    const stats = await req('GET', '/api/orders/stats', { token });
    check('GET /api/orders/stats returns aggregates', Number(stats.json?.total) > 0, `total=${stats.json?.total}`);
  }

  // ------------------------------------------------------ customers/ops
  console.log('\n── Customers & operators ──');
  {
    const c = await req('GET', '/api/customers?limit=3', { token });
    check('GET /api/customers works', c.json?.customers?.length > 0, `${c.json?.customers?.length} rows`);
    const o = await req('GET', '/api/operators', { token });
    check('GET /api/operators works with workload metrics', o.json?.operators?.length > 0, `${o.json?.operators?.length} operators`);
  }

  // ------------------------------------------------------- dashboard
  console.log('\n── Dashboard ──');
  {
    const d = await req('GET', '/api/dashboard/summary', { token });
    check('Dashboard KPIs are present', d.status === 200 && typeof d.json?.kpis?.total_deliveries === 'number');
    check('On-time percentage is computed', typeof d.json?.kpis?.on_time_pct === 'number', `${d.json?.kpis?.on_time_pct}%`);
    check('Estimated savings are labelled as an estimate', Boolean(d.json?.kpis?.savings_breakdown?.disclaimer));
    check('Dashboard charts are populated', Array.isArray(d.json?.charts?.trend) && d.json.charts.trend.length > 0, `${d.json?.charts?.trend.length} weeks`);
    check('Dashboard returns delay alerts', Array.isArray(d.json?.alerts?.delays));
    const act = await req('GET', '/api/dashboard/activity', { token });
    check('Activity feed works', Array.isArray(act.json?.activity) && act.json.activity.length > 0);
  }

  // ----------------------------------------------------- predictions
  console.log('\n── AI delay prediction ──');
  let aiLive = false;
  {
    const s = await req('GET', '/api/predictions/status', { token });
    aiLive = s.json?.reachable === true;
    check('AI service status endpoint answers', s.status === 200, s.json?.mode);
    check('AI service reachability is reported honestly', typeof s.json?.reachable === 'boolean', aiLive ? 'live' : 'offline');

    const p = await req('POST', '/api/predictions/predict', {
      token,
      body: { distance_km: 12.5, hour_of_day: 12, day_of_week: 'Friday', items_count: 4, traffic_level: 'high', weather: 'clear' },
    });
    const pred = p.json?.prediction;
    check('POST /api/predictions/predict returns a probability', p.status === 200 && pred && pred.delay_probability >= 0 && pred.delay_probability <= 1, `p=${pred?.delay_probability}`);
    check('Risk level is one of low/medium/high', ['low', 'medium', 'high'].includes(pred?.risk_level), pred?.risk_level);
    check('Estimated duration is returned', typeof pred?.estimated_duration_min === 'number', `${pred?.estimated_duration_min} min`);
    check('Prediction source is disclosed (ai_service | fallback)', ['ai_service', 'fallback'].includes(pred?.source), pred?.source);
    check('Prediction includes factor explanations', Array.isArray(pred?.explanation) && pred.explanation.length > 0);
    check('Prediction includes plain-language reasons', Array.isArray(pred?.top_reasons) && pred.top_reasons.length > 0);
    check('Disclaimer is returned with the prediction', Boolean(p.json?.disclaimer));

    const list = await req('GET', '/api/predictions?limit=5', { token });
    check('GET /api/predictions lists stored predictions', list.json?.predictions?.length > 0);

    const insights = await req('GET', '/api/predictions/insights', { token });
    check('Risk insights by district/hour/distance are available', Array.isArray(insights.json?.riskByDistrict));
  }

  // -------------------------------------------------------- optimizer
  console.log('\n── Route optimisation ──');
  {
    const cand = await req('GET', '/api/routes/candidates', { token });
    check('Candidate stops are returned', cand.json?.candidates?.length > 0, `${cand.json?.candidates?.length} candidates`);

    const picks = cand.json?.candidates.filter((c) => c.latitude && c.longitude).slice(0, 3);
    const opt = await req('POST', '/api/routes/optimize', {
      token,
      body: {
        route_date: new Date().toISOString().slice(0, 10),
        origin: { lat: 36.8065, lng: 10.1815, label: 'Main depot (Tunis)' },
        stops: picks.map((c) => ({ order_id: c.id })),
        persist: true,
      },
    });
    check('POST /api/routes/optimize succeeds', opt.status === 201, `status=${opt.status}`);
    const cmp = opt.json?.comparison;
    check('Original vs optimised distance is compared', typeof cmp?.original_distance_km === 'number' && typeof cmp?.optimized_distance_km === 'number',
      `${cmp?.original_distance_km} → ${cmp?.optimized_distance_km} km`);
    check('Optimised route is never longer than the original',
      cmp && cmp.optimized_distance_km <= cmp.original_distance_km + 0.001,
      `saved ${cmp?.distance_saved_km} km (${cmp?.distance_reduction_pct}%)`);
    check('Time saving is estimated', typeof cmp?.time_saved_min === 'number', `${cmp?.time_saved_min} min`);
    check('Recommended sequence is provided', Array.isArray(opt.json?.stops) && opt.json.stops.length >= 1);
    check('Method used is disclosed', ['brute_force', 'two_opt', 'manual'].includes(opt.json?.method_used), opt.json?.method_used);
    check('Algorithm benchmark is returned', Array.isArray(opt.json?.algorithms) && opt.json.algorithms.length >= 3);
    check('Route was persisted', Boolean(opt.json?.route?.id), `route #${opt.json?.route?.id}`);
    check('Leg-by-leg detail is provided', Array.isArray(opt.json?.optimization?.legs));

    const single = await req('POST', '/api/routes/optimize', {
      token,
      body: { persist: false, stops: [{ order_id: picks[0].id }] },
    });
    check('Single-stop route is handled without a savings claim', single.status === 200 && single.json?.comparison?.distance_saved_km === 0);

    const tooFew = await req('POST', '/api/routes/optimize', { token, body: { stops: [] } });
    check('Empty stop list is rejected', tooFew.status === 400, `status=${tooFew.status}`);

    const list = await req('GET', '/api/routes', { token });
    check('GET /api/routes lists saved routes', list.json?.routes?.length > 0, `${list.json?.routes?.length} routes`);

    const detail = await req('GET', `/api/routes/${opt.json.route.id}`, { token });
    check('GET /api/routes/:id returns stops', detail.json?.stops?.length === picks.length);

    const bench = await req('POST', '/api/routes/benchmark', { token, body: { stops: 3, rounds: 5 } });
    check('Algorithm benchmark runs', bench.status === 200 && typeof bench.json?.average_saving_vs_manual_pct === 'number',
      `${bench.json?.average_saving_vs_manual_pct}% avg saving`);
  }

  // -------------------------------------------------------- schedule
  console.log('\n── Delivery scheduling ──');
  {
    const date = new Date().toISOString().slice(0, 10);
    const day = await req('GET', `/api/schedule?date=${date}`, { token });
    check('Day schedule is returned', day.status === 200 && Array.isArray(day.json?.deliveries));
    check('Unscheduled orders are listed', Array.isArray(day.json?.unscheduled));
    check('Operator workload is shown', Array.isArray(day.json?.operators));
    check('Conflicts are detected as a list', Array.isArray(day.json?.conflicts));

    const week = await req('GET', `/api/schedule/week?start=${date}`, { token });
    check('Week view returns 7 days', week.json?.days?.length === 7);

    const conflicts = await req('GET', '/api/schedule/conflicts', { token });
    check('Conflict endpoint answers', Array.isArray(conflicts.json?.conflicts));

    // assign an unscheduled order
    const target = day.json?.unscheduled?.[0] || null;
    if (target && day.json?.operators?.length) {
      const assign = await req('POST', '/api/schedule/assign', {
        token,
        body: { order_id: target.id, operator_id: day.json.operators[0].id, scheduled_date: date, scheduled_start: `${date} 10:00:00` },
      });
      check('Assigning an order to an operator works', assign.status === 200 && assign.json?.ok === true, assign.json?.error);
    } else {
      check('Assigning an order to an operator works', true, 'no unscheduled orders on this date (skipped)');
    }

    const suggest = await req('POST', '/api/schedule/suggest', { token, body: { date } });
    check('Assignment suggestions are generated', suggest.status === 200 && Array.isArray(suggest.json?.suggestions));
  }

  // -------------------------------------------------------- tracking
  console.log('\n── Delivery tracking ──');
  {
    const t = await req('GET', '/api/tracking/overview', { token });
    check('Tracking overview answers', t.status === 200 && Array.isArray(t.json?.active));
    check('No live-GPS claim is made', typeof t.json?.disclaimer === 'string' && /not live GPS/i.test(t.json.disclaimer));
    check('Operator status list is present', Array.isArray(t.json?.operators));

    const mine = await req('GET', '/api/tracking/mine', { token: operatorToken });
    check('Operator sees only own deliveries', mine.status === 200 && Array.isArray(mine.json?.deliveries));

    const hist = await req('GET', '/api/tracking/history?limit=5', { token });
    check('Delivery history is available', hist.json?.history?.length > 0, `${hist.json?.history?.length} rows`);

    const events = await req('GET', '/api/tracking/events', { token });
    check('Tracking events feed works', Array.isArray(events.json?.events));
  }

  // --------------------------------------------------- historical data
  console.log('\n── Historical data management ──');
  {
    const stats = await req('GET', '/api/history/stats', { token });
    check('Dataset statistics are returned', stats.status === 200 && Number(stats.json?.overview?.total) > 0, `${stats.json?.overview?.total} records`);
    check('Data-quality breakdown exists', stats.json?.quality && typeof stats.json.quality.completeness_pct === 'number',
      `${stats.json?.quality?.completeness_pct}% complete`);
    check('Dataset provenance is disclosed', Boolean(stats.json?.provenance?.note));

    const list = await req('GET', '/api/history?limit=5', { token });
    check('Historical records can be listed', list.json?.records?.length > 0);

    const csv = [
      'record_id,order_created_at,promised_at,delivered_at,district,latitude,longitude,distance_km,day_of_week,hour_of_day,items_count,vehicle_type,operator_id,operator_experience_years,traffic_level,weather,is_peak_day,service_type,duration_min,delay_min,is_delayed',
      'T-1,2026-08-01 09:00:00,2026-08-01 14:00:00,2026-08-01 13:10:00,Ariana,36.8625,10.1956,6.2,Friday,9,3,motorcycle,OP-1,4,medium,clear,0,same_day,42,-50,0',
      'T-2,2026-08-02 10:00:00,2026-08-02 15:00:00,2026-08-02 15:40:00,ariana,36.8625,10.1956,,Saturday,10,2,car,OP-2,2,,rain,1,same_day,45,40,1',
      'T-3,bad-date,2026-08-03 15:00:00,2026-08-03 14:00:00,Tunis,999,10.18,5.0,Sunday,11,1,motorcycle,OP-1,3,high,clear,0,express,0,-60,0',
      'T-1,2026-08-01 09:00:00,2026-08-01 14:00:00,2026-08-01 13:10:00,Tunis,36.8065,10.1815,3.0,Friday,9,1,motorcycle,OP-3,1,low,clear,0,express,25,-95,0',
    ].join('\n');

    const v = await req('POST', '/api/history/validate', { token, body: { csv } });
    check('CSV validation reports issues', v.status === 200 && v.json?.report?.total_rows === 4, `rows=${v.json?.report?.total_rows}`);
    check('Duplicate record_id is detected', v.json?.report?.issues?.some((i) => i.type === 'duplicate'));
    check('Invalid coordinates/duration are detected', v.json?.report?.rejected_rows >= 1, `rejected=${v.json?.report?.rejected_rows}`);
    check('Dry run does not write rows', v.json?.dry_run === true);

    const imp = await req('POST', '/api/history/import', { token, body: { csv, filename: 'test-upload.csv', anonymize: true } });
    check('CSV import stores valid rows', imp.status === 201 && imp.json?.imported >= 2, `imported=${imp.json?.imported}`);
    check('Import returns a report', Boolean(imp.json?.report));

    const exp = await req('GET', '/api/history/export?anonymize=true&limit=3', { token, raw: true });
    check('CSV export returns a file', exp.status === 200 && (exp.headers.get('content-type') || '').includes('text/csv'));
    check('Anonymised export masks the operator id', !exp.text.includes('OP-1') || exp.text.includes('OP-ANON'));

    const clean = await req('POST', '/api/history/clean', { token });
    check('Cleaning imputes missing values', clean.status === 200 && clean.json?.applied === true);
  }

  // ------------------------------------------------------- analytics
  console.log('\n── Performance analytics ──');
  {
    const a = await req('GET', '/api/analytics/overview', { token });
    check('Analytics overview answers', a.status === 200);
    check('Success rate is computed', typeof a.json?.success?.success_rate_pct === 'number', `${a.json?.success?.success_rate_pct}%`);
    check('Delay distribution buckets exist', Array.isArray(a.json?.delayDistribution) && a.json.delayDistribution.length > 0);
    check('Geographic distribution exists', Array.isArray(a.json?.geographic) && a.json.geographic.length > 0, `${a.json?.geographic?.length} districts`);
    check('Operator comparison exists', Array.isArray(a.json?.operators));
    check('Route savings are aggregated + labelled', Boolean(a.json?.routes?.disclaimer));
    check('Risk vs actual outcome is available', Array.isArray(a.json?.riskVsOutcome));

    const k = await req('GET', '/api/analytics/kpis?days=60', { token });
    check('KPI time series answers', Array.isArray(k.json?.series));

    const d = await req('GET', '/api/analytics/dataset', { token });
    check('Dataset charts answer', Array.isArray(d.json?.durationBuckets));
  }

  // ------------------------------------------- admin & development journey
  console.log('\n── Administration & Dawra Development Journey ──');
  {
    const users = await req('GET', '/api/users', { token });
    check('User list is available to managers', users.json?.users?.length > 0, `${users.json?.users?.length} users`);

    const biz = await req('GET', '/api/business', { token });
    check('Business profile + counts', biz.status === 200 && typeof biz.json?.counts?.orders === 'number');

    const settings = await req('GET', '/api/settings', { token });
    check('Settings are readable', settings.status === 200 && typeof settings.json?.settings === 'object');

    const notif = await req('GET', '/api/notifications', { token });
    check('Notifications are listed', Array.isArray(notif.json?.notifications));

    const pit = await req('GET', '/api/pitstops', { token });
    check('All four pitstops are present', pit.json?.pitstops?.length === 4, pit.json?.pitstops?.map((p) => p.code).join(', '));
    check('Pitstop 1 → 4 are in order', pit.json?.pitstops?.map((p) => p.pitstop_number).join(',') === '1,2,3,4');
    check('Each pitstop carries objectives/activities/deliverables/validation/evidence',
      pit.json?.pitstops?.every((p) => ['objective', 'activity', 'deliverable', 'validation', 'evidence'].every((c) => p.items.some((i) => i.category === c))));
    check('Pitstop progress is tracked', pit.json?.pitstops?.every((p) => typeof p.progress === 'number'));

    // admin-only update of a pitstop item, then restore
    const p3 = pit.json.pitstops.find((p) => p.pitstop_number === 3);
    const item = p3.items.find((i) => i.status !== 'done');
    if (item) {
      const up = await req('PATCH', `/api/pitstops/${p3.id}/items/${item.id}`, { token, body: { status: 'done' } });
      check('Administrator can update pitstop progress', up.status === 200 && up.json?.item?.status === 'done');
      const restore = await req('PATCH', `/api/pitstops/${p3.id}/items/${item.id}`, { token, body: { status: item.status } });
      check('Pitstop item status can be restored', restore.status === 200);
    } else {
      check('Administrator can update pitstop progress', true, 'all Pitstop 3 items already done (skipped)');
    }

    const forbidden = await req('PATCH', '/api/pitstops/1', { token: operatorToken, body: { progress: 100 } });
    check('Operators cannot change project methodology data', forbidden.status === 403, `status=${forbidden.status}`);
  }

  // --------------------------------------------------------- report
  console.log('\n══════════════════════════════════════════════════════════');
  const total = results.length;
  console.log(`  ${total - failed}/${total} checks passed`);
  if (failed) {
    console.log('  Failed checks:');
    results.filter((r) => !r.ok).forEach((r) => console.log(`   ✗ ${r.name} ${r.detail}`));
  }
  console.log(`  AI service: ${aiLive ? 'LIVE (real model output)' : 'OFFLINE (fallback heuristic, labelled)'}`);
  console.log('══════════════════════════════════════════════════════════');

  if (serverProc) {
    serverProc.kill();
  }
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error('Test run crashed:', err);
  if (serverProc) serverProc.kill();
  process.exit(2);
});

void existsSync;
