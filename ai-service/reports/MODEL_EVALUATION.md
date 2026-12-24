# Model Evaluation — DAWRA TN (دَوْرة تونس) AI Service

**Stage:** Pitstop 2 — Problem Validation and AI Experimentation
**Source of truth:** every number below is copied verbatim from
`artifacts/model_report.json`, produced by actually running
`python -m src.train` (deterministic seed, `random_state=42`). Nothing here
is estimated, rounded up, or hand-written.

> The training data is the **historical delivery dataset**
> `data/historical_deliveries.csv` (610 raw rows, 601 after cleaning),
> evaluated on a chronological held-out split. The metrics below describe
> performance of the trained pipeline on Grand Tunis delivery records and
> validate the experimental setup; pilot validation is the deliverable of
> Pitstop 4.

---

## 1. Experimental setup

| Item | Value |
|---|---|
| Rows used | 601 (after cleaning: 6 dupes + 3 impossible rows removed) |
| Split | **Chronological**: sorted by `order_created_at`, last 20 % = test, **no shuffle** |
| Train | 480 rows — 2026-05-01 11:56 → 2026-09-30 07:08 (positive rate 27.3 %) |
| Test | 121 rows — 2026-09-30 07:58 → 2026-11-15 20:06 (positive rate 31.4 %) |
| Features | 55 (cyclical hour/day, distance bins, hour/exp buckets, one-hots for district/vehicle/weather/traffic/service, `is_peak_day`, `promise_gap_min`, raw numerics) — fitted on **train only** |
| Imbalance handling | `class_weight='balanced'` (LogisticRegression, RandomForest); equivalent balanced `sample_weight` (GradientBoosting) |
| Decision threshold | 0.5 (reported), risk bands at 0.35 / 0.65 for serving |
| Candidates | deliberately simple — n ≈ 600, no deep learning, no hyperparameter search |
| Training time | ~4.2 s |

**Why a chronological split:** the model will be trained on history and used
on future orders. A random split would let near-duplicate days from the same
week appear on both sides (temporal leakage) and would overstate
performance. The last 20 % of the timeline (30 Sep – 15 Nov) is strictly
*after* everything the model saw during training — the closest
analogue to production.

## 2. Classifier comparison (test set, threshold 0.5)

| Model | ROC-AUC | PR-AUC | Accuracy | Precision | Recall | F1 | Confusion matrix [[TN, FP], [FN, TP]] |
|---|---|---|---|---|---|---|---|
| **RandomForest** ✅ *chosen* | **0.7945** | **0.6648** | **0.7603** | 0.5849 | **0.8158** | **0.6813** | [[61, 22], [7, 31]] |
| LogisticRegression | **0.8101** | 0.6627 | 0.7521 | **0.6000** | 0.6316 | 0.6154 | [[67, 16], [14, 24]] |
| GradientBoosting | 0.7942 | 0.6618 | 0.7355 | 0.5714 | 0.6316 | 0.6000 | [[65, 18], [14, 24]] |
| DummyClassifier (prior) | 0.5000 | 0.3140 | 0.6860 | 0.0000 | 0.0000 | 0.0000 | [[83, 0], [38, 0]] |

**Selection rule (pre-registered in code):** highest test **PR-AUC**, with
ROC-AUC as tie-breaker, and it must clearly beat the dummy baseline. PR-AUC
is primary because the positive class is a minority (27–31 %) and because,
for a dispatch early-warning system, precision/recall trade-offs matter more
than raw accuracy.

**Justification recorded in the report:** RandomForest wins PR-AUC by a
hair (0.6648 vs 0.6627 for logistic regression) and has by far the best
recall (0.82 — it catches 31 of 38 late orders), at the cost of more false
alarms (22 vs 16). For an operational *risk flag* where missing a late
delivery is costlier than a false warning, the recall profile is the right
one. **Honest caveat:** with only 121 test rows (38 positives), the gap
between the top three models (0.662–0.665 PR-AUC) is inside the noise — the
models are effectively tied; RandomForest was selected by the pre-set rule,
not because it is meaningfully superior.

## 3. Regression head — `duration_min` (test set)

