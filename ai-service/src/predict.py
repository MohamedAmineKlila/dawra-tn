"""
Prediction interface for the DAWRA TN (دَوْرة تونس) delay model.

Input (single order context, all fields optional except at least one must be
present):

    district, distance_km, day_of_week, hour_of_day, order_hour, items_count,
    vehicle_type, traffic_level, weather, is_peak_day, service_type,
    operator_experience_years, order_created_at, promised_at

Output:

    {delay_probability, risk_level, estimated_duration_min, estimated_arrival_at,
     delay_minutes_estimate, explanation, top_reasons, model_version, trained_at,
     imputed_features, ...}

Risk thresholds (documented): low  p < 0.35
                              medium 0.35 <= p < 0.65
                              high   p >= 0.65

Missing traffic_level / weather (and any other missing optional field) are
imputed with the TRAINING-TIME strategy and reported in `imputed_features`.

NOTE: the model behind this module is trained on the historical delivery dataset.
"""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd

from .explain import explain

ROOT = Path(__file__).resolve().parent.parent
ARTIFACTS = ROOT / "artifacts"
MODEL_PATH = ARTIFACTS / "model.joblib"

RISK_THRESHOLDS = {"low": 0.35, "medium": 0.65}  # low < 0.35 <= medium < 0.65 <= high
SERVICE_PROMISE_MIN = {"express": 120, "same_day": 240, "next_day": 1440}
VALID_SERVICE_TYPES = set(SERVICE_PROMISE_MIN)
VALID_VEHICLES = {"moto", "car", "van", "bicycle"}
VALID_WEATHER = {"clear", "cloudy", "rain", "storm"}
VALID_TRAFFIC = {"low", "medium", "high"}

RECOGNIZED_KEYS = {
    "district", "distance_km", "day_of_week", "hour_of_day", "order_hour",
    "items_count", "vehicle_type", "traffic_level", "weather", "is_peak_day",
    "service_type", "operator_experience_years", "order_created_at", "promised_at",
    "operator_id", "business_name", "record_id",
}


class ModelNotLoadedError(RuntimeError):
    pass


_BUNDLE: dict[str, Any] | None = None


def load_bundle(force_reload: bool = False) -> dict[str, Any]:
    global _BUNDLE
    if _BUNDLE is not None and not force_reload:
        return _BUNDLE
    if not MODEL_PATH.exists():
        raise ModelNotLoadedError(f"model file not found: {MODEL_PATH}")
    _BUNDLE = joblib.load(MODEL_PATH)
    return _BUNDLE


def ensure_model() -> dict[str, Any]:
    """Load the model, training it first if it does not exist yet."""
    try:
        return load_bundle()
    except ModelNotLoadedError:
        from .train import train
        train()
        return load_bundle(force_reload=True)


def model_loaded() -> bool:
    return MODEL_PATH.exists()


def _now() -> pd.Timestamp:
    return pd.Timestamp(datetime.now().astimezone()).tz_localize(None)


def _to_ts(value: Any) -> pd.Timestamp | None:
    if value is None or (isinstance(value, float) and np.isnan(value)):
        return None
    try:
        ts = pd.to_datetime(value, errors="raise")
        return pd.Timestamp(ts)
    except (ValueError, TypeError, OverflowError):
        return None


def _risk_level(p: float) -> str:
    if p < RISK_THRESHOLDS["low"]:
        return "low"
    if p < RISK_THRESHOLDS["medium"]:
        return "medium"
    return "high"


