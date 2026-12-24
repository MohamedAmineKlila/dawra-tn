# DAWRA TN · Architecture

> How the four runtimes fit together, and why.

## High-level overview

```
┌──────────────────────────────┐
│  Vue 3 SPA  (frontend/)      │  Vue Router · Pinia · Chart.js · Vite
│  12 views · 9 modules        │  local/Google map switch · JWT in memory
└──────────────┬───────────────┘
               │  fetch  /api/*  (JSON, Bearer token)
┌──────────────▼───────────────┐
│  Fastify API  (backend/)     │  11 route modules · fastify-plugin auth
│  serves SPA from dist/       │  validation · RBAC · business scoping
└───────┬──────────────┬───────┘
        │              │  HTTP (localhost, labelled fallback on error)
┌───────▼──────┐  ┌────▼─────────────────────┐
│ SQLite       │  │ Python ML service         │
│ node:sqlite  │  │ ai-service/ (Flask :5001) │
│ 15 tables    │  │ scikit-learn RandomForest │
└──────────────┘  └───────────────────────────┘
```

Three processes, one product:

| Process | Command | Port | Role |
|---|---|---|---|
| Python ML service | `python run.py` | `127.0.0.1:5001` | delay prediction, EDA, model info |
| Node API + static host | `npm run dev` (backend) | `127.0.0.1:4000` | REST API, SQLite, serves `frontend/dist` |
| Vite dev server (optional) | `npm run dev` (frontend) | `localhost:5173` | hot reload during development |

## Backend (`backend/`)

```
src/
├── server.js            Fastify bootstrap, static SPA, not-found handler
├── plugins/
│   ├── db.js            DatabaseSync lifecycle + helpers (all/get/run)
│   ├── errors.js        HttpError → JSON error envelope
│   └── auth.js          bcrypt hash/verify, JWT sign/verify, requireRole
├── routes/              auth · catalog · orders · dashboard · predictions
│                        optimizer · schedule · tracking · history · analytics · admin
├── services/
│   ├── aiClient.js      proxies the Python service; labelled heuristic-fallback-v1
│   ├── googleMaps.js    picks `google` vs `demo` mode from env
│   ├── routeOptimizer.js nearest-neighbour + 2-opt + brute force (n ≤ 8)
│   └── validate.js      required/oneOf/limitOf helpers, HttpError, fail()
└── db/
    ├── schema.sql       15 tables (see below)
    ├── init.js          creates schema
    ├── seed.js          workspace bootstrap (2 businesses, 9 users, 260 orders …)
    └── geo.js           haversine + Grand Tunis district coordinates
```

### Key design decisions

- **Business scoping** — every authenticated query filters by `request.user.business_id`.
  Workspaces can never read each other's rows.
- **Roles** — `admin` > `manager` > `operator`. Pitstop (methodology) updates are admin-only;
  operators only see their own deliveries.
- **Errors** — one envelope: `{ error, status, details? }`, thrown as `HttpError`.
- **Static hosting** — `@fastify/static` with `wildcard: true` resolves content-hashed assets
  on every request (no restart after a frontend rebuild); unknown non-API routes fall back to
  `index.html` (SPA routing).
- **Secrets** — `JWT_SECRET`, `GOOGLE_MAPS_API_KEY`, `DB_PATH`, … are read from environment
  variables only (`.env.example` documents them).

### Database (15 tables)

`businesses · users · customers · operators · orders · deliveries · routes · route_stops ·
schedules · predictions · historical_deliveries · import_jobs · notifications ·
pitstops · pitstop_items` (+ `settings` as a key/value table inside businesses flow).

## AI service (`ai-service/`)

```
ai-service/
├── data/delivery_dataset.csv   610 rows → 601 after cleaning (28.1 % delayed)
├── src/
│   ├── clean.py                type coercion, dedupe, quality flags, EDA PNGs
│   ├── features.py             feature pipeline shared by train & predict
│   ├── train.py                chronological split → RandomForest + Ridge head
│   ├── explain.py              linear surrogate → per-feature contributions
│   ├── predict.py              single / batch inference
│   └── app.py                  Flask: /health /model/info /eda /predict
│                               /predict/batch /retrain
├── reports/
│   ├── PITSTOP_2_DATASET_ANALYSIS.md   EDA findings
│   └── MODEL_EVALUATION.md             metrics + honest limitations
└── run.py                      entry point (trains on first run)
```

- **Model**: `RandomForestClassifier` — **ROC-AUC 0.7945, PR-AUC 0.6648, F1 0.6813**
  on a chronological test split (train 480 / test 121). A `Ridge` head estimates duration
  (MAE 4.65 min, R² 0.909).
- **Integration**: Node calls the service over HTTP; on any failure the API returns the
  documented `heuristic-fallback-v1` (thresholds 0.35 / 0.65) with `source: "fallback"` so the
  UI can say so. The response `source` field is always present (`ai_service | fallback`).
- **Explainability**: linear surrogate (fit R² = 0.98) → top contributions + plain-language
  reasons returned with every prediction.

## Frontend (`frontend/`)

```
src/
├── main.js · App.vue        bootstrap, toast host
├── router/index.js          11 routes (login, register, dashboard, orders,
│                            optimizer, predictions, schedule, tracking,
│                            history, analytics, journey, settings, 404)
├── stores/                  auth (JWT + role), toast
├── lib/api.js               fetch wrapper (Bearer, ApiError), lib/format.js
├── layout/AppShell.vue      sidebar + topbar (AI/maps badges)
├── components/              Logo · KpiCard · BaseChart · MapView · ModalDialog
│                            LoadingBlock · EmptyState
├── pages/                   12 views (see module list in README)
└── styles/main.css          navy/teal design system, CSS variables
```

- **Map mode**: `MapView` renders a Google map when `/api/config` reports
  `maps.mode = "google"`, otherwise an SVG map built from real Grand Tunis coordinates with a
  visible **"Demo map"** badge — never a fake Google map.
- **Charts**: Chart.js wrappers with fixed brand colours; every chart that shows derived data
  carries a label or disclaimer nearby.
- **Build**: `npm run build` → `frontend/dist`, served by the API in production mode.

## Data flow examples

**Prediction** — `POST /api/predictions/predict` → Node validates → `aiClient.predict()`
→ Python `/predict` (model or 404) → Node adds disclaimer + source → stored in `predictions`
→ response `{ probability, risk_level, estimated_duration_min, source, factors[], reasons[] }`.

**Route optimisation** — `POST /api/routes/optimize` → candidate orders with coordinates →
`routeOptimizer.optimize()` runs manual / NN / NN+2-opt / brute force on one distance model →
returns per-method distance, savings %, leg detail → persisted to `routes` + `route_stops`.

**Historical import** — upload CSV → `/api/history/validate` (dry run: column check, type
issues, duplicates, per-row quality flags) → user confirms → `/api/history/import` (optional
anonymisation) → rows land with `data_quality` flags → `retrain` picks them up.

## Honesty architecture

Labels are part of the data model, not an afterthought:

- `predictions.source` ∈ `ai_service | fallback` · route responses carry `disclaimer`.
- `historical_deliveries.data_quality` ∈ `clean | missing | invalid`.
- Savings endpoints return `estimated_savings_tnd` **and** `disclaimer`.
- Demo/Google map mode and AI live/offline state are shown as badges in the top bar.
