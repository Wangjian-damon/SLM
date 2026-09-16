import pytest
from pydantic import ValidationError
from slm_lab.core.domain import (
    Dataset,
    DatasetCase,
    EvaluationResult,
    ExperimentConfig,
    ModelDefinition,
    ModelRuntime,
    PerformanceMetrics,
    Run,
    RunStatus,
    Trace,
)
from slm_lab.core.errors import ErrorCategory


def _model(**overrides: object) -> ModelDefinition:
    base = {
        "id": "test-model",
        "name": "Test Model",
        "runtime": ModelRuntime.MLX,
        "context_length": 4096,
        "model_path": "test-org/test-model",
    }
    base.update(overrides)  # type: ignore[arg-type]
    return ModelDefinition.model_validate(base)


class TestModelDefinition:
    def test_valid(self) -> None:
        model = _model()
        assert model.enabled is True
        assert model.capabilities == []

    def test_rejects_unknown_fields(self) -> None:
        with pytest.raises(ValidationError):
            _model(unknown_field=1)

    def test_rejects_non_positive_context_length(self) -> None:
        with pytest.raises(ValidationError):
            _model(context_length=0)


class TestDataset:
    def test_valid_dataset(self) -> None:
        dataset = Dataset(
            id="my-dataset",
            name="My Dataset",
            version="v1",
            task_type="classification",
            synthetic=True,
            cases=[
                DatasetCase(id="c1", input="hello", expected={"label": "x"}),
                DatasetCase(id="c2", input="world", expected={"label": "y"}, tags=["smoke"]),
            ],
        )
        assert dataset.synthetic is True
        assert len(dataset.cases) == 2

    def test_duplicate_case_ids_rejected(self) -> None:
        with pytest.raises(ValidationError, match="duplicate case id"):
            Dataset(
                id="my-dataset",
                name="My Dataset",
                version="v1",
                task_type="classification",
                cases=[
                    DatasetCase(id="c1", input="a", expected={}),
                    DatasetCase(id="c1", input="b", expected={}),
                ],
            )

    def test_empty_cases_rejected(self) -> None:
        with pytest.raises(ValidationError):
            Dataset(
                id="my-dataset",
                name="My Dataset",
                version="v1",
                task_type="classification",
                cases=[],
            )

    def test_id_pattern_enforced(self) -> None:
        with pytest.raises(ValidationError):
            Dataset(
                id="Bad Id!",
                name="My Dataset",
                version="v1",
                task_type="classification",
                cases=[DatasetCase(id="c1", input="a", expected={})],
            )


class TestEvaluationResult:
    def test_failure_with_category(self) -> None:
        result = EvaluationResult(
            score=0.0,
            passed=False,
            metrics={"json_valid": 0.0},
            error_category=ErrorCategory.INVALID_JSON,
            detail="output was not JSON",
        )
        assert result.passed is False
        assert result.error_category == ErrorCategory.INVALID_JSON

    def test_score_bounds(self) -> None:
        with pytest.raises(ValidationError):
            EvaluationResult(score=1.5, passed=True)


class TestExperimentConfig:
    def test_valid(self) -> None:
        config = ExperimentConfig(
            model_ids=["a", "b"],
            dataset_id="ds",
            prompt_template_id="tpl_v1",
            evaluator_id="structured_output",
        )
        assert config.generation.temperature == 0.0

    def test_duplicate_model_ids_rejected(self) -> None:
        with pytest.raises(ValidationError):
            ExperimentConfig(
                model_ids=["a", "a"],
                dataset_id="ds",
                prompt_template_id="tpl_v1",
                evaluator_id="structured_output",
            )


class TestRun:
    def test_lifecycle(self) -> None:
        run = Run(
            experiment_id="exp1",
            model_id="m1",
            config_snapshot=ExperimentConfig(
                model_ids=["m1"],
                dataset_id="ds",
                prompt_template_id="tpl_v1",
                evaluator_id="structured_output",
            ),
        )
        assert run.status == RunStatus.PENDING
        run.mark_running()
        assert run.started_at is not None
        run.mark_completed()
        assert run.status == RunStatus.COMPLETED
        assert run.finished_at is not None

    def test_mark_failed(self) -> None:
        run = Run(
            experiment_id="exp1",
            model_id="m1",
            config_snapshot=ExperimentConfig(
                model_ids=["m1"],
                dataset_id="ds",
                prompt_template_id="tpl_v1",
                evaluator_id="structured_output",
            ),
        )
        run.mark_failed("MODEL_ERROR", "boom")
        assert run.status == RunStatus.FAILED
        assert run.error_category == "MODEL_ERROR"


class TestPerformanceMetrics:
    def test_all_optional(self) -> None:
        metrics = PerformanceMetrics()
        assert metrics.total_latency_ms is None
        assert metrics.ttft_ms is None


class TestTrace:
    def test_defaults(self) -> None:
        trace = Trace(
            experiment_id="exp1",
            run_id="run1",
            model_id="m1",
            case_id="c1",
            request={"messages": []},
        )
        assert trace.error_category is None
        assert trace.evaluation is None
        assert trace.performance.total_latency_ms is None
