-- =====================================================================
-- DAWRA TN (دَوْرة تونس) - SQLite schema
-- Normalized relational schema for the delivery optimization platform.
-- =====================================================================

PRAGMA foreign_keys = ON;

-- ---------------------------------------------------------------------
-- Businesses
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS businesses (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  name            TEXT    NOT NULL,
  slug            TEXT    NOT NULL UNIQUE,
  industry        TEXT    NOT NULL DEFAULT 'General retail',
  address         TEXT,
  city            TEXT    NOT NULL DEFAULT 'Grand Tunis',
  phone           TEXT,
  email           TEXT,
  latitude        REAL    NOT NULL DEFAULT 36.8065,
  longitude       REAL    NOT NULL DEFAULT 10.1815,
  depot_label     TEXT    DEFAULT 'Main depot (Tunis)',
  data_consent    INTEGER NOT NULL DEFAULT 0,   -- 1 = authorized anonymized historical data usage
  data_consent_at TEXT,
  timezone        TEXT    NOT NULL DEFAULT 'Africa/Tunis',
  created_at      TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- ---------------------------------------------------------------------
-- Users (roles: admin | manager | operator)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id    INTEGER NOT NULL,
  name           TEXT    NOT NULL,
  email          TEXT    NOT NULL,
  password_hash  TEXT    NOT NULL,
  role           TEXT    NOT NULL DEFAULT 'manager'
                 CHECK (role IN ('admin','manager','operator')),
  phone          TEXT,
  is_active      INTEGER NOT NULL DEFAULT 1,
  avatar_color   TEXT    NOT NULL DEFAULT '#0EA5A4',
  last_login_at  TEXT,
  created_at     TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at     TEXT    NOT NULL DEFAULT (datetime('now')),
  UNIQUE (business_id, email),
  FOREIGN KEY (business_id) REFERENCES businesses (id) ON DELETE CASCADE
);

-- ---------------------------------------------------------------------
-- Customers
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS customers (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id  INTEGER NOT NULL,
  name         TEXT    NOT NULL,
  phone        TEXT,
  email        TEXT,
  address      TEXT    NOT NULL,
  district     TEXT,
  latitude     REAL    CHECK (latitude  IS NULL OR (latitude  BETWEEN -90  AND 90)),
  longitude    REAL    CHECK (longitude IS NULL OR (longitude BETWEEN -180 AND 180)),
  notes        TEXT,
  created_at   TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at   TEXT    NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (business_id) REFERENCES businesses (id) ON DELETE CASCADE,
  UNIQUE (business_id, phone, address)
);

-- ---------------------------------------------------------------------
-- Delivery operators
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS delivery_operators (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id        INTEGER NOT NULL,
  user_id            INTEGER,
  name               TEXT    NOT NULL,
  phone              TEXT,
  vehicle_type       TEXT    NOT NULL DEFAULT 'motorcycle'
                     CHECK (vehicle_type IN ('motorcycle','car','van','bicycle')),
  vehicle_plate      TEXT,
  max_stops_per_day  INTEGER NOT NULL DEFAULT 12,
  home_latitude      REAL    DEFAULT 36.8065,
  home_longitude     REAL    DEFAULT 10.1815,
  is_active          INTEGER NOT NULL DEFAULT 1,
  created_at         TEXT    NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (business_id) REFERENCES businesses (id) ON DELETE CASCADE,
  FOREIGN KEY (user_id)     REFERENCES users (id)       ON DELETE SET NULL
);

