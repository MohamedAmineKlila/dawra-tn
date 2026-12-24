# DAWRA TN — The Four Pitstops

DAWRA TN is delivered through four sequential project pitstops. The same
data lives in the SQLite tables `pitstops` / `pitstop_items`, is served by
`GET /api/pitstops`, and is rendered live in the app on the
**Development Journey** page — where an admin can update progress.

> Progress shown here is the project's own recorded status, not an
> external certification.

**Overall: 63 % complete** (P1 10/10 · P2 11/11 · P3 6/12 · P4 0/10)

---

## Pitstop 1 — Problem Definition & Verification ✅ completed (10/10)

**Objective:** Define and verify the real delivery-planning problem faced
by Tunisian SMBs in Grand Tunis.

| Category | Items |
|---|---|
| Objectives | Identify delivery-planning difficulties · Define target users |
| Activities | Stakeholder & operations review · Scope and objectives workshop · Data requirements definition · Consent & confidentiality protocol |
| Deliverables | Problem definition document · Requirements specification |
| Validation | **Problem verified with operators** |
| Evidence | Pitstop 1 evidence |

**Outcome:** an agreed problem statement — deliveries planned in heads,
on paper and in group chats — with named target users (owner-operated
delivery teams of 3–15 people) before any code was written.

---

## Pitstop 2 — Problem Validation & AI Experimentation ✅ completed (11/11)

**Objective:** Validate the identified problem and investigate the
feasibility of AI delay prediction and route optimisation.

| Category | Items |
|---|---|
| Objectives | Analyse the historical delivery dataset |
| Activities | Data cleaning & preprocessing · Exploratory data analysis · Feature engineering · Initial ML experiments · Route optimisation feasibility study |
| Deliverables | Data-quality report · Exploratory visualisations · Initial model experiments & evaluation |
| Validation | **Preliminary model accepted** |
| Evidence | Pitstop 2 evidence |

**Outcome (reports in `ai-service/reports/`):**

- `PITSTOP_2_DATASET_ANALYSIS.md` — 610 raw rows → 601 cleaned
  (6 duplicates + 3 impossible values removed), 28.1 % delay rate,
  EDA charts and data-quality findings.
- `MODEL_EVALUATION.md` — chronological hold-out (train 480 / test 121,
  no shuffle). RandomForest chosen: **ROC-AUC 0.7945, PR-AUC 0.6648,
  F1 0.6813, recall 0.8158** against LogisticRegression, GradientBoosting
  and a dummy baseline. Ridge duration head: MAE 4.65 min, R² 0.909.
  Per-prediction linear-surrogate explanations (fit R² 0.98).
- Route optimisation feasibility confirmed: nearest-neighbour → 2-opt →
  exact brute force (n ≤ 8), independent of the risk model.

---

## Pitstop 3 — Prototype Development 🔄 in progress (6/12, 50 %)

**Objective:** Transform the validated concept into a functional DAWRA TN
prototype on the agreed stack (Vue 3 · Node/Fastify · SQLite ·
scikit-learn · Google Maps).

Started 2026-10-19.

| Category | Items | Status |
|---|---|---|
| Objective | Build the 9 agreed application modules | in progress |
| Activities | Authentication & user management | ✅ done |
| | Business, customer & operator management | ✅ done |
| | Order management | ✅ done |
| | AI delay prediction integration | ✅ done |
| | Route optimisation (2–3 stops) | ✅ done |
| | Scheduling, tracking, history, analytics | 🔄 in progress |
| | Dashboard & visualisation | ✅ done |
| Deliverables | Working application | 🔄 in progress |
| | Initial testing report | 🔄 in progress |
| Validation | Prototype demonstration | 🔄 in progress |
| Evidence | Pitstop 3 evidence | 🔄 in progress |

**Current state:** all nine modules are implemented and the backend test
suite passes 108/108 (`docs/TESTING.md`); the remaining items are the
formal testing report, the demonstration and evidence closure.

---

## Pitstop 4 — Final Validation & Business Readiness ⏳ planned (0/10)

**Objective:** Evaluate the prototype with representative users and
assess practical business value.

| Category | Items |
|---|---|
| Objectives | Evaluate the AI prediction model · Evaluate route optimisation results |
| Activities | User testing with representative users · Usability & feedback collection · Limitations & improvement analysis |
| Deliverables | Final testing report · Business impact assessment · Deployment & future recommendations |
| Validation | **Final readiness assessment** |
| Evidence | Pitstop 4 evidence |

**Planned work:** pilot with a Grand Tunis delivery team, collect real
feedback, validate pricing (deliberately *not* stated as a fact in the
deck), and produce the final testing report and deployment
recommendations — including a live Google Maps key and a driver-side
mobile view.

---

## Where this is visible in the product

- **UI:** sidebar → *Development Journey* — overall progress ring,
  per-pitstop timeline, expandable objectives/activities/deliverables/
  validation/evidence, item-level status (admin can update).
- **API:** `GET /api/pitstops` (auth), `PATCH /api/pitstops/:id` and
  `PATCH /api/pitstops/:id/items/:itemId` (admin only — operators get
  403, covered by the test suite).
- **Deck:** slide 10 (Roadmap) renders the same four pitstops and the
  63 % overall progress.
