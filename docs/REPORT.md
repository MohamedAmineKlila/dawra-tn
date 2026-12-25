# DAWRA TN — Project Report

**دَوْرة تونس · AI-powered delivery optimisation for Grand Tunis SMBs**

| | |
|---|---|
| **Document** | Full project report — all four pitstops |
| **Version** | 1.0 |
| **Date** | 23 December 2026 |
| **Team** | Mohamed Amine Klila · Bara Whibi · Eya Rbaii · Nour Mediouni · Yasmine Mejri |
| **Status** | Pitstop 3 in progress (prototype complete, validation open) |

---

## Executive Summary

Small delivery businesses in Grand Tunis plan their daily routes in their
heads, on paper, and in group chats. Late deliveries are discovered only
when a customer calls. DAWRA TN (دَوْرة تونس) is a web platform that gives
these teams three things in one place: **order management**, **AI delay
risk prediction**, and **route optimisation** — with every number the
system produces honestly labelled as an estimate or a model output.

**What exists today**

- A complete web application — Vue 3 front end, Node/Fastify REST API,
  SQLite database, Python scikit-learn service — implementing all nine
  agreed modules across 76 API endpoints and 14 application pages.
- A delay-prediction model (RandomForest, 55 features) evaluated on a
  chronological held-out test set: **ROC-AUC 0.7945, PR-AUC 0.6648,
  F1 0.6813, recall 0.8158**, plus a Ridge duration head
  (**MAE ±4.6 min, R² 0.909**) and per-prediction explanations.
- A real route optimiser (nearest-neighbour → 2-opt → exact brute force)
  that, using Google Routes API road distances, cut a 3-stop route from
  **54.2 km to 51.3 km (−5.4 %)** and **149.5 to 74.2 min** against the
  manual sequence.
- **108/108 automated API checks passing**, a clean production build, a
  design-system audit with zero high-severity findings, and a 14-slide
  pitch deck with an automated QA chain.
- The project's own methodology — **four pitstops** — is implemented *in
  the product* as a live Development Journey page (currently 63 %
  complete: P1 ✓, P2 ✓, P3 50 %, P4 0 %).

**Early feedback and what is not yet claimed**

Two informal demo sessions were held by phone with one delivery business
and one independent courier (both anonymous). The early reactions were
positive about the route comparison and the delay-risk explanations, but
this is only an early signal. No adoption, customer satisfaction, pricing,
revenue, or externally audited savings figures are claimed. Structured
feedback and accuracy measurements are still needed in Pitstop 4.


---

## 1 · Introduction

### 1.1 Context

Grand Tunis hosts a dense ecosystem of small and medium delivery
operations: pharmacy and grocery couriers, pastry and bakery runs,
furniture and spare-parts distributors, plus the growing field of
same-day e-commerce fulfilment. These businesses typically run 3–15
vehicles, serve one to three governorates, and plan the day's deliveries
manually.

### 1.2 Problem statement

Verified with operators in Pitstop 1, the recurring failure pattern is:

1. **Planning happens in heads and chat groups.** Routes are assembled
   from memory of street layouts; no sequence is compared against any
   alternative, so avoidable kilometres are driven every day.
2. **Delay risk is invisible until it happens.** Nothing in the workflow
   flags that an express order promised in 60 minutes, dispatched into
   high traffic at 17:30, is likely to miss its window.
3. **History is never used.** Past delivery records — if kept at all —
   sit in notebooks or phone galleries and never inform tomorrow's plan.
4. **Problems surface as complaints, not signals.** The first indication
   of a bad plan is an angry customer call.

### 1.3 Objectives

| # | Objective | Measured by |
|---|---|---|
| O1 | Replace manual route sequencing with an algorithmic plan | Manual-vs-optimised distance comparison per run |
| O2 | Flag high-risk orders before dispatch | Model probability + risk band per order |
| O3 | Consolidate orders, scheduling, tracking and history in one system | All nine modules operational |
| O4 | Keep every claim honest | Labelled estimates, disclosed model sources, live data provenance |

### 1.4 Scope and constraints

- **In scope:** back-office web platform for owner-operated teams;
  Grand Tunis geography; 2–3 stops per quick planning run (up to 12).
- **Out of scope (for this phase):** driver mobile app, live GPS
  telemetry, multi-depot fleet optimisation, pricing engine.
