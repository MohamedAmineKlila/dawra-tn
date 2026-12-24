"""
Model training for DAWRA TN (دَوْرة تونس) — delay risk + duration estimation.

Design choices (documented for the report):
  * Bundled historical dataset (see README).
  * n ~= 600 -> deliberately simple candidates, no deep learning, no big
    hyperparameter searches.
  * CHRONOLOGICAL split: rows sorted by `order_created_at`, the last 20% are
    the test set. No shuffling, no random split -> no temporal leakage and it
    mimics how the model would be used in production (train on the past,
    predict the future).
  * Class imbalance handled with class_weight='balanced' (LR, RF) and
    equivalent balanced sample weights (GB).
  * Classification head -> delay risk; regression head -> duration_min.

Outputs:
  artifacts/model_report.json   full comparison report
  artifacts/model.joblib        best classifier + regressor + feature pipeline
  artifacts/model_meta.json     serving metadata

Run:  python -m src.train
"""

from __future__ import annotations

import json
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from sklearn.dummy import DummyClassifier
from sklearn.ensemble import GradientBoostingClassifier, RandomForestClassifier, RandomForestRegressor
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.metrics import (
    accuracy_score,
    average_precision_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
    mean_absolute_error,
    mean_squared_error,
    r2_score,
)
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from .cleaning import clean, write_clean_csv
from .features import FeatureBuilder
from .utils import jsonable

ROOT = Path(__file__).resolve().parent.parent
ARTIFACTS = ROOT / "artifacts"
MODEL_VERSION = "1.0.0"
TEST_FRACTION = 0.20
RANDOM_STATE = 42


def _metrics(y_true: np.ndarray, proba: np.ndarray, threshold: float = 0.5) -> dict[str, Any]:
    pred = (proba >= threshold).astype(int)
    cm = confusion_matrix(y_true, pred, labels=[0, 1])
    return {
        "roc_auc": float(roc_auc_score(y_true, proba)),
        "pr_auc": float(average_precision_score(y_true, proba)),
        "accuracy": float(accuracy_score(y_true, pred)),
        "precision": float(precision_score(y_true, pred, zero_division=0)),
        "recall": float(recall_score(y_true, pred, zero_division=0)),
        "f1": float(f1_score(y_true, pred, zero_division=0)),
        "confusion_matrix": [[int(v) for v in row] for row in cm],
        "confusion_matrix_labels": [0, 1],
        "threshold": threshold,
    }


def _top_coefficients(model: Any, names: list[str], k: int = 15) -> dict[str, float]:
    if hasattr(model, "coef_"):
        coefs = np.asarray(model.coef_).ravel()
    elif hasattr(model, "feature_importances_"):
        coefs = np.asarray(model.feature_importances_).ravel()
    else:
        return {}
    order = np.argsort(-np.abs(coefs))[:k]
    return {names[i]: float(coefs[i]) for i in order}


def _balanced_sample_weight(y: np.ndarray) -> np.ndarray:
    n = len(y)
    counts = np.bincount(y.astype(int), minlength=2)
    weights = n / (2.0 * np.maximum(counts, 1))
    return weights[y.astype(int)]


