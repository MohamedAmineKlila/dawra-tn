"""
Per-prediction explanation for the DAWRA TN (دَوْرة تونس) delay model.

Attribution routes (deliberately simple, dependency-free):

  * linear models (LogisticRegression): contribution = coefficient x value
    (continuous features are expressed as a deviation from the training mean
    so the sign reflects "above/below typical", not "above zero")
  * tree models (RandomForest / GradientBoosting): their
    `feature_importances_` are unsigned, so a small LINEAR SURROGATE (Ridge,
    fitted at training time to reproduce the model's probabilities — see
    src/train.py) supplies signed weights: contribution = surrogate
    coefficient x value (0/1 for one-hot features, mean-centred for
    continuous features). If no surrogate is available the fallback is
    importance x normalised value.
  * DummyClassifier (no coef_, no importances_): zero contributions.

Output: a list of {feature, value, contribution} sorted by |contribution|
(= the `explanation`) plus `top_reasons`: 3-5 short, plain-English sentences.

NOTE: explanations are computed on the trained model; the
reason vocabulary is domain text written for Grand Tunis deliveries.
"""

from __future__ import annotations

from typing import Any

import numpy as np

# how many sentences of human-readable reasoning to emit
N_REASONS = 4
# how many feature rows the prediction payload carries through
MAX_EXPLANATION_ROWS = 20


def _is_binary(name: str) -> bool:
    return any(
        name.startswith(p)
        for p in ("service_type_", "traffic_level_", "weather_", "vehicle_type_",
                  "district_", "distance_bin_", "hour_bucket_", "exp_bucket_",
                  "is_peak_day")
    )


def contributions(model: Any, features: dict[str, float],
                  means: dict[str, float], stds: dict[str, float],
                  explainer: Any | None = None) -> list[dict[str, Any]]:
    """Return [{feature, value, contribution}] sorted by |contribution| desc."""
    names = list(features.keys())
    values = np.array([float(features.get(n, 0.0)) for n in names], dtype=float)
    binary = np.array([_is_binary(n) for n in names], dtype=bool)

    if hasattr(model, "coef_"):
        weights = np.asarray(model.coef_, dtype=float).ravel()
        mode = "linear"
    elif explainer is not None and hasattr(explainer, "coef_"):
        weights = np.asarray(explainer.coef_, dtype=float).ravel()
        mode = "linear"
    elif hasattr(model, "feature_importances_"):
        weights = np.asarray(model.feature_importances_, dtype=float).ravel()
        mode = "importance"
    else:
        weights = np.zeros(len(names))
        mode = "none"

    if mode == "linear":
        # signed weights: coefficient x value (binary) /
        # coefficient x (value - training mean) (continuous)
        centred = np.where(binary, values,
                           values - np.array([means.get(n, 0.0) for n in names]))
        contrib = weights * centred
    elif mode == "importance":
        # fallback per spec: importance x normalised value
        norm = np.where(binary, values,
                        (values - np.array([means.get(n, 0.0) for n in names]))
                        / np.array([stds.get(n, 0.0) or 1.0 for n in names]))
        contrib = weights * norm
    else:
        contrib = np.zeros_like(values)

    rows = [
        {"feature": n, "value": float(features.get(n, 0.0)), "contribution": float(c)}
        for n, c in zip(names, contrib)
        if abs(float(c)) > 1e-9
    ]
    rows.sort(key=lambda r: -abs(r["contribution"]))
    return rows


def _describe(feature: str, value: float) -> str | None:
    """Plain-English description of a feature, or None if not sayable."""
    if feature.startswith("service_type_"):
        kind = feature[len("service_type_"):]
        promises = {"express": "an express order with only a 120-minute promise",
                    "same_day": "a same-day order (240-minute promise)",
                    "next_day": "a next-day order (24-hour promise)"}
        if value:
            return promises.get(kind, f"{kind} service")
        return None
    if feature.startswith("traffic_level_"):
        lvl = feature[len("traffic_level_"):]
        if value:
            return f"{lvl} traffic on the route"
        return None
    if feature.startswith("weather_"):
        w = feature[len("weather_"):]
        if value and w not in ("clear", "cloudy"):
            return f"{w} weather"
        return None
    if feature.startswith("district_"):
        if value:
            return f"delivery to {feature[len('district_'):]} district"
        return None
    if feature.startswith("vehicle_type_"):
        if value:
            return f"a {feature[len('vehicle_type_'):]} as the vehicle"
        return None
    if feature.startswith("distance_bin_"):
        if value:
            return f"a route in the {feature[len('distance_bin_'):]} km band"
        return None
    if feature.startswith("hour_bucket_"):
        if value:
            return f"ordering during the {feature[len('hour_bucket_'):]} window"
        return None
    if feature.startswith("exp_bucket_"):
        if value:
            return f"an operator in the {feature[len('exp_bucket_'):]} experience band"
        return None
    if feature == "distance_km":
        return f"a {value:.1f} km route from the depot"
    if feature == "items_count":
        return f"{value:.0f} items in the order"
    if feature == "operator_experience_years":
        return f"{value:.1f} years of operator experience"
    if feature == "promise_gap_min":
        return f"a {value:.0f}-minute promised window"
    if feature == "is_peak_day":
        return "a peak/promotion day" if value else "a normal (non-peak) day"
    if feature in ("hour_sin", "hour_cos", "dow_sin", "dow_cos"):
        return "the time of day / day of the week the order was placed"
    if feature.startswith("distance_bin"):
        return None
    return None


def top_reasons(rows: list[dict[str, Any]], k: int = N_REASONS) -> list[str]:
    """3-5 short plain-English sentences from the top contributions."""
    reasons: list[str] = []
    rank = 0
    seen_themes: set[str] = set()
    for row in rows:
        if len(reasons) >= k:
            break
        desc = _describe(row["feature"], row["value"])
        if desc is None:
            continue
        # avoid saying the same thing twice (service_type_* and promise_gap_min
        # both describe the promise window; distance_km and distance_bin_* both
        # describe the route length)
        if row["feature"] == "promise_gap_min" or row["feature"].startswith("service_type_"):
            theme = "promise"
        elif row["feature"] == "distance_km" or row["feature"].startswith("distance_bin_"):
            theme = "distance"
        else:
            theme = row["feature"]
        if theme in seen_themes:
            continue
        seen_themes.add(theme)
        c = row["contribution"]
        if c > 0:
            phrase = f"{desc} raises the delay risk"
        else:
            phrase = f"{desc} lowers the delay risk"
        if rank == 0:
            lead = "Biggest driver: "
        else:
            lead = "Also, "
        reasons.append(f"{lead}{phrase} (impact {c:+.3f}).")
        rank += 1

    # guarantee at least 3 sentences even if descriptions ran out
    if len(reasons) < 3:
        generic = [
            "Delay risk is driven mainly by the promise window, traffic and route distance.",
            "Weather and order size add smaller adjustments to the estimate.",
            "Operator experience slightly changes the expected outcome.",
        ]
        for g in generic:
            if len(reasons) >= 3:
                break
            reasons.append(g)
    return reasons[:k]


def explain(model: Any, features: dict[str, float],
            means: dict[str, float] | None = None,
            stds: dict[str, float] | None = None,
            explainer: Any | None = None) -> dict[str, Any]:
    """Full explanation payload: ordered feature contributions + reasons."""
    rows = contributions(model, features, means or {}, stds or {}, explainer)
    return {
        "explanation": rows[:MAX_EXPLANATION_ROWS],
        "top_reasons": top_reasons(rows),
    }
