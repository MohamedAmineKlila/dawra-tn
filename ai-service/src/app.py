"""
Flask HTTP service for the DAWRA TN (دَوْرة تونس) ML API.

Default: host 127.0.0.1, port 5001 (override with HOST/PORT env vars or
`python run.py --host ... --port ...`).

Endpoints
  GET  /health         -> {status, model_loaded, model_version}
  GET  /model/info     -> metrics, algorithm, features, thresholds, trained_at
  GET  /eda            -> EDA + data-quality dict (charts written to artifacts/)
  POST /predict        -> single delay-risk prediction
  POST /predict/batch  -> {predictions: [...]}
  POST /retrain        -> re-runs training, returns the new model report

CORS is enabled for http://localhost:5173 and http://127.0.0.1:5173
(the Vite dev server used by the frontend).

NOTE: the model is trained on the bundled historical dataset (see README.md).
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from flask import Flask, jsonify, request

from . import eda as eda_module
from . import predict as predict_module
from . import train as train_module
from .utils import jsonable

ALLOWED_ORIGINS = {"http://localhost:5173", "http://127.0.0.1:5173"}
ROOT = Path(__file__).resolve().parent.parent
MODEL_REPORT = ROOT / "artifacts" / "model_report.json"

app = Flask("dawra_tn_ai_service")

_EDA_CACHE: dict[str, Any] | None = None


# --------------------------------------------------------------------------
# CORS (manual — no extra dependency; only the frontend dev origins allowed)
# --------------------------------------------------------------------------
@app.after_request
def _cors(response):  # type: ignore[no-untyped-def]
    origin = request.headers.get("Origin")
    if origin in ALLOWED_ORIGINS:
        response.headers["Access-Control-Allow-Origin"] = origin
        response.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
        response.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
        response.headers["Vary"] = "Origin"
    return response


# --------------------------------------------------------------------------
# JSON errors
# --------------------------------------------------------------------------
def _error(message: str, status: int) -> tuple[Any, int]:
    return jsonify({"error": message, "status": status}), status


@app.errorhandler(404)
def _not_found(_e):  # type: ignore[no-untyped-def]
    return _error("not found: see README.md for available endpoints", 404)


@app.errorhandler(405)
def _method_not_allowed(_e):  # type: ignore[no-untyped-def]
    return _error("method not allowed for this endpoint", 405)


@app.errorhandler(500)
def _server_error(_e):  # type: ignore[no-untyped-def]
    return _error("internal server error", 500)


# --------------------------------------------------------------------------
# helpers
# --------------------------------------------------------------------------
def _bundle() -> dict[str, Any]:
    """Load the model, training first if artifacts are missing."""
    return predict_module.ensure_model()


def _get_json(required: bool = True) -> Any:
    data = request.get_json(silent=True)
    if data is None and required:
        raise ValueError("request body must be valid JSON")
    return data


def _json_payload() -> Any:
    """Read JSON body; returns (payload, error_response). Exactly one is set."""
    try:
        return _get_json(), None
    except ValueError as exc:
        return None, _error(str(exc), 400)


# --------------------------------------------------------------------------
# routes
# --------------------------------------------------------------------------
@app.get("/health")
def health():
    loaded = predict_module.model_loaded()
    version = None
    if loaded:
        try:
            version = predict_module.load_bundle().get("model_version")
        except Exception:  # corrupt model file -> still report, but not loaded
            loaded = False
    return jsonify({
        "status": "ok",
        "model_loaded": loaded,
        "model_version": version,
    })


@app.get("/model/info")
def model_info():
    try:
        bundle = _bundle()
    except Exception as exc:  # model missing and training failed
        return _error(f"model not available: {exc}", 503)

    report: dict[str, Any] = {}
    if MODEL_REPORT.exists():
        try:
            report = json.loads(MODEL_REPORT.read_text(encoding="utf-8"))
        except (json.JSONDecodeError, OSError):
            report = {}
    builder = bundle["feature_builder"]
    return jsonify({
        "model_version": bundle.get("model_version"),
        "trained_at": bundle.get("trained_at"),
        "algorithm": bundle.get("chosen_model"),
        "regressor_algorithm": bundle.get("chosen_regressor"),
        "metrics": bundle.get("metrics", {}).get(bundle.get("chosen_model", ""), {}),
        "all_classifier_metrics": bundle.get("metrics", {}),
        "regressor_metrics": bundle.get("regressor_metrics", {}),
        "risk_thresholds": bundle.get("thresholds"),
        "decision_threshold": bundle.get("decision_threshold", 0.5),
        "threshold_rationale": "low < 0.35 <= medium < 0.65 <= high",
        "features": builder.get_feature_names(),
        "n_features": len(builder.get_feature_names()),
        "n_samples": bundle.get("n_samples"),
        "split": bundle.get("split"),
        "data_quality": report.get("data_quality"),
    })


@app.get("/eda")
def eda():
    global _EDA_CACHE
    if _EDA_CACHE is None:
        try:
            _EDA_CACHE = eda_module.run_eda(write_images=True)
        except Exception as exc:
            return _error(f"EDA failed: {exc}", 500)
    return jsonify(jsonable(_EDA_CACHE))


@app.post("/predict")
def predict():
    payload, err = _json_payload()
    if err is not None:
        return err
    if not isinstance(payload, dict):
        return _error("payload must be a JSON object with order fields", 400)
    try:
        result = predict_module.predict_one(payload)
    except ValueError as exc:
        return _error(str(exc), 400)
    except predict_module.ModelNotLoadedError:
        try:
            _bundle()
            result = predict_module.predict_one(payload)
        except Exception as exc:
            return _error(f"model not available: {exc}", 503)
    except Exception as exc:
        return _error(f"prediction failed: {exc}", 500)
    return jsonify(result)


@app.post("/predict/batch")
def predict_batch():
    payload, err = _json_payload()
    if err is not None:
        return err
    if not isinstance(payload, dict) or "predictions" not in payload:
        return _error("body must be an object like {\"predictions\": [ {...}, ... ]}", 400)
    items = payload["predictions"]
    if not isinstance(items, list):
        return _error("'predictions' must be a JSON array", 400)
    if not items:
        return _error("'predictions' must contain at least one order", 400)
    try:
        results = predict_module.predict_batch(items)
    except ValueError as exc:
        return _error(str(exc), 400)
    except predict_module.ModelNotLoadedError:
        try:
            _bundle()
            results = predict_module.predict_batch(items)
        except Exception as exc:
            return _error(f"model not available: {exc}", 503)
    except Exception as exc:
        return _error(f"batch prediction failed: {exc}", 500)
    return jsonify({"count": len(results), "predictions": results})


@app.post("/retrain")
def retrain():
    try:
        report = train_module.train()
    except Exception as exc:
        return _error(f"training failed: {exc}", 500)
    try:
        predict_module.load_bundle(force_reload=True)
    except Exception as exc:
        return _error(f"training finished but model reload failed: {exc}", 500)
    global _EDA_CACHE
    _EDA_CACHE = None  # data may have changed
    return jsonify(jsonable(report))


def create_app() -> Flask:
    return app
