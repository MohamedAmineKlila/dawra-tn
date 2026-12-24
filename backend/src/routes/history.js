import { all, get, run } from '../db/index.js';
import { fail, limitOf, HttpError } from '../services/validate.js';

/**
 * Historical delivery data management:
 *   - CSV import with validation and a per-row data-quality report
 *   - browsing / filtering of the stored dataset
 *   - dataset statistics
 *   - cleaning of inconsistent records
 *   - CSV export (with optional anonymisation)
 *
 * The dataset is used for the AI delay-prediction model. Business
 * confidentiality is protected through explicit anonymisation on export.
 */
const EXPECTED_COLUMNS = [
  'record_id', 'order_created_at', 'promised_at', 'delivered_at', 'district', 'latitude', 'longitude',
  'distance_km', 'day_of_week', 'hour_of_day', 'items_count', 'vehicle_type', 'operator_id',
  'operator_experience_years', 'traffic_level', 'weather', 'is_peak_day', 'service_type',
  'duration_min', 'delay_min', 'is_delayed',
];
const DISTRICTS = new Set([
  'Tunis', 'Ariana', 'Ben Arous', 'Manouba', 'Radès', 'Ben Salem', 'Ettadhamen', 'Megrine',
  'Cherguia', 'El Ouedina', 'La Marsa', 'Gammarth', 'Le Bardo', 'Sidi Bou Saïd', 'Carthage',
  'El Manar', 'Ennasr', 'Jbel El Oust', 'El Attaria', 'Sidi Mediene',
]);

export function parseCsv(text) {
  const lines = String(text).split(/\r?\n/).filter((l) => l.trim().length);
  if (!lines.length) return { header: [], rows: [] };
  const split = (line) => {
    const cells = [];
    let cur = '';
    let inQ = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '"') inQ = !inQ;
      else if (c === ',' && !inQ) { cells.push(cur); cur = ''; }
      else cur += c;
    }
    cells.push(cur);
    return cells;
  };
  const header = split(lines[0]).map((h) => h.trim().toLowerCase());
  const rows = lines.slice(1).map((line, idx) => {
    const cells = split(line);
    const row = {};
    header.forEach((h, i) => { row[h] = (cells[i] ?? '').trim(); });
    row.__line = idx + 2;
    return row;
  });
  return { header, rows };
}

/** Validate + classify a raw row. Returns { row, quality, issues[] }. */
export function classifyRow(raw, seenIds) {
  const issues = [];
  const row = { ...raw };
  const num = (v) => (v === '' || v == null ? null : Number(v));

  const recordId = row.record_id || `AUTO-${row.__line}`;
  if (seenIds.has(recordId)) issues.push({ field: 'record_id', type: 'duplicate', message: `Duplicate record_id "${recordId}"` });
  seenIds.add(recordId);

  // required fields
  for (const field of ['order_created_at', 'district', 'duration_min']) {
    if (row[field] === '' || row[field] == null) issues.push({ field, type: 'missing', message: `${field} is missing` });
  }

  // numeric sanity
  const latitude = num(row.latitude);
  const longitude = num(row.longitude);
  if (latitude != null && (latitude < 35 || latitude > 38)) {
    issues.push({ field: 'latitude', type: 'invalid', message: `latitude ${latitude} is outside Grand Tunis` });
  }
  if (longitude != null && (longitude < 8 || longitude > 12)) {
    issues.push({ field: 'longitude', type: 'invalid', message: `longitude ${longitude} is outside Grand Tunis` });
  }

  const duration = num(row.duration_min);
  if (duration != null && duration <= 0) {
    issues.push({ field: 'duration_min', type: 'invalid', message: `duration_min ${duration} must be > 0` });
  }

  // chronological consistency
  const created = row.order_created_at ? new Date(row.order_created_at.replace(' ', 'T')) : null;
  const delivered = row.delivered_at ? new Date(row.delivered_at.replace(' ', 'T')) : null;
  if (created && delivered && delivered < created) {
    issues.push({ field: 'delivered_at', type: 'inconsistent', message: 'delivered_at is before order_created_at' });
  }

  // district normalisation
  if (row.district) {
    const norm = DISTRICTS.has(row.district)
      ? row.district
      : [...DISTRICTS].find((d) => d.toLowerCase() === row.district.toLowerCase());
    if (norm && norm !== row.district) {
      issues.push({ field: 'district', type: 'repair', message: `district "${row.district}" normalised to "${norm}"` });
      row.district = norm;
    } else if (!norm) {
      issues.push({ field: 'district', type: 'unknown', message: `unknown district "${row.district}"` });
    }
  }

  const missingOptional = ['traffic_level', 'weather', 'distance_km'].filter((k) => row[k] === '' || row[k] == null);
  missingOptional.forEach((f) => issues.push({ field: f, type: 'missing', message: `${f} is missing (imputable)` }));

  const blocking = issues.filter((i) => ['invalid', 'inconsistent', 'duplicate'].includes(i.type) || (i.type === 'missing' && ['order_created_at', 'district', 'duration_min'].includes(i.field)));
  const quality = blocking.length ? 'invalid' : issues.length ? 'missing' : 'clean';
  return { row, quality, issues, record_id: recordId };
}

