"""Tests for the hybrid semantic router (staged composition + contract eval)."""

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
from slm_lab.core.ports.provider import (
    ChatMessage,
    PerformanceMetrics,
    StructuredOutputResult,
)
from slm_lab.evaluators import build_default_registry
from slm_lab.evaluators.hybrid_semantic_router.evaluator import (
    HybridSemanticRouterEvaluator,
)

from tests.fakes import FakePool, FakePromptRenderer, FakeProvider, fake_model_def

_STAGES = [
    {
        "id": "intent",
        "kind": "choice",
        "prompt_template_id": "choice_intent_v1",
        "options": ["a", "b"],
    },
    {
        "id": "domain",
        "kind": "choice",
        "prompt_template_id": "choice_domain_v1",
        "options": ["d1", "d2"],
    },
    {
        "id": "stage",
        "kind": "choice",
        "prompt_template_id": "choice_stage_v1",
        "options": ["s1", "s2"],
    },
    {
        "id": "candidate_tools",
        "kind": "choice_multi",
        "prompt_template_id": "choice_tools_v1",
        "questions": ["tool_a", "tool_b"],
        "options": ["no", "yes"],
        "positive_label": "yes",
        "primary_by_argmax": True,
        "positive_threshold": 0.9,
        "question_variable": "candidate",
    },
    {
        "id": "entities",
        "kind": "generation",
        "prompt_template_id": "entities_v1",
    },
]

_GOLDEN = {
    "intent": "a",
    "domain": "d1",
    "stage": "s1",
    "candidate_tools": ["tool_a"],
    "entities": {"company": "Acme"},
}


def _case(expected: dict, case_id: str = "c1") -> DatasetCase:
    return DatasetCase(id=case_id, input="some input", expected=expected)


def _stage_output(
    intent: str = "a",
    domain: str = "d1",
    stage: str = "s1",
    tool_yes: list[str] | None = None,
    entities: dict | None = None,
) -> StructuredOutputResult:
    tool_yes = tool_yes or []
    decisions = []
    for candidate in ["tool_a", "tool_b"]:
        is_yes = candidate in tool_yes
        decisions.append(
            {
                "candidate": candidate,
                "predicted": "yes" if is_yes else "no",
                "probabilities": {"no": 0.1, "yes": 0.9}
                if is_yes
                else {"no": 0.95, "yes": 0.05},
                "option_logprobs": {},
            }
        )
    parsed = {
        "stages": {
            "intent": {"kind": "choice", "parsed": {"predicted": intent}, "parse_error": None},
            "domain": {"kind": "choice", "parsed": {"predicted": domain}, "parse_error": None},
            "stage": {"kind": "choice", "parsed": {"predicted": stage}, "parse_error": None},
            "candidate_tools": {
                "kind": "choice_multi",
                "parsed": {"decisions": decisions},
                "parse_error": None,
            },
            "entities": {
                "kind": "generation",
                "parsed": entities if entities is not None else {},
                "parse_error": None,
            },
        }
    }
    return StructuredOutputResult(
        raw_text=json.dumps(parsed, ensure_ascii=False),
        parsed=parsed,
        performance=PerformanceMetrics(
            total_latency_ms=100.0, ttft_ms=10.0, input_tokens=900, output_tokens=20
        ),
    )


class MultiTemplateRenderer(FakePromptRenderer):
    """The hybrid renders several stage templates; accept any id."""

    def render(self, template_id: str, variables: dict[str, object]) -> list[ChatMessage]:
        return [ChatMessage(role="user", content=str(variables.get("input", "")))]


