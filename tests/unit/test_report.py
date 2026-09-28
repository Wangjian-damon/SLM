import pytest
from slm_lab.core.domain import (
    ExperimentConfig,
    PerformanceMetrics,
    Run,
    Trace,
)
from slm_lab.core.domain.evaluation import EvaluationResult
from slm_lab.core.experiments.report import _percentile, build_model_benchmark


def _config() -> ExperimentConfig:
    return ExperimentConfig(
        model_ids=["m1"],
        dataset_id="ds",
        prompt_template_id="tpl",
        evaluator_id="structured_output",
    )


def _trace(
    case_id: str,
    *,
    passed: bool | None = True,
    metrics: dict | None = None,
    score: float | None = 1.0,
    latency_ms: float | None = 100.0,
    tps: float | None = 50.0,
) -> Trace:
    evaluation = None
    if passed is not None:
        evaluation = EvaluationResult(
            score=score, passed=passed, metrics=metrics or {}
        )
    return Trace(
        experiment_id="exp",
        run_id="run1",
        model_id="m1",
        case_id=case_id,
        request={},
        performance=PerformanceMetrics(
            total_latency_ms=latency_ms, tokens_per_second=tps
        ),
        evaluation=evaluation,
    )


class TestBuildModelBenchmark:
    def test_counts_and_rates(self) -> None:
        run = Run(experiment_id="exp", model_id="m1", config_snapshot=_config())
        traces = [
            _trace("c1", passed=True, metrics={"json_valid": 1.0, "schema_compliance": 1.0}),
            _trace("c2", passed=True, metrics={"json_valid": 1.0, "schema_compliance": 0.0}),
            _trace(
                "c3",
                passed=False,
                metrics={"json_valid": 0.0, "schema_compliance": 0.0},
                score=0.0,
            ),
        ]
        benchmark = build_model_benchmark(run, traces)
        assert benchmark.case_count == 3
        assert benchmark.success_count == 2
        assert benchmark.failure_count == 1
        assert benchmark.json_valid_rate == 2 / 3
        assert benchmark.schema_compliance_rate == 1 / 3
        assert benchmark.accuracy == 2 / 3

    def test_execution_errors_count_as_failures(self) -> None:
        run = Run(experiment_id="exp", model_id="m1", config_snapshot=_config())
        traces = [_trace("c1", passed=None)]  # no evaluation -> execution error
        benchmark = build_model_benchmark(run, traces)
        assert benchmark.success_count == 0
        assert benchmark.failure_count == 1
        assert benchmark.json_valid_rate is None
        assert benchmark.schema_compliance_rate is None
        assert benchmark.accuracy == 0.0

    def test_latency_percentiles(self) -> None:
        run = Run(experiment_id="exp", model_id="m1", config_snapshot=_config())
        latencies = [10.0, 20.0, 30.0, 40.0, 100.0]
        traces = [
            _trace(f"c{i}", latency_ms=latency) for i, latency in enumerate(latencies)
        ]
        benchmark = build_model_benchmark(run, traces)
        assert benchmark.avg_latency_ms == 40.0
        assert benchmark.p50_latency_ms == 30.0
        assert benchmark.p95_latency_ms == 100.0
        assert benchmark.avg_tokens_per_second == 50.0

    def test_missing_timing_is_na(self) -> None:
        run = Run(experiment_id="exp", model_id="m1", config_snapshot=_config())
        benchmark = build_model_benchmark(run, [_trace("c1", latency_ms=None, tps=None)])
        assert benchmark.p50_latency_ms is None
        assert benchmark.avg_latency_ms is None
        assert benchmark.avg_tokens_per_second is None

    def test_empty_traces(self) -> None:
        run = Run(experiment_id="exp", model_id="m1", config_snapshot=_config())
        benchmark = build_model_benchmark(run, [])
        assert benchmark.case_count == 0
        assert benchmark.accuracy is None


class TestPercentile:
    def test_nearest_rank(self) -> None:
        values = [1.0, 2.0, 3.0, 4.0]
        assert _percentile(values, 0.5) == 2.0
        assert _percentile(values, 0.95) == 4.0
        assert _percentile(values, 0.0) == 1.0

    def test_empty(self) -> None:
        assert _percentile([], 0.5) is None


class TestCalibrationMetrics:
    def test_perfectly_confident_and_correct(self) -> None:
        run = Run(experiment_id="exp", model_id="m1", config_snapshot=_config())
        traces = [
            _trace("c1", passed=True, metrics={"top1_probability": 0.99, "accuracy": 1.0}),
            _trace("c2", passed=True, metrics={"top1_probability": 0.95, "accuracy": 1.0}),
        ]
        benchmark = build_model_benchmark(run, traces)
        assert benchmark.avg_top1_probability == pytest.approx(0.97)
        # Bin 9: mean confidence 0.97 vs 100% accuracy -> ECE 0.03.
        assert benchmark.ece_10 == pytest.approx(0.03)

    def test_overconfident_errors_raise_ece(self) -> None:
        run = Run(experiment_id="exp", model_id="m1", config_snapshot=_config())
        traces = [
            # All wrong while ~0.95 confident: ECE ≈ 0.95.
            _trace("c1", passed=False, metrics={"top1_probability": 0.95, "accuracy": 0.0}),
            _trace("c2", passed=False, metrics={"top1_probability": 0.95, "accuracy": 0.0}),
        ]
        benchmark = build_model_benchmark(run, traces)
        assert benchmark.ece_10 == 0.95
        assert benchmark.avg_top1_probability == 0.95

    def test_unjudgeable_cases_excluded(self) -> None:
        run = Run(experiment_id="exp", model_id="m1", config_snapshot=_config())
        traces = [
            _trace("c1", passed=True, metrics={"top1_probability": 0.9, "accuracy": 1.0}),
            # N/A golden answer: accuracy None → excluded from calibration.
            _trace("c2", passed=False, metrics={"top1_probability": 0.4, "accuracy": None}),
            # Non-choice evaluator trace: no probabilities at all.
            _trace("c3", passed=True, metrics={}),
        ]
        benchmark = build_model_benchmark(run, traces)
        assert benchmark.avg_top1_probability == pytest.approx(0.9)
        # Confident (0.9) and correct: the bin is 100% accurate -> ECE 0.1.
        assert benchmark.ece_10 == pytest.approx(0.1)

    def test_na_without_choice_data(self) -> None:
        run = Run(experiment_id="exp", model_id="m1", config_snapshot=_config())
        benchmark = build_model_benchmark(run, [_trace("c1", metrics={})])
        assert benchmark.avg_top1_probability is None
        assert benchmark.ece_10 is None
