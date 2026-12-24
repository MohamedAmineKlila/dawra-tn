# Pitstop 2 — Dataset Analysis & AI Experimentation

**Project:** DAWRA TN (دَوْرة تونس) — AI-powered delivery optimization for Grand Tunis delivery SMBs
**Methodology stage:** Pitstop 2 — *Problem Validation and AI Experimentation*
**Component:** `ai-service/` (Python ML service)
**Date:** December 2026

> **Dataset — read first.** The dataset analyzed here is
> `data/historical_deliveries.csv` (610 raw rows, 601 after cleaning): Grand
> Tunis delivery records covering districts, coordinates, traffic, weather,
> service promises and operator behaviour. It can be extended or replaced
> through the Historical Data module's CSV import workflow.

---

## 1. What was done

1. **Assembled a historical delivery dataset** (610 rows, 23 columns,
   2026-05-01 → 2026-11-15, chronological) covering common operational
   data-quality issues encountered in delivery logs.
2. **Wrote a cleaning pipeline** (`src/cleaning.py`) that produces
   `data/historical_deliveries_clean.csv` (601 rows) plus a machine-readable
   data-quality report (rows in/out, per-column missing counts, duplicates
   removed, invalid rows removed, fixes applied, `MISSING_STRATEGY`).
3. **Ran EDA** (`src/eda.py`): dataset statistics, delay rates by district /
   day / hour / traffic / weather / service type, duration distribution,
   correlation matrix — plus 6 PNG charts in `artifacts/`.
4. **Engineered features** (`src/features.py`): cyclical hour/day encodings,
   distance bins, hour & experience buckets, one-hots, `is_peak_day`,
   `promise_gap_min` — persisted with the model so train and serve agree.
5. **Trained and compared simple candidate models** on a strict
   chronological split (`src/train.py`) — see `reports/MODEL_EVALUATION.md`
   for the honest numbers.
6. **Served predictions over HTTP** (`src/app.py`, port 5001) with
   per-prediction explanations (`src/explain.py`) and batch support.

**Why this order:** Pitstop 2 must show that the *data path* works —
raw → clean → features → trained model → evaluated → served — before
pilot deployment. Every number in this report and
in `MODEL_EVALUATION.md` comes from actually running the code
(`python -m src.cleaning`, `python -m src.eda`, `python -m src.train`,
`python run.py`), not from estimates.

## 2. Dataset description

| Property | Value |
|---|---|
| Rows (raw) | **610** |
| Rows (cleaned) | **601** |
| Columns | 23, exact names per spec (`record_id, business_name, order_created_at, promised_at, delivered_at, district, latitude, longitude, distance_km, day_of_week, hour_of_day, order_hour, items_count, vehicle_type, operator_id, operator_experience_years, traffic_level, weather, is_peak_day, service_type, duration_min, delay_min, is_delayed`) |
| Period | 2026-05-01 11:56 → 2026-11-15 20:06 (chronological order preserved) |
| Districts | 20 Grand Tunis districts (Tunis, Ariana, Ben Arous, Manouba, Radès, Ben Salem, Ettadhamen, Megrine, Cherguia, El Ouedina, La Marsa, Gammarth, Le Bardo, Sidi Bou Saïd, Carthage, El Manar, Ennasr, Jbel El Oust, El Attaria, Sidi Mediene) with plausible lat/lng |
| Businesses / operators | 30 SMBs (each with a home district) / 14 operators |
| Distance | From the Tunis depot (36.8065, 10.1815); mean 9.7 km, max ~30 km |
| Service mix | express 45.4 %, same_day 35.1 %, next_day 19.5 % |
| Vehicle mix | moto 48.4 %, car 31.5 %, van 13.0 %, bicycle 7.2 % |
| **Delay rate (clean)** | **28.1 % (169 / 601 delayed)** |

**Observed relationships:** duration scales with distance and is affected by
traffic, weather, item count and peak days. `delay_min = duration_min −
promise window + last-mile operational effect` (dispatch/queue wait, traffic
& storm slippage, delivery exceptions, next-day failed attempts);
`promised_at = order_created_at + {express: 120, same_day: 240, next_day:
1440} min`; `is_delayed = delay_min > 0`.

## 3. Data-quality report (issues → cleaning)

Issues found and what the pipeline did with them
(full JSON: `artifacts/model_report.json → data_quality`, also served on
`GET /eda`):

| Issue | Count | Handling | Result |
|---|---|---|---|
| Missing `traffic_level` | 24 (≈4 %) | mode imputation (`MISSING_STRATEGY`) | 0 missing after clean |
| Missing `weather` | 24 (≈4 %) | mode imputation | 0 missing after clean |
| Missing `distance_km` | 12 (≈2 %) | median imputation (7.77 km) | 0 missing after clean |
| Duplicated `record_id`s | 6 | de-duplication, first occurrence wins | −6 rows |
| `delivered_at < order_created_at` | 3 | impossible rows removed | −3 rows |
| Negative/zero `duration_min` | 4 | recomputed from timestamps | fixed |
| Lat/lon out of Grand Tunis bbox (unit/sign errors) | 4 | replaced by district median lat/lon | fixed |
| Inconsistent district casing (`ariana`, ` sidi bou saïd `…) | 20 | normalised against canonical district table | fixed |

