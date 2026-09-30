"""Tests for the serving-side HybridRouter (core/routing)."""

import pathlib

import pytest
from slm_lab.core.routing.hybrid import HybridRouter, validate_stages

from tests.fakes import FakeProvider, fake_model_def

_STAGES = [
    {
        "id": "intent",
        "kind": "choice",
        "prompt_template_id": "choice_intent_v1",
        "options": ["a", "b"],
        "choice_temperature": 5.0,
    },
    {
        "id": "candidate_tools",
        "kind": "choice",
        "prompt_template_id": "choice_tools8_v1",
        "options": ["tool_a", "tool_b"],
        "wrap_as_list": True,
    },
    {
        "id": "entities",
        "kind": "generation",
        "prompt_template_id": "entities_v2",
    },
]


class MultiTemplateRenderer:
    def render(self, template_id: str, variables: dict[str, object]) -> list:
        from slm_lab.core.ports.provider import ChatMessage

        return [ChatMessage(role="user", content=str(variables.get("input", "")))]


def _provider() -> FakeProvider:
    # Call order: intent, candidate_tools, then entities generation.
    return FakeProvider(
        fake_model_def("m1"),
        choice_outputs=["a", "tool_a"],
        text='{"company": "Acme"}',
    )


class TestHybridRouter:
    async def test_route_returns_decision_confidence_and_latency(self) -> None:
        router = HybridRouter(
            stages=_STAGES,
            prompt_renderer=MultiTemplateRenderer(),
            provider=_provider(),
            model_id="m1",
        )
        result = await router.route("some question")
        assert result["decision"] == {
            "intent": "a",
            "candidate_tools": ["tool_a"],
            "entities": {"company": "Acme"},
        }
        assert result["confidence"]["intent"]["a"] == pytest.approx(0.8)
        assert result["confidence"]["candidate_tools"]["tool_a"] == pytest.approx(0.8)
        assert result["stage_errors"] == []
        assert result["latency_ms"] >= 0
        assert result["model_id"] == "m1"

    async def test_stage_failure_degrades_decision(self) -> None:
        provider = _provider()
        provider.fail_with = RuntimeError("db exploded")
        router = HybridRouter(
            stages=_STAGES,
            prompt_renderer=MultiTemplateRenderer(),
            provider=provider,
            model_id="m1",
        )
        result = await router.route("q")
        # every stage failed: entities degrade to {}, choice stages report
        # merge errors and contribute nothing.
        assert result["decision"] == {"entities": {}}
        # 3 stage failures + 2 merge errors (missing predicted labels)
        assert len(result["stage_errors"]) == 5

    async def test_invalid_stages_rejected(self) -> None:
        with pytest.raises(ValueError, match="at least one stage"):
            HybridRouter(
                stages=[],
                prompt_renderer=MultiTemplateRenderer(),
                provider=_provider(),
                model_id="m1",
            )
        with pytest.raises(ValueError, match="unique"):
            HybridRouter(
                stages=[dict(_STAGES[0]), dict(_STAGES[0])],
                prompt_renderer=MultiTemplateRenderer(),
                provider=_provider(),
                model_id="m1",
            )

    def test_validate_stages_rejects_unknown_kind(self) -> None:
        with pytest.raises(ValueError, match="kind must be one of"):
            validate_stages([{"id": "x", "kind": "magic"}])


class TestNoAdapterImports:
    def test_core_routing_does_not_import_adapters_or_evaluators(self) -> None:
        import slm_lab.core.routing.hybrid as hybrid_module

        source = pathlib.Path(hybrid_module.__file__).read_text(encoding="utf-8")
        assert "from slm_lab.evaluators" not in source
        assert "from slm_lab.adapters" not in source


class TestRouteBatch:
    async def test_batch_is_stage_major_and_results_keep_order(self) -> None:
        # Call order under stage-major: intent x3, then tools x3.
        provider = FakeProvider(
            fake_model_def("m1"),
            choice_outputs=["a", "a", "a", "tool_a", "tool_a", "tool_a"],
            text='{"company": "Acme"}',
        )
        router = HybridRouter(
            stages=_STAGES,
            prompt_renderer=MultiTemplateRenderer(),
            provider=provider,
            model_id="m1",
        )
        results = await router.route_batch(["q1", "q2", "q3"])
        assert [r["input"] for r in results] == ["q1", "q2", "q3"]
        for result in results:
            assert result["decision"]["intent"] == "a"
            assert result["decision"]["candidate_tools"] == ["tool_a"]
            assert result["decision"]["entities"] == {"company": "Acme"}
        # Stage-major: all intent calls before the first tools/entities call.
        # choice_calls = 3 x intent followed by 3 x candidate_tools.
        options_sequence = [call[1] for call in provider.choice_calls]
        assert options_sequence == [["a", "b"]] * 3 + [["tool_a", "tool_b"]] * 3

    async def test_batch_partial_failure_keeps_other_questions(self) -> None:
        provider = _provider()
        router = HybridRouter(
            stages=_STAGES,
            prompt_renderer=MultiTemplateRenderer(),
            provider=provider,
            model_id="m1",
        )
        results = await router.route_batch(["q1", "q2"])
        assert len(results) == 2  # per-question isolation, batch never aborts
