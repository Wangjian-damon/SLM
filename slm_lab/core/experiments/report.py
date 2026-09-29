"""Benchmark aggregation across the runs of an experiment.

accuracy is the strict pass rate of the evaluator used. Under evaluator
"semantic_router" that equals Strict Semantic Accuracy (golden-answer
comparison); under structural evaluators it is a structural pass rate. The
semantic sub-metrics are averaged from per-case evaluation.metrics when the
evaluator reports them, else N/A.

See docs/semantic-router-metric-contract.md for metric definitions.
"""

from statistics import mean

from slm_lab.core.domain import Run, Trace
from slm_lab.core.domain.report import ModelBenchmark

_SEMANTIC_KEYS = (
    "intent_accuracy",
    "domain_accuracy",
    "stage_accuracy",
    "core_exact_match",
    "entity_precision",
    "entity_recall",
    "entity_f1",
    "entity_exact_match",
    "tool_precision",
    "tool_recall",
    "tool_f1",
    "tool_set_exact_match",
    "strict_semantic_accuracy",
    "strict_semantic_core",
    "strict_semantic_tolerant",
)


def _mean(values: list[float]) -> float | None:
    return mean(values) if values else None


def _mean_metric(evaluations: list, key: str) -> float | None:
    values = [
        value
        for evaluation in evaluations
        if (value := evaluation.metrics.get(key)) is not None
    ]
    return _mean(values)


def _percentile(values: list[float], fraction: float) -> float | None:
    if not values:
        return None
    ordered = sorted(values)
    # Nearest-rank percentile.
    rank = max(1, min(len(ordered), round(fraction * len(ordered) + 0.5)))
    return ordered[rank - 1]


def build_model_benchmark(run: Run, traces: list[Trace]) -> ModelBenchmark:
    evaluations = [trace.evaluation for trace in traces if trace.evaluation is not None]
    success_count = sum(1 for evaluation in evaluations if evaluation.passed)

    latencies = [
        trace.performance.total_latency_ms
        for trace in traces
        if trace.performance.total_latency_ms is not None
    ]
    tps_values = [
        trace.performance.tokens_per_second
        for trace in traces
        if trace.performance.tokens_per_second is not None
    ]

    semantic: dict[str, float | None] = {
        key: _mean_metric(evaluations, key) for key in _SEMANTIC_KEYS
    }

    return ModelBenchmark(
        model_id=run.model_id,
        case_count=len(traces),
        success_count=success_count,
        failure_count=len(traces) - success_count,
        json_valid_rate=_mean_metric(evaluations, "json_valid"),
        schema_compliance_rate=_mean_metric(evaluations, "schema_compliance"),
        accuracy=(success_count / len(traces)) if traces else None,
        **semantic,
        **_calibration_metrics(evaluations),
        p50_latency_ms=_percentile(latencies, 0.50),
        p95_latency_ms=_percentile(latencies, 0.95),
        avg_latency_ms=_mean(latencies),
        avg_tokens_per_second=_mean(tps_values),
    )


def _calibration_metrics(evaluations: list) -> dict[str, float | None]:
    """Top-1 confidence and 10-bin ECE from direct-choice evaluations.

    Pairs (top1_probability, accuracy) per judgeable case; cases without both
    values (e.g. N/A golden answers, or non-choice evaluators) are excluded.
    """
    pairs = [
        (confidence, correctness)
        for evaluation in evaluations
        if (confidence := evaluation.metrics.get("top1_probability")) is not None
        and (correctness := evaluation.metrics.get("accuracy")) is not None
    ]
    if not pairs:
        return {"avg_top1_probability": None, "ece_10": None}
    bins: dict[int, list[tuple[float, float]]] = {}
    for confidence, correctness in pairs:
        bins.setdefault(min(int(confidence * 10), 9), []).append((confidence, correctness))
    ece = sum(
        len(bucket) / len(pairs)
        * abs(mean(c for c, _ in bucket) - mean(ok for _, ok in bucket))
        for bucket in bins.values()
    )
    return {
        "avg_top1_probability": mean(confidence for confidence, _ in pairs),
        "ece_10": ece,
    }
