"""Fit a per-workload softmax temperature for direct-choice readout.

Direct-logit option probabilities are systematically overconfident (see the
ECE column in benchmark reports). A single temperature T, fitted by
minimizing NLL over a calibration split of stored traces, reshapes the
distribution without changing any argmax — accuracy stays identical, only
confidence gets usable.

Protocol (honest by default):
- traces come from ONE run (its parsed outputs carry raw option_logprobs);
- cases are split 70/30 (seeded): T is fitted on the fit split, and both
  NLL and ECE-10 are reported on the fit split AND the untouched holdout;
- applying T online later = evaluator_config {"choice_temperature": T} —
  the printed snippet is ready to paste.

Example:
    uv run python scripts/fit_choice_temperature.py --run-id <run_id>
"""

import argparse
import json
import math
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from slm_lab.adapters.mlx.provider import option_distribution
from slm_lab.config import load_settings


def _load_cases(db_path: Path, run_ids: list[str]) -> dict[str, list[dict]]:
    """Per model: judgeable cases (option_logprobs + correctness)."""
    import sqlite3

    db = sqlite3.connect(db_path)
    try:
        per_model: dict[str, list[dict]] = {}
        for run_id in run_ids:
            snapshot = json.loads(
                db.execute(
                    "SELECT config_snapshot_json FROM runs WHERE id = ?", (run_id,)
                ).fetchone()[0]
            )
            expected_field = snapshot["evaluator_config"]["expected_field"]
            rows = db.execute(
                "SELECT model_id, case_id, case_expected_json, parsed_output_json "
                "FROM traces WHERE run_id = ?",
                (run_id,),
            ).fetchall()
            for model_id, case_id, expected_raw, parsed_raw in rows:
                parsed = json.loads(parsed_raw) if parsed_raw else None
                expected = (json.loads(expected_raw) if expected_raw else {}).get(
                    expected_field
                )
                decisions = (parsed or {}).get("decisions")
                if isinstance(decisions, list):
                    # multi run: one binary case per (case, candidate) pair
                    expected_set = {
                        str(item).strip() for item in (expected or [])
                    }
                    for item in decisions:
                        logprobs = item.get("option_logprobs")
                        if not isinstance(logprobs, dict) or not logprobs:
                            raise SystemExit(
                                f"run {run_id} trace {case_id} decision has no "
                                "option_logprobs; regenerate with the current "
                                "provider version"
                            )
                        candidate = str(item.get("candidate", "")).strip()
                        golden = "yes" if candidate in expected_set else "no"
                        if golden not in logprobs:
                            continue  # label outside declared options
                        per_model.setdefault(model_id, []).append(
                            {
                                "case_id": f"{case_id}:{candidate}",
                                "logprobs": logprobs,
                                "golden": golden,
                                "correct": (
                                    1.0 if item.get("predicted") == golden else 0.0
                                ),
                            }
                        )
                    continue
                logprobs = (parsed or {}).get("option_logprobs")
                if not isinstance(logprobs, dict) or not logprobs:
                    raise SystemExit(
                        f"run {run_id} trace {case_id} has no option_logprobs; "
                        "regenerate it with the current provider version"
                    )
                golden = next(
                    (
                        option
                        for option in logprobs
                        if option.strip() == str(expected).strip()
                    ),
                    None,
                )
                if golden is None:
                    continue  # unjudgeable: golden outside declared options
                predicted = (parsed or {}).get("predicted")
                per_model.setdefault(model_id, []).append(
                    {
                        "case_id": case_id,
                        "logprobs": logprobs,
                        "golden": golden,
                        "correct": 1.0 if predicted == golden else 0.0,
                    }
                )
        return per_model
    finally:
        db.close()


def _nll(cases: list[dict], temperature: float | None) -> float:
    """Mean NLL of the golden option, computed in log space (no underflow)."""
    total = 0.0
    for case in cases:
        logprobs = case["logprobs"]
        scaled = (
            {option: lp for option, lp in logprobs.items()}
            if temperature is None
            else {option: lp / temperature for option, lp in logprobs.items()}
        )
        peak = max(scaled.values())
        log_mass = math.log(math.fsum(math.exp(v - peak) for v in scaled.values()))
        total -= scaled[case["golden"]] - peak - log_mass
    return total / len(cases)