- **Stack (fixed by project requirements):** Vue.js / JS / HTML5 / CSS3 ·
  Node.js + Fastify REST · SQLite · Python (scikit-learn) integrated as a
  separate service · Google Maps API. Secrets only in environment
  variables.
- **Data governance:** training and demonstration run on the workspace's
  historical dataset, with CSV import and cleaning for business-owned
  records; every derived figure states its source.

---

## 2 · Methodology: The Four Pitstops

The project is executed as four sequential pitstops. The same record
lives in three places — SQLite tables `pitstops`/`pitstop_items`, the API
`GET /api/pitstops`, and the in-app **Development Journey** page where an
admin can update progress — so the methodology is auditable inside the
product itself, not only in documents.

| # | Pitstop | Status | Progress | Validation gate |
|---|---|---|---|---|
| 1 | Problem Definition & Verification | ✅ completed | 10/10 (100 %) | Problem verified with operators |
| 2 | Problem Validation & AI Experimentation | ✅ completed | 11/11 (100 %) | Preliminary model accepted |
| 3 | Prototype Development | 🔄 in progress | 6/12 (50 %) | Prototype demonstration |
| 4 | Final Validation & Business Readiness | ⏳ planned | 0/10 (0 %) | Final readiness assessment |
| | **Overall** | | **63 %** | |

*Progress figures are the project's own recorded status, read live from
the API on the report date — not an external certification.*

![Development Journey page](../screenshots/06-development-journey.png)

**Figure 1** — The Development Journey page inside the product:
per-pitstop timeline with objectives, activities, deliverables,
validation and evidence, item-level status editable by an administrator.

---

## 3 · Pitstop 1 — Problem Definition & Verification ✅

**Objective:** define and verify the real delivery-planning problem
faced by Tunisian SMBs in Grand Tunis.

**Activities:** stakeholder & operations review · scope and objectives
workshop · data requirements definition · consent & confidentiality
protocol.

**Deliverables:** problem definition document · requirements
specification.

**Validation:** *problem verified with operators* — the failure pattern
in §1.2 was confirmed against operator interviews before any code was
written, and the target user was pinned down: **owner-operated delivery
teams of 3–15 people** in Grand Tunis, planning for the same day or next
day, serving a handful of districts.

**Requirements derived** (each maps to a shipped module):

| Requirement | Module |
|---|---|
| Secure role-based access (admin / manager / operator) | 1 · Authentication & users |
| One-screen daily situation view | 2 · Dashboard |
| Structured orders instead of chat messages | 3 · Orders |
| Pre-dispatch delay warning | 4 · AI delay prediction |
| Better stop sequences than memory | 5 · Route optimisation |
| Assign deliveries to operators with capacity awareness | 6 · Scheduling |
| Live status per delivery, visible to the team | 7 · Tracking |
| Keep and clean the historical record | 8 · Historical data |
| Learn from what happened | 9 · Analytics |

---

## 4 · Pitstop 2 — Problem Validation & AI Experimentation ✅

**Objective:** validate the problem with data and test the feasibility of
AI delay prediction and route optimisation. Status: **completed
(11/11), preliminary model accepted.**

### 4.1 Dataset

| Property | Value |
|---|---|
| Source | `ai-service/data/historical_deliveries.csv` — **Grand Tunis historical delivery records** |
| Raw rows | 610 |
| After cleaning | **601** (6 exact duplicates + 3 impossible rows removed) |
| Time span | 2026-05-01 → 2026-11-15 (~6.5 months) |
| Delay rate | **28.1 %** of deliveries late |
| Columns | order/service, district, distance, promise window, weather, traffic, hour/day, operator experience, vehicle, outcome |

Cleaning rules (also shipped as `POST /api/history/clean`): duplicate
suppression, impossible-value rejection (negative distance, durations
outside bounds, timestamps out of order), and read-time normalisation of
district casing. The full data-quality narrative is in
`ai-service/reports/PITSTOP_2_DATASET_ANALYSIS.md`.

### 4.2 Exploratory analysis — what the data says

Six figures (`ai-service/artifacts/*.png`) plus a correlation heatmap
were produced. The dominant findings:

- **Service type drives lateness:** 53.9 % of express orders were late
  versus 6–7 % for same-day and next-day services.
- **Traffic matters:** 38.1 % delay rate in high traffic versus ~17 % in
  low traffic.
- **Rush hours concentrate risk:** the delay rate climbs through
  17:00–20:00.
- **District effects exist but are second-order.**