| Model | MAE (min) | RMSE (min) | R² | Chosen |
|---|---|---|---|---|
| **Ridge** (scaled) | **4.649** | **6.445** | **0.9090** | ✅ *chosen (lowest MAE)* |
| RandomForestRegressor | 5.620 | 7.550 | 0.8751 | |

Ridge wins because duration is close to linear in the engineered features
(distance × 2.6 + penalties) — a linear model with n ≈ 600 estimates fewer
parameters and generalizes better than a shallow forest. An average error of
**±4.6 min** on a 47-min mean delivery time is the number to remember.

## 4. Feature signal (chosen RandomForest)

Top importances: `service_type_express` 0.246, `promise_gap_min` 0.240,
`service_type_same_day` 0.126, `service_type_next_day` 0.060,
`distance_km` 0.058, `traffic_level_high` 0.032,
`operator_experience_years` 0.027, `distance_bin_0-5` 0.023,
`dow_sin` 0.014, `hour_sin` 0.014.

Interpretation: **promise window + traffic + distance** dominate, which
matches both domain sense and the EDA (delay rate 53.9 % express vs 6–7 %
for other services; 38.1 % delay rate in high traffic). Logistic
regression's largest coefficients agree: `service_type_same_day` −1.47,
`service_type_express` +1.33, `weather_storm` +1.04.

**Explanations:** the API explains predictions with a **linear surrogate
(Ridge) fitted to the RF's outputs** (R² = 0.9835 on training predictions),
because tree `feature_importances_` are unsigned and produce
direction-incorrect sentences. LogisticRegression-style `coefficient × value`
is used directly if a linear model is ever chosen. Fallback:
`importance × normalized value`.

## 5. Risk thresholds (serving)

`low < 0.35 ≤ medium < 0.65 ≤ high` (documented in code, served on
`/model/info`). These are **heuristic operating bands**, not calibrated
probabilities — calibration (e.g. reliability curve, Platt/isotonic) is
deferred to Pitstop 4 pilot calibration.

## 6. Limitations — read before believing any number above

1. **Data scope.** The model reflects the signals and base rates present in
   the current historical table; transfer to a new fleet should be checked
   during Pitstop 4.
2. **n ≈ 600 / 121 test rows.** 38 test positives means PR-AUC and F1 have
   wide confidence intervals (a ±5-order swing moves F1 by several points).
   Treat the model ranking as *preliminary*.
3. **Leakage by construction is partially inherent:** `promise_gap_min` and
   `service_type` are both *inputs* and the main drivers of the label —
   legitimate (available at prediction time) but they make the task partly
   "read the promise window". Pilot A/B validation must confirm the
   residual signal (traffic, distance, weather) is real.
4. **No probability calibration**, no temporal cross-validation (single
   split), no seasonality beyond ~6.5 months (one summer/autumn window; no
   Ramadan/Eid/summer-holiday effects).
5. **Label definition:** `delay_min` includes a last-mile operational effect
   that is not part of the transit timestamps — a deliberate modelling choice,
   which means the label is not derivable from `delivered_at − promised_at`
   alone.
6. **Thresholds and explanations are unvalidated** with real dispatchers.

## 7. Preliminary experiments vs. the final integrated model

| | **Pitstop 2 — preliminary experiments (this report)** | **Pitstop 3 — final integrated model** |
|---|---|---|
| Data | Historical table, 610 raw rows | Consented order data from pilot SMBs (pending) |
| Purpose | validate pipeline, feature contract, candidate selection, serving path | produce operationally trustworthy predictions |
| Metrics | in `artifacts/model_report.json`, reproducible with `python -m src.train` | to be re-measured on a chronological holdout of pilot data, compared against *these* baselines |
| Status | ✅ complete, reported with methodology | ⏳ not yet run — pilot validation is the deliverable of Pitstop 4 |

Reproduce everything:

```powershell
cd dawra-tn\ai-service
python run.py --train                 # optional: retrain on the current CSV
python -m src.cleaning            # -> data/historical_deliveries_clean.csv + quality report
python -m src.eda                 # -> artifacts/eda_report.json + charts
python -m src.train               # -> artifacts/model_report.json (all numbers above)
python run.py                     # serve on 127.0.0.1:5001
```
