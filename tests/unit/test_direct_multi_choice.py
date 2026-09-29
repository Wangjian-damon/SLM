"""Tests for the direct multi-choice path (per-candidate set membership)."""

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
from slm_lab.evaluators.direct_multi_choice.evaluator import DirectMultiChoiceEvaluator

from tests.fakes import FakePool, FakePromptRenderer, FakeProvider, fake_model_def


def _case(expected: dict, case_id: str = "c1") -> DatasetCase:
    return DatasetCase(id=case_id, input="some input", expected=expected)


def _evaluator() -> DirectMultiChoiceEvaluator:
    return DirectMultiChoiceEvaluator(
        questions=["tool_a", "tool_b"],
        options=["no", "yes"],
        expected_field="candidate_tools",
    )


def _output(decisions: list[dict]) -> StructuredOutputResult:
    parsed = {"decisions": decisions}
    return StructuredOutputResult(
        raw_text=json.dumps(parsed, ensure_ascii=False),
        parsed=parsed,
        performance=PerformanceMetrics(
            total_latency_ms=30.0, ttft_ms=5.0, input_tokens=800, output_tokens=0
        ),
    )


def _decision(candidate: str, predicted: str) -> dict:
    return {
        "candidate": candidate,
        "predicted": predicted,
        "probabilities": {"no": 0.2, "yes": 0.8} if predicted == "yes" else {"no": 0.8, "yes": 0.2},
    }


class TestDirectMultiChoiceEvaluator:
    def test_exact_set_match(self) -> None:
        result = _evaluator().evaluate(
            _case({"candidate_tools": ["tool_a"]}),
            _output([_decision("tool_a", "yes"), _decision("tool_b", "no")]),
        )
        assert result.passed
        assert result.score == 1.0
        assert result.metrics["tool_precision"] == 1.0
        assert result.metrics["tool_recall"] == 1.0
        assert result.metrics["tool_set_exact_match"] == 1.0
        assert result.extra["predicted_set"] == ["tool_a"]
        assert result.error_category is None

    def test_missing_and_extra_tools(self) -> None:
        result = _evaluator().evaluate(
            _case({"candidate_tools": ["tool_a", "tool_b"]}),
            _output([_decision("tool_a", "yes"), _decision("tool_b", "no")]),
        )
        assert not result.passed
        assert result.metrics["tool_precision"] == 1.0
        assert result.metrics["tool_recall"] == pytest.approx(0.5)
        assert result.metrics["tool_f1"] == pytest.approx(2 / 3)
        assert result.error_category is ErrorCategory.TOOL_SELECTION_ERROR
        assert result.extra["missing_tools"] == ["tool_b"]

    def test_missing_golden_is_na(self) -> None:
        result = _evaluator().evaluate(
            _case({}),
            _output([_decision("tool_a", "yes"), _decision("tool_b", "no")]),
        )
        assert not result.passed
        assert result.score is None
        assert result.error_category is None

    def test_malformed_outputs_are_model_errors(self) -> None:
        evaluator = _evaluator()
        for bad in [
            StructuredOutputResult(raw_text="garbage", parsed=None),
            _output([{"candidate": "tool_a", "predicted": "maybe", "probabilities": {}}]),
            _output([_decision("tool_a", "yes")]),  # missing tool_b
            _output([_decision("tool_a", "yes"), _decision("tool_a", "no")]),
        ]:
            result = evaluator.evaluate(_case({"candidate_tools": ["tool_a"]}), bad)
            assert not result.passed
            assert result.error_category is ErrorCategory.MODEL_ERROR

    def test_config_validation(self) -> None:
        with pytest.raises(ValueError, match="unique"):
            DirectMultiChoiceEvaluator(
                questions=["a", "a"], options=["no", "yes"], expected_field="f"
            )
        with pytest.raises(ValueError, match="positive_label"):
            DirectMultiChoiceEvaluator(
                questions=["a"], options=["no", "yes"], expected_field="f",
                positive_label="true",
            )

    def test_registered_in_default_registry(self) -> None:
        evaluator = build_default_registry().create(
            "direct_multi_choice",
            {
                "questions": ["a", "b"],
                "options": ["no", "yes"],
                "expected_field": "tools",
            },
        )
        assert isinstance(evaluator, DirectMultiChoiceEvaluator)
        assert evaluator.output_kind == "choice_multi"
        assert evaluator.questions == ["a", "b"]


def _dataset() -> Dataset:
    return Dataset(
        id="ds-multi",
        name="Multi DS",
        version="v1",
        task_type="semantic_routing",
        cases=[
            DatasetCase(id="c1", input="q1", expected={"candidate_tools": ["tool_a"]}),
            DatasetCase(id="c2", input="q2", expected={"candidate_tools": ["tool_b"]}),
            DatasetCase(id="c3", input="q3", expected={"candidate_tools": []}),
        ],
    )


class TestDirectMultiChoiceRunner:
    async def test_multi_output_kind_ask_one_question_per_candidate(
        self, tmp_path: Path
    ) -> None:
        db = Database(tmp_path / "test.db")
        try:
            dataset_repo = DatasetFileRepository(tmp_path / "datasets")
            dataset_repo.save(_dataset())
            experiment_repo = SqliteExperimentRepository(db)
            experiment = Experiment(
                name="multi-exp",
                config=ExperimentConfig(
                    model_ids=["m1"],
                    dataset_id="ds-multi",
                    dataset_version="v1",
                    prompt_template_id="tpl_test",
                    evaluator_id="direct_multi_choice",
                    evaluator_config={
                        "questions": ["tool_a", "tool_b"],
                        "options": ["no", "yes"],
                        "expected_field": "candidate_tools",
                        "choice_temperature": 3.0,
                    },
                    generation=GenerationParams(),
                ),
            )
            experiment_repo.create(experiment)
            # 2 questions x 3 cases = 6 score_choices calls, in order.
            provider = FakeProvider(
                fake_model_def("m1"),
                choice_outputs=["yes", "no", "no", "yes", "no", "no"],
            )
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
            assert len(provider.choice_calls) == 6
            assert all(call[1] == ["no", "yes"] for call in provider.choice_calls)
            assert all(call[3] == 3.0 for call in provider.choice_calls)

            traces = SqliteTraceRepository(db).list_for_run(runs[0].id)
            assert len(traces) == 3
            # Aggregated performance: summed latency, zero generated tokens.
            assert all(t.performance.output_tokens == 0 for t in traces)
            assert all(
                t.performance.total_latency_ms == pytest.approx(1.6) for t in traces
            )
            # Questions recorded in the request for auditability.
            assert all(
                t.request["choice_multi_questions"] == ["tool_a", "tool_b"]
                for t in traces
            )
            outcomes = {t.case_id: t.evaluation for t in traces}
            assert outcomes["c1"].passed is True  # tool_a yes, tool_b no
            assert outcomes["c2"].passed is True  # tool_a no, tool_b yes
            assert outcomes["c3"].passed is True  # both no, expected empty set
            assert outcomes["c3"].metrics["tool_precision"] == 1.0
        finally:
            db.close()


class FakeRegistry:
    def get_model(self, model_id: str) -> object:
        return fake_model_def(model_id)
