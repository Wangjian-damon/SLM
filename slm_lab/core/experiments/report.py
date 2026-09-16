"""Benchmark aggregation across the runs of an experiment.

accuracy is defined as the strict pass rate (all evaluator checks passed) —
for classification this equals accuracy; for structured output it means every
configured check held. Partial credit stays visible on the case level.
"""

from statistics import mean

from slm_lab.core.domain import Run, Trace
from slm_lab.core.domain.report import ModelBenchmark


def _mean(values: list[float]) -> float | None:
    return mean(values) if values else None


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

    json_valid_values = [
        evaluation.metrics[key]
        for evaluation in evaluations
        for key in ("json_valid",)
        if evaluation.metrics.get(key) is not None
    ]
    schema_values = [
        evaluation.metrics[key]
        for evaluation in evaluations
        for key in ("schema_compliance",)
        if evaluation.metrics.get(key) is not None
    ]
    json_valid_floats: list[float] = [value for value in json_valid_values if value is not None]
    schema_floats: list[float] = [value for value in schema_values if value is not None]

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

    return ModelBenchmark(
        model_id=run.model_id,
        case_count=len(traces),
        success_count=success_count,
        failure_count=len(traces) - success_count,
        json_valid_rate=_mean(json_valid_floats),
        schema_compliance_rate=_mean(schema_floats),
        accuracy=(success_count / len(traces)) if traces else None,
        p50_latency_ms=_percentile(latencies, 0.50),
        p95_latency_ms=_percentile(latencies, 0.95),
        avg_latency_ms=_mean(latencies),
        avg_tokens_per_second=_mean(tps_values),
    )
