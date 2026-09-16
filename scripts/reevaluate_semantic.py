"""Offline semantic re-evaluation of existing experiment traces.

Re-scores stored traces against the golden answers (case_expected snapshots)
using SemanticRouterEvaluator, WITHOUT calling any model and WITHOUT modifying
the original traces. Produces an independent report artifact under
data/reports/ and prints a comparison of the old structural pass rate vs the
new Strict Semantic Accuracy.

Usage:
    uv run python scripts/reevaluate_semantic.py <experiment_id> [more_ids...]
"""

import argparse
import asyncio
import json

from slm_lab.adapters.storage.export.report_export import ReportExporter
from slm_lab.adapters.storage.sqlite.db import Database
from slm_lab.adapters.storage.sqlite.repos import (
    SqliteExperimentRepository,
    SqliteRunRepository,
)
from slm_lab.config import load_settings
from slm_lab.core.domain import DatasetCase, Trace
from slm_lab.core.domain.metrics import PerformanceMetrics
from slm_lab.core.experiments.report import build_model_benchmark
from slm_lab.core.ports.provider import StructuredOutputResult
from slm_lab.evaluators.semantic_router.evaluator import SemanticRouterEvaluator

SEMANTIC_CONFIG = {
    "required_fields": ["intent", "domain", "stage", "entities", "candidate_tools"],
    "field_types": {"entities": "object", "candidate_tools": "array"},
    "enums": {
        "intent": [
            "data_query",
            "document_generation",
            "process_guidance",
            "compliance_check",
            "calculation",
            "account_management",
            "risk_assessment",
            "appointment_scheduling",
        ],
        "domain": ["finance", "credit", "sales", "operations", "legal", "hr", "customer_service"],
        "stage": ["lead", "onboarding", "active", "renewal", "offboarding"],
    },
    "entity_normalizers": ["unicode", "whitespace"],
}


def load_traces(db: Database, experiment_id: str) -> list[dict]:
    rows = db.query_all(
        "SELECT * FROM traces WHERE experiment_id = ? ORDER BY model_id, case_id",
        (experiment_id,),
    )
    return [dict(row) for row in rows]


def old_pass_rate(traces: list[dict]) -> float | None:
    passed = 0
    judged = 0
    for trace in traces:
        if trace["evaluation_json"]:
            evaluation = json.loads(trace["evaluation_json"])
            judged += 1
            passed += 1 if evaluation.get("passed") else 0
    return passed / judged if judged else None


async def reevaluate(experiment_id: str, evaluator: SemanticRouterEvaluator) -> None:
    settings = load_settings()
    db = Database(settings.db_path)
    try:
        experiment = SqliteExperimentRepository(db).get(experiment_id)
        runs = SqliteRunRepository(db).list_for_experiment(experiment_id)
        raw_traces = load_traces(db, experiment_id)
    finally:
        db.close()

    if not runs:
        print(f"[{experiment_id}] no runs found, skipped")
        return

    # Re-evaluate in memory; original traces stay untouched.
    traces_by_run: dict[str, list[Trace]] = {run.id: [] for run in runs}
    raw_by_run: dict[str, list[dict]] = {run.id: [] for run in runs}
    for row in raw_traces:
        raw_by_run[row["run_id"]].append(row)
        parsed = json.loads(row["parsed_output_json"]) if row["parsed_output_json"] else None
        expected = json.loads(row["case_expected_json"]) if row["case_expected_json"] else {}
        case = DatasetCase(
            id=row["case_id"], input=row["case_input"] or "", expected=expected
        )
        output = StructuredOutputResult(
            raw_text=row["response_text"] or "", parsed=parsed
        )
        evaluation = evaluator.evaluate(case, output)
        traces_by_run[row["run_id"]].append(
            Trace(
                id=row["id"],
                experiment_id=experiment_id,
                run_id=row["run_id"],
                model_id=row["model_id"],
                case_id=row["case_id"],
                case_input=row["case_input"] or "",
                case_expected=expected,
                request={},
                performance=PerformanceMetrics.model_validate_json(row["performance_json"]),
                evaluation=evaluation,
            )
        )

    benchmarks = [
        build_model_benchmark(run, traces_by_run.get(run.id, [])) for run in runs
    ]
    json_path, md_path = ReportExporter(settings.reports_dir).export(
        experiment, runs, benchmarks
    )

    non_reproducible = any(run.config_snapshot.dataset_version is None for run in runs)
    print(f"\n=== {experiment.name} ({experiment.id}) ===")
    if non_reproducible:
        print(
            "NOTE: experiment pinned no dataset_version (resolved 'latest' at the "
            "time) -> marked NON_REPRODUCIBLE; semantic scores still valid because "
            "traces carry case_expected snapshots."
        )
    header = (
        f"{'model':<18}{'cases':>6}{'struct%':>9}{'strict%':>9}"
        f"{'intent':>9}{'domain':>9}{'stage':>9}{'coreEM':>9}{'entF1':>9}{'toolF1':>9}"
    )
    print(header)
    print("-" * len(header))

    def pct(value: float | None) -> str:
        return "N/A".rjust(9) if value is None else f"{value * 100:.1f}".rjust(9)

    for run in runs:
        benchmark = next(b for b in benchmarks if b.model_id == run.model_id)
        model_traces = traces_by_run.get(run.id, [])
        structural = old_pass_rate(raw_by_run.get(run.id, []))
        print(
            f"{run.model_id:<18}{len(model_traces):>6}"
            f"{pct(structural)}{pct(benchmark.strict_semantic_accuracy)}"
            f"{pct(benchmark.intent_accuracy)}{pct(benchmark.domain_accuracy)}"
            f"{pct(benchmark.stage_accuracy)}{pct(benchmark.core_exact_match)}"
            f"{pct(benchmark.entity_f1)}{pct(benchmark.tool_f1)}"
        )
    print(f"report: {md_path}")
    print(f"        {json_path}")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("experiment_ids", nargs="+")
    parser.add_argument("--config", help="override the frozen evaluator config (JSON)")
    args = parser.parse_args()

    config = json.loads(args.config) if args.config else SEMANTIC_CONFIG
    evaluator = SemanticRouterEvaluator(**config)
    for experiment_id in args.experiment_ids:
        asyncio.run(reevaluate(experiment_id, evaluator))
    print("\nevaluator config frozen per docs/semantic-router-metric-contract.md v1.0")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