def normalize_payload(payload: dict[str, Any], bundle: dict[str, Any]) -> tuple[pd.DataFrame, list[str]]:
    """Turn a raw request payload into one model-ready row + imputed field list.

    Never raises for missing optional fields — everything missing is filled
    with the training-time default and flagged in `imputed_features`.
    """
    if not isinstance(payload, dict):
        raise ValueError("payload must be a JSON object")
    if not (RECOGNIZED_KEYS & set(payload.keys())):
        raise ValueError(
            "payload contains no recognizable order fields; expected at least one of: "
            + ", ".join(sorted(RECOGNIZED_KEYS))
        )

    imputed: list[str] = []
    defaults_cat: dict[str, str] = bundle.get("category_defaults", {})
    defaults_num: dict[str, float] = bundle.get("numeric_defaults", {})

    # ---- timestamps -------------------------------------------------------
    created = _to_ts(payload.get("order_created_at"))
    hour = payload.get("hour_of_day", payload.get("order_hour"))
    try:
        hour_f = float(hour) if hour is not None and str(hour).strip() != "" else None
    except (TypeError, ValueError):
        hour_f = None

    if created is None:
        created = _now()
        if hour_f is not None and 0 <= hour_f <= 23:
            created = created.normalize() + pd.Timedelta(hours=int(hour_f))
        imputed.append("order_created_at")

    service = str(payload.get("service_type", "") or "").strip().lower()
    if service not in VALID_SERVICE_TYPES:
        imputed.append("service_type")
        service = defaults_cat.get("service_type", "same_day")

    promised = _to_ts(payload.get("promised_at"))
    if promised is None:
        promised = created + pd.Timedelta(minutes=SERVICE_PROMISE_MIN[service])
        imputed.append("promised_at")

    # ---- categoricals -----------------------------------------------------
    from .cleaning import DISTRICT_CANON

    def cat(key: str, valid: set[str] | None = None) -> str:
        v = payload.get(key)
        s = str(v).strip() if v is not None else ""
        if valid is not None:
            for x in valid:
                if x.lower() == s.lower():
                    return x
        if not s:
            imputed.append(key)
            return defaults_cat.get(key, "")
        if valid is not None:
            imputed.append(key)  # invalid value -> training-time default
            return defaults_cat.get(key, "")
        if key == "district":
            return DISTRICT_CANON.get(s.casefold(), s.title())
        return s

    district = cat("district")
    vehicle = cat("vehicle_type", VALID_VEHICLES)
    traffic = cat("traffic_level", VALID_TRAFFIC)
    weather = cat("weather", VALID_WEATHER)

    # ---- numerics ---------------------------------------------------------
    def num(key: str, default: float) -> float:
        v = payload.get(key)
        try:
            if v is None or (isinstance(v, str) and v.strip() == ""):
                raise ValueError
            f = float(v)
            if np.isnan(f) or np.isinf(f):
                raise ValueError
            return f
        except (TypeError, ValueError):
            imputed.append(key)
            return float(default)

    distance = num("distance_km", np.nan)
    if np.isnan(distance):
        # training-time strategy: per-district median, else global median
        distance = float(bundle.get("district_distance_median", {}).get(
            district, bundle.get("distance_median", 10.0)))

    items = max(1.0, num("items_count", defaults_num.get("items_count", 2.0)))
    experience = num("operator_experience_years",
                     defaults_num.get("operator_experience_years", 3.0))
    is_peak = float(payload.get("is_peak_day") or 0)

    # derived time features (not "missing data", derived from timestamps)
    day_of_week = payload.get("day_of_week")
    if isinstance(day_of_week, str):
        from .features import DAY_NAME_TO_INT
        day_of_week = DAY_NAME_TO_INT.get(day_of_week.strip().casefold(), np.nan)
    try:
        day_of_week = float(day_of_week)
        if np.isnan(day_of_week):
            raise ValueError
    except (TypeError, ValueError):
        day_of_week = float(created.weekday())

    hour_final = hour_f if (hour_f is not None and 0 <= hour_f <= 23) else float(created.hour)

    row = {
        "district": district,
        "distance_km": distance,
        "day_of_week": day_of_week,
        "hour_of_day": hour_final,
        "order_hour": hour_final,
        "items_count": items,
        "vehicle_type": vehicle,
        "traffic_level": traffic,
        "weather": weather,
        "is_peak_day": is_peak,
        "service_type": service,
        "operator_experience_years": experience,
        "order_created_at": created,
        "promised_at": promised,
    }
    # de-duplicate while preserving order
    seen: set[str] = set()
    ordered_imputed = [f for f in imputed if not (f in seen or seen.add(f))]
    return pd.DataFrame([row]), ordered_imputed


def predict_one(payload: dict[str, Any]) -> dict[str, Any]:
    """Single-order prediction (see module docstring for I/O)."""
    bundle = load_bundle()
    row_df, imputed = normalize_payload(payload, bundle)

    builder = bundle["feature_builder"]
    X = builder.transform(row_df)
    features = {name: float(X.iloc[0][name]) for name in builder.get_feature_names()}

    classifier = bundle["classifier"]
    proba = float(classifier.predict_proba(X)[0, 1])
    proba = float(min(max(proba, 0.0), 1.0))

    duration = float(bundle["regressor"].predict(X)[0])
    duration = max(duration, 1.0)

    created = pd.Timestamp(row_df.loc[0, "order_created_at"])
    promised = pd.Timestamp(row_df.loc[0, "promised_at"])
    promise_gap = max((promised - created).total_seconds() / 60.0, 0.0)

    expl = explain(classifier, features, builder.means_, builder.stds_,
                   bundle.get("explainer"))

    return {
        "delay_probability": round(proba, 4),
        "risk_level": _risk_level(proba),
        "estimated_duration_min": round(duration, 1),
        "estimated_arrival_at": (created + pd.Timedelta(minutes=duration)).isoformat(),
        "delay_minutes_estimate": round(duration - promise_gap, 1),
        "promise_gap_min": round(promise_gap, 1),
        "explanation": expl["explanation"],
        "explanation_method": bundle.get("explainer_info", {}).get("type"),
        "top_reasons": expl["top_reasons"],
        "imputed_features": imputed,
        "model_version": bundle.get("model_version", "unknown"),
        "trained_at": bundle.get("trained_at", "unknown"),
    }


def predict_batch(payloads: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Batch prediction: list of payloads -> list of prediction dicts."""
    if not isinstance(payloads, list):
        raise ValueError("'predictions' must be a JSON array of order objects")
    results = []
    for i, p in enumerate(payloads):
        try:
            results.append(predict_one(p))
        except ValueError as exc:
            raise ValueError(f"predictions[{i}]: {exc}") from exc
    return results
