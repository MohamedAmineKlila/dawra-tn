"""
Data-cleaning pipeline for the DAWRA TN (دَوْرة تونس) delivery dataset.

NOTE: the input file `data/historical_deliveries.csv` is the bundled
historical dataset — see README.md. It contains data-quality problems that
the cleaning pipeline handles explicitly:

  * ~4% missing `traffic_level` and `weather`
  * ~2% missing `distance_km`
  * duplicated `record_id`s
  * negative / zero `duration_min`
  * latitude/longitude values out of range (unit & sign errors)
  * inconsistent district casing ("ariana" vs "Ariana")
  * ~3 impossible rows where `delivered_at < order_created_at`

Cleaning steps
  1. load + type coercion (dates, numerics)
  2. district name normalisation (case / whitespace)
  3. de-duplication on `record_id` (first occurrence wins)
  4. impossible-row removal (unparseable or delivered-before-created)
  5. outlier / impossible value handling:
       - duration_min <= 0 with valid timestamps  -> recomputed from timestamps
       - lat/lon out of the Grand Tunis bbox      -> replaced by district median
       - distance_km <= 0 or > 60                 -> treated as missing
  6. missing-value imputation (median for numerics, mode for categoricals)
     recorded in MISSING_STRATEGY / `missing_strategy` in the report
  7. unit sanity checks (hours 0-23, weekdays 0-6, items_count >= 1)
  8. derived consistency: is_delayed re-derived from delay_min

Run as a script to (re)write the cleaned CSV:

    python -m src.cleaning
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
RAW_CSV = ROOT / "data" / "historical_deliveries.csv"
CLEAN_CSV = ROOT / "data" / "historical_deliveries_clean.csv"

# Documented imputation strategy (values are fitted on each cleaning run and
# reported in `missing_strategy` / returned inside the report).
MISSING_STRATEGY: dict[str, str] = {
    "distance_km": "median",
    "latitude": "district_median",
    "longitude": "district_median",
    "traffic_level": "mode",
    "weather": "mode",
    "vehicle_type": "mode",
    "service_type": "mode",
    "district": "mode",
    "operator_experience_years": "median",
    "items_count": "median",
    "day_of_week": "mode",
    "hour_of_day": "mode",
    "order_hour": "mode",
    "duration_min": "median",
    "delay_min": "median",
}

# Grand Tunis bounding box (used for unit sanity checks)
LAT_MIN, LAT_MAX = 36.55, 37.15
LON_MIN, LON_MAX = 9.65, 10.65
DISTANCE_MAX_KM = 60.0

DATE_COLS = ["order_created_at", "promised_at", "delivered_at"]
NUMERIC_COLS = [
    "latitude", "longitude", "distance_km", "day_of_week", "hour_of_day",
    "order_hour", "items_count", "operator_experience_years", "is_peak_day",
    "duration_min", "delay_min", "is_delayed",
]
CATEGORICAL_COLS = [
    "district", "vehicle_type", "traffic_level", "weather", "service_type",
    "business_name", "operator_id",
]

# canonical district names for the 20 Grand Tunis districts
DISTRICT_CANON = {
    "tunis": "Tunis",
    "ariana": "Ariana",
    "ben arous": "Ben Arous",
    "manouba": "Manouba",
    "radès": "Radès",
    "rades": "Radès",
    "ben salem": "Ben Salem",
    "ettadhamen": "Ettadhamen",
    "megrine": "Megrine",
    "cherguia": "Cherguia",
    "el ouedina": "El Ouedina",
    "la marsa": "La Marsa",
    "gammarth": "Gammarth",
    "le bardo": "Le Bardo",
    "sidi bou saïd": "Sidi Bou Saïd",
    "sidi bou said": "Sidi Bou Saïd",
    "carthage": "Carthage",
    "el manar": "El Manar",
    "ennasr": "Ennasr",
    "jbel el oust": "Jbel El Oust",
    "el attaria": "El Attaria",
    "sidi mediene": "Sidi Mediene",
}


def load_raw(path: str | Path = RAW_CSV) -> pd.DataFrame:
    """Load the raw deliveries CSV."""
    return pd.read_csv(path, dtype=str, keep_default_na=True)


def _normalise_districts(df: pd.DataFrame, fixes: dict[str, int]) -> None:
    def norm(v: Any) -> Any:
        if not isinstance(v, str):
            return v
        key = v.strip().casefold().replace("sidi bou said", "sidi bou saïd")
        return DISTRICT_CANON.get(key, v.strip().title())

    before = df["district"].astype(str)
    df["district"] = before.map(norm)
    fixes["district_casing_normalised"] = int((before != df["district"]).sum())


def _coerce_types(df: pd.DataFrame) -> list[str]:
    """Coerce columns to their proper dtypes. Returns list of coerced issues."""
    issues: list[str] = []
    for c in DATE_COLS:
        if c in df.columns:
            parsed = pd.to_datetime(df[c], errors="coerce")
            n_bad = int(parsed.isna().sum() - df[c].isna().sum())
            if n_bad > 0:
                issues.append(f"{c}: {n_bad} unparseable datetime value(s)")
            df[c] = parsed
    for c in NUMERIC_COLS:
        if c in df.columns:
            parsed = pd.to_numeric(df[c], errors="coerce")
            n_bad = int(parsed.isna().sum() - df[c].isna().sum())
            if n_bad > 0:
                issues.append(f"{c}: {n_bad} non-numeric value(s) coerced to NaN")
            df[c] = parsed
    return issues


def _impute(df: pd.DataFrame) -> tuple[dict[str, Any], dict[str, int]]:
    """Median/mode imputation. Returns (fitted values, per-column counts)."""
    fitted: dict[str, Any] = {}
    counts: dict[str, int] = {}
    for col in df.columns:
        n_missing = int(df[col].isna().sum())
        if n_missing == 0:
            continue
        strategy = MISSING_STRATEGY.get(col, "median" if pd.api.types.is_numeric_dtype(df[col]) else "mode")
        if strategy == "median" or (strategy == "district_median" and col not in ("latitude", "longitude")):
            value = float(df[col].median())
        elif strategy == "mode":
            mode = df[col].mode(dropna=True)
            value = mode.iloc[0] if len(mode) else np.nan
        elif strategy == "district_median":
            # lat/lon: filled per district below; keep global median as fallback
            value = float(df[col].median())
        else:
            value = float(df[col].median())
        if strategy == "district_median":
            # fill using the district median so coordinates stay plausible
            med = df.groupby("district")[col].transform("median")
            df[col] = df[col].fillna(med)
            still = df[col].isna().sum()
            if still:
                df[col] = df[col].fillna(value)
        else:
            df[col] = df[col].fillna(value)
        fitted[col] = json_num(value)
        counts[col] = n_missing
    return fitted, counts


def json_num(v: Any) -> Any:
    if isinstance(v, (np.integer,)):
        return int(v)
    if isinstance(v, (np.floating,)):
        return float(v)
    if isinstance(v, (np.bool_,)):
        return bool(v)
    return v


def clean(df: pd.DataFrame | None = None, path: str | Path = RAW_CSV) -> tuple[pd.DataFrame, dict[str, Any]]:
    """Full cleaning pipeline. Returns (cleaned_df, data_quality_report)."""
    if df is None:
        df = load_raw(path)
    df = df.copy()
    rows_in = len(df)

    fixes: dict[str, int] = {}
    notes: list[str] = []

    # 1. type coercion -------------------------------------------------------
    issues = _coerce_types(df)
    notes.extend(issues)
    missing_raw = {c: int(df[c].isna().sum()) for c in df.columns if df[c].isna().sum() > 0}

    # 2. district normalisation ---------------------------------------------
    _normalise_districts(df, fixes)

    # 3. de-duplication on record_id ----------------------------------------
    dup_mask = df.duplicated(subset=["record_id"], keep="first")
    duplicates_removed = int(dup_mask.sum())
    df = df[~dup_mask].copy()

    # 4. impossible rows -----------------------------------------------------
    invalid = pd.Series(False, index=df.index)
    invalid |= df["order_created_at"].isna()
    invalid |= df["delivered_at"].isna()
    both = df["order_created_at"].notna() & df["delivered_at"].notna()
    invalid |= both & (df["delivered_at"] < df["order_created_at"])
    invalid_rows_removed = int(invalid.sum())
    df = df[~invalid].copy()

    # 5a. negative/zero duration_min with valid timestamps -> recompute
    bad_dur = df["duration_min"].isna() | (df["duration_min"] <= 0)
    recomputed = int(bad_dur.sum())
    if recomputed:
        derived = (df["delivered_at"] - df["order_created_at"]).dt.total_seconds() / 60.0
        df.loc[bad_dur, "duration_min"] = derived[bad_dur].round(1)
        notes.append(f"duration_min: {recomputed} non-positive value(s) recomputed from timestamps")
    fixes["duration_min_recomputed"] = recomputed

    # 5b. lat/lon out of Grand Tunis bbox -> district median
    lat_bad = df["latitude"].notna() & ((df["latitude"] < LAT_MIN) | (df["latitude"] > LAT_MAX))
    lon_bad = df["longitude"].notna() & ((df["longitude"] < LON_MIN) | (df["longitude"] > LON_MAX))
    coords_fixed = int((lat_bad | lon_bad).sum())
    if coords_fixed:
        df.loc[lat_bad, "latitude"] = np.nan
        df.loc[lon_bad, "longitude"] = np.nan
        notes.append(f"latitude/longitude: {coords_fixed} out-of-range value(s) flagged for district-median repair")
    fixes["out_of_range_coordinates_repaired"] = coords_fixed

    # 5c. distance sanity: <=0 or > max -> missing (median-imputed in step 6)
    dist_bad = df["distance_km"].notna() & ((df["distance_km"] <= 0) | (df["distance_km"] > DISTANCE_MAX_KM))
    fixes["distance_km_out_of_range_to_nan"] = int(dist_bad.sum())
    df.loc[dist_bad, "distance_km"] = np.nan

    # 6. unit sanity checks --------------------------------------------------
    hour_bad = df["hour_of_day"].notna() & ((df["hour_of_day"] < 0) | (df["hour_of_day"] > 23))
    df.loc[hour_bad, "hour_of_day"] = np.nan
    fixes["hour_of_day_out_of_range"] = int(hour_bad.sum())
    dow_bad = df["day_of_week"].notna() & ((df["day_of_week"] < 0) | (df["day_of_week"] > 6))
    df.loc[dow_bad, "day_of_week"] = np.nan
    fixes["day_of_week_out_of_range"] = int(dow_bad.sum())
    items_bad = df["items_count"].notna() & (df["items_count"] < 1)
    df.loc[items_bad, "items_count"] = 1
    fixes["items_count_clamped_to_1"] = int(items_bad.sum())

    missing_before = {c: int(df[c].isna().sum()) for c in df.columns if df[c].isna().sum() > 0}

    # 7. missing-value imputation -------------------------------------------
    imputation_values, missing_counts = _impute(df)

    # 8. derived consistency -------------------------------------------------
    df["is_delayed"] = (df["delay_min"] > 0).astype(int)
    df["is_peak_day"] = df["is_peak_day"].fillna(0).astype(int)

    # final tidy: numeric dtypes
    for c in NUMERIC_COLS:
        if c in df.columns:
            df[c] = pd.to_numeric(df[c], errors="coerce")
    for c in DATE_COLS:
        df[c] = pd.to_datetime(df[c])

    df = df.sort_values("order_created_at", kind="mergesort").reset_index(drop=True)

    report: dict[str, Any] = {
        "dataset": str(path),
        "rows_in": rows_in,
        "rows_out": len(df),
        "duplicates_removed": duplicates_removed,
        "invalid_rows_removed": invalid_rows_removed,
        "missing_raw": missing_raw,
        "missing_before_imputation": missing_before,
        "missing_after": {c: int(df[c].isna().sum()) for c in df.columns if df[c].isna().sum() > 0},
        "missing_counts_imputed": missing_counts,
        "missing_strategy": MISSING_STRATEGY,
        "imputation_values": imputation_values,
        "fixes_applied": fixes,
        "notes": notes,
    }
    return df, report


def write_clean_csv(df: pd.DataFrame, path: str | Path = CLEAN_CSV) -> Path:
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(path, index=False)
    return path


def main() -> None:
    df, report = clean()
    out = write_clean_csv(df)
    from .utils import jsonable
    import json
    print(json.dumps(jsonable(report), indent=2, ensure_ascii=False))
    print(f"\nwrote {out} ({len(df)} rows)")


if __name__ == "__main__":
    main()