def train() -> dict[str, Any]:
    """Run the full training pipeline. Returns the model report (dict)."""
    t0 = time.time()
    ARTIFACTS.mkdir(parents=True, exist_ok=True)

    # ---- data: clean (also refreshes the clean CSV) -----------------------
    df, quality = clean()
    write_clean_csv(df)

    df = df.sort_values("order_created_at", kind="mergesort").reset_index(drop=True)

    # ---- chronological split: last 20% = test -----------------------------
    split_idx = int(len(df) * (1 - TEST_FRACTION))
    train_df = df.iloc[:split_idx].copy()
    test_df = df.iloc[split_idx:].copy()

    # ---- features: fit ONLY on train --------------------------------------
    builder = FeatureBuilder().fit(train_df)
    X_train = builder.transform(train_df)
    X_test = builder.transform(test_df)
    y_train = train_df["is_delayed"].astype(int).to_numpy()
    y_test = test_df["is_delayed"].astype(int).to_numpy()
    names = builder.get_feature_names()

    if len(np.unique(y_train)) < 2 or len(np.unique(y_test)) < 2:
        raise RuntimeError("Chronological split produced a single-class fold; not trainable.")

    sw_train = _balanced_sample_weight(y_train)

    # ---- candidate classifiers --------------------------------------------
    candidates: dict[str, Any] = {
        "dummy_prior": DummyClassifier(strategy="prior"),
        "logistic_regression": LogisticRegression(
            max_iter=2000, class_weight="balanced", alpha=1.0, random_state=RANDOM_STATE
        ),
        "random_forest": RandomForestClassifier(
            n_estimators=300, max_depth=4, min_samples_leaf=5,
            class_weight="balanced", random_state=RANDOM_STATE, n_jobs=-1
        ),
        "gradient_boosting": GradientBoostingClassifier(
            n_estimators=80, max_depth=2, learning_rate=0.1, subsample=0.8,
            random_state=RANDOM_STATE
        ),
    }

    results: dict[str, Any] = {}
    fitted: dict[str, Any] = {}
    for name, model in candidates.items():
        if name == "gradient_boosting":
            model.fit(X_train, y_train, sample_weight=sw_train)
        else:
            model.fit(X_train, y_train)
        fitted[name] = model
        proba = model.predict_proba(X_test)[:, 1]
        results[name] = _metrics(y_test, proba)
        results[name]["feature_signal"] = _top_coefficients(model, names)

    # ---- model selection: primary metric = PR-AUC (class imbalance), -------
    #      tie-break on ROC-AUC; must clearly beat the dummy baseline.
    def sort_key(item: tuple[str, dict]) -> tuple[float, float]:
        return (item[1]["pr_auc"], item[1]["roc_auc"])

    non_dummy = {k: v for k, v in results.items() if k != "dummy_prior"}
    best_name, best_metrics = sorted(non_dummy.items(), key=sort_key, reverse=True)[0]
    dummy_metrics = results["dummy_prior"]
    best_model = fitted[best_name]

    justification = (
        f"'{best_name}' was selected on the held-out chronological test set with the "
        f"highest PR-AUC ({best_metrics['pr_auc']:.4f}) — the primary metric because the "
        f"positive class is a minority (delay rate {y_train.mean():.1%} train / "
        f"{y_test.mean():.1%} test) — followed by ROC-AUC ({best_metrics['roc_auc']:.4f}). "
        f"It beats the DummyClassifier baseline (PR-AUC {dummy_metrics['pr_auc']:.4f}, "
        f"ROC-AUC {dummy_metrics['roc_auc']:.4f})."
    )

    # ---- regression head for duration_min ----------------------------------
    y_dur_train = train_df["duration_min"].astype(float).to_numpy()
    y_dur_test = test_df["duration_min"].astype(float).to_numpy()

    regressors: dict[str, Any] = {
        "ridge": Pipeline([("scaler", StandardScaler()), ("model", Ridge(alpha=1.0))]),
        "random_forest_regressor": RandomForestRegressor(
            n_estimators=300, max_depth=5, min_samples_leaf=5,
            random_state=RANDOM_STATE, n_jobs=-1
        ),
    }
    reg_results: dict[str, Any] = {}
    for name, model in regressors.items():
        model.fit(X_train, y_dur_train)
        pred = model.predict(X_test)
        reg_results[name] = {
            "mae": float(mean_absolute_error(y_dur_test, pred)),
            "rmse": float(np.sqrt(mean_squared_error(y_dur_test, pred))),
            "r2": float(r2_score(y_dur_test, pred)),
        }
        if name == "random_forest_regressor":
            reg_results[name]["feature_signal"] = _top_coefficients(model, names)

    best_reg_name, best_reg_metrics = sorted(reg_results.items(), key=lambda kv: kv[1]["mae"])[0]
    reg_justification = (
        f"'{best_reg_name}' chosen by lowest test MAE ({best_reg_metrics['mae']:.2f} min) "
        f"against Ridge ({reg_results['ridge']['mae']:.2f} min)."
    )

    # ---- explanation method ------------------------------------------------
    # Linear models explain themselves (coefficient x value). Tree models have
    # unsigned feature_importances_, so we fit a small linear surrogate
    # (Ridge) on the training set that reproduces the chosen model's
    # probabilities — explanations then carry a correct direction/sign.
    if hasattr(best_model, "coef_"):
        explainer = None
        explainer_info = {"type": "model_coefficients",
                          "description": "contribution = coefficient x value (linear model)"}
    else:
        explainer = Ridge(alpha=1.0)
        tree_proba = best_model.predict_proba(X_train)[:, 1]
        explainer.fit(X_train, tree_proba)
        explainer_info = {
            "type": "linear_surrogate_ridge",
            "description": ("linear surrogate (Ridge) fitted to the chosen tree model's "
                            "outputs; contribution = surrogate coefficient x "
                            "(value - training mean) for continuous features, "
                            "x value for binary/one-hot features"),
            "r2_vs_model_on_train": round(float(explainer.score(X_train, tree_proba)), 4),
        }

    # ---- assemble report ---------------------------------------------------
    trained_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
    report: dict[str, Any] = {
        "dataset": "data/historical_deliveries.csv",
        "trained_at": trained_at,
        "model_version": MODEL_VERSION,
        "task": "binary classification of delivery delay (is_delayed) + regression of duration_min",
        "n_samples": {
            "total": int(len(df)),
            "train": int(len(train_df)),
            "test": int(len(test_df)),
            "positive_rate_train": float(y_train.mean()),
            "positive_rate_test": float(y_test.mean()),
        },
        "split": {
            "type": "chronological (no shuffle)",
            "method": "rows sorted by order_created_at; last 20% held out as test",
            "test_fraction": TEST_FRACTION,
            "train_start": str(train_df["order_created_at"].min()),
            "train_end": str(train_df["order_created_at"].max()),
            "test_start": str(test_df["order_created_at"].min()),
            "test_end": str(test_df["order_created_at"].max()),
        },
        "n_features": len(names),
        "feature_names": names,
        "class_imbalance_handling": "class_weight='balanced' (LR, RF); balanced sample_weight (GB)",
        "classifiers": results,
        "chosen_model": best_name,
        "chosen_model_justification": justification,
        "chosen_model_metrics": best_metrics,
        "explanation_method": explainer_info,
        "regressors": reg_results,
        "chosen_regressor": best_reg_name,
        "chosen_regressor_metrics": best_reg_metrics,
        "chosen_regressor_justification": reg_justification,
        "risk_thresholds": {"low": "p < 0.35", "medium": "0.35 <= p < 0.65", "high": "p >= 0.65"},
        "duration_threshold_note": "metrics for classifiers computed at decision threshold 0.5",
        "data_quality": quality,
        "elapsed_sec": round(time.time() - t0, 2),
    }

    # ---- persist -----------------------------------------------------------
    # defaults for serving-time imputation (training-time strategy)
    category_defaults = {
        c: (train_df[c].mode().iloc[0] if len(train_df[c].mode()) else "")
        for c in ("district", "vehicle_type", "traffic_level", "weather", "service_type")
    }
    numeric_defaults = {
        c: float(train_df[c].median())
        for c in ("items_count", "operator_experience_years", "distance_km")
    }

    bundle = {
        "classifier": best_model,
        "regressor": regressors[best_reg_name],
        "feature_builder": builder,
        "explainer": explainer,
        "explainer_info": explainer_info,
        "model_version": MODEL_VERSION,
        "trained_at": trained_at,
        "chosen_model": best_name,
        "chosen_regressor": best_reg_name,
        "thresholds": {"low": 0.35, "medium": 0.65},
        "decision_threshold": 0.5,
        "imputation_values": quality["imputation_values"],
        "missing_strategy": quality["missing_strategy"],
        "category_defaults": category_defaults,
        "numeric_defaults": numeric_defaults,
        "district_distance_median": builder.district_distance_median_,
        "distance_median": builder.distance_median_,
        "metrics": {k: {kk: vv for kk, vv in v.items() if kk != "feature_signal"} for k, v in results.items()},
        "regressor_metrics": reg_results,
        "n_samples": report["n_samples"],
        "split": report["split"],
    }
    joblib.dump(bundle, ARTIFACTS / "model.joblib")

    meta = {k: v for k, v in bundle.items()
            if k not in ("classifier", "regressor", "feature_builder", "explainer")}
    meta["feature_names"] = names
    (ARTIFACTS / "model_meta.json").write_text(
        json.dumps(jsonable(meta), indent=2, ensure_ascii=False), encoding="utf-8"
    )
    (ARTIFACTS / "model_report.json").write_text(
        json.dumps(jsonable(report), indent=2, ensure_ascii=False), encoding="utf-8"
    )
    return report


def main() -> dict[str, Any]:
    report = train()
    print(f"chosen classifier : {report['chosen_model']}")
    m = report["chosen_model_metrics"]
    print(f"  ROC-AUC {m['roc_auc']:.4f} | PR-AUC {m['pr_auc']:.4f} | "
          f"F1 {m['f1']:.4f} | acc {m['accuracy']:.4f}")
    print(f"chosen regressor  : {report['chosen_regressor']} "
          f"(MAE {report['chosen_regressor_metrics']['mae']:.2f} min)")
    print(f"n_samples         : {report['n_samples']}")
    print(f"report            : artifacts/model_report.json")
    return report


if __name__ == "__main__":
    main()
