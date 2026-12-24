# DAWRA TN · دَوْرة تونس

**AI-powered delivery optimization for Tunisian small & medium businesses.**

> Smarter Routes. Faster Deliveries. Better Business.

DAWRA TN is a complete, working delivery-optimisation platform: order management, an explainable
AI delay-prediction model (scikit-learn served by a Python micro-service), a real route
optimisation engine (nearest-neighbour + 2-opt + exhaustive brute force), scheduling, status
tracking, historical-data management and business analytics — plus the four project pitstops of
the development methodology, visible inside the product itself.

---

## Contents

| Section | Where |
|---|---|
| Quick start | below |
| Architecture | [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) |
| REST API reference | [`docs/API.md`](docs/API.md) |
| Testing report | [`docs/TESTING.md`](docs/TESTING.md) |
| The four pitstops (methodology) | [`docs/PITSTOPS.md`](docs/PITSTOPS.md) |
| **Full project report (.md + .pdf)** | [`docs/REPORT.md`](docs/REPORT.md) · [`docs/REPORT.pdf`](docs/REPORT.pdf) |
| AI model report | [`ai-service/reports/MODEL_EVALUATION.md`](ai-service/reports/MODEL_EVALUATION.md) |
| Dataset analysis (Pitstop 2) | [`ai-service/reports/PITSTOP_2_DATASET_ANALYSIS.md`](ai-service/reports/PITSTOP_2_DATASET_ANALYSIS.md) |
| Pitch deck (14 slides, .pptx + .pdf) | [`presentation/`](presentation/) |
| Real app screenshots (all 13 pages) | [`screenshots/`](screenshots/) |
| Logo assets (mark + lockup) | [`assets/logo-mark.svg`](assets/logo-mark.svg) · [`assets/logo.svg`](assets/logo.svg) |
| Historical dataset (610 → 601 rows) | [`ai-service/data/historical_deliveries.csv`](ai-service/data/historical_deliveries.csv) |
| Environment template | [`backend/.env.example`](backend/.env.example) |

---

## Tech stack (as required)

