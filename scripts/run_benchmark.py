"""Create and/or run an experiment end-to-end, then export a benchmark report.

Examples:
    # create (if missing) and run the first formal benchmark
    uv run python scripts/run_benchmark.py --create \
        --name "EN Semantic Router v1 x Qwen3" \
        --models qwen3-1.7b-4bit,qwen3-4b-4bit,qwen3-8b-4bit \
        --dataset enterprise-navigator-semantic-router-v1 \
        --prompt semantic_router_v1 \
        --evaluator structured_output \
        --evaluator-config '{"required_fields": ["intent", "domain", "stage"]}'

    # re-run an existing experiment
    uv run python scripts/run_benchmark.py --experiment-id <id>

The script is synchronous: it runs 1 dataset x N models, aggregates the
benchmark, exports JSON + Markdown to data/reports/, and prints the
comparison table. Nothing is fabricated: missing metrics print as N/A.
"""

import argparse
import asyncio
import json
import sys

from slm_lab.adapters.storage.dataset_file.repo import DatasetFileRepository
from slm_lab.adapters.storage.export.report_export import ReportExporter
from slm_lab.adapters.storage.prompt_file.prompt import YamlPromptRenderer
from slm_lab.adapters.storage.registry_file.registry import YamlModelRegistry
from slm_lab.adapters.storage.sqlite.db import Database
from slm_lab.adapters.storage.sqlite.repos import (
    SqliteExperimentRepository,
    SqliteRunRepository,
    SqliteTraceRepository,
)
from slm_lab.config import Settings, load_settings
from slm_lab.core.domain import Experiment, ExperimentConfig, GenerationParams
from slm_lab.core.experiments.report import build_model_benchmark
from slm_lab.core.experiments.runner import ExperimentRunner
from slm_lab.evaluators import build_default_registry
from slm_lab.factory import ProviderManager


def get_or_create_experiment(args: argparse.Namespace, settings: Settings) -> Experiment:
    db = Database(settings.db_path)
    experiment_repo = SqliteExperimentRepository(db)
    try:
        if args.experiment_id:
            return experiment_repo.get(args.experiment_id)
        if not (args.name and args.models and args.dataset):
            print(
                "--name, --models and --dataset are required when creating",
                file=sys.stderr,
            )
            raise SystemExit(2)

        evaluator_config: dict = (
            json.loads(args.evaluator_config) if args.evaluator_config else {}
        )
        experiment = Experiment(
            name=args.name,
            description=args.description or "",
            config=ExperimentConfig(
                model_ids=[m.strip() for m in args.models.split(",") if m.strip()],
                dataset_id=args.dataset,
                dataset_version=args.dataset_version,
                prompt_template_id=args.prompt,
                evaluator_id=args.evaluator,
                evaluator_config=evaluator_config,
                generation=GenerationParams(
                    max_tokens=args.max_tokens,
                    temperature=args.temperature,
                    seed=args.seed,
                    timeout_seconds=args.timeout,
                ),
            ),
        )
        experiment_repo.create(experiment)
        return experiment
    finally:
        db.close()


async def run_and_report(experiment_id: str) -> int:
    settings = load_settings()
    registry = YamlModelRegistry(settings.models_config_path)
    db = Database(settings.db_path)
    runner = ExperimentRunner(
        registry=registry,
        dataset_repo=DatasetFileRepository(settings.datasets_dir),
        experiment_repo=SqliteExperimentRepository(db),
        run_repo=SqliteRunRepository(db),
        trace_repo=SqliteTraceRepository(db),
        evaluator_registry=build_default_registry(),
        providers=ProviderManager(registry, models_dir=settings.data_dir / "models"),
        prompt_renderer=YamlPromptRenderer(settings.prompts_dir_resolved),
    )

    runs = await runner.run_experiment(experiment_id)
    experiment = SqliteExperimentRepository(db).get(experiment_id)
    benchmarks = [
        build_model_benchmark(run, SqliteTraceRepository(db).list_for_run(run.id))
        for run in runs
    ]
    json_path, md_path = ReportExporter(settings.reports_dir).export(
        experiment, runs, benchmarks
    )
    db.close()

    print()
    print(f"experiment: {experiment.name} ({experiment.id})")
    print(f"report: {md_path}")
    print(f"        {json_path}")
    print()
    header = (
        f"{'model':<18}{'cases':>6}{'pass':>6}{'fail':>6}"
        f"{'json%':>8}{'schm%':>8}{'acc%':>8}{'p50ms':>9}{'p95ms':>9}{'avgms':>9}{'tok/s':>9}"
    )
    print(header)
    print("-" * len(header))

    def fmt(value: float | None, digits: int = 1, scale: float = 1.0, width: int = 8) -> str:
        return "N/A".rjust(width) if value is None else f"{value * scale:.{digits}f}".rjust(width)

    for benchmark in benchmarks:
        print(
            f"{benchmark.model_id:<18}{benchmark.case_count:>6}"
            f"{benchmark.success_count:>6}{benchmark.failure_count:>6}"
            f"{fmt(benchmark.json_valid_rate, scale=100):>8}"
            f"{fmt(benchmark.schema_compliance_rate, scale=100):>8}"
            f"{fmt(benchmark.accuracy, scale=100):>8}"
            f"{fmt(benchmark.p50_latency_ms, 0, width=9):>9}"
            f"{fmt(benchmark.p95_latency_ms, 0, width=9):>9}"
            f"{fmt(benchmark.avg_latency_ms, 0, width=9):>9}"
            f"{fmt(benchmark.avg_tokens_per_second, 1, width=9):>9}"
        )
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--experiment-id", help="run an existing experiment")
    parser.add_argument("--create", action="store_true", help="create a new experiment")
    parser.add_argument("--name")
    parser.add_argument("--description")
    parser.add_argument("--models", help="comma-separated model ids")
    parser.add_argument("--dataset", help="dataset id")
    parser.add_argument("--dataset-version")
    parser.add_argument("--prompt", default="semantic_router_v1")
    parser.add_argument("--evaluator", default="structured_output")
    parser.add_argument(
        "--evaluator-config",
        dest="evaluator_config",
        help="JSON object passed to the evaluator constructor",
    )
    parser.add_argument("--max-tokens", dest="max_tokens", type=int, default=512)
    parser.add_argument("--temperature", type=float, default=0.0)
    parser.add_argument("--seed", type=int, default=None)
    parser.add_argument("--timeout", type=float, default=None)
    args = parser.parse_args()

    experiment = get_or_create_experiment(args, load_settings())
    return asyncio.run(run_and_report(experiment.id))


if __name__ == "__main__":
    raise SystemExit(main())
