"""Per-workload calibration: one command from raw run to production config.

Fitted temperatures and tool thresholds do not transfer across datasets
(measured: v2 knobs on v3 lost the strict edge). This script is the
per-workload refit workflow:

1. CALIBRATION PASS - runs one hybrid_semantic_router experiment with the
   BINARY tools stage and raw softmax (T=1). Every stage stores raw option
   logprobs in its trace, so nothing needs to be re-run for fitting.
2. FIT - per choice stage: softmax temperature minimizing NLL on a 70/30
   split with holdout NLL/ECE reported. Tools: temperature + decision rule
   (threshold vs argmax-primary) + tau swept for best F1 on the fit split,
   holdout metrics reported.
3. EMIT - ready-to-paste evaluator_config for the production hybrid
   (primary 8-way tools stage) and for the binary-variant hybrid.

The fitted numbers are valid for THIS dataset x THIS model only; rerun the
workflow whenever either changes.

Example:
    uv run python scripts/calibrate_workload.py \\
        --dataset enterprise-navigator-semantic-router-v1 --version v3
"""

import argparse
import asyncio
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))

from fit_choice_temperature import _ece10, _fit_temperature, _nll  # noqa: E402
from slm_lab.adapters.storage.dataset_file.repo import DatasetFileRepository  # noqa: E402
from slm_lab.adapters.storage.prompt_file.prompt import YamlPromptRenderer  # noqa: E402
from slm_lab.adapters.storage.registry_file.registry import YamlModelRegistry  # noqa: E402
from slm_lab.adapters.storage.sqlite.db import Database  # noqa: E402
from slm_lab.adapters.storage.sqlite.repos import (  # noqa: E402
    SqliteExperimentRepository,
    SqliteRunRepository,
    SqliteTraceRepository,
)
from slm_lab.config import load_settings  # noqa: E402
from slm_lab.core.domain import Experiment, ExperimentConfig, GenerationParams  # noqa: E402
from slm_lab.core.experiments.runner import ExperimentRunner  # noqa: E402
from slm_lab.evaluators import build_default_registry  # noqa: E402
from slm_lab.factory import ProviderManager  # noqa: E402


def _field_options(dataset_cases: list, field: str) -> list[str]:
    values = sorted(
        {case.expected[field] for case in dataset_cases if case.expected.get(field)}
    )
    if len(values) < 2:
        raise SystemExit(f"dataset field '{field}' has fewer than 2 distinct values")
    return [str(value) for value in values]


def _tool_registry(dataset_cases: list) -> list[str]:
    tools = sorted(
        {
            tool
            for case in dataset_cases
            for tool in (case.expected.get("candidate_tools") or [])
        }
    )
    if len(tools) < 2:
        raise SystemExit("dataset candidate_tools do not form a registry of >= 2")
    return [str(tool) for tool in tools]


async def _run_calibration(args: argparse.Namespace) -> str:
    """Run the binary-tools hybrid pass; returns the completed run id."""
    settings = load_settings()
    registry = YamlModelRegistry(settings.models_config_path)
    dataset_repo = DatasetFileRepository(settings.datasets_dir)
    dataset = dataset_repo.get(args.dataset, args.version)
    tools = _tool_registry(dataset.cases)
    tag = args.tag or time.strftime("%Y%m%d-%H%M%S")
    db = Database(settings.db_path)
    experiment_repo = SqliteExperimentRepository(db)
    experiment = Experiment(
        name=f"CALIB[{tag}] {args.dataset}@{args.version} {args.model}",
        description="calibration pass for scripts/calibrate_workload.py",
        config=ExperimentConfig(
            model_ids=[args.model],
            dataset_id=args.dataset,
            dataset_version=args.version,
            prompt_template_id="choice_intent_v1",
            evaluator_id="hybrid_semantic_router",
            evaluator_config={
                "stages": [
                    {
                        "id": "intent",
                        "kind": "choice",
                        "prompt_template_id": "choice_intent_v1",
                        "options": _field_options(dataset.cases, "intent"),
                    },
                    {
                        "id": "domain",
                        "kind": "choice",
                        "prompt_template_id": "choice_domain_v1",
                        "options": _field_options(dataset.cases, "domain"),
                    },
                    {
                        "id": "stage",
                        "kind": "choice",
                        "prompt_template_id": "choice_stage_v1",
                        "options": _field_options(dataset.cases, "stage"),
                    },
                    {
                        "id": "candidate_tools",
                        "kind": "choice_multi",
                        "prompt_template_id": "choice_tools_v1",
                        "questions": tools,
                        "options": ["no", "yes"],
                        "question_variable": "candidate",
                        "positive_label": "yes",
                    },
                    {
                        "id": "entities",
                        "kind": "generation",
                        "prompt_template_id": "entities_v2",
                    },
                ]
            },
            generation=GenerationParams(max_tokens=128, temperature=0.0),
        ),
    )
    experiment_repo.create(experiment)
    runner = ExperimentRunner(
        registry=registry,
        dataset_repo=dataset_repo,
        experiment_repo=experiment_repo,
        run_repo=SqliteRunRepository(db),
        trace_repo=SqliteTraceRepository(db),
        evaluator_registry=build_default_registry(),
        providers=ProviderManager(registry, models_dir=settings.data_dir / "models"),
        prompt_renderer=YamlPromptRenderer(settings.prompts_dir_resolved),
    )
    try:
        runs = await runner.run_experiment(experiment.id)
    finally:
        db.close()
    run = runs[0]
    if run.status.value != "COMPLETED":
        raise SystemExit(f"calibration run failed: {run.error_message}")
    return run.id