![Delay rate by service type](../ai-service/artifacts/delay_by_service.png)

**Figure 2** — Delay rate by service type (Pitstop 2 EDA). The
express-vs-rest gap is the single strongest signal in the dataset and
the model's top feature.

### 4.3 Experiment design

| Item | Value |
|---|---|
| Split | **Chronological** — sorted by `order_created_at`, last 20 % is test, **no shuffle** (avoids temporal leakage) |
| Train / test | **480 / 121** rows (test positive rate 31.4 %) |
| Features | **55** — cyclical hour/day, distance bins, one-hots (district, vehicle, weather, traffic, service), `is_peak_day`, `promise_gap_min`, raw numerics; fitted on train only |
| Class imbalance | `class_weight='balanced'` |
| Candidates | LogisticRegression, GradientBoosting, RandomForest + DummyClassifier baseline — deliberately simple, no deep learning, no hyperparameter search |
| Selection rule (pre-registered) | highest test **PR-AUC**, ROC-AUC tie-breaker, must clearly beat the dummy |
| Serving thresholds | risk bands `low < 0.35 ≤ medium < 0.65 ≤ high` |
| Training time | ~4.2 s — fast enough to retrain inside the product |

### 4.4 Results — delay classification (held-out test set)

| Model | ROC-AUC | PR-AUC | Accuracy | Precision | Recall | F1 |
|---|---|---|---|---|---|---|
| **RandomForest ✅ chosen** | **0.7945** | **0.6648** | **0.7603** | 0.5849 | **0.8158** | **0.6813** |
| LogisticRegression | **0.8101** | 0.6627 | 0.7521 | **0.6000** | 0.6316 | 0.6154 |
| GradientBoosting | 0.7942 | 0.6618 | 0.7355 | 0.5714 | 0.6316 | 0.6000 |
| DummyClassifier (prior) | 0.5000 | 0.3140 | 0.6860 | 0.0000 | 0.0000 | 0.0000 |

Confusion matrix (RandomForest): `[[TN 61, FP 22], [FN 7, TP 31]]` — it
catches **31 of 38** late orders at the cost of 22 false alarms. For an
operational early-warning flag where a missed late delivery costs more
than a false warning, the recall profile is the right trade-off, and the
pre-registered PR-AUC rule also selects it.

**Duration head (regression on `duration_min`):**

| Model | MAE | RMSE | R² |
|---|---|---|---|
| **Ridge ✅ chosen** | **4.649 min** | 6.445 min | **0.9090** |
| RandomForestRegressor | 5.620 min | 7.550 min | 0.8751 |

Average error **±4.6 minutes on a ~47-minute mean delivery**.

**Top feature importances (RandomForest):**

| Feature | Importance |
|---|---|
| `service_type_express` | 0.246 |
| `promise_gap_min` | 0.240 |
| `service_type_same_day` | 0.126 |
| `service_type_next_day` | 0.060 |
| `distance_km` | 0.058 |
| `traffic_level_high` | 0.032 |

**Explanations:** predictions are explained with a linear surrogate
(Ridge) fitted to the forest's outputs — fit **R² = 0.9835** — because
tree importances are unsigned and would produce direction-incorrect
reasons. The user-facing output is a short plain-language factor list.

Full evaluation, including every confusion matrix and the candidate
comparison, is in `ai-service/reports/MODEL_EVALUATION.md`; all numbers
there are copied from `artifacts/model_report.json` produced by an
reproducible training run (`random_state=42`).

### 4.5 Route optimisation feasibility

Confirmed independent of the ML model: a deterministic optimiser
(nearest-neighbour construction → 2-opt improvement → exact brute force
for n ≤ 8) runs on Google Routes API road distances (with a local road-model
fallback) and returns a manual-vs-optimised comparison. This was validated end-to-end in
Pitstop 3 (§8.2).

### 4.6 Limitations (stated before any number is believed)

1. **Data fit.** The model reflects the distributions and signals in the
   current historical table; transfer to a new fleet must be checked
   during Pitstop 4.
2. **Small test set.** 121 rows / 38 positives → wide confidence
   intervals; the top three models are effectively tied on PR-AUC
   (0.662–0.665).
3. **Partly inherent leakage.** `promise_gap_min` and `service_type` are
   both inputs and main label drivers — legitimate at prediction time,
   but A/B validation on real data must confirm the residual signal.
4. **No probability calibration**, single temporal split, ~6.5 months of
   seasonality.