class TestHybridSemanticRouterEvaluator:
    def test_merge_and_contract_delegation(self) -> None:
        evaluator = HybridSemanticRouterEvaluator(stages=_STAGES)
        result = evaluator.evaluate(
            _case(dict(_GOLDEN)),
            _stage_output(tool_yes=["tool_a"], entities={"company": "Acme"}),
        )
        assert result.passed
        assert result.score == 1.0
        assert result.metrics["strict_semantic_accuracy"] == 1.0
        assert result.extra["merged_output"] == dict(_GOLDEN)

    def test_argmax_primary_plus_threshold_rule(self) -> None:
        evaluator = HybridSemanticRouterEvaluator(stages=_STAGES)
        # tool_b answered no but carries P(yes)=0.95 >= 0.9 -> joins via rule.
        output = _stage_output(tool_yes=["tool_a"])
        for decision in output.parsed["stages"]["candidate_tools"]["parsed"]["decisions"]:
            if decision["candidate"] == "tool_b":
                decision["probabilities"] = {"no": 0.05, "yes": 0.95}
        expected = dict(_GOLDEN, candidate_tools=["tool_a", "tool_b"], entities={})
        result = evaluator.evaluate(_case(expected), output)
        assert result.passed
        assert result.extra["merged_output"]["candidate_tools"] == ["tool_a", "tool_b"]

    def test_entity_failure_degrades_not_fails(self) -> None:
        evaluator = HybridSemanticRouterEvaluator(stages=_STAGES)
        output = _stage_output(intent="b", tool_yes=["tool_a"], entities=None)
        output.parsed["stages"]["entities"]["parsed"] = None
        output.parsed["stages"]["entities"]["parse_error"] = "bad json"
        result = evaluator.evaluate(_case(dict(_GOLDEN)), output)
        # Intent mismatch is the real failure; entity parse error degrades to {}.
        assert not result.passed
        assert result.error_category is ErrorCategory.CLASSIFICATION_ERROR
        assert result.extra["merged_output"]["entities"] == {}

    def test_malformed_stage_payload_is_model_error(self) -> None:
        evaluator = HybridSemanticRouterEvaluator(stages=_STAGES)
        output = _stage_output()
        output.parsed["stages"].pop("intent")
        result = evaluator.evaluate(_case(dict(_GOLDEN)), output)
        assert not result.passed
        assert result.score is None
        assert result.error_category is ErrorCategory.MODEL_ERROR

    def test_config_validation(self) -> None:
        with pytest.raises(ValueError, match="at least one stage"):
            HybridSemanticRouterEvaluator(stages=[])
        with pytest.raises(ValueError, match="unique"):
            HybridSemanticRouterEvaluator(stages=[dict(_STAGES[0]), dict(_STAGES[0])])

    def test_registered_in_default_registry(self) -> None:
        evaluator = build_default_registry().create(
            "hybrid_semantic_router", {"stages": _STAGES}
        )
        assert isinstance(evaluator, HybridSemanticRouterEvaluator)
        assert evaluator.output_kind == "hybrid"


def _dataset() -> Dataset:
    return Dataset(
        id="ds-hybrid",
        name="Hybrid DS",
        version="v1",
        task_type="semantic_routing",
        cases=[
            DatasetCase(id="c1", input="q1", expected=dict(_GOLDEN)),
        ],
    )


class TestHybridRunner:
    async def test_hybrid_runs_all_stage_kinds(self, tmp_path: Path) -> None:
        db = Database(tmp_path / "test.db")
        try:
            dataset_repo = DatasetFileRepository(tmp_path / "datasets")
            dataset_repo.save(_dataset())
            experiment_repo = SqliteExperimentRepository(db)
            experiment = Experiment(
                name="hybrid-exp",
                config=ExperimentConfig(
                    model_ids=["m1"],
                    dataset_id="ds-hybrid",
                    dataset_version="v1",
                    prompt_template_id="choice_intent_v1",
                    evaluator_id="hybrid_semantic_router",
                    evaluator_config={"stages": list(_STAGES)},
                    generation=GenerationParams(),
                ),
            )
            experiment_repo.create(experiment)
            # Stage order: intent, domain, stage, tool_a, tool_b, then generation.
            provider = FakeProvider(
                fake_model_def("m1"),
                choice_outputs=["a", "d1", "s1", "no", "no"],
                text='{"company": "Acme"}',
            )
            runner = ExperimentRunner(
                registry=FakeRegistry(),
                dataset_repo=dataset_repo,
                experiment_repo=experiment_repo,
                run_repo=SqliteRunRepository(db),
                trace_repo=SqliteTraceRepository(db),
                evaluator_registry=build_default_registry(),
                providers=FakePool([provider]),
                prompt_renderer=MultiTemplateRenderer(),
            )
            runs = await runner.run_experiment(experiment.id)
            assert runs[0].status == RunStatus.COMPLETED
            traces = SqliteTraceRepository(db).list_for_run(runs[0].id)
            assert len(traces) == 1
            trace = traces[0]
            assert trace.evaluation is not None and trace.evaluation.passed
            assert trace.evaluation.extra["merged_output"] == dict(_GOLDEN)
            # 3 single-choice calls + 2 multi calls + 1 generation call.
            assert len(provider.choice_calls) == 5
            assert len(provider.calls) == 1
            # Aggregated performance: only the generation stage emits tokens.
            assert trace.performance.output_tokens == 3
        finally:
            db.close()


class FakeRegistry:
    def get_model(self, model_id: str) -> object:
        return fake_model_def(model_id)
