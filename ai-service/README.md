# DAWRA TN (دَوْرة تونس) — AI Service

Machine-learning service for the DAWRA TN delivery-optimization platform:
delay-risk prediction and delivery-duration estimation for Grand Tunis
delivery SMBs.

> `data/historical_deliveries.csv` is the workspace's historical delivery
> table used to train and evaluate the models. It can be replaced through
> the CSV import workflow in the application, followed by `python run.py --train`.

Route/dispatch optimization is a **separate component** owned by another
engineer — this service only does data, ML and predictions.

---

## 1. Requirements

* Python 3.15 (verified), Windows/macOS/Linux
* Dependencies: `requirements.txt`
  (scikit-learn, pandas, numpy, joblib, flask, matplotlib, Pillow)

```powershell
cd dawra-tn\ai-service
pip install -r requirements.txt
```

## 2. Train

```powershell
python run.py --train          # train, then start the server
# or just the training step:
python -m src.train
```

Training produces:

| File | Contents |
|------|----------|
| `data/historical_deliveries_clean.csv` | cleaned dataset (from `python -m src.cleaning`) |
| `artifacts/model_report.json` | full model comparison report |
| `artifacts/model.joblib` | best classifier + regressor + feature pipeline |
| `artifacts/model_meta.json` | serving metadata (version, thresholds, defaults) |
| `artifacts/*.png`, `artifacts/eda_report.json` | EDA charts + stats (`python -m src.eda`) |

## 3. Run

```powershell
python run.py                  # serves http://127.0.0.1:5001
                               # (auto-trains first if artifacts/model.joblib is missing)
python run.py --host 0.0.0.0 --port 5002
```

Optional configuration: copy `.env.example` → `.env` (`HOST`, `PORT`, `FLASK_DEBUG`).

CORS is enabled for the frontend dev server origins
`http://localhost:5173` and `http://127.0.0.1:5173`.

## 4. Endpoints & curl examples

### `GET /health`

```powershell
curl http://127.0.0.1:5001/health
# {"status":"ok","model_loaded":true,"model_version":"1.0.0"}
```

### `GET /model/info`

Metrics, algorithm, features, thresholds and training/split dates:

```powershell
curl http://127.0.0.1:5001/model/info
```

### `GET /eda`

Dataset statistics + data-quality report (charts written to `artifacts/`):

```powershell
curl http://127.0.0.1:5001/eda
```

### `POST /predict` — single order

```powershell
curl -X POST http://127.0.0.1:5001/predict -H "Content-Type: application/json" -d '{
  "district": "Ariana",
  "distance_km": 8.5,
  "day_of_week": 2,
  "hour_of_day": 17,
  "order_hour": 17,
  "items_count": 4,
  "vehicle_type": "moto",
  "traffic_level": "high",
  "weather": "rain",
  "is_peak_day": 1,
  "service_type": "express",
  "operator_experience_years": 3.5,
  "order_created_at": "2026-10-14T17:05:00",
  "promised_at": "2026-10-14T19:05:00"
}'
```

Response (abridged):

```json
{
  "delay_probability": 0.7523,
  "risk_level": "high",
  "estimated_duration_min": 60.3,
  "estimated_arrival_at": "2026-10-14T18:05:15",
  "delay_minutes_estimate": -59.7,
  "explanation": [{"feature": "service_type_express", "value": 1.0, "contribution": 0.203}, "..."],
  "top_reasons": ["Biggest driver: an express order with only a 120-minute promise raises the delay risk ..."],
  "imputed_features": [],
  "model_version": "1.0.0",
  "trained_at": "2026-12-18T13:44:00+00:00"
}
```

Notes:

* All fields are optional — at least one recognizable field is required.
  Missing `traffic_level` / `weather` / `distance_km` / … are imputed with the
  training-time strategy and listed in `imputed_features`.
* `risk_level` thresholds: **low < 0.35 ≤ medium < 0.65 ≤ high**.
* `delay_minutes_estimate` = predicted duration − promised window
  (positive ⇒ expected to arrive late).

PowerShell equivalent:

```powershell
Invoke-RestMethod -Uri http://127.0.0.1:5001/predict -Method Post `
  -ContentType 'application/json' -Body $json
```

### `POST /predict/batch`

```powershell
curl -X POST http://127.0.0.1:5001/predict/batch -H "Content-Type: application/json" -d '{
  "predictions": [
    {"district": "La Marsa", "service_type": "same_day", "distance_km": 14.2,
     "items_count": 2, "order_created_at": "2026-10-20T09:00:00"},
    {"district": "Tunis", "service_type": "express", "hour_of_day": 18, "traffic_level": "high"}
  ]
}'
```

### `POST /retrain`

Re-runs the full training pipeline and returns the new model report:

```powershell
curl -X POST http://127.0.0.1:5001/retrain
```

### Errors

All errors are JSON: `{"error": "<message>", "status": <code>}` with
`400` (bad payload), `404`, `405`, `500`, or `503` (model unavailable).

## 5. Project layout

```
ai-service/
├── data/
│   ├── historical_deliveries.csv          # raw historical dataset (610 rows)
│   └── historical_deliveries_clean.csv    # cleaned by src/cleaning.py
├── src/
│   ├── cleaning.py                # dedupe, impossible rows, imputation, report
│   ├── eda.py                     # stats + PNG charts in artifacts/
│   ├── features.py                # cyclical + bins + one-hots (persisted w/ model)
│   ├── train.py                   # chronological split, model comparison, export
│   ├── explain.py                 # per-prediction contributions + top_reasons
│   ├── predict.py                 # single/batch prediction logic
│   └── app.py                     # Flask API (127.0.0.1:5001)
├── artifacts/                     # model.joblib, model_report.json, charts…
├── reports/                       # PITSTOP_2_DATASET_ANALYSIS.md, MODEL_EVALUATION.md
├── run.py                         # one entry point
├── requirements.txt
└── .env.example
```

## 6. Pipeline order

```powershell
python -m unittest discover -s tests # optional: run service checks
python -m src.cleaning            # -> data/historical_deliveries_clean.csv
python -m src.eda                 # -> artifacts/*.png + eda_report.json
python -m src.train               # -> artifacts/model*.{joblib,json}
python run.py                     # serve
```

## 7. Methodology note

This work is **Pitstop 2 — Problem Validation and AI Experimentation** of the
DAWRA TN methodology: dataset analysis, data-quality reporting, EDA and a
first honest model experiment. See:

* `reports/PITSTOP_2_DATASET_ANALYSIS.md` — dataset analysis + EDA findings
* `reports/MODEL_EVALUATION.md` — real, reproducible evaluation numbers

All metrics quoted in those reports come from `artifacts/model_report.json`
produced by actually running `python -m src.train`.