def _load_hybrid_stage_cases(db_path: Path, run_id: str) -> dict[str, list[dict]]:
    """Per stage: fit cases (logprobs + golden) from a hybrid run's traces."""
    import sqlite3

    db = sqlite3.connect(db_path)
    try:
        row = db.execute(
            "SELECT config_snapshot_json FROM runs WHERE id = ?", (run_id,)
        ).fetchone()
        if row is None:
            raise SystemExit(f"run not found: {run_id}")
        expected_field_by_stage = {"intent": "intent", "domain": "domain", "stage": "stage"}
        per_stage: dict[str, list[dict]] = {"tools": []}
        for field in expected_field_by_stage:
            per_stage[field] = []
        rows = db.execute(
            "SELECT case_id, case_expected_json, parsed_output_json, error_message "
            "FROM traces WHERE run_id = ?",
            (run_id,),
        ).fetchall()
        for case_id, expected_raw, parsed_raw, error_message in rows:
            if error_message:
                continue  # partially degraded case: skip from fitting
            parsed = json.loads(parsed_raw) if parsed_raw else {}
            stages = parsed.get("stages") or {}
            expected = json.loads(expected_raw) if expected_raw else {}
            for field in expected_field_by_stage:
                stage = stages.get(field) or {}
                stage_parsed = stage.get("parsed") or {}
                logprobs = stage_parsed.get("option_logprobs")
                if not isinstance(logprobs, dict) or not logprobs:
                    continue
                golden = next(
                    (
                        option
                        for option in logprobs
                        if option.strip() == str(expected.get(field)).strip()
                    ),
                    None,
                )
                if golden is None:
                    continue
                predicted = stage_parsed.get("predicted")
                per_stage[field].append(
                    {
                        "case_id": case_id,
                        "logprobs": logprobs,
                        "golden": golden,
                        "correct": 1.0 if predicted == golden else 0.0,
                    }
                )
            tools_stage = stages.get("candidate_tools") or {}
            expected_tools = {str(t).strip() for t in (expected.get("candidate_tools") or [])}
            for item in (tools_stage.get("parsed") or {}).get("decisions", []):
                logprobs = item.get("option_logprobs")
                if not isinstance(logprobs, dict) or not logprobs:
                    continue
                candidate = str(item.get("candidate", "")).strip()
                golden = "yes" if candidate in expected_tools else "no"
                if golden not in logprobs:
                    continue
                per_stage["tools"].append(
                    {
                        "case_id": f"{case_id}:{candidate}",
                        "logprobs": logprobs,
                        "golden": golden,
                        "correct": 1.0 if item.get("predicted") == golden else 0.0,
                    }
                )
        return per_stage
    finally:
        db.close()


def _split(cases: list[dict], holdout_frac: float, seed: int) -> tuple[list[dict], list[dict]]:
    import random

    ordered = sorted(cases, key=lambda case: case["case_id"])
    rng = random.Random(seed)
    rng.shuffle(ordered)
    n_holdout = max(1, round(len(ordered) * holdout_frac))
    return ordered[n_holdout:], ordered[:n_holdout]


def _tool_sets(
    cases: list[dict], rule: str, tau: float
) -> tuple[dict[str, set[str]], dict[str, set[str]]]:
    """Predicted and expected tool sets keyed by case id."""
    from slm_lab.adapters.mlx.provider import option_distribution

    by_case: dict[str, list[dict]] = {}
    for case in cases:
        cid, candidate = case["case_id"].rsplit(":", 1)
        by_case.setdefault(cid, []).append((candidate, case["logprobs"]))
    predicted: dict[str, set[str]] = {}
    for cid, decisions in by_case.items():
        probs = {
            candidate: option_distribution(logprobs, None).get("yes", 0.0)
            for candidate, logprobs in decisions
        }
        if rule == "argmax":
            top = max(probs, key=probs.get)
            predicted[cid] = {top} | {
                t for t, p in probs.items() if t != top and p >= tau
            }
        else:
            predicted[cid] = {t for t, p in probs.items() if p >= tau}
    expected: dict[str, set[str]] = {
        cid: set() for cid in by_case
    }
    for case in cases:
        cid, candidate = case["case_id"].rsplit(":", 1)
        if case["golden"] == "yes":
            expected[cid].add(candidate)
    return predicted, expected