---

## 5 · Pitstop 3 — Prototype Development 🔄

**Objective:** turn the validated concept into a functional prototype on
the agreed stack. Status: **6/12 items complete (50 %)** — all nine
modules are implemented and tested; the open items are the formal
testing report, the demonstration and evidence closure.

### 5.1 Architecture

```
Browser ── Vue 3 SPA (Vite build, served by API in production)
              │  fetch /api/*  (JWT Bearer)
              ▼
         Fastify REST API  (Node 26, port 4000)
         ├─ auth (JWT + bcryptjs, roles admin/manager/operator)
         ├─ 76 endpoints / 11 route modules
         ├─ SQLite via node:sqlite (DatabaseSync)  ── 15 tables
         ├─ routeOptimizer.js   (NN + 2-opt + brute force, pure JS)
         ├─ aiClient.js         (HTTP proxy → Python service)
         └─ googleMaps.js       (key present → google, else demo mode)
              │  HTTP 127.0.0.1:5001
              ▼
         Python AI service (Flask + scikit-learn 1.10)
         ├─ /predict  /predict/batch  /model/info  /eda  /retrain
         └─ RandomForest + Ridge heads, joblib artefacts
```

Design decisions worth recording:

- **The optimiser never depends on the model.** A wrong probability must
  not produce a wrong route; the two subsystems fail independently.
- **The AI service is a separate process.** Python is isolated from the
  Node event loop; when it is unreachable the API answers with a
  *labelled* fallback (`source: "heuristic-fallback-v1"`, thresholds
  0.35/0.65) and the UI shows which source produced the score.
- **Secrets are environment-only.** `GOOGLE_MAPS_API_KEY`,
  `JWT_SECRET`, `AI_SERVICE_URL` and friends are read from `.env`
  (template: `backend/.env.example`); nothing secret is hardcoded or
  returned by any endpoint.

### 5.2 Data model (15 tables)

`businesses · users · customers · operators · orders · predictions ·
routes · route_stops · deliveries · delivery_events · historical_rows ·
notifications · settings · pitstops · pitstop_items`

Workspace contents: 2 businesses · 9 users · 46 customers ·
6 operators · **260 orders** · 242 deliveries · 15 routes · 39 stops ·
260 predictions · **601 historical rows** · 10 notifications ·
4 pitstops / 43 items.

### 5.3 The nine modules

| # | Module | What it does | Key endpoints |
|---|---|---|---|
| 1 | Authentication & users | JWT login/registration, three roles, bcrypt, profile & password | `/api/auth/*`, `/api/users/*` |
| 2 | Dashboard | KPIs, 8-week trend, risk/status splits, activity feed, savings estimate with disclaimer | `/api/dashboard/*` |
| 3 | Orders | Create/edit/search/filter, controlled status workflow (`pending → scheduled → in_progress → delivered`), per-order timeline | `/api/orders/*` |
| 4 | AI delay prediction | Probability, risk band, duration estimate, ranked reasons; what-if scoring, batch backfill, model/EDA views | `/api/predictions/*` |
| 5 | Route optimisation | Pick 2–3 (up to 12) stops; manual sequence vs three algorithms on the same distance model; savings labelled estimate; persist/reorder | `/api/routes/*` |
| 6 | Scheduling | Day/week views, operator assignment with capacity, conflict detection, rule-based suggestions | `/api/schedule/*` |
| 7 | Tracking | Overview / mine / history, status transitions with timestamped event append | `/api/tracking/*` |
| 8 | Historical data | Paged browsing, stats, CSV validate → import (row-level report), clean, export, clear | `/api/history/*` |
| 9 | Analytics | Success rate, duration/distance distributions, monthly trend, district ranking | `/api/analytics/*` |

Cross-cutting: `/api/business`, `/api/settings`, `/api/notifications`,
`/api/pitstops` (admin-writable), `/api/health`, `/api/config`.

### 5.4 Frontend and UX

14 pages on a single hand-maintained design system
(`frontend/src/styles/main.css`): navy/teal palette, Bahnschrift +
Segoe UI + Cascadia Mono type stack, Chart.js visualisations, Pinia
stores, Vue Router with guards.

