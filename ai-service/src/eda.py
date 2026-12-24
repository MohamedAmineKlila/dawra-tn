"""
Exploratory data analysis for the DAWRA TN (دَوْرة تونس) dataset.

Computes JSON-serializable statistics (overview, delay rates by
district / day / hour / traffic / weather / service type, duration
distribution, correlation matrix, data-quality summary) and writes PNG
charts into `artifacts/`.

Input is the bundled historical dataset (see README.md).

Run:  python -m src.eda
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib

matplotlib.use("Agg")  # headless backend
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

from .cleaning import clean
from .utils import jsonable

ROOT = Path(__file__).resolve().parent.parent
ARTIFACTS = ROOT / "artifacts"

CORR_COLS = [
    "distance_km", "items_count", "operator_experience_years", "hour_of_day",
    "day_of_week", "is_peak_day", "duration_min", "delay_min", "is_delayed",
]


def _rate_table(df: pd.DataFrame, col: str) -> dict[str, Any]:
    g = df.groupby(col)["is_delayed"].agg(["count", "mean"])
    return {
        str(k): {"n": int(v["count"]), "delay_rate": round(float(v["mean"]), 4)}
        for k, v in g.iterrows()
    }


def compute_stats(df: pd.DataFrame, quality: dict[str, Any] | None = None) -> dict[str, Any]:
    """All EDA numbers as a JSON-serializable dict."""
    dur = df["duration_min"]
    stats: dict[str, Any] = {
        "overview": {
            "n_rows": int(len(df)),
            "n_columns": int(df.shape[1]),
            "date_range": [str(df["order_created_at"].min()), str(df["order_created_at"].max())],
            "n_businesses": int(df["business_name"].nunique()),
            "n_districts": int(df["district"].nunique()),
            "n_operators": int(df["operator_id"].nunique()),
            "delay_rate": round(float(df["is_delayed"].mean()), 4),
            "delayed_orders": int(df["is_delayed"].sum()),
            "service_mix": {str(k): round(float(v), 4)
                            for k, v in df["service_type"].value_counts(normalize=True).items()},
            "vehicle_mix": {str(k): round(float(v), 4)
                            for k, v in df["vehicle_type"].value_counts(normalize=True).items()},
        },
        "duration_min": {
            "mean": round(float(dur.mean()), 2),
            "std": round(float(dur.std()), 2),
            "min": round(float(dur.min()), 2),
            "p25": round(float(dur.quantile(0.25)), 2),
            "median": round(float(dur.median()), 2),
            "p75": round(float(dur.quantile(0.75)), 2),
            "max": round(float(dur.max()), 2),
            "skewness": round(float(dur.skew()), 3),
        },
        "distance_km": {
            "mean": round(float(df["distance_km"].mean()), 2),
            "median": round(float(df["distance_km"].median()), 2),
            "max": round(float(df["distance_km"].max()), 2),
        },
        "delay_min": {
            "mean": round(float(df["delay_min"].mean()), 2),
            "median": round(float(df["delay_min"].median()), 2),
            "p90": round(float(df["delay_min"].quantile(0.90)), 2),
            "max": round(float(df["delay_min"].max()), 2),
        },
        "delay_rate_by_district": _rate_table(df, "district"),
        "delay_rate_by_day_of_week": _rate_table(df, "day_of_week"),
        "delay_rate_by_hour_of_day": _rate_table(df, "hour_of_day"),
        "delay_rate_by_traffic_level": _rate_table(df, "traffic_level"),
        "delay_rate_by_weather": _rate_table(df, "weather"),
        "delay_rate_by_service_type": _rate_table(df, "service_type"),
        "delay_rate_by_vehicle_type": _rate_table(df, "vehicle_type"),
        "duration_by_traffic_level": {
            str(k): round(float(v), 2) for k, v in df.groupby("traffic_level")["duration_min"].mean().items()
        },
        "duration_by_weather": {
            str(k): round(float(v), 2) for k, v in df.groupby("weather")["duration_min"].mean().items()
        },
        "correlation_matrix": {
            c: {c2: round(float(v), 3) for c2, v in row.items()}
            for c, row in df[CORR_COLS].corr().iterrows()
        },
    }
    if quality is not None:
        stats["data_quality"] = quality
    return stats


def _save(fig: plt.Figure, name: str) -> str:
    path = ARTIFACTS / name
    fig.tight_layout()
    fig.savefig(path, dpi=110)
    plt.close(fig)
    return path.name


def write_charts(df: pd.DataFrame) -> list[str]:
    """Write PNG charts into artifacts/. Returns the list of file names."""
    ARTIFACTS.mkdir(parents=True, exist_ok=True)
    written: list[str] = []

    # 1. duration distribution
    fig, ax = plt.subplots(figsize=(7, 4))
    ax.hist(df["duration_min"], bins=30, color="#2c7fb8", edgecolor="white")
    ax.axvline(df["duration_min"].mean(), color="darkorange", ls="--",
               label=f"mean {df['duration_min'].mean():.1f} min")
    ax.set_title("Delivery duration distribution")
    ax.set_xlabel("duration_min")
    ax.set_ylabel("orders")
    ax.legend()
    written.append(_save(fig, "duration_hist.png"))

    # 2. delay rate by district
    rates = df.groupby("district")["is_delayed"].mean().sort_values(ascending=True)
    fig, ax = plt.subplots(figsize=(8, 6))
    rates.plot.barh(ax=ax, color="#31a354")
    ax.set_title("Delay rate by district")
    ax.set_xlabel("delay rate")
    written.append(_save(fig, "delay_by_district.png"))

    # 3. delay rate by traffic level
    fig, ax = plt.subplots(figsize=(6, 4))
    order = [t for t in ["low", "medium", "high"] if t in set(df["traffic_level"])]
    df.groupby("traffic_level")["is_delayed"].mean().reindex(order).plot.bar(
        ax=ax, color="#756bb1")
    ax.set_title("Delay rate by traffic level")
    ax.set_ylabel("delay rate")
    written.append(_save(fig, "delay_by_traffic.png"))

    # 4. delay rate by hour of day
    fig, ax = plt.subplots(figsize=(8, 4))
    df.groupby("hour_of_day")["is_delayed"].mean().plot.line(ax=ax, marker="o", color="#e34a33")
    ax.set_title("Delay rate by hour of day")
    ax.set_ylabel("delay rate")
    ax.set_ylim(0, 1)
    written.append(_save(fig, "delay_by_hour.png"))

    # 5. correlation heatmap
    corr = df[CORR_COLS].corr()
    fig, ax = plt.subplots(figsize=(8, 6.5))
    im = ax.imshow(corr.to_numpy(), cmap="coolwarm", vmin=-1, vmax=1)
    ax.set_xticks(range(len(CORR_COLS)), CORR_COLS, rotation=45, ha="right", fontsize=8)
    ax.set_yticks(range(len(CORR_COLS)), CORR_COLS, fontsize=8)
    for i in range(len(CORR_COLS)):
        for j in range(len(CORR_COLS)):
            ax.text(j, i, f"{corr.to_numpy()[i, j]:.2f}", ha="center", va="center", fontsize=7)
    fig.colorbar(im, ax=ax, shrink=0.8)
    ax.set_title("Correlation matrix")
    written.append(_save(fig, "correlation_heatmap.png"))

    # 6. delay rate by service type
    fig, ax = plt.subplots(figsize=(6, 4))
    df.groupby("service_type")["is_delayed"].mean().plot.bar(ax=ax, color="#2534b4")
    ax.set_title("Delay rate by service type")
    ax.set_ylabel("delay rate")
    ax.set_ylim(0, 1)
    written.append(_save(fig, "delay_by_service.png"))

    return written


def run_eda(write_images: bool = True, quality: dict[str, Any] | None = None) -> dict[str, Any]:
    """Full EDA: stats dict (+ PNG charts in artifacts/)."""
    df, computed_quality = clean()
    stats = compute_stats(df, quality if quality is not None else computed_quality)
    if write_images:
        stats["charts"] = write_charts(df)
    return stats


def main() -> None:
    stats = run_eda()
    out = ARTIFACTS / "eda_report.json"
    ARTIFACTS.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(jsonable(stats), indent=2, ensure_ascii=False), encoding="utf-8")
    ov = stats["overview"]
    print(f"rows={ov['n_rows']} delay_rate={ov['delay_rate']} "
          f"duration_mean={stats['duration_min']['mean']} charts={stats.get('charts')}")
    print(f"wrote {out}")


if __name__ == "__main__":
    main()
