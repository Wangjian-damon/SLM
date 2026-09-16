"""Failure breakdown for an experiment: per-intent accuracy and error categories.

Reads traces straight from SQLite (read-only). Useful after a run to see WHERE
a model fails, not just the aggregate score.

Usage: uv run python scripts/analyze_failures.py <experiment_id> [--model MODEL_ID]
"""

import argparse
import json
import sqlite3
from collections import Counter, defaultdict
from pathlib import Path

from slm_lab.config import load_settings


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("experiment_id")
    parser.add_argument("--model", help="restrict to one model id")
    args = parser.parse_args()

    db_path = Path(load_settings().db_path)
    conn = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
    conn.row_factory = sqlite3.Row
    sql = "SELECT * FROM traces WHERE experiment_id = ?"
    params: list[str] = [args.experiment_id]
    if args.model:
        sql += " AND model_id = ?"
        params.append(args.model)
    rows = conn.execute(sql + " ORDER BY model_id, case_id", params).fetchall()
    conn.close()

    if not rows:
        print("no traces found for this experiment")
        return 1

    per_model: dict[str, dict[str, list[sqlite3.Row]]] = defaultdict(lambda: defaultdict(list))
    for row in rows:
        evaluation = json.loads(row["evaluation_json"]) if row["evaluation_json"] else None
        bucket = "passed" if evaluation and evaluation["passed"] else "failed"
        per_model[row["model_id"]][bucket].append(row)

    for model_id, buckets in sorted(per_model.items()):
        passed, failed = buckets["passed"], buckets["failed"]
        total = len(passed) + len(failed)
        print(f"\n=== {model_id}: {len(passed)}/{total} passed ({len(passed) / total:.1%}) ===")

        by_intent: dict[str, Counter] = defaultdict(Counter)
        for row in failed:
            expected = json.loads(row["case_expected_json"]) if row["case_expected_json"] else {}
            by_intent[expected.get("intent", "?")]["fail"] += 1
        for row in passed:
            expected = json.loads(row["case_expected_json"]) if row["case_expected_json"] else {}
            by_intent[expected.get("intent", "?")]["pass"] += 1
        print(f"{'intent':<24}{'pass':>6}{'fail':>6}{'acc':>9}")
        for intent, counter in sorted(by_intent.items()):
            p, f = counter["pass"], counter["fail"]
            print(f"{intent:<24}{p:>6}{f:>6}{p / (p + f):>8.1%}")

        if failed:
            def category_of(row: sqlite3.Row) -> str:
                evaluation = json.loads(row["evaluation_json"]) or {}
                return evaluation.get("error_category") or row["error_category"] or "NONE"

            categories = Counter(category_of(row) for row in failed)
            print("failure categories:", dict(categories))
            print("failed cases:")
            for row in failed:
                evaluation = json.loads(row["evaluation_json"]) or {}
                detail = (evaluation.get("detail") or row["error_message"] or "")[:90]
                print(f"  - {row['case_id']}: {detail}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
