"""Export benchmark reports to data/reports/ as JSON + Markdown."""

from datetime import UTC, datetime
from pathlib import Path

from slm_lab.core.domain import Experiment, Run
from slm_lab.core.domain.report import ExperimentBenchmarkReport, ModelBenchmark
from slm_lab.core.errors import ErrorCategory


def fmt(value: float | None, digits: int = 3, percent: bool = False) -> str:
    if value is None:
        return "N/A"
    if percent:
        return f"{value * 100:.1f}%"
    return f"{value:.{digits}f}"


class ReportExporter:
    def __init__(self, reports_dir: Path) -> None:
        self._dir = reports_dir

    def export(
        self,
        experiment: Experiment,
        runs: list[Run],
        benchmarks: list[ModelBenchmark],
    ) -> tuple[Path, Path]:
        self._dir.mkdir(parents=True, exist_ok=True)
        report = ExperimentBenchmarkReport(
            experiment_id=experiment.id,
            experiment_name=experiment.name,
            dataset_id=experiment.config.dataset_id,
            dataset_version=experiment.config.dataset_version or "latest (NON_REPRODUCIBLE)",
            prompt_template_id=experiment.config.prompt_template_id,
            evaluator_id=experiment.config.evaluator_id,
            generated_at=datetime.now(UTC).isoformat(),
            models=benchmarks,
        )
        stem = f"{experiment.id}-{datetime.now(UTC).strftime('%Y%m%dT%H%M%S')}"
        json_path = self._dir / f"{stem}.json"
        md_path = self._dir / f"{stem}.md"
        json_path.write_text(report.model_dump_json(indent=2), encoding="utf-8")
        md_path.write_text(self._to_markdown(report, runs), encoding="utf-8")
        return json_path, md_path

    def _to_markdown(self, report: ExperimentBenchmarkReport, runs: list[Run]) -> str:
        lines = [
            f"# Benchmark Report — {report.experiment_name}",
            "",
            f"- experiment: `{report.experiment_id}`",
            f"- dataset: `{report.dataset_id}` @ {report.dataset_version}"
            " (synthetic unless stated otherwise in the dataset asset)",
            f"- prompt template: `{report.prompt_template_id}`",
            f"- evaluator: `{report.evaluator_id}`",
            f"- generated_at: {report.generated_at}",
            "",
            "## Model comparison (structural + runtime)",
            "",
            "| Model | Cases | Pass | Fail | JSON Valid | Schema Compliance | Pass Rate "
            "| P50 | P95 | Avg | Tok/s |",
            "|---|---|---|---|---|---|---|---|---|---|---|",
        ]
        for benchmark in report.models:
            lines.append(
                f"| {benchmark.model_id} | {benchmark.case_count} "
                f"| {benchmark.success_count} | {benchmark.failure_count} "
                f"| {fmt(benchmark.json_valid_rate, percent=True)} "
                f"| {fmt(benchmark.schema_compliance_rate, percent=True)} "
                f"| {fmt(benchmark.accuracy, percent=True)} "
                f"| {fmt(benchmark.p50_latency_ms, 0)} "
                f"| {fmt(benchmark.p95_latency_ms, 0)} "
                f"| {fmt(benchmark.avg_latency_ms, 0)} "
                f"| {fmt(benchmark.avg_tokens_per_second, 1)} |"
            )

        lines += self._semantic_table(report)
        lines += self._calibration_table(report)
        lines += ["", "## Run records", ""]
        for run in runs:
            status_note = ""
            if run.error_message:
                status_note = f" — {run.error_category}: {run.error_message}"
            lines.append(
                f"- `{run.model_id}` → {run.status.value}{status_note}"
            )

        lines += [
            "",
            "## Notes",
            "",
            "- Pass Rate = evaluator strict pass rate. Under evaluator "
            "`semantic_router` this equals Strict Semantic Accuracy "
            "(golden-answer comparison, see docs/semantic-router-metric-contract.md); "
            "under structural evaluators it is NOT a semantic accuracy.",
            "- Metrics marked N/A were not computable from collected traces; "
            "no values are estimated.",
            "- Latency percentiles use per-case total latency; cases without timing "
            "data are excluded from statistics but still counted in pass/fail.",
            "- Error categories follow the platform taxonomy: "
            + ", ".join(category.value for category in ErrorCategory)
            + ".",
        ]
        return "\n".join(lines) + "\n"

    def _calibration_table(self, report: ExperimentBenchmarkReport) -> list[str]:
        """Confidence calibration (direct-choice runs only; N/A otherwise)."""
        lines = [
            "",
            "## Confidence calibration (direct choice)",
            "",
            "| Model | Avg Top-1 Confidence | ECE (10 bins) |",
            "|---|---:|---:|",
        ]
        if not any(b.ece_10 is not None for b in report.models):
            lines += [
                "| N/A — no direct-choice probability data in this experiment |",
            ]
            return lines
        for benchmark in report.models:
            lines.append(
                f"| {benchmark.model_id} "
                f"| {fmt(benchmark.avg_top1_probability, percent=True)} "
                f"| {fmt(benchmark.ece_10, percent=True)} |"
            )
        return lines

    def _semantic_table(self, report: ExperimentBenchmarkReport) -> list[str]:
        lines = [
            "",
            "## Semantic quality (vs golden answer)",
            "",
            "| Model | Intent Acc | Domain Acc | Stage Acc | Core EM | Entity F1 "
            "| Tool F1 | Strict | Strict Core | Strict Tolerant |",
            "|---|---|---|---|---|---|---|---|---|---|",
        ]
        if not any(b.strict_semantic_accuracy is not None for b in report.models):
            lines += [
                "| N/A — evaluator does not compare outputs against golden answers |",
            ]
            return lines
        for benchmark in report.models:
            lines.append(
                f"| {benchmark.model_id} "
                f"| {fmt(benchmark.intent_accuracy, percent=True)} "
                f"| {fmt(benchmark.domain_accuracy, percent=True)} "
                f"| {fmt(benchmark.stage_accuracy, percent=True)} "
                f"| {fmt(benchmark.core_exact_match, percent=True)} "
                f"| {fmt(benchmark.entity_f1, percent=True)} "
                f"| {fmt(benchmark.tool_f1, percent=True)} "
                f"| {fmt(benchmark.strict_semantic_accuracy, percent=True)} "
                f"| {fmt(benchmark.strict_semantic_core, percent=True)} "
                f"| {fmt(benchmark.strict_semantic_tolerant, percent=True)} |"
            )
        return lines