export default async function historyRoutes(app) {
  const auth = { preHandler: [app.authenticate] };
  const manager = { preHandler: [app.authenticate, app.requireRole('manager', 'admin')] };

  // -------------------------------------------------------------- list
  app.get('/api/history', auth, async (request) => {
    const q = request.query || {};
    const where = ['business_id = ?'];
    const params = [request.user.business_id];
    if (q.district) { where.push('district = ?'); params.push(String(q.district)); }
    if (q.quality) { where.push('data_quality = ?'); params.push(String(q.quality)); }
    if (q.delayed === 'true') where.push('is_delayed = 1');
    if (q.delayed === 'false') where.push('is_delayed = 0');
    if (q.from) { where.push('order_created_at >= ?'); params.push(String(q.from)); }
    if (q.to) { where.push('order_created_at <= ?'); params.push(String(q.to)); }
    if (q.search) { where.push('(district LIKE ? OR record_id LIKE ?)'); params.push(`%${q.search}%`, `%${q.search}%`); }

    const limit = limitOf(q.limit, 50, 500);
    const offset = Math.max(0, Number(q.offset) || 0);
    const rows = all(
      `SELECT * FROM historical_deliveries WHERE ${where.join(' AND ')}
        ORDER BY order_created_at DESC, id DESC LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );
    const { total } = get(`SELECT COUNT(*) AS total FROM historical_deliveries WHERE ${where.join(' AND ')}`, params);
    return { records: rows, total, limit, offset };
  });

  // ------------------------------------------------------------ stats
  app.get('/api/history/stats', auth, async (request) => {
    const b = request.user.business_id;
    const overview = get(
      `SELECT COUNT(*) AS total,
              SUM(CASE WHEN is_delayed = 1 THEN 1 ELSE 0 END) AS delayed,
              AVG(duration_min) AS avg_duration,
              AVG(distance_km) AS avg_distance,
              MIN(order_created_at) AS first_record,
              MAX(order_created_at) AS last_record,
              SUM(CASE WHEN data_quality = 'clean' THEN 1 ELSE 0 END) AS clean,
              SUM(CASE WHEN data_quality = 'missing' THEN 1 ELSE 0 END) AS missing,
              SUM(CASE WHEN data_quality = 'invalid' THEN 1 ELSE 0 END) AS invalid
         FROM historical_deliveries WHERE business_id = ?`,
      [b]
    );
    const byDistrict = all(
      `SELECT district, COUNT(*) AS count, SUM(is_delayed) AS delayed,
              ROUND(AVG(duration_min),1) AS avg_duration, ROUND(AVG(distance_km),2) AS avg_distance
         FROM historical_deliveries WHERE business_id = ? AND district IS NOT NULL
        GROUP BY district ORDER BY count DESC`,
      [b]
    );
    const byDay = all(
      `SELECT day_of_week, COUNT(*) AS count, SUM(is_delayed) AS delayed
         FROM historical_deliveries WHERE business_id = ? AND day_of_week IS NOT NULL
        GROUP BY day_of_week ORDER BY count DESC`,
      [b]
    );
    const byHour = all(
      `SELECT hour_of_day AS hour, COUNT(*) AS count, SUM(is_delayed) AS delayed
         FROM historical_deliveries WHERE business_id = ? AND hour_of_day IS NOT NULL
        GROUP BY hour_of_day ORDER BY hour`,
      [b]
    );
    const byTraffic = all(
      `SELECT COALESCE(traffic_level,'unknown') AS traffic_level, COUNT(*) AS count, SUM(is_delayed) AS delayed
         FROM historical_deliveries WHERE business_id = ? GROUP BY COALESCE(traffic_level,'unknown')`,
      [b]
    );
    const byWeather = all(
      `SELECT COALESCE(weather,'unknown') AS weather, COUNT(*) AS count, SUM(is_delayed) AS delayed
         FROM historical_deliveries WHERE business_id = ? GROUP BY COALESCE(weather,'unknown')`,
      [b]
    );
    const missingByColumn = all(
      `SELECT
          SUM(CASE WHEN traffic_level IS NULL OR traffic_level = '' THEN 1 ELSE 0 END) AS traffic_level,
          SUM(CASE WHEN weather IS NULL OR weather = '' THEN 1 ELSE 0 END) AS weather,
          SUM(CASE WHEN distance_km IS NULL THEN 1 ELSE 0 END) AS distance_km,
          SUM(CASE WHEN latitude IS NULL OR longitude IS NULL THEN 1 ELSE 0 END) AS coordinates,
          SUM(CASE WHEN duration_min IS NULL THEN 1 ELSE 0 END) AS duration_min
         FROM historical_deliveries WHERE business_id = ?`,
      [b]
    )[0];
    const duplicates = get(
      `SELECT COUNT(*) - COUNT(DISTINCT record_id) AS duplicate_record_ids FROM historical_deliveries WHERE business_id = ?`,
      [b]
    ).duplicate_record_ids;
    const imports = all(
      'SELECT * FROM data_imports WHERE business_id = ? ORDER BY created_at DESC LIMIT 10', [b]
    );

    const total = Number(overview.total || 0);
    const rate = total ? Math.round((Number(overview.delayed || 0) / total) * 1000) / 10 : 0;

    return {
      overview: { ...overview, delay_rate_pct: rate },
      quality: {
        clean: Number(overview.clean || 0),
        missing: Number(overview.missing || 0),
        invalid: Number(overview.invalid || 0),
        duplicate_record_ids: Number(duplicates || 0),
        completeness_pct: total ? Math.round(((total - Number(overview.missing || 0) - Number(overview.invalid || 0)) / total) * 1000) / 10 : 100,
        missing_by_column: missingByColumn,
      },
      distributions: { byDistrict, byDay, byHour, byTraffic, byWeather },
      imports,
      provenance: {
        note: 'Records originate from the authorised, anonymised historical dataset shipped with the project, or from a business CSV import.',
        sources: all('SELECT source, COUNT(*) AS count FROM historical_deliveries WHERE business_id = ? GROUP BY source', [b]),
      },
    };
  });

  // ------------------------------------------------------- validate CSV
  app.post('/api/history/validate', manager, async (request) => {
    const csv = request.body?.csv;
    if (!csv) fail(400, 'Field "csv" is required', { field: 'csv' });
    const { header, rows } = parseCsv(csv);
    const missingCols = EXPECTED_COLUMNS.filter((c) => !header.includes(c));
    const seen = new Set();
    const results = rows.map((r) => classifyRow(r, seen));
    return {
      report: buildReport(header, rows, results, missingCols),
      preview: results.slice(0, 25).map((r) => ({ line: r.row.__line, quality: r.quality, issues: r.issues, row: r.row })),
      dry_run: true,
    };
  });

  // -------------------------------------------------------- import CSV
  app.post('/api/history/import', manager, async (request, reply) => {
    const csv = request.body?.csv;
    const filename = String(request.body?.filename || 'upload.csv');
    const anonymize = request.body?.anonymize === true || request.body?.anonymize === 'true';
    if (!csv) fail(400, 'Field "csv" is required', { field: 'csv' });

    const { header, rows } = parseCsv(csv);
    const missingCols = EXPECTED_COLUMNS.filter((c) => !header.includes(c));
    const unknownCols = header.filter((c) => !EXPECTED_COLUMNS.includes(c) && c !== '__line');
    if (missingCols.length >= 6) {
      fail(400, `CSV does not look like a Dawra TN historical export (missing: ${missingCols.slice(0, 6).join(', ')})`, { missingCols });
    }

    const seen = new Set();
    const results = rows.map((r) => classifyRow(r, seen));
    const valid = results.filter((r) => r.quality !== 'invalid');
    const invalid = results.filter((r) => r.quality === 'invalid');
    const duplicates = results.filter((r) => r.issues.some((i) => i.type === 'duplicate')).length;

    let inserted = 0;
    run('BEGIN');
    try {
      const stmt = run;
      for (const res of valid) {
        const r = res.row;
        const num = (v) => (v === '' || v == null ? null : Number(v));
        stmt(
          `INSERT INTO historical_deliveries (business_id, record_id, order_created_at, promised_at, delivered_at,
              district, latitude, longitude, distance_km, day_of_week, hour_of_day, items_count, vehicle_type,
              operator_id, operator_experience_years, traffic_level, weather, is_peak_day, service_type,
              duration_min, delay_min, is_delayed, data_quality, dataset_version, source, imported_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, datetime('now'))`,
          [request.user.business_id, res.record_id, r.order_created_at || null, r.promised_at || null,
            r.delivered_at || null, r.district || null, num(r.latitude), num(r.longitude), num(r.distance_km),
            r.day_of_week || null, num(r.hour_of_day), num(r.items_count), r.vehicle_type || null,
            anonymize ? 'OP-ANON' : (r.operator_id || null), num(r.operator_experience_years),
            r.traffic_level || null, r.weather || null, num(r.is_peak_day) || 0, r.service_type || null,
            num(r.duration_min), num(r.delay_min),
            r.is_delayed === '' ? null : num(r.is_delayed), res.quality, 'v1', 'csv-upload', ]
        );
        inserted++;
      }
      run('COMMIT');
    } catch (err) {
      run('ROLLBACK');
      throw err;
    }

    const report = buildReport(header, rows, results, missingCols);
    run(
      `INSERT INTO data_imports (business_id, filename, total_rows, valid_rows, invalid_rows, duplicates, status, report_json, anonymized, created_by, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?, datetime('now'))`,
      [request.user.business_id, filename, rows.length, inserted, invalid.length, duplicates,
        'completed', JSON.stringify(report), anonymize ? 1 : 0, request.user.id]
    );

    return reply.code(201).send({
      imported: inserted,
      rejected: invalid.length,
      report,
      notice: invalid.length
        ? `${invalid.length} row(s) rejected — see the validation report.`
        : 'All rows imported.',
    });
  });

  // ------------------------------------------------------------- clean
  // Imputes missing traffic/weather/distance and flags inconsistent rows.
  app.post('/api/history/clean', manager, async (request) => {
    const b = request.user.business_id;
    const stats = get(
      `SELECT AVG(traffic_level IS NOT NULL AND traffic_level <> '') AS traffic_fill,
              AVG(weather IS NOT NULL AND weather <> '') AS weather_fill
         FROM historical_deliveries WHERE business_id = ?`,
      [b]
    );
    const modeTraffic = (await medianOrMode(b, 'traffic_level')) || 'medium';
    const modeWeather = (await medianOrMode(b, 'weather')) || 'clear';
    const medianDistance = (await medianOrMode(b, 'distance_km', true)) || 5;

    run(
      `UPDATE historical_deliveries
          SET traffic_level = COALESCE(NULLIF(traffic_level,''), ?),
              weather       = COALESCE(NULLIF(weather,''), ?),
              distance_km   = COALESCE(distance_km, ?),
              data_quality  = CASE WHEN data_quality = 'missing' THEN 'clean' ELSE data_quality END
        WHERE business_id = ? AND (traffic_level IS NULL OR traffic_level = ''
                                   OR weather IS NULL OR weather = ''
                                   OR distance_km IS NULL)`,
      [modeTraffic, modeWeather, medianDistance, b]
    );

    const remaining = get(
      `SELECT SUM(CASE WHEN data_quality <> 'clean' THEN 1 ELSE 0 END) AS not_clean,
              COUNT(*) AS total
         FROM historical_deliveries WHERE business_id = ?`,
      [b]
    );
    return {
      applied: true,
      imputed: { traffic_level: modeTraffic, weather: modeWeather, distance_km: medianDistance },
      remaining_not_clean: Number(remaining.not_clean || 0),
      total: Number(remaining.total || 0),
      message: 'Missing values imputed with training-time strategies. Invalid rows are kept but remain flagged for review.',
    };
  });

  // ------------------------------------------------------------ export
  app.get('/api/history/export', auth, async (request, reply) => {
    const anonymize = request.query.anonymize === 'true' || request.query.anonymize === '1';
    const limit = limitOf(request.query.limit, 5000, 20000);
    const rows = all(
      `SELECT * FROM historical_deliveries WHERE business_id = ? ORDER BY order_created_at LIMIT ?`,
      [request.user.business_id, limit]
    );
    const cols = EXPECTED_COLUMNS;
    const escape = (v) => {
      if (v === null || v === undefined) return '';
      const s = String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [cols.join(',')];
    for (const r of rows) {
      lines.push(cols.map((c) => escape(anonymize && c === 'operator_id' ? 'OP-ANON' : r[c])).join(','));
    }
    return reply
      .header('content-type', 'text/csv; charset=utf-8')
      .header('content-disposition', `attachment; filename="dawra-history${anonymize ? '-anonymised' : ''}.csv"`)
      .send(lines.join('\n'));
  });

  // -------------------------------------------------------------- clear
  app.delete('/api/history', manager, async (request) => {
    if (request.query.confirm !== 'true') {
      fail(400, 'Add ?confirm=true to delete the imported historical dataset', {});
    }
    const b = request.user.business_id;
    const { c } = get('SELECT COUNT(*) c FROM historical_deliveries WHERE business_id = ?', [b]);
    run('DELETE FROM historical_deliveries WHERE business_id = ?', [b]);
    run('DELETE FROM data_imports WHERE business_id = ?', [b]);
    return { deleted: Number(c) };
  });
}

async function medianOrMode(businessId, column, numeric = false) {
  if (numeric) {
    const row = get(
      `SELECT distance_km AS v FROM historical_deliveries
        WHERE business_id = ? AND distance_km IS NOT NULL ORDER BY distance_km LIMIT 1 OFFSET
        (SELECT COUNT(*)/2 FROM historical_deliveries WHERE business_id = ? AND distance_km IS NOT NULL)`,
      [businessId, businessId]
    );
    return row ? Math.round(row.v * 10) / 10 : null;
  }
  const rows = all(
    `SELECT ${column} AS v, COUNT(*) AS c FROM historical_deliveries
      WHERE business_id = ? AND ${column} IS NOT NULL AND ${column} <> ''
      GROUP BY ${column} ORDER BY c DESC LIMIT 1`,
    [businessId]
  );
  return rows[0]?.v ?? null;
}

function buildReport(header, rows, results, missingCols) {
  const byQuality = { clean: 0, missing: 0, invalid: 0 };
  const issueCounts = {};
  for (const r of results) {
    byQuality[r.quality]++;
    for (const i of r.issues) {
      const key = `${i.type}:${i.field}`;
      issueCounts[key] = (issueCounts[key] || 0) + 1;
    }
  }
  const presentCols = EXPECTED_COLUMNS.filter((c) => header.includes(c));
  return {
    total_rows: rows.length,
    accepted_rows: results.length - byQuality.invalid,
    rejected_rows: byQuality.invalid,
    duplicates: results.filter((r) => r.issues.some((x) => x.type === 'duplicate')).length,
    quality_breakdown: byQuality,
    issues: Object.entries(issueCounts).map(([key, count]) => {
      const [type, field] = key.split(':');
      return { type, field, count };
    }).sort((a, z) => z.count - a.count),
    columns_expected: EXPECTED_COLUMNS.length,
    columns_present: presentCols.length,
    missing_columns: missingCols,
    unknown_columns: header.filter((c) => !EXPECTED_COLUMNS.includes(c) && c !== '__line'),
    pass: byQuality.invalid === 0 && missingCols.length === 0,
  };
}
