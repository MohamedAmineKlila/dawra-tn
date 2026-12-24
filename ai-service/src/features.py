"""
Feature engineering for the DAWRA TN (دَوْرة تونس) delay model.

The `FeatureBuilder` is fitted on the TRAINING split only (chronological,
see src/train.py) and persisted together with the model so training and
serving always apply identical transformations.

Engineered features
  * cyclical encoding of hour-of-day      -> hour_sin, hour_cos
  * cyclical encoding of day-of-week      -> dow_sin, dow_cos
  * distance bins (0-5, 5-10, 10-15, 15-25, 25+ km)  -> one-hot
  * hour buckets (night/morning/afternoon/evening)    -> one-hot
  * experience buckets (junior/mid/senior years)      -> one-hot
  * one-hot: district, vehicle_type, weather, traffic_level, service_type
  * is_peak_day (0/1)
  * promise_gap_min (promised_at - order_created_at, minutes)
  * raw numerics: distance_km, items_count, operator_experience_years
"""

from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd

DISTRICTS = [
    "Tunis", "Ariana", "Ben Arous", "Manouba", "Radès", "Ben Salem",
    "Ettadhamen", "Megrine", "Cherguia", "El Ouedina", "La Marsa", "Gammarth",
    "Le Bardo", "Sidi Bou Saïd", "Carthage", "El Manar", "Ennasr",
    "Jbel El Oust", "El Attaria", "Sidi Mediene",
]
VEHICLE_TYPES = ["bicycle", "car", "moto", "van"]
WEATHERS = ["clear", "cloudy", "rain", "storm"]
TRAFFIC_LEVELS = ["high", "low", "medium"]
SERVICE_TYPES = ["express", "next_day", "same_day"]

DISTANCE_BIN_EDGES = [0.0, 5.0, 10.0, 15.0, 25.0, np.inf]
DISTANCE_BIN_LABELS = ["0-5", "5-10", "10-15", "15-25", "25+"]
HOUR_BUCKETS = [("night", 0, 6), ("morning", 6, 12), ("afternoon", 12, 18), ("evening", 18, 24)]
EXP_BUCKETS = [("junior", 0.0, 2.0), ("mid", 2.0, 5.0), ("senior", 5.0, np.inf)]

DAY_NAME_TO_INT = {
    "monday": 0, "tuesday": 1, "wednesday": 2, "thursday": 3,
    "friday": 4, "saturday": 5, "sunday": 6,
}


def _hour_of_day(row: pd.Series) -> float:
    v = row.get("hour_of_day", np.nan)
    if pd.isna(v):
        v = row.get("order_hour", np.nan)
    if pd.isna(v):
        ts = row.get("order_created_at")
        if pd.notna(ts):
            return float(pd.Timestamp(ts).hour)
        return 12.0
    return float(v)


def _day_of_week(row: pd.Series) -> float:
    v = row.get("day_of_week", np.nan)
    if isinstance(v, str):
        v = DAY_NAME_TO_INT.get(v.strip().casefold(), np.nan)
    if pd.isna(v):
        ts = row.get("order_created_at")
        if pd.notna(ts):
            return float(pd.Timestamp(ts).weekday())
        return 0.0
    return float(v)


def _promise_gap(row: pd.Series) -> float:
    created = row.get("order_created_at")
    promised = row.get("promised_at")
    if pd.notna(created) and pd.notna(promised):
        gap = (pd.Timestamp(promised) - pd.Timestamp(created)).total_seconds() / 60.0
        if not np.isnan(gap):
            return float(gap)
    # fall back to the service-type promise
    service = str(row.get("service_type", "same_day"))
    return float({"express": 120.0, "same_day": 240.0, "next_day": 1440.0}.get(service, 240.0))


