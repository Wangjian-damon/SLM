"""A/B: generative structured output vs direct choice readout (SemIf-style).

Creates two experiments per model on the same dataset and runs both:

- generative: full JSON generation (semantic_router_v2 prompt + semantic_router
  evaluator) — the current system path.
- direct-choice: one closed-set question per case (choice_v1 prompt +
  direct_choice evaluator over provider.score_choices) — one forward pass,
  zero generated tokens.

Prints accuracy and latency comparison. Nothing is fabricated: metrics the
evaluator does not report print as N/A. Traces of both arms stay in the DB
for per-case inspection.

Example:
    uv run python scripts/run_choice_ab.py --models qwen3-4b-4bit --field intent
"""

import argparse
import asyncio
import time
from statistics import mean

from slm_lab.adapters.storage.dataset_file.repo import DatasetFileRepository
from slm_lab.adapters.storage.prompt_file.prompt import YamlPromptRenderer
from slm_lab.adapters.storage.registry_file.registry import YamlModelRegistry
from slm_lab.adapters.storage.sqlite.db import Database
from slm_lab.adapters.storage.sqlite.repos import (
    SqliteExperimentRepository,
    SqliteRunRepository,
    SqliteTraceRepository,
)
from slm_lab.config import load_settings
from slm_lab.core.domain import Experiment, ExperimentConfig, GenerationParams
from slm_lab.core.experiments.runner import ExperimentRunner
from slm_lab.evaluators import build_default_registry
from slm_lab.factory import ProviderManager


def _intent_options(dataset_cases: list, field: str) -> list[str]:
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


def _percentile(values: list[float], fraction: float) -> float | None:
    if not values:
        return None
    ordered = sorted(values)
    rank = max(1, min(len(ordered), round(fraction * len(ordered) + 0.5)))
    return ordered[rank - 1]


def _arm_stats(traces: list) -> dict:
    evaluations = [trace.evaluation for trace in traces if trace.evaluation is not None]
    latencies = [
        trace.performance.total_latency_ms
        for trace in traces
        if trace.performance.total_latency_ms is not None
    ]
    output_tokens = [
        trace.performance.output_tokens
        for trace in traces
        if trace.performance.output_tokens is not None
    ]
    return {
        "accuracy": (
            sum(1 for e in evaluations if e.passed) / len(traces) if traces else None
        ),
        "intent_accuracy": _mean_metric(evaluations, "intent_accuracy"),
        "p50_ms": _percentile(latencies, 0.50),
        "p95_ms": _percentile(latencies, 0.95),
        "avg_ms": mean(latencies) if latencies else None,
        "avg_output_tokens": mean(output_tokens) if output_tokens else None,
        "invalid_json": sum(
            1 for t in traces if t.error_category is not None and t.evaluation is None
        ),
        "tool_precision": _mean_metric(evaluations, "tool_precision"),
        "tool_recall": _mean_metric(evaluations, "tool_recall"),
        "tool_f1": _mean_metric(evaluations, "tool_f1"),
        "tool_set_exact_match": _mean_metric(evaluations, "tool_set_exact_match"),
        "domain_accuracy": _mean_metric(evaluations, "domain_accuracy"),
        "stage_accuracy": _mean_metric(evaluations, "stage_accuracy"),
        "entity_exact_match": _mean_metric(evaluations, "entity_exact_match"),
        "cases": len(traces),
    }


def _mean_metric(evaluations: list, key: str) -> float | None:
    values = [
        value
        for evaluation in evaluations
        if (value := evaluation.metrics.get(key)) is not None
    ]
    return mean(values) if values else None


def _fmt(value: float | None, digits: int = 3, scale: float = 1.0) -> str:
    return "N/A" if value is None else f"{value * scale:.{digits}f}"


