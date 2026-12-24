"""
DAWRA TN (دَوْرة تونس) — AI service entry point.

Usage
    python run.py            serve (auto-trains first if artifacts/model.joblib missing)
    python run.py --train    force a fresh training run, then serve
    python run.py --port 5002 --host 0.0.0.0

Default: http://127.0.0.1:5001
"""

from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))

MODEL_PATH = ROOT / "artifacts" / "model.joblib"


def _load_dotenv(path: Path) -> None:
    """Minimal .env loader (KEY=VALUE lines) — no extra dependency."""
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


def main() -> int:
    _load_dotenv(ROOT / ".env")

    parser = argparse.ArgumentParser(description="DAWRA TN AI service")
    parser.add_argument("--train", action="store_true",
                        help="force a fresh training run before serving")
    parser.add_argument("--host", default=os.environ.get("HOST", "127.0.0.1"),
                        help="bind host (default 127.0.0.1)")
    parser.add_argument("--port", type=int, default=int(os.environ.get("PORT", "5001")),
                        help="bind port (default 5001)")
    parser.add_argument("--debug", action="store_true",
                        help="Flask debug mode (do not use in production)")
    args = parser.parse_args()
    if os.environ.get("FLASK_DEBUG", "0").strip() == "1":
        args.debug = True

    from src.train import train

    if args.train or not MODEL_PATH.exists():
        reason = "--train flag" if args.train else "artifacts/model.joblib missing"
        print(f"[dawra-tn] training model ({reason})...")
        report = train()
        m = report["chosen_model_metrics"]
        print(f"[dawra-tn] trained: {report['chosen_model']} "
              f"ROC-AUC={m['roc_auc']:.4f} PR-AUC={m['pr_auc']:.4f} F1={m['f1']:.4f}")
    else:
        print("[dawra-tn] using existing artifacts/model.joblib "
              "(run `python run.py --train` to retrain)")

    from src.app import app

    print(f"[dawra-tn] serving on http://{args.host}:{args.port} "
          f"(endpoints: /health /model/info /eda /predict /predict/batch /retrain)")
    app.run(host=args.host, port=args.port, debug=args.debug, threaded=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