- **Frontend** — Vue 3, JavaScript, HTML5, CSS3 (Vite, Vue Router, Pinia, Chart.js)
- **Backend** — Node.js + Fastify REST API
- **Database** — SQLite (via Node's built-in `node:sqlite`)
- **AI service** — Python 3 + scikit-learn (Flask), integrated with Node over HTTP
- **Maps** — Google Maps JavaScript API **when a key is configured**, otherwise a clearly
  labelled **demo map** built from real Grand Tunis coordinates

Secrets are read from **environment variables only** — nothing is hardcoded (see `.env.example`).

---

## Quick start

Requirements: **Node.js ≥ 22** (uses built-in `node:sqlite`), **Python ≥ 3.10** with
`scikit-learn`, `pandas`, `flask`.

```powershell
# 1. AI service (trains on first run, ~5 s, then serves on :5001)
cd ai-service
pip install -r requirements.txt
python run.py

# 2. API + web app (new terminal) — initialises the workspace on first run
cd backend
npm install
npm run seed        # optional: reset the workspace to its baseline
npm run dev         # http://127.0.0.1:4000

# 3. Frontend dev server with hot reload (optional, new terminal)
cd frontend
npm install
npm run dev         # http://localhost:5173  (proxies /api to :4000)
```

Open **http://127.0.0.1:4000** (the API serves the built frontend from `frontend/dist`).

### Demo accounts

| Email | Role |
|---|---|
| `admin@dawra.tn` | administrator |
| `manager@dawra.tn` | business manager |
| `routes@dawra.tn`, `scheduler@dawra.tn`, `ai@dawra.tn` | managers |
| `operator1@dawra.tn` … `operator3@dawra.tn` | delivery operators |

**Password for all demo accounts: `Dawra@2026`** — change it before any real deployment.

### Environment variables

Copy [`backend/.env.example`](backend/.env.example) to `backend/.env` — all
values are optional in development.

| Variable | Default | Purpose |
|---|---|---|
| `HOST` | `127.0.0.1` | API bind address |
| `PORT` | `4000` | API + static server port |
| `LOG_LEVEL` | `info` | pino log level |
| `CORS_ORIGINS` | `http://localhost:5173,…` | comma-separated allowed browser origins |
| `DB_PATH` | `backend/data/dawra.db` | SQLite file |
| `SEED_PASSWORD` | `Dawra@2026` | password applied to initial accounts |
| `JWT_SECRET` | dev-only fallback | token signing (**set this in production**) |
| `JWT_EXPIRES_IN` | `12h` | token lifetime |
| `GOOGLE_MAPS_API_KEY` | *(unset → demo mode)* | enables live Google Maps |
| `AI_SERVICE_URL` | `http://127.0.0.1:5001` | Python ML service |
| `FRONTEND_DIST` | `frontend/dist` | built SPA served by the API |
| `VITE_API_TARGET` | `http://127.0.0.1:4000` | dev-server proxy target (frontend) |

---

## The nine modules

1. **Authentication & users** — JWT login/registration, roles (`admin`/`manager`/`operator`), bcrypt.
2. **Dashboard** — KPIs, trend/risk/status charts, delay alerts, activity feed.
3. **Orders** — create/edit/search/filter, controlled status workflow, per-order detail + timeline.
4. **AI delay prediction** — probability, risk band, duration estimate, feature contributions and
   plain-language reasons; live model or labelled fallback, always disclosed.
5. **Route optimization** — pick 2–3 (up to 12) stops; the manual sequence is compared against
   three algorithms (nearest-neighbour, 2-opt, exact brute force) on the same distance model;
   savings computed, labelled as estimates, route persisted.
6. **Scheduling** — day/week planning, operator workload, capacity warnings, conflict detection,
   load-balanced assignment suggestions.
7. **Tracking** — status monitoring board (explicitly **not** live GPS), operator self-view,
   history and event feed.
8. **Historical data** — browse, validate (dry run), import, clean and export CSV with per-row
   data-quality flags, anonymisation and disclosed provenance.
9. **Analytics** — success rate, lateness distribution, geographic/operator comparison, model
   risk-vs-actual, dataset charts, labelled savings estimates.

Plus: **Dawra Development Journey** — the four pitstops (objectives, activities, deliverables,
validation, evidence) tracked in-app with admin progress updates.

---

## Honesty rules baked into the product

- Every metric that is derived is **labelled** (estimate / source / fallback).
- No fabricated accuracy, savings or customer feedback.
- If the Python service is offline, responses switch to a documented heuristic and say so.
- Without a Google Maps key the UI shows a **demo map** badge, never a fake Google map.
- Tracking states plainly that it is status monitoring, **not live GPS telemetry**.
- The historical dataset shipped with the project (610 rows → 601 after
  cleaning) is documented in the reports and the API responses, and can be
  replaced through the CSV import workflow.

---

## Tests

```powershell
cd backend
npm test          # 108 end-to-end API checks; starts the server if needed
```

See [`docs/TESTING.md`](docs/TESTING.md) for the full report.

---

## Project pitstops

The project is delivered through four sequential pitstops, all visible in-app under
**Development Journey** and in the presentation roadmap:

1. **Problem Definition & Verification**
2. **Problem Validation & AI Experimentation**
3. **Prototype Development**
4. **Final Validation & Business Readiness**

Details, activities, deliverables and evidence: [`docs/PITSTOPS.md`](docs/PITSTOPS.md).

---

## Repository layout

```
dawra-tn/
├── backend/            Fastify API, SQLite schema + seed, services
│   ├── src/routes/     11 route modules (auth, orders, predictions, optimizer, …)
│   ├── src/services/   aiClient, googleMaps, routeOptimizer, validate
│   ├── src/db/         schema.sql, seed, geo model
│   └── test/           run-tests.js (108 checks) + spa check
├── frontend/           Vue 3 SPA (12 views, charts, demo/Google map)
├── ai-service/         Python ML service (training, EDA, Flask API, reports)
├── docs/               Architecture, API, testing, pitstops
├── presentation/       14-slide pitch deck (.pptx + .pdf)
├── screenshots/        Real screenshots of all 13 application pages
└── sample-data/        Historical datasets
```

---

## Team

Mohamed Amine Klila · Bara Whibi · Eya Rbaii · Nour Mediouni · Yasmine Mejri