-- ---------------------------------------------------------------------
-- Orders
-- status: pending | scheduled | in_progress | delivered | delayed | cancelled
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS orders (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id        INTEGER NOT NULL,
  order_number       TEXT    NOT NULL,
  customer_id        INTEGER,
  customer_name      TEXT    NOT NULL,
  customer_phone     TEXT,
  address            TEXT    NOT NULL,
  district           TEXT,
  latitude           REAL,
  longitude          REAL,
  order_date         TEXT    NOT NULL,             -- date the order was placed (YYYY-MM-DD)
  created_at         TEXT    NOT NULL DEFAULT (datetime('now')),
  promised_at        TEXT,                         -- expected delivery datetime (ISO)
  delivered_at       TEXT,                         -- actual delivery datetime (ISO)
  status             TEXT    NOT NULL DEFAULT 'pending'
                     CHECK (status IN ('pending','scheduled','in_progress','delivered','delayed','cancelled')),
  priority           TEXT    NOT NULL DEFAULT 'normal'
                     CHECK (priority IN ('low','normal','high','urgent')),
  assigned_operator_id INTEGER,
  distance_km        REAL,
  estimated_duration_min REAL,
  items_count        INTEGER NOT NULL DEFAULT 1,
  service_type       TEXT    NOT NULL DEFAULT 'same_day'
                     CHECK (service_type IN ('express','same_day','next_day')),
  cod_amount         REAL    DEFAULT 0,
  payment_method     TEXT    DEFAULT 'cash'
                     CHECK (payment_method IN ('cash','card','online')),
  notes              TEXT,
  created_by         INTEGER,
  updated_at         TEXT    NOT NULL DEFAULT (datetime('now')),
  UNIQUE (business_id, order_number),
  FOREIGN KEY (business_id)         REFERENCES businesses (id)          ON DELETE CASCADE,
  FOREIGN KEY (customer_id)         REFERENCES customers (id)          ON DELETE SET NULL,
  FOREIGN KEY (assigned_operator_id) REFERENCES delivery_operators (id) ON DELETE SET NULL,
  FOREIGN KEY (created_by)          REFERENCES users (id)              ON DELETE SET NULL
);

-- ---------------------------------------------------------------------
-- Routes (route optimization results)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS routes (
  id                     INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id            INTEGER NOT NULL,
  name                   TEXT    NOT NULL,
  route_date             TEXT    NOT NULL,
  origin_label           TEXT    NOT NULL DEFAULT 'Main depot (Tunis)',
  origin_latitude        REAL    NOT NULL,
  origin_longitude       REAL    NOT NULL,
  status                 TEXT    NOT NULL DEFAULT 'planned'
                         CHECK (status IN ('planned','optimized','dispatched','completed','cancelled')),
  optimization_method    TEXT    DEFAULT 'brute_force'
                         CHECK (optimization_method IN ('brute_force','nearest_neighbor','manual')),
  original_distance_km   REAL,
  optimized_distance_km  REAL,
  distance_saved_km      REAL,
  distance_reduction_pct REAL,
  estimated_savings_min  REAL,
  total_duration_min     REAL,
  origin_order           TEXT,                     -- JSON array of the original/manual stop ids
  optimized_order        TEXT,                     -- JSON array of the optimized stop ids
  created_by             INTEGER,
  created_at             TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at             TEXT    NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (business_id) REFERENCES businesses (id) ON DELETE CASCADE,
  FOREIGN KEY (created_by)  REFERENCES users (id)      ON DELETE SET NULL
);

-- ---------------------------------------------------------------------
-- Route stops
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS route_stops (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  route_id           INTEGER NOT NULL,
  order_id           INTEGER,
  stop_label         TEXT    NOT NULL,
  district           TEXT,
  latitude           REAL    NOT NULL,
  longitude          REAL    NOT NULL,
  stop_sequence      INTEGER NOT NULL,      -- optimized / final sequence (1-based)
  original_sequence  INTEGER,               -- manual sequence before optimization
  leg_distance_km    REAL    DEFAULT 0,
  leg_duration_min   REAL    DEFAULT 0,
  cum_distance_km    REAL    DEFAULT 0,
  cum_duration_min   REAL    DEFAULT 0,
  arrival_time       TEXT,                  -- estimated HH:MM
  stop_status        TEXT    NOT NULL DEFAULT 'pending'
                     CHECK (stop_status IN ('pending','arrived','delivered','skipped')),
  created_at         TEXT    NOT NULL DEFAULT (datetime('now')),
  UNIQUE (route_id, stop_sequence),
  FOREIGN KEY (route_id) REFERENCES routes (id) ON DELETE CASCADE,
  FOREIGN KEY (order_id) REFERENCES orders (id)  ON DELETE SET NULL
);