A dedicated de-genericisation pass removed the standard "AI-generated
UI" tells: **all emoji and glyph icons replaced by one hand-drawn
inline-SVG set** (`components/AppIcon.vue`, 40+ icons), global
`:focus-visible` rings, reduced-motion support, no glow shadows, no
decorative numbering, no sparkle-for-AI motifs. The design audit
scanner went from **44 findings → 6 (0 critical, 0 high; exit 0)** —
the remaining six are documented deliberate brand signatures recorded in
file headers. All pages render with **zero console errors**.

### 5.5 Honesty mechanisms built into the product

| Claim type | Mechanism in code/UI |
|---|---|
| Distance/time savings | labelled `estimate` / `source: google` or `road_model`, dashboard carries a `disclaimer` field |
| Model scores | every response states `source: ai_service` or `heuristic-fallback-v1`; UI shows an "AI Live" or fallback badge |
| Maps | without a key the UI shows a persistent **"Maps · Demo"** badge; `/api/config` exposes `maps.mode` |
| Dataset | health/config expose model status; pages label estimate sources and dataset scope |
| Methodology progress | pitstop status is the project's own record, shown as such |

### 5.6 Open items (Pitstop 3 backlog)

Working application ✅ · initial testing report 🔄 · prototype
demonstration 🔄 · evidence closure 🔄 — plus module-level items for
scheduling/tracking/history/analytics closure records.

---

## 6 ? Pitstop 4 ? Final Validation & Business Readiness ?

**Objective:** evaluate the prototype with representative users and
assess practical business value. **0/10 items ? planned, by design.**

| Category | Planned items |
|---|---|
| Objectives | Evaluate the AI prediction model ? Evaluate route optimisation results |
| Activities | User testing with representative users ? Ususability & feedback collection ? limitations & improvement analysis |
| Deliverables | Final testing report ? business impact assessment ? deployment & future recommendations |
| Validation | Final readiness assessment |
| Evidence | Pitstop 4 evidence |

**Evidence (current):** two informal demo sessions took place by phone with
one delivery business and one independent courier (both anonymous).
Structured feedback and accuracy measurements are still needed.

**What is already in place to support it:** a stable build with 108/108
automated checks, workspace data, documented login credentials, the
pitch deck, and this report. **What it must produce that does not exist
yet:** structured user feedback, real accuracy measurements, validated
pricing (deliberately absent everywhere so far), and a live Google Maps
configuration. Until those exist, the project makes no claim about them.


---

## 7 · Testing & Quality Assurance

Full detail in [`docs/TESTING.md`](TESTING.md). Summary:

| Layer | Tool | Result |
|---|---|---|
| Backend API suite | `backend/test/run-tests.js` (self-hosted, no framework) | **108 / 108 checks passed**, AI service LIVE |
| SPA serving | `backend/test/check-spa.js` | pass — hashed assets, route fallback, config |
| Frontend build | `npm test` (= `vite build`) | clean build, no errors |
| Design audit | avoid-ai-design scanner | 44 → **6 findings (0 critical, 0 high, exit 0)** |
| Browser smoke | headless Edge pass over all pages | zero console errors |
| Model evaluation | seeded train run → `model_report.json` | metrics in §4.4, reproducible |
| Deck QA | `qa_deck.py` + PowerPoint export + `verify_renders.py` | bounds/fonts/overflow/tones clean; 12-page PDF verified |