async def run_ab(args: argparse.Namespace) -> int:
    settings = load_settings()
    registry = YamlModelRegistry(settings.models_config_path)
    dataset_repo = DatasetFileRepository(settings.datasets_dir)
    dataset = dataset_repo.get(args.dataset, args.version)
    options = _intent_options(dataset.cases, args.field)
    tag = args.tag or time.strftime("%Y%m%d-%H%M%S")
    db = Database(settings.db_path)
    experiment_repo = SqliteExperimentRepository(db)
    trace_repo = SqliteTraceRepository(db)
    runner = ExperimentRunner(
        registry=registry,
        dataset_repo=dataset_repo,
        experiment_repo=experiment_repo,
        run_repo=SqliteRunRepository(db),
        trace_repo=trace_repo,
        evaluator_registry=build_default_registry(),
        providers=ProviderManager(registry, models_dir=settings.data_dir / "models"),
        prompt_renderer=YamlPromptRenderer(settings.prompts_dir_resolved),
    )

    arms = {
        "generative": ExperimentConfig(
            model_ids=list(args.models),
            dataset_id=args.dataset,
            dataset_version=args.version,
            prompt_template_id="semantic_router_v2",
            evaluator_id="semantic_router",
            evaluator_config={},
            generation=GenerationParams(
                max_tokens=args.max_tokens, temperature=0.0
            ),
        ),
        "direct-choice": ExperimentConfig(
            model_ids=list(args.models),
            dataset_id=args.dataset,
            dataset_version=args.version,
            prompt_template_id=args.tools_prompt
            if args.tools
            else args.direct_prompt,
            evaluator_id="direct_multi_choice" if args.tools else "direct_choice",
            evaluator_config=(
                {
                    "questions": _tool_registry(dataset.cases),
                    "options": ["no", "yes"],
                    "expected_field": "candidate_tools",
                    "question_variable": "candidate",
                    **(
                        {"choice_temperature": args.choice_temperature}
                        if args.choice_temperature is not None
                        else {}
                    ),
                }
                if args.tools
                else {
                    "options": options,
                    "expected_field": args.field,
                    **(
                        {"choice_temperature": args.choice_temperature}
                        if args.choice_temperature is not None
                        else {}
                    ),
                }
            ),
            generation=GenerationParams(max_tokens=1, temperature=0.0),
        ),
    }
    if args.hybrid:
        tools_stage = (
            {
                "id": "candidate_tools",
                "kind": "choice_multi",
                "prompt_template_id": "choice_tools_v1",
                "questions": _tool_registry(dataset.cases),
                "options": ["no", "yes"],
                "question_variable": "candidate",
                "positive_label": "yes",
                "primary_by_argmax": True,
                "positive_threshold": args.tool_threshold,
                "choice_temperature": args.tool_temperature,
            }
            if args.tools_stage == "binary"
            else {
                "id": "candidate_tools",
                "kind": "choice",
                "prompt_template_id": "choice_tools8_v1",
                "options": _tool_registry(dataset.cases),
                "wrap_as_list": True,
            }
        )
        arms["hybrid"] = ExperimentConfig(
            model_ids=list(args.models),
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
                        "options": options,
                        "choice_temperature": args.intent_temperature,
                    },
                    {
                        "id": "domain",
                        "kind": "choice",
                        "prompt_template_id": "choice_domain_v1",
                        "options": _intent_options(dataset.cases, "domain"),
                        "choice_temperature": args.domain_temperature,
                    },
                    {
                        "id": "stage",
                        "kind": "choice",
                        "prompt_template_id": "choice_stage_v1",
                        "options": _intent_options(dataset.cases, "stage"),
                        "choice_temperature": args.stage_temperature,
                    },
                    tools_stage,
                    {
                        "id": "entities",
                        "kind": "generation",
                        "prompt_template_id": args.entities_prompt,
                    },
                ]
            },
            generation=GenerationParams(max_tokens=128, temperature=0.0),
        )
    if args.skip_generative:
        del arms["generative"]

    stats: dict[tuple[str, str], dict] = {}
    for arm_name, arm_config in arms.items():
        experiment = Experiment(
            name=f"AB[{tag}] {args.dataset}@{args.version} {arm_name} ({args.field})",
            description=f"A/B arm created by run_choice_ab.py (tag {tag})",
            config=arm_config,
        )
        experiment_repo.create(experiment)
        # run_experiment releases loaded models in its own finally block.
        runs = await runner.run_experiment(experiment.id)
        for run in runs:
            traces = trace_repo.list_for_run(run.id)
            stats[(run.model_id, arm_name)] = _arm_stats(traces)
    db.close()

    for model_id in args.models:
        gen = stats.get((model_id, "generative"), {})
        direct = stats.get((model_id, "direct-choice"), {})
        cases = gen.get("cases", "?")
        gen_acc = gen.get("intent_accuracy") if args.field == "intent" else None

        def row(
            label: str,
            gen_value: float | None,
            direct_value: float | None,
            digits: str = "3",
        ) -> str:
            return f"{label:22}{_fmt(gen_value, digits):>14}{_fmt(direct_value, digits):>16}"

        print()
        print(
            f"== {model_id} — {args.dataset}@{args.version}, "
            f"field '{args.field}', {cases} cases =="
        )
        print(f"{'':22}{'generative':>14}{'direct-choice':>16}")
        if args.hybrid:
            print(row("intent acc", gen.get("intent_accuracy"), direct.get("intent_accuracy")))
            print(row("domain acc", gen.get("domain_accuracy"), direct.get("domain_accuracy")))
            print(row("stage acc", gen.get("stage_accuracy"), direct.get("stage_accuracy")))
            print(row("entity EM", gen.get("entity_exact_match"), direct.get("entity_exact_match")))
            print(
                row(
                    "tool EM",
                    gen.get("tool_set_exact_match"),
                    direct.get("tool_set_exact_match"),
                )
            )
            print(row("tool F1", gen.get("tool_f1"), direct.get("tool_f1")))
        if args.tools:
            print(
                row(
                    "tool EM",
                    gen.get("tool_set_exact_match"),
                    direct.get("tool_set_exact_match"),
                )
            )
            print(row("tool F1", gen.get("tool_f1"), direct.get("tool_f1")))
            print(row("tool precision", gen.get("tool_precision"), direct.get("tool_precision")))
            print(row("tool recall", gen.get("tool_recall"), direct.get("tool_recall")))
        print(row("accuracy", gen_acc, direct.get("accuracy")))
        print(row("p50 latency (ms)", gen.get("p50_ms"), direct.get("p50_ms"), "0"))
        print(row("p95 latency (ms)", gen.get("p95_ms"), direct.get("p95_ms"), "0"))
        print(row("avg latency (ms)", gen.get("avg_ms"), direct.get("avg_ms"), "0"))
        print(
            row(
                "avg output tokens",
                gen.get("avg_output_tokens"),
                direct.get("avg_output_tokens"),
                "1",
            )
        )
        print(
            row(
                "errored cases",
                float(gen.get("invalid_json", 0)),
                float(direct.get("invalid_json", 0)),
                "0",
            )
        )
        if gen.get("avg_ms") and direct.get("avg_ms"):
            speedup = gen["avg_ms"] / direct["avg_ms"]
            print(f"{'speedup (avg)':22}{speedup:>13.2f}x")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--models",
        nargs="+",
        default=["qwen3-4b-4bit"],
        help="model ids (default: qwen3-4b-4bit)",
    )
    parser.add_argument(
        "--dataset", default="enterprise-navigator-semantic-router-v1"
    )
    parser.add_argument("--version", default="v2")
    parser.add_argument(
        "--field",
        default="intent",
        choices=["intent", "domain", "stage"],
        help="which closed-set field to evaluate (default: intent)",
    )
    parser.add_argument(
        "--direct-prompt",
        dest="direct_prompt",
        default="choice_v1",
        help="prompt template for the direct-choice arm (default: choice_v1)",
    )
    parser.add_argument(
        "--tools",
        action="store_true",
        help="evaluate candidate_tools via per-tool yes/no readout "
        "(direct_multi_choice) instead of a single-choice field",
    )
    parser.add_argument(
        "--tools-prompt",
        dest="tools_prompt",
        default="choice_tools_v1",
        help="prompt template for the tools arm (default: choice_tools_v1)",
    )
    parser.add_argument(
        "--hybrid",
        action="store_true",
        help="run the hybrid_semantic_router arm (direct enums+tools, "
        "generative entities) instead of the single-choice arm",
    )
    parser.add_argument("--intent-temperature", type=float, default=5.5367)
    parser.add_argument("--domain-temperature", type=float, default=8.9303)
    parser.add_argument("--stage-temperature", type=float, default=1.0)
    parser.add_argument("--tool-temperature", type=float, default=8.1951)
    parser.add_argument("--tool-threshold", type=float, default=0.95)
    parser.add_argument(
        "--tools-stage",
        dest="tools_stage",
        choices=["primary", "binary"],
        default="primary",
        help="hybrid tools stage: single primary-tool readout (default, "
        "1 call) or per-candidate yes/no readouts (8 calls)",
    )
    parser.add_argument(
        "--entities-prompt",
        dest="entities_prompt",
        default="entities_v2",
        help="entities stage template for the hybrid arm (default: entities_v2)",
    )
    parser.add_argument(
        "--choice-temperature",
        dest="choice_temperature",
        type=float,
        default=None,
        help="softmax temperature for the option distribution (from "
        "fit_choice_temperature.py); default: raw softmax",
    )
    parser.add_argument(
        "--skip-generative",
        dest="skip_generative",
        action="store_true",
        help="run the direct-choice arm only (generative baseline shown as N/A)",
    )
    parser.add_argument("--max-tokens", dest="max_tokens", type=int, default=256)
    parser.add_argument("--tag", help="experiment name tag (default: timestamp)")
    args = parser.parse_args()
    return asyncio.run(run_ab(args))


if __name__ == "__main__":
    raise SystemExit(main())