-- ---------------------------------------------------------------------
-- Deliveries (execution of an order, assigned to an operator)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS deliveries (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id         INTEGER NOT NULL,
  business_id      INTEGER NOT NULL,
  operator_id      INTEGER,
  route_id         INTEGER,
  scheduled_date   TEXT,
  scheduled_start  TEXT,
  scheduled_end    TEXT,
  started_at       TEXT,
  completed_at     TEXT,
  status           TEXT    NOT NULL DEFAULT 'scheduled'
                   CHECK (status IN ('scheduled','in_progress','delivered','delayed','failed','cancelled')),
  stop_sequence    INTEGER,
  distance_km      REAL,
  duration_min     REAL,
  proof_note       TEXT,
  updated_at       TEXT    NOT NULL DEFAULT (datetime('now')),
  created_at       TEXT    NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (order_id)   REFERENCES orders (id)             ON DELETE CASCADE,
  FOREIGN KEY (business_id) REFERENCES businesses (id)        ON DELETE CASCADE,
  FOREIGN KEY (operator_id) REFERENCES delivery_operators (id) ON DELETE SET NULL,
  FOREIGN KEY (route_id)    REFERENCES routes (id)            ON DELETE SET NULL
);

-- ---------------------------------------------------------------------
-- AI predictions (delay risk)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS predictions (
  id                    INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id           INTEGER NOT NULL,
  order_id              INTEGER,
  model_version         TEXT,
  source                TEXT    NOT NULL DEFAULT 'ai_service'
                        CHECK (source IN ('ai_service','fallback')),
  delay_probability     REAL    NOT NULL CHECK (delay_probability BETWEEN 0 AND 1),
  risk_level            TEXT    NOT NULL CHECK (risk_level IN ('low','medium','high')),
  estimated_duration_min REAL,
  estimated_arrival_at  TEXT,
  delay_minutes_estimate REAL,
  explanation           TEXT,               -- JSON array of {feature,value,contribution}
  top_reasons           TEXT,               -- JSON array of strings
  input_features        TEXT,               -- JSON snapshot
  created_at            TEXT    NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (business_id) REFERENCES businesses (id) ON DELETE CASCADE,
  FOREIGN KEY (order_id)    REFERENCES orders (id)     ON DELETE CASCADE
);

-- ---------------------------------------------------------------------
-- Historical delivery records (imported / cleaned dataset)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS historical_deliveries (
  id                     INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id            INTEGER,
  record_id              TEXT,
  order_created_at       TEXT,
  promised_at            TEXT,
  delivered_at           TEXT,
  district               TEXT,
  latitude               REAL,
  longitude              REAL,
  distance_km            REAL,
  day_of_week            TEXT,
  hour_of_day            INTEGER,
  items_count            INTEGER,
  vehicle_type           TEXT,
  operator_id            TEXT,
  operator_experience_years REAL,
  traffic_level          TEXT,
  weather                TEXT,
  is_peak_day            INTEGER DEFAULT 0,
  service_type           TEXT,
  duration_min           REAL,
  delay_min              REAL,
  is_delayed             INTEGER,
  data_quality           TEXT    DEFAULT 'clean'
                         CHECK (data_quality IN ('clean','missing','inconsistent','invalid')),
  dataset_version        TEXT    NOT NULL DEFAULT 'v1',
  source                 TEXT    NOT NULL DEFAULT 'seed',
  imported_at            TEXT    NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (business_id) REFERENCES businesses (id) ON DELETE SET NULL
);

-- ---------------------------------------------------------------------
-- Data imports (CSV validation trail)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS data_imports (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id   INTEGER NOT NULL,
  filename      TEXT    NOT NULL,
  total_rows    INTEGER DEFAULT 0,
  valid_rows    INTEGER DEFAULT 0,
  invalid_rows  INTEGER DEFAULT 0,
  duplicates    INTEGER DEFAULT 0,
  status        TEXT    DEFAULT 'completed'
                CHECK (status IN ('completed','failed','partial')),
  report_json   TEXT,
  anonymized    INTEGER DEFAULT 0,
  created_by    INTEGER,
  created_at    TEXT    NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (business_id) REFERENCES businesses (id) ON DELETE CASCADE,
  FOREIGN KEY (created_by)  REFERENCES users (id)      ON DELETE SET NULL
);