def _tool_scores(cases: list[dict], rule: str, tau: float) -> tuple[float, float]:
    predicted, expected = _tool_sets(cases, rule, tau)
    tp = fp = fn = em = n = 0
    for cid, gold in expected.items():
        pred = predicted[cid]
        tp += len(pred & gold)
        fp += len(pred - gold)
        fn += len(gold - pred)
        em += pred == gold
        n += 1
    p = tp / (tp + fp) if tp + fp else 0.0
    r = tp / (tp + fn) if tp + fn else 0.0
    f1 = 2 * p * r / (p + r) if p + r else 0.0
    return em / n if n else 0.0, f1


def _fit_tools_rule(
    fit: list[dict], holdout: list[dict]
) -> tuple[str, float, dict]:
    """Sweep decision rule x tau for best F1 on the fit split."""
    best: tuple[float, str, float] | None = None
    for rule in ("threshold", "argmax"):
        for tau in (0.5, 0.6, 0.7, 0.8, 0.85, 0.9, 0.95, 0.99):
            _, fit_f1 = _tool_scores(fit, rule, tau)
            if best is None or fit_f1 > best[0]:
                best = (fit_f1, rule, tau)
    assert best is not None
    _, rule, tau = best
    holdout_em, holdout_f1 = _tool_scores(holdout, rule, tau)
    return rule, tau, {
        "fit_f1": best[0],
        "holdout_f1": holdout_f1,
        "holdout_em": holdout_em,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dataset", default="enterprise-navigator-semantic-router-v1")
    parser.add_argument("--version", default="v3")
    parser.add_argument("--model", default="qwen3-4b-4bit")
    parser.add_argument("--run-id", help="fit from an existing calibration run (skips the pass)")
    parser.add_argument("--holdout-frac", type=float, default=0.3)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--tag", help="experiment name tag (default: timestamp)")
    args = parser.parse_args()

    settings = load_settings()
    if args.run_id:
        run_id = args.run_id
    else:
        print(f"[1/3] calibration pass: {args.dataset}@{args.version} x {args.model} ...")
        run_id = asyncio.run(_run_calibration(args))
        print(f"      run {run_id}")
    print("[2/3] fitting from traces ...")
    per_stage = _load_hybrid_stage_cases(settings.db_path, run_id)
    fitted: dict[str, float] = {}
    for field in ("intent", "domain", "stage"):
        cases = per_stage[field]
        if not cases:
            raise SystemExit(f"stage '{field}' produced no fit cases")
        fit, holdout = _split(cases, args.holdout_frac, args.seed)
        temperature = _fit_temperature(fit)
        fitted[field] = temperature
        print(
            f"  {field:8} T={temperature:.4f}"
            f"  NLL fit {_nll(fit, None):.3f}->{_nll(fit, temperature):.3f}"
            f"  holdout {_nll(holdout, None):.3f}->{_nll(holdout, temperature):.3f}"
            f"  ECE holdout {_ece10(holdout, None):.3f}->{_ece10(holdout, temperature):.3f}"
            f"  (n={len(cases)})"
        )
    tools_cases = per_stage["tools"]
    if not tools_cases:
        raise SystemExit("tools stage produced no fit cases")
    tools_fit, tools_holdout = _split(tools_cases, args.holdout_frac, args.seed)
    tools_temperature = _fit_temperature(tools_fit)
    rule, tau, tools_quality = _fit_tools_rule(tools_fit, tools_holdout)
    print(
        f"  tools    T={tools_temperature:.4f}  rule={rule} tau={tau:.2f}  "
        f"fit F1={tools_quality['fit_f1']:.3f}  holdout F1={tools_quality['holdout_f1']:.3f} "
        f"EM={tools_quality['holdout_em']:.3f}  (n={len(tools_cases)} decisions)"
    )
    print("[3/3] production evaluator_config (paste into the experiment):")
    print(
        json.dumps(
            {
                "stages": [
                    {
                        "id": "intent",
                        "kind": "choice",
                        "prompt_template_id": "choice_intent_v1",
                        "options": "<intent options>",
                        "choice_temperature": round(fitted["intent"], 4),
                    },
                    {
                        "id": "domain",
                        "kind": "choice",
                        "prompt_template_id": "choice_domain_v1",
                        "options": "<domain options>",
                        "choice_temperature": round(fitted["domain"], 4),
                    },
                    {
                        "id": "stage",
                        "kind": "choice",
                        "prompt_template_id": "choice_stage_v1",
                        "options": "<stage options>",
                        "choice_temperature": round(fitted["stage"], 4),
                    },
                    {
                        "id": "candidate_tools",
                        "kind": "choice",
                        "prompt_template_id": "choice_tools8_v1",
                        "options": "<tool registry>",
                        "wrap_as_list": True,
                    },
                    {
                        "id": "entities",
                        "kind": "generation",
                        "prompt_template_id": "entities_v2",
                    },
                ]
            },
            ensure_ascii=False,
            indent=2,
        )
    )
    print(
        "binary-variant tools stage (secondaries-critical workloads): "
        f'{{"kind": "choice_multi", "primary_by_argmax": {rule == "argmax"}, '
        f'"positive_threshold": {tau}, "choice_temperature": {round(tools_temperature, 4)}, ...}}'
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