def _ece10(cases: list[dict], temperature: float | None) -> float:
    bins: dict[int, list[tuple[float, float]]] = {}
    for case in cases:
        probs = option_distribution(case["logprobs"], temperature)
        top_option = max(probs, key=probs.get)  # type: ignore[arg-type]
        confidence = probs[top_option]
        bins.setdefault(min(int(confidence * 10), 9), []).append(
            (confidence, case["correct"])
        )
    return sum(
        len(bucket)
        / len(cases)
        * abs(
            math.fsum(c for c, _ in bucket) / len(bucket)
            - math.fsum(ok for _, ok in bucket) / len(bucket)
        )
        for bucket in bins.values()
    )


def _fit_temperature(cases: list[dict]) -> float:
    """Coarse log-grid + local refinement minimizing NLL (argmax invariant)."""

    def score(t: float) -> float:
        return _nll(cases, t)

    grid = [math.exp(x) for x in _linspace(math.log(0.05), math.log(20.0), 120)]
    best = min(grid, key=score)
    step = 0.8
    for _ in range(30):
        candidates = [best * (1 - step), best, best * (1 + step)]
        best = min(candidates, key=score)
        step *= 0.7
    return best


def _linspace(start: float, stop: float, n: int) -> list[float]:
    step = (stop - start) / (n - 1)
    return [start + i * step for i in range(n)]


def _resolve_run_ids(db_path: Path, args: argparse.Namespace) -> list[str]:
    import sqlite3

    db = sqlite3.connect(db_path)
    try:
        if args.run_id:
            return list(args.run_id)
        like = f"%{args.experiment_name}%"
        rows = db.execute(
            "SELECT r.id, r.model_id, r.started_at FROM runs r "
            "JOIN experiments e ON r.experiment_id = e.id "
            "WHERE e.name LIKE ? AND r.status = 'COMPLETED' "
            "ORDER BY r.started_at ASC",
            (like,),
        ).fetchall()
        if not rows:
            raise SystemExit(f"no completed runs match experiment name {like!r}")
        # Latest run per model, deterministically.
        latest: dict[str, str] = {}
        for run_id, model_id, _ in rows:
            latest[model_id] = run_id
        return list(latest.values())
    finally:
        db.close()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--run-id", nargs="+", help="run id(s) to fit from")
    parser.add_argument(
        "--experiment-name",
        help="fit from the latest completed run per model of matching experiments",
    )
    parser.add_argument("--holdout-frac", type=float, default=0.3)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()
    if not args.run_id and not args.experiment_name:
        parser.error("provide --run-id or --experiment-name")

    settings = load_settings()
    run_ids = _resolve_run_ids(settings.db_path, args)
    per_model = _load_cases(settings.db_path, run_ids)

    for model_id, cases in sorted(per_model.items()):
        ordered = sorted(cases, key=lambda case: case["case_id"])
        rng = random.Random(args.seed)
        rng.shuffle(ordered)
        n_holdout = max(1, round(len(ordered) * args.holdout_frac))
        holdout, fit = ordered[:n_holdout], ordered[n_holdout:]

        t_fit = _fit_temperature(fit)
        print(f"\n== {model_id} — {len(cases)} judgeable cases "
              f"(fit {len(fit)} / holdout {len(holdout)}) ==")
        print(f"{'':16}{'T=1 (raw)':>14}{'T=tuned':>14}")
        print(f"{'NLL fit':16}{_nll(fit, None):>14.4f}{_nll(fit, t_fit):>14.4f}")
        print(f"{'NLL holdout':16}{_nll(holdout, None):>14.4f}{_nll(holdout, t_fit):>14.4f}")
        print(f"{'ECE-10 fit':16}{_ece10(fit, None):>14.4f}{_ece10(fit, t_fit):>14.4f}")
        print(f"{'ECE-10 holdout':16}{_ece10(holdout, None):>14.4f}{_ece10(holdout, t_fit):>14.4f}")
        print(f"fitted temperature: {t_fit:.4f}")
        print(f'evaluator_config snippet: {{"choice_temperature": {t_fit:.4f}}}')
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