-- ---------------------------------------------------------------------
-- Notifications / alerts
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notifications (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id    INTEGER NOT NULL,
  user_id        INTEGER,
  type           TEXT    NOT NULL DEFAULT 'info'
                 CHECK (type IN ('info','delay_alert','schedule_conflict','prediction','system')),
  title          TEXT    NOT NULL,
  message        TEXT    NOT NULL,
  severity       TEXT    NOT NULL DEFAULT 'low'
                 CHECK (severity IN ('low','medium','high')),
  is_read        INTEGER NOT NULL DEFAULT 0,
  related_order_id INTEGER,
  created_at     TEXT    NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (business_id)      REFERENCES businesses (id) ON DELETE CASCADE,
  FOREIGN KEY (user_id)          REFERENCES users (id)      ON DELETE CASCADE,
  FOREIGN KEY (related_order_id) REFERENCES orders (id)     ON DELETE CASCADE
);

-- ---------------------------------------------------------------------
-- Dawra Development Journey (the four project pitstops)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS pitstops (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  pitstop_number INTEGER NOT NULL UNIQUE,
  code           TEXT    NOT NULL UNIQUE,
  title          TEXT    NOT NULL,
  objective      TEXT    NOT NULL,
  status         TEXT    NOT NULL DEFAULT 'not_started'
                 CHECK (status IN ('not_started','in_progress','completed')),
  progress       INTEGER NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  started_at     TEXT,
  completed_at   TEXT,
  updated_at     TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_by     INTEGER,
  FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS pitstop_items (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  pitstop_id     INTEGER NOT NULL,
  category       TEXT    NOT NULL
                 CHECK (category IN ('objective','activity','deliverable','validation','evidence')),
  title          TEXT    NOT NULL,
  detail         TEXT,
  status         TEXT    NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending','in_progress','done')),
  sort_order     INTEGER DEFAULT 0,
  reference      TEXT,               -- file path / endpoint / doc link
  updated_at     TEXT    NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (pitstop_id) REFERENCES pitstops (id) ON DELETE CASCADE
);

-- ---------------------------------------------------------------------
-- Settings (key/value per business)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS settings (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id INTEGER NOT NULL,
  key         TEXT    NOT NULL,
  value       TEXT,
  updated_at  TEXT    NOT NULL DEFAULT (datetime('now')),
  UNIQUE (business_id, key),
  FOREIGN KEY (business_id) REFERENCES businesses (id) ON DELETE CASCADE
);

-- ======================================================================
-- Indexes
-- ======================================================================
CREATE INDEX IF NOT EXISTS idx_users_business      ON users (business_id);
CREATE INDEX IF NOT EXISTS idx_customers_business  ON customers (business_id);
CREATE INDEX IF NOT EXISTS idx_operators_business  ON delivery_operators (business_id);
CREATE INDEX IF NOT EXISTS idx_orders_business      ON orders (business_id);
CREATE INDEX IF NOT EXISTS idx_orders_status        ON orders (business_id, status);
CREATE INDEX IF NOT EXISTS idx_orders_date          ON orders (business_id, order_date);
CREATE INDEX IF NOT EXISTS idx_orders_operator      ON orders (assigned_operator_id);
CREATE INDEX IF NOT EXISTS idx_orders_promised      ON orders (promised_at);
CREATE INDEX IF NOT EXISTS idx_routes_business      ON routes (business_id, route_date);
CREATE INDEX IF NOT EXISTS idx_route_stops_route    ON route_stops (route_id);
CREATE INDEX IF NOT EXISTS idx_deliveries_order     ON deliveries (order_id);
CREATE INDEX IF NOT EXISTS idx_deliveries_operator  ON deliveries (business_id, operator_id, scheduled_date);
CREATE INDEX IF NOT EXISTS idx_deliveries_date      ON deliveries (business_id, scheduled_date);
CREATE INDEX IF NOT EXISTS idx_predictions_order    ON predictions (order_id);
CREATE INDEX IF NOT EXISTS idx_predictions_business ON predictions (business_id, created_at);
CREATE INDEX IF NOT EXISTS idx_historical_date      ON historical_deliveries (order_created_at);
CREATE INDEX IF NOT EXISTS idx_historical_district  ON historical_deliveries (district);
CREATE INDEX IF NOT EXISTS idx_notifications_user   ON notifications (business_id, is_read);