class FeatureBuilder:
    """Fit-on-train / transform-anywhere feature pipeline (persisted with model)."""

    def __init__(self) -> None:
        self.columns_: list[str] = []
        self.means_: dict[str, float] = {}
        self.stds_: dict[str, float] = {}
        self.distance_median_: float = 10.0
        self.district_distance_median_: dict[str, float] = {}
        self.categorical_values_: dict[str, list[str]] = {}
        self.fitted_ = False

    # -- helpers ------------------------------------------------------------
    @staticmethod
    def _distance_bin(v: float) -> str:
        for label, lo, hi in zip(DISTANCE_BIN_LABELS, DISTANCE_BIN_EDGES[:-1], DISTANCE_BIN_EDGES[1:]):
            if lo <= v < hi:
                return label
        return DISTANCE_BIN_LABELS[-1]

    @staticmethod
    def _hour_bucket(h: float) -> str:
        for name, lo, hi in HOUR_BUCKETS:
            if lo <= h < hi:
                return name
        return "night"

    @staticmethod
    def _exp_bucket(y: float) -> str:
        for name, lo, hi in EXP_BUCKETS:
            if lo <= y < hi:
                return name
        return "senior"

    # -- API ----------------------------------------------------------------
    def fit(self, df: pd.DataFrame) -> "FeatureBuilder":
        self.distance_median_ = float(pd.to_numeric(df["distance_km"], errors="coerce").median() or 10.0)
        self.district_distance_median_ = (
            df.assign(_d=pd.to_numeric(df["distance_km"], errors="coerce"))
            .groupby("district")["_d"].median().round(2).to_dict()
        )
        self.categorical_values_ = {
            "district": [d for d in DISTRICTS if d in set(df["district"].dropna())],
            "vehicle_type": sorted(df["vehicle_type"].dropna().unique().tolist()),
            "weather": [w for w in WEATHERS if w in set(df["weather"].dropna())],
            "traffic_level": [t for t in TRAFFIC_LEVELS if t in set(df["traffic_level"].dropna())],
            "service_type": [s for s in SERVICE_TYPES if s in set(df["service_type"].dropna())],
        }
        X = self._build(df)
        self.columns_ = list(X.columns)
        self.means_ = {c: float(X[c].mean()) for c in X.columns}
        self.stds_ = {c: (float(X[c].std()) or 0.0) for c in X.columns}
        self.fitted_ = True
        return self

    def transform(self, df: pd.DataFrame) -> pd.DataFrame:
        if not self.fitted_:
            raise RuntimeError("FeatureBuilder must be fit() before transform()")
        X = self._build(df)
        # align to training columns (unseen categories -> all-zero; missing -> 0)
        X = X.reindex(columns=self.columns_, fill_value=0.0)
        return X.astype(float)

    def fit_transform(self, df: pd.DataFrame) -> pd.DataFrame:
        return self.fit(df).transform(df)

    def get_feature_names(self) -> list[str]:
        return list(self.columns_)

    # -- core ---------------------------------------------------------------
    def _build(self, df: pd.DataFrame) -> pd.DataFrame:
        n = len(df)
        out: dict[str, np.ndarray] = {}

        hour = np.array([_hour_of_day(df.iloc[i]) for i in range(n)], dtype=float)
        dow = np.array([_day_of_week(df.iloc[i]) for i in range(n)], dtype=float)
        out["hour_sin"] = np.sin(2 * np.pi * hour / 24.0)
        out["hour_cos"] = np.cos(2 * np.pi * hour / 24.0)
        out["dow_sin"] = np.sin(2 * np.pi * dow / 7.0)
        out["dow_cos"] = np.cos(2 * np.pi * dow / 7.0)

        distance = pd.to_numeric(df["distance_km"], errors="coerce").fillna(self.distance_median_).to_numpy(dtype=float)
        items = pd.to_numeric(df["items_count"], errors="coerce").fillna(1).clip(lower=1).to_numpy(dtype=float)
        exp = pd.to_numeric(df["operator_experience_years"], errors="coerce").fillna(3.0).to_numpy(dtype=float)
        out["distance_km"] = distance
        out["items_count"] = items
        out["operator_experience_years"] = exp
        if "is_peak_day" in df.columns:
            out["is_peak_day"] = pd.to_numeric(df["is_peak_day"], errors="coerce").fillna(0).to_numpy(dtype=float)
        else:
            out["is_peak_day"] = np.zeros(n)
        out["promise_gap_min"] = np.array([_promise_gap(df.iloc[i]) for i in range(n)], dtype=float)

        # distance bins
        bins = [self._distance_bin(d) for d in distance]
        for label in DISTANCE_BIN_LABELS:
            out[f"distance_bin_{label}"] = np.array([1.0 if b == label else 0.0 for b in bins])

        # hour buckets
        hb = [self._hour_bucket(h) for h in hour]
        for name, _, _ in HOUR_BUCKETS:
            out[f"hour_bucket_{name}"] = np.array([1.0 if b == name else 0.0 for b in hb])

        # experience buckets
        eb = [self._exp_bucket(y) for y in exp]
        for name, _, _ in EXP_BUCKETS:
            out[f"exp_bucket_{name}"] = np.array([1.0 if b == name else 0.0 for b in eb])

        # one-hot categoricals (only levels seen at fit time)
        def onehot(col: str, levels: list[str]) -> None:
            vals = df[col].astype(str).str.strip().tolist() if col in df.columns else [""] * n
            for lvl in levels:
                out[f"{col}_{lvl}"] = np.array([1.0 if v == lvl else 0.0 for v in vals])

        for col in ("district", "vehicle_type", "weather", "traffic_level", "service_type"):
            onehot(col, self.categorical_values_.get(col, []))

        return pd.DataFrame(out, index=df.index)
