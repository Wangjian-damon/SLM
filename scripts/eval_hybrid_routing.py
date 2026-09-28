"""Hybrid routing analysis: calibrated direct readout + generative fallback.

Question this answers offline (no model calls): if a router accepts the
direct-choice answer only when its tempered top-1 confidence is at least tau,
and otherwise pays for a generative re-check, what accuracy/latency operating
points does that buy on a workload that has BOTH a direct run and a
generative run for the same model, dataset and field?

Everything is computed from stored traces:
- direct run: per-case option_logprobs -> tempered top-1 confidence (argmax
  is temperature-invariant, so the direct prediction never changes);
- generative run: per-case field accuracy metric (e.g. intent_accuracy).

For each threshold the script reports accuracy, fallback rate and the
expected per-case latency mix. Sweep-only output; nothing is persisted.

Example:
    uv run python scripts/eval_hybrid_routing.py \
        --direct-run-id <id> --generative-run-id <id> --temperature 8.93
"""

import argparse
import json
import sqlite3
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from slm_lab.adapters.mlx.provider import option_distribution
from slm_lab.config import load_settings


def _load_direct(db: sqlite3.Connection, run_id: str) -> dict[str, dict]:
    rows = db.execute(
        "SELECT case_id, parsed_output_json FROM traces WHERE run_id = ?", (run_id,)
    ).fetchall()
    cases: dict[str, dict] = {}
    for case_id, parsed_raw in rows:
        parsed = json.loads(parsed_raw) if parsed_raw else {}
        logprobs = parsed.get("option_logprobs")
        if not isinstance(logprobs, dict) or not logprobs:
            raise SystemExit(
                f"direct run {run_id} trace {case_id} has no option_logprobs; "
                "regenerate with the current provider version"
            )
        cases[case_id] = {"logprobs": logprobs, "predicted": parsed.get("predicted")}
    return cases


def _load_generative_correctness(
    db: sqlite3.Connection, run_id: str, field: str
) -> dict[str, float]:
    metric = f"{field}_accuracy"
    rows = db.execute(
        "SELECT case_id, evaluation_json FROM traces WHERE run_id = ?", (run_id,)
    ).fetchall()
    correctness: dict[str, float] = {}
    for case_id, evaluation_raw in rows:
        evaluation = json.loads(evaluation_raw) if evaluation_raw else None
        if evaluation is None:
            continue
        value = evaluation.get("metrics", {}).get(metric)
        if value is not None:
            correctness[case_id] = float(value)
    if not correctness:
        raise SystemExit(
            f"generative run {run_id} carries no per-case {metric}; "
            "is it a semantic_router run with golden answers?"
        )
    return correctness


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--direct-run-id", required=True)
    parser.add_argument("--generative-run-id", required=True)
    parser.add_argument("--field", default="intent")
    parser.add_argument(
        "--temperature",
        type=float,
        default=None,
        help="fitted softmax temperature (fit_choice_temperature.py)",
    )
    args = parser.parse_args()

    settings = load_settings()
    db = sqlite3.connect(settings.db_path)
    try:
        direct = _load_direct(db, args.direct_run_id)
        generative = _load_generative_correctness(db, args.generative_run_id, args.field)
        shared = sorted(set(direct) & set(generative))
        if not shared:
            raise SystemExit("no shared case ids between the two runs")

        confidences: dict[str, float] = {}
        for case_id in shared:
            probs = option_distribution(direct[case_id]["logprobs"], args.temperature)
            confidences[case_id] = max(probs.values())

        avg_direct_ms = db.execute(
            "SELECT AVG(json_extract(performance_json, '$.total_latency_ms')) "
            "FROM traces WHERE run_id = ?",
            (args.direct_run_id,),
        ).fetchone()[0]
        avg_gen_ms = db.execute(
            "SELECT AVG(json_extract(performance_json, '$.total_latency_ms')) "
            "FROM traces WHERE run_id = ?",
            (args.generative_run_id,),
        ).fetchone()[0]

        # Golden answers, for judging the direct branch on the same rubric
        # the generative metric uses.
        golden: dict[str, str] = {}
        for case_id, expected_raw in db.execute(
            "SELECT case_id, case_expected_json FROM traces WHERE run_id = ?",
            (args.direct_run_id,),
        ).fetchall():
            expected = json.loads(expected_raw) if expected_raw else {}
            golden[case_id] = str(expected.get(args.field))

        def evaluate(tau: float) -> tuple[float, float, float]:
            correct = 0.0
            fallbacks = 0
            for case_id in shared:
                if confidences[case_id] >= tau:
                    ok = 1.0 if direct[case_id]["predicted"] == golden[case_id] else 0.0
                else:
                    fallbacks += 1
                    ok = generative[case_id]
                correct += ok
            accuracy = correct / len(shared)
            rate = fallbacks / len(shared)
            latency = (1 - rate) * avg_direct_ms + rate * avg_gen_ms
            return accuracy, rate, latency

        print(f"shared cases: {len(shared)}   temperature: {args.temperature or 1.0}")
        print(f"avg latency ms — direct {avg_direct_ms:.0f} / generative {avg_gen_ms:.0f}")
        print()
        header = f"{'tau':>6}{'accuracy':>10}{'fallback%':>11}{'latency ms':>12}"
        print(header)
        print("-" * len(header))
        for tau in [0.50, 0.60, 0.70, 0.80, 0.90, 0.95, 0.99]:
            accuracy, rate, latency = evaluate(tau)
            print(f"{tau:>6.2f}{accuracy:>10.3f}{rate * 100:>10.1f}%{latency:>12.0f}")
        always_direct = evaluate(0.0)
        print(
            f"{'tau=0':>6}{always_direct[0]:>10.3f}{0.0:>10.1f}%{avg_direct_ms:>12.0f}"
            "  (always direct)"
        )
        always_gen_acc = sum(generative[c] for c in shared) / len(shared)
        print(
            f"{'tau=1':>6}{always_gen_acc:>10.3f}{100.0:>9.1f}%{avg_gen_ms:>12.0f}"
            "  (always generative)"
        )
        return 0
    finally:
        db.close()


if __name__ == "__main__":
    raise SystemExit(main())
