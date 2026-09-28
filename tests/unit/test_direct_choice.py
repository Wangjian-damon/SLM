"""Tests for the direct-choice path: evaluator, registry, runner wiring.

The direct path reads the option distribution from logits via
provider.score_choices — no generated answer, no JSON parsing.
"""

import json
from pathlib import Path

import pytest
from slm_lab.adapters.storage.dataset_file.repo import DatasetFileRepository
from slm_lab.adapters.storage.sqlite.db import Database
from slm_lab.adapters.storage.sqlite.repos import (
    SqliteExperimentRepository,
    SqliteRunRepository,
    SqliteTraceRepository,
)
from slm_lab.core.domain import (
    Dataset,
    DatasetCase,
    Experiment,
    ExperimentConfig,
    GenerationParams,
    RunStatus,
)
from slm_lab.core.errors import ErrorCategory
from slm_lab.core.experiments.runner import ExperimentRunner
from slm_lab.core.ports.provider import PerformanceMetrics, StructuredOutputResult
from slm_lab.evaluators import build_default_registry
from slm_lab.evaluators.direct_choice.evaluator import DirectChoiceEvaluator

from tests.fakes import (
    FakePool,
    FakePromptRenderer,
    FakeProvider,
    fake_model_def,
)


def _case(expected: dict, case_id: str = "c1") -> DatasetCase:
    return DatasetCase(id=case_id, input="some input", expected=expected)


def _choice_output(
    predicted: str, probabilities: dict[str, float]
) -> StructuredOutputResult:
    parsed = {"predicted": predicted, "probabilities": probabilities}
    return StructuredOutputResult(
        raw_text=json.dumps(parsed, ensure_ascii=False),
        parsed=parsed,
        performance=PerformanceMetrics(
            total_latency_ms=12.0, ttft_ms=12.0, input_tokens=100, output_tokens=0
        ),
    )


class TestDirectChoiceEvaluator:
    def test_correct_prediction(self) -> None:
        evaluator = DirectChoiceEvaluator(
            options=["a", "b", "c"], expected_field="intent"
        )
        result = evaluator.evaluate(
            _case({"intent": "b"}),
            _choice_output("b", {"a": 0.1, "b": 0.7, "c": 0.2}),
        )
        assert result.passed
        assert result.score == 1.0
        assert result.metrics["accuracy"] == 1.0
        assert result.metrics["top1_probability"] == 0.7
        assert result.metrics["top2_margin"] == pytest.approx(0.5)
        assert result.error_category is None
        assert result.extra["probabilities"]["b"] == 0.7

    def test_wrong_prediction_classified_error(self) -> None:
        evaluator = DirectChoiceEvaluator(
            options=["a", "b", "c"], expected_field="intent"
        )
        result = evaluator.evaluate(
            _case({"intent": "a"}),
            _choice_output("b", {"a": 0.2, "b": 0.7, "c": 0.1}),
        )
        assert not result.passed
        assert result.score == 0.0
        assert result.error_category is ErrorCategory.CLASSIFICATION_ERROR
        assert "expected 'a'" in result.detail

    def test_missing_golden_answer_is_na_not_failure(self) -> None:
        evaluator = DirectChoiceEvaluator(
            options=["a", "b"], expected_field="intent"
        )
        result = evaluator.evaluate(
            _case({}), _choice_output("a", {"a": 0.9, "b": 0.1})
        )
        assert not result.passed
        assert result.score is None
        assert result.metrics["accuracy"] is None
        # Not a model failure: no error category.
        assert result.error_category is None

    def test_golden_outside_option_set_is_config_defect(self) -> None:
        evaluator = DirectChoiceEvaluator(
            options=["a", "b"], expected_field="intent"
        )
        result = evaluator.evaluate(
            _case({"intent": "zzz"}), _choice_output("a", {"a": 0.9, "b": 0.1})
        )
        assert not result.passed
        assert result.score is None
        assert result.metrics["accuracy"] is None
        assert result.error_category is None
        assert "not among the declared options" in result.detail

    def test_malformed_output_is_model_error(self) -> None:
        evaluator = DirectChoiceEvaluator(
            options=["a", "b"], expected_field="intent"
        )
        result = evaluator.evaluate(
            _case({"intent": "a"}),
            StructuredOutputResult(raw_text="garbage", parsed=None),
        )
        assert not result.passed
        assert result.score is None
        assert result.error_category is ErrorCategory.MODEL_ERROR

    def test_config_validation(self) -> None:
        with pytest.raises(ValueError, match="at least 2"):
            DirectChoiceEvaluator(options=["only-one"])
        with pytest.raises(ValueError, match="unique"):
            DirectChoiceEvaluator(options=["a", "a"])

    def test_registered_in_default_registry(self) -> None:
        evaluator = build_default_registry().create(
            "direct_choice", {"options": ["a", "b"], "expected_field": "intent"}
        )
        assert isinstance(evaluator, DirectChoiceEvaluator)
        assert evaluator.options == ["a", "b"]
        assert evaluator.output_kind == "choice"


def _dataset() -> Dataset:
    return Dataset(
        id="ds-choice",
        name="Choice DS",
        version="v1",
        task_type="semantic_routing",
        cases=[
            DatasetCase(id="c1", input="q1", expected={"intent": "a"}),
            DatasetCase(id="c2", input="q2", expected={"intent": "b"}),
            DatasetCase(id="c3", input="q3", expected={"intent": "a"}),
        ],
    )