The API suite walks twelve sections — health & config, auth & role
gates, orders incl. the controlled status workflow, customers &
operators, dashboard, AI prediction (incl. fallback labelling), route
optimisation with algorithm benchmarks, scheduling, tracking,
historical data (validate/import/clean/export), analytics, and admin +
Development Journey (including "operators cannot edit methodology data
→ 403"). Exit code 0 only when every check passes, so it can gate CI.

---

## 8 · Demonstration Results (workspace snapshot)

> **Figures in this section are computed live from the workspace database**
> and the trained model. They demonstrate that the system works end-to-end;
> pilot validation is the deliverable of Pitstop 4.

### 8.1 Dashboard

![Dashboard](../screenshots/02-dashboard.png)

**Figure 3** — Dashboard.

| Indicator | Value |
|---|---|
| Orders in workspace | 260 |
| On-time rate | 90 % |
| Delayed orders | 24 (9.2 %) |
| High-risk open orders | 7 |
| Estimated distance saved | **216.7 km** (labelled estimate, across 35 optimised routes) |

### 8.2 Route optimisation run

![Optimiser result](../screenshots/04-optimizer-result.png)

**Figure 4** — Optimiser comparison, live run (Route #35).

| Metric | Manual sequence | Optimised | Δ |
|---|---|---|---|
| Distance | 54.2 km | **51.3 km** | **−2.9 km (−5.4 %)** |
| Drive time | 149.5 min | **74.2 min** | **−75.3 min** |
| Algorithm | — | exact brute force (n ≤ 8) | — |

### 8.3 AI predictions page

![AI predictions](../screenshots/05-ai-predictions.png)

**Figure 5** — Predictions page against the live model: probability,
risk band, duration estimate and ranked factors per order, with the
held-out metrics (§4.4) displayed alongside and the model source
disclosed.

### 8.4 Complete product tour — every application page

All thirteen product pages, captured from the running application at
1600 × 900 (2× DPI) with DOM-verified content and zero console errors.

<!-- gallery -->
![Sign in](../screenshots/01-login.png)

**Figure 6** — Sign in: branded authentication with workspace accounts.

![Register](../screenshots/13-register.png)

**Figure 7** — Create workspace: business registration and account setup.

![Dashboard](../screenshots/02-dashboard.png)

**Figure 8** — Dashboard: KPIs, 8-week trend, risk/status splits and alerts.

![Orders](../screenshots/03-orders.png)

**Figure 9** — Orders: search, filter, pagination and status actions.

![Order detail](../screenshots/12-order-detail.png)

**Figure 10** — Order detail: timeline, AI risk prediction, explanation and actions.

![Route Optimizer](../screenshots/04-optimizer-result.png)

**Figure 11** — Route Optimizer: live Google map, algorithm comparison and savings.

![AI Predictions](../screenshots/05-ai-predictions.png)

**Figure 12** — AI Predictions: ranked risk table, held-out metrics and factor explanations.

![Delivery Schedule](../screenshots/08-schedule.png)

**Figure 13** — Delivery Schedule: wave planning and planning rules.

![Tracking](../screenshots/09-tracking.png)

**Figure 14** — Tracking: live status board and delivery event history.

![Historical Data](../screenshots/10-historical-data.png)

**Figure 15** — Historical Data: quality report, filters and CSV import.

![Analytics](../screenshots/07-analytics.png)

**Figure 16** — Analytics: performance KPIs, dataset charts and savings breakdown.

![Development Journey](../screenshots/06-development-journey.png)

**Figure 17** — Dawra Development Journey: live four-pitstop methodology record.

![Settings](../screenshots/11-settings.png)

**Figure 18** — Settings: profile, security, workspace parameters, team and system status.
<!-- /gallery -->

---

## 9 · Business Analysis

### 9.1 Target market

| Dimension | Definition |
|---|---|
| Geography | Grand Tunis (Tunis, Ariana, Ben Arous, Manouba) |
| Customers | Owner-operated delivery SMBs, 3–15 vehicles, 1–3 districts of daily reach |
| Segments | pharmacy/grocery couriers · pastry & bakery · furniture & spare parts · same-day e-commerce fulfilment |
| Buyer | the owner/dispatcher (also the daily user) |
| Trigger | repeated late-delivery complaints or fuel-cost pressure |

### 9.2 Value proposition

1. **See risk before dispatch** ? a per-order delay probability with
   plain-language reasons, instead of discovering lateness via phone
   calls.
2. **Drive fewer kilometres** ? algorithmic stop sequencing with an
   explicit manual-vs-optimised comparison every time (figures labelled
   as estimates until verified against vehicle telemetry).
3. **One system of record** ? orders, assignments, live status and
   history replace notebooks and chat threads, making analytics (module
   9) possible at all.

**Early feedback:** Two informal demo sessions were held by phone with one
delivery business and one independent courier (both anonymous). They gave
an early positive signal about the clarity of the route comparison and the
delay-risk explanations. This is not evidence of adoption.

**Evidence status:** early positive signal, not adoption. Value statements
1?3 are supported by the working prototype. Structured pilot evidence is
the explicit deliverable of Pitstop 4.


### 9.3 Roadmap

| Phase | When | Content |
|---|---|---|
| Now | Pitstop 3 close | freeze prototype, complete testing report, internal demonstration |
| Next | Pitstop 4 | pilot with 1–2 Grand Tunis teams, usability sessions, real accuracy measurement, pricing validation |
| Later | Post-readiness | driver-side mobile view, GPS-fed distance validation, fleet telemetry integration, multi-depot, probability calibration |

### 9.4 Risks and mitigations

| Risk | Mitigation |
|---|---|
| Workspace metrics may not transfer to a new fleet | chronological split already used; Pitstop 4 pilot evaluation before any external claim |
| Small test set → unstable metrics | retraining path built in (`/retrain`, backfill); metrics always published with sample size |
| Road-distance accuracy | Google Routes API with local road-model fallback; GPS validation in Pitstop 4 |
| Users distrust a black box | per-prediction explanations (surrogate R² 0.98) and visible model source on every score |
| Scope creep toward fleet/GPS | scope fixed in §1.4; backlog keeps driver app out of this phase |

---

## 10 · Team & Roles

| Member | Role |
|---|---|
| **Mohamed Amine Klila** | Project Lead & Full-Stack Developer |
| **Bara Whibi** | AI / ML Engineer |
| **Eya Rbaii** | Frontend & UX Designer |
| **Nour Mediouni** | Backend & Data Engineer |
| **Yasmine Mejri** | QA Engineer & Business Analyst |

---

## 11 ? Conclusion

DAWRA TN is a complete, runnable response to a verified problem: Grand
Tunis delivery SMBs plan in their heads and learn too late. The
prototype ships all nine required modules on the required stack, a
reproducibly evaluated delay model, a real optimisation algorithm, and
an unusually disciplined honesty layer ? estimates labelled, model
sources disclosed, estimates labelled, methodology progress live
in the product.

Two of four pitstops are closed with their validation gates passed; the
prototype pitstop is functional and finishing its evidence; the final
validation pitstop is queued for exactly the thing the project has been
careful to sequence properly ? contact with pilot users and their own data.
The early informal demo feedback is a starting point for Pitstop 4, not a
substitute for structured pilot validation.


## Appendix A · Deliverables index

| Deliverable | Path |
|---|---|
| Source — full stack | `frontend/` · `backend/` · `ai-service/` |
| README | `README.md` |
| Architecture | `docs/ARCHITECTURE.md` |
| API reference (76 endpoints) | `docs/API.md` |
| Testing report | `docs/TESTING.md` |
| Pitstop record | `docs/PITSTOPS.md` |
| Model evaluation | `ai-service/reports/MODEL_EVALUATION.md` |
| Dataset analysis (Pitstop 2) | `ai-service/reports/PITSTOP_2_DATASET_ANALYSIS.md` |
| Historical dataset | `ai-service/data/historical_deliveries.csv` (610 → 601 cleaned) |
| Pitch deck (14 slides, 16:9) | `presentation/DAWRA_TN_Pitch_Deck.pptx` + `.pdf` |
| App screenshots (all 13 pages, verified) | `screenshots/*.png` (+ `.txt` DOM sidecars) |
| Logo assets | `assets/logo-mark.svg` · `assets/logo.svg` |
| Environment template | `backend/.env.example` |
| This report | `docs/REPORT.md` + `docs/REPORT.pdf` |

## Appendix B · Figure sources & reproducibility

1. The training/analysis dataset is `ai-service/data/historical_deliveries.csv`
   (610 raw → 601 cleaned rows) and can be replaced through the CSV import
   workflow in the Historical Data module.
2. Dashboard, optimiser and prediction figures quoted in this report are
   computed from the live workspace database, Google Routes API road data
   and `artifacts/model_report.json` of the reproducible training run.
3. Distance/time savings are **estimates** derived from road distances,
   not measurements from vehicles.
4. Model metrics are **held-out test results** from the chronological split
   and are labelled as such wherever they appear (report, UI, deck).
5. No adoption, revenue, or pricing figures are claimed. Early informal
   demo feedback is described in Section 9 and is treated as an early
   signal only; structured pilot evidence is Pitstop 4's job.
6. Pitstop progress (63 %) is the project's own recorded status.

## Appendix C · Reproduction

```powershell
# 1. AI service (trains on first run, ~5 s)
cd ai-service ; python run.py            # http://127.0.0.1:5001

# 2. API + web app (initialises the workspace on first run)
cd backend ; npm install ; npm start     # http://127.0.0.1:4000

# 3. Tests
cd backend ; npm test                    # 108/108
cd frontend ; npm test                   # vite build

# 4. Deck + report
cd presentation ; python build_deck.py ; python qa_deck.py
cd .. ; node tools/md_to_pdf.mjs --input docs/REPORT.md --output docs/REPORT.pdf
```

*Login: `admin@dawra.tn` / `Dawra@2026` (change before any deployment).*