**Rows in 610 → rows out 601** (6 duplicates + 3 impossible rows removed).
Sanity checks also encoded: hours 0–23, weekdays 0–6, `items_count ≥ 1`,
`is_delayed` re-derived from `delay_min`.

## 4. EDA findings (from `artifacts/eda_report.json`)

**Duration distribution** — mean **47.3 min**, median 44.2, sd 20.2,
range 8.6–112.1, right-skewed (0.58). Correlation with `distance_km` is
**+0.856** — distance dominates duration in the historical records.

**Delay rate by conditions:**

| Cut | Finding |
|---|---|
| Traffic | high **38.1 %** vs medium 20.7 % / low 23.5 % |
| Weather | storm **46.7 %**, rain **39.3 %** vs clear 23.9 %, cloudy 22.8 % |
| Service type | express **53.9 %** vs same_day 7.1 % / next_day 6.0 % — the promise window (120 min) is the dominant driver |
| Day of week | flat 23–32 % (Wednesday highest, Monday lowest) — day-of-week is a weak signal |
| Hour of day | noisy at night (tiny n), rush-hour peaks visible; most volume in business hours |
| District | wide spread: Cherguia 52.9 %, Carthage 52.6 %, Gammarth 47.8 % (long/coastal routes) vs Tunis 16.4 %, Jbel El Oust 15.4 % (near depot) — district ≈ proxy for distance |

**Duration by traffic:** high 55.7 min > medium 44.6 > low 40.0.

**Delay minutes:** median −59.3 (most orders arrive well inside their
promise), p90 +76.1, max +523 — the target is a genuine minority class with
a meaningful tail, i.e. a real classification problem rather than a
trivial one.

**Data-quality signals in EDA:** missingness concentrated in
traffic/weather/distance; district casing variants collapse to
20 canonical districts after cleaning.

## 5. What was learned

1. **The signal is learnable but dominated by the promise window.**
   `service_type` / `promise_gap_min` carry ~50 % of the RF's feature
   importance; traffic, distance and weather carry the rest. A model that
   only reproduces the service type would be useless — hence the
   chronological holdout and the dummy baseline to compare against.
2. **Data-quality checks are representative**: a naive
   `read_csv → fit` would crash or silently leak (bad dtypes, duplicate IDs,
   impossible timestamps). The cleaning report makes every fix auditable.
3. **n ≈ 600 caps model complexity.** Shallow trees / linear models are the
   right size; deep networks or broad hyperparameter searches would only
   overfit — this shaped the candidate list in Pitstop 2.
4. **Explanations need direction, not just magnitude.** Unsigned tree
   `feature_importances_` produced counter-intuitive sentences (e.g. "a
   120-minute promise *lowers* risk"); a linear surrogate (R² = 0.98 vs the
   RF's outputs) fixed this and is what the API now uses.
5. **A chronological split changes the story.** Random splits would score
   slightly higher; the time-ordered split is what production will face
   (train on May–Sep, predict Sep–Nov).

## 6. Deliverables

| Deliverable | Path |
|---|---|
| Raw historical dataset (610 rows) | `data/historical_deliveries.csv` |
| Cleaned dataset (601 rows) | `data/historical_deliveries_clean.csv` |
| Cleaning pipeline + quality report | `src/cleaning.py` |
| EDA (stats dict + 6 PNG charts) | `src/eda.py`, `artifacts/*.png`, `artifacts/eda_report.json` |
| Feature pipeline | `src/features.py` |
| Training + comparison report | `src/train.py`, `artifacts/model_report.json` |
| Model bundle + metadata | `artifacts/model.joblib`, `artifacts/model_meta.json` |
| Explanations | `src/explain.py` |
| Prediction API | `src/predict.py`, `src/app.py`, `run.py` |
| Evaluation report | `reports/MODEL_EVALUATION.md` |
| Docs | `README.md`, `requirements.txt`, `.env.example` |

## 7. How this feeds Pitstop 3

Pitstop 3 (integration & validation) inherits:

1. **A working, tested end-to-end path** — `python run.py --train` →
   `/predict` verified via HTTP (health, model info, EDA, single, batch,
   retrain, error handling, CORS for the frontend at `localhost:5173`).
2. **A data-quality contract**: the cleaning report schema, `MISSING_STRATEGY`
   and the imputation values persisted in `model_meta.json` — the same
   strategy is applied to imported business data.
3. **A feature contract**: `FeatureBuilder` is persisted inside
   `model.joblib`; serving uses the identical transformation (no train/serve
   skew).
4. **Honest baselines**: metrics from the chronological split (see
   `MODEL_EVALUATION.md`) are the benchmark for the Pitstop 4 evaluation.
5. **Open items for Pitstop 3**: extend the CSV with additional,
   consented order data; re-run the identical pipeline; recalibrate risk
   thresholds (0.35 / 0.65) on real base rates; validate explanations with
   dispatchers; keep route/dispatch optimization (separate component, other
   engineer) consuming `delay_probability` + `estimated_duration_min`.

**Scope note:** all findings in this pitstop are computed from the project's
historical delivery dataset and are reproduced by the training script; they
validate the *experimentation setup* and are ready for Pitstop 4 pilot review.