class TestDirectChoiceRunner:
    async def test_choice_output_kind_routes_to_score_choices(
        self, tmp_path: Path
    ) -> None:
        db = Database(tmp_path / "test.db")
        try:
            dataset_repo = DatasetFileRepository(tmp_path / "datasets")
            dataset_repo.save(_dataset())
            experiment_repo = SqliteExperimentRepository(db)
            run_repo = SqliteRunRepository(db)
            trace_repo = SqliteTraceRepository(db)
            experiment = Experiment(
                name="choice-exp",
                config=ExperimentConfig(
                    model_ids=["m1"],
                    dataset_id="ds-choice",
                    dataset_version="v1",
                    prompt_template_id="tpl_test",
                    evaluator_id="direct_choice",
                    evaluator_config={"options": ["a", "b"], "expected_field": "intent"},
                    generation=GenerationParams(),
                ),
            )
            experiment_repo.create(experiment)
            provider = FakeProvider(
                fake_model_def("m1"), choice_outputs=["b", "b", "a"]
            )
            runner = ExperimentRunner(
                registry=FakeRegistry(),
                dataset_repo=dataset_repo,
                experiment_repo=experiment_repo,
                run_repo=run_repo,
                trace_repo=trace_repo,
                evaluator_registry=build_default_registry(),
                providers=FakePool([provider]),
                prompt_renderer=FakePromptRenderer(),
            )
            runs = await runner.run_experiment(experiment.id)
            assert len(runs) == 1
            assert runs[0].status == RunStatus.COMPLETED

            traces = trace_repo.list_for_run(runs[0].id)
            assert len(traces) == 3
            # The provider was called through score_choices, not chat.
            assert len(provider.choice_calls) == 3
            assert provider.calls == []
            assert all(call[1] == ["a", "b"] for call in provider.choice_calls)
            # Options are recorded in the request for auditability.
            assert all(t.request["choice_options"] == ["a", "b"] for t in traces)
            # Zero generated tokens on the direct path.
            assert all(t.performance.output_tokens == 0 for t in traces)

            outcomes = {t.case_id: t.evaluation for t in traces}
            assert outcomes["c1"].passed is False  # expected a, predicted b
            assert outcomes["c1"].error_category is ErrorCategory.CLASSIFICATION_ERROR
            assert outcomes["c2"].passed is True
            assert outcomes["c3"].passed is True
            assert outcomes["c3"].extra["probabilities"]["a"] == pytest.approx(0.8)
        finally:
            db.close()

    async def test_unsupported_provider_fails_cases_with_model_error(
        self, tmp_path: Path
    ) -> None:
        db = Database(tmp_path / "test.db")
        try:
            dataset_repo = DatasetFileRepository(tmp_path / "datasets")
            dataset_repo.save(_dataset())
            experiment_repo = SqliteExperimentRepository(db)
            run_repo = SqliteRunRepository(db)
            trace_repo = SqliteTraceRepository(db)
            experiment = Experiment(
                name="choice-exp-unsupported",
                config=ExperimentConfig(
                    model_ids=["m1"],
                    dataset_id="ds-choice",
                    dataset_version="v1",
                    prompt_template_id="tpl_test",
                    evaluator_id="direct_choice",
                    evaluator_config={"options": ["a", "b"], "expected_field": "intent"},
                    generation=GenerationParams(),
                ),
            )
            experiment_repo.create(experiment)
            # No choice_outputs: falls through to the port default (NotImplementedError).
            provider = FakeProvider(fake_model_def("m1"))
            runner = ExperimentRunner(
                registry=FakeRegistry(),
                dataset_repo=dataset_repo,
                experiment_repo=experiment_repo,
                run_repo=run_repo,
                trace_repo=trace_repo,
                evaluator_registry=build_default_registry(),
                providers=FakePool([provider]),
                prompt_renderer=FakePromptRenderer(),
            )
            runs = await runner.run_experiment(experiment.id)
            assert runs[0].status == RunStatus.COMPLETED
            traces = trace_repo.list_for_run(runs[0].id)
            assert len(traces) == 3
            assert all(t.evaluation is None for t in traces)
            assert all(t.error_category is ErrorCategory.MODEL_ERROR for t in traces)
        finally:
            db.close()


class FakeRegistry:
    def get_model(self, model_id: str) -> object:
        return fake_model_def(model_id)


class TestChoiceTemperaturePlumbing:
    async def test_evaluator_config_temperature_reaches_provider(
        self, tmp_path: Path
    ) -> None:
        db = Database(tmp_path / "test.db")
        try:
            dataset_repo = DatasetFileRepository(tmp_path / "datasets")
            dataset_repo.save(_dataset())
            experiment_repo = SqliteExperimentRepository(db)
            experiment = Experiment(
                name="choice-temp-exp",
                config=ExperimentConfig(
                    model_ids=["m1"],
                    dataset_id="ds-choice",
                    dataset_version="v1",
                    prompt_template_id="tpl_test",
                    evaluator_id="direct_choice",
                    evaluator_config={
                        "options": ["a", "b"],
                        "expected_field": "intent",
                        "choice_temperature": 2.5,
                    },
                    generation=GenerationParams(),
                ),
            )
            experiment_repo.create(experiment)
            provider = FakeProvider(fake_model_def("m1"), choice_outputs=["a"] * 3)
            runner = ExperimentRunner(
                registry=FakeRegistry(),
                dataset_repo=dataset_repo,
                experiment_repo=experiment_repo,
                run_repo=SqliteRunRepository(db),
                trace_repo=SqliteTraceRepository(db),
                evaluator_registry=build_default_registry(),
                providers=FakePool([provider]),
                prompt_renderer=FakePromptRenderer(),
            )
            runs = await runner.run_experiment(experiment.id)
            assert runs[0].status == RunStatus.COMPLETED
            # The fitted temperature flows from evaluator_config to the provider.
            assert all(call[3] == 2.5 for call in provider.choice_calls)
        finally:
            db.close()
