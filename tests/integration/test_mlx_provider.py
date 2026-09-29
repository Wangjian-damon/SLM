"""Integration tests against the real MLX runtime.

Gated: run with `SLM_LAB_INTEGRATION=1 uv run pytest tests/integration`.
Requires the models to be present in the local HF cache or model path.
"""

import os

import pytest
from slm_lab.adapters.mlx.provider import MLXModelProvider
from slm_lab.adapters.storage.registry_file.registry import YamlModelRegistry
from slm_lab.config import load_settings
from slm_lab.core.domain import GenerationParams
from slm_lab.core.ports.provider import ChatMessage

pytestmark = [
    pytest.mark.skipif(
        os.environ.get("SLM_LAB_INTEGRATION") != "1",
        reason="integration tests require SLM_LAB_INTEGRATION=1",
    ),
]


def _provider(model_id: str) -> MLXModelProvider:
    settings = load_settings()
    registry = YamlModelRegistry(settings.models_config_path)
    return MLXModelProvider(
        registry.get_model(model_id), local_models_dir=settings.data_dir / "models"
    )


async def test_mlx_real_chat_and_metrics() -> None:
    provider = _provider("qwen3-1.7b-4bit")
    await provider.load()
    try:
        response = await provider.chat(
            [ChatMessage(role="user", content="Reply with exactly: pong")],
            GenerationParams(max_tokens=8, temperature=0.0),
        )
        assert response.text.strip(), "model returned empty text"
        perf = response.performance
        assert perf.total_latency_ms is not None and perf.total_latency_ms > 0
        assert perf.output_tokens is not None and perf.output_tokens > 0
        assert perf.tokens_per_second is not None and perf.tokens_per_second > 0
    finally:
        await provider.unload()
    assert provider.is_loaded() is False


async def test_mlx_structured_output_parses_json() -> None:
    provider = _provider("qwen3-1.7b-4bit")
    await provider.load()
    try:
        result = await provider.structured_output(
            [ChatMessage(role="user", content='Return exactly this JSON: {"intent": "ping"}')],
            GenerationParams(max_tokens=64, temperature=0.0),
        )
        assert result.parsed is not None
        assert isinstance(result.parsed, dict)
    finally:
        await provider.unload()


async def test_mlx_health_reports_availability() -> None:
    provider = _provider("qwen3-1.7b-4bit")
    health = await provider.health()
    detail = health.detail
    # Healthy when cached/downloaded; the message tells us which state we are in.
    assert "loads on first call" in detail or "model loaded" in detail or not health.healthy


async def test_mlx_score_choices_reads_option_distribution() -> None:
    provider = _provider("qwen3-1.7b-4bit")
    await provider.load()
    try:
        messages = [
            ChatMessage(
                role="system",
                content=(
                    "Choose the ONE option from the provided list that best matches "
                    "the question. Respond with ONLY the option label, copied "
                    "verbatim. No explanations, no JSON, no markdown."
                ),
            ),
            ChatMessage(
                role="user",
                content=(
                    "Question: 帮我看一下 Acme 公司本季度的回款金额是多少。\n\n"
                    "Options:\n- finance\n- hr\n\n"
                    "Respond with only the label of the correct option."
                ),
            ),
        ]
        result = await provider.score_choices(messages, ["finance", "hr"])
        parsed = result.parsed
        assert isinstance(parsed, dict) and "predicted" in parsed
        assert parsed["predicted"] in ("finance", "hr")
        probs = parsed["probabilities"]
        assert set(probs) == {"finance", "hr"}
        assert abs(sum(probs.values()) - 1.0) < 1e-6
        assert all(0.0 <= p <= 1.0 for p in probs.values())
        perf = result.performance
        assert perf.total_latency_ms is not None and perf.total_latency_ms > 0
        # The whole point of the direct path: nothing is generated.
        assert perf.output_tokens == 0
        assert perf.input_tokens is not None and perf.input_tokens > 0
        # Greedy generation must start with the same argmax token family:
        # the first generated token text is contained in the predicted label
        # or the label is generated verbatim (weak sanity, loose across BPE).
        response = await provider.chat(messages, GenerationParams(max_tokens=4, temperature=0.0))
        assert response.text.strip().startswith(parsed["predicted"][:2])
    finally:
        await provider.unload()


async def test_mlx_score_choices_rejects_ambiguous_options() -> None:
    provider = _provider("qwen3-1.7b-4bit")
    await provider.load()
    try:
        messages = [ChatMessage(role="user", content="pick one")]
        # Two options that tokenize to the same leading token on Qwen BPE.
        from slm_lab.core.errors import LabError

        with pytest.raises(LabError):
            await provider.score_choices(messages, ["onboarding", "onboarding "])
    finally:
        await provider.unload()


async def test_mlx_score_choices_prefix_reuse() -> None:
    settings = load_settings()
    registry = YamlModelRegistry(settings.models_config_path)
    definition = registry.get_model("qwen3-1.7b-4bit")
    definition = definition.model_copy(
        update={"extra": {**(definition.extra or {}), "choice_prefix_cache": True}}
    )
    provider = MLXModelProvider(
        definition, local_models_dir=settings.data_dir / "models"
    )
    await provider.load()
    try:
        system = ChatMessage(
            role="system",
            content=(
                "You are a precise classifier for an enterprise business "
                "assistant. Choose the ONE option from the provided list that "
                "best matches the question and respond with only its label."
            ),
        )
        messages = [
            system,
            ChatMessage(role="user", content="Question: 帮 Solaris 开票。 finance or hr?"),
        ]
        first = await provider.score_choices(messages, ["finance", "hr"])
        second = await provider.score_choices(messages, ["finance", "hr"])
        for result in (first, second):
            assert isinstance(result.parsed, dict)
            assert result.parsed["predicted"] in ("finance", "hr")
        # Identical prompts: the second call must be served from the cache.
        assert first.parsed["reused_prefix_tokens"] == 0
        assert second.parsed["reused_prefix_tokens"] > 0
        assert second.parsed["predicted"] == first.parsed["predicted"]
        assert (
            second.parsed["probabilities"].keys()
            == first.parsed["probabilities"].keys()
        )
        # A different question still reuses the long shared system prefix.
        third = await provider.score_choices(
            [
                system,
                ChatMessage(
                    role="user",
                    content="Question: 帮 Solaris 生成 JD。 legal or sales?",
                ),
            ],
            ["legal", "sales"],
        )
        assert third.parsed["predicted"] in ("legal", "sales")
        assert third.parsed["reused_prefix_tokens"] > 0
    finally:
        await provider.unload()


async def test_mlx_multi_choice_tool_decisions_share_prefix() -> None:
    settings = load_settings()
    registry = YamlModelRegistry(settings.models_config_path)
    definition = registry.get_model("qwen3-1.7b-4bit")
    definition = definition.model_copy(
        update={"extra": {**(definition.extra or {}), "choice_prefix_cache": True}}
    )
    provider = MLXModelProvider(
        definition, local_models_dir=settings.data_dir / "models"
    )
    await provider.load()
    tools = [
        "query_business_data",
        "generate_document",
        "search_process_knowledge",
        "check_compliance",
        "run_calculation",
        "manage_account",
        "assess_risk",
        "schedule_appointment",
    ]
    try:
        system = ChatMessage(
            role="system",
            content=(
                "You are deciding whether ONE specific tool should be used to "
                "serve an enterprise assistant question. Answer yes or no. "
                "Respond with ONLY yes or no."
            ),
        )
        reused: list[int] = []
        decisions: dict[str, str] = {}
        for tool in tools:
            messages = [
                system,
                ChatMessage(
                    role="user",
                    content=(
                        f"Question: 帮 Solaris 起草一份保密协议。\n\nTool: {tool}\n\n"
                        "Should this tool be used? Options:\n- no\n- yes\n\n"
                        "Respond with only yes or no."
                    ),
                ),
            ]
            result = await provider.score_choices(messages, ["no", "yes"])
            parsed = result.parsed
            assert parsed["predicted"] in ("no", "yes")
            decisions[tool] = parsed["predicted"]
            reused.append(parsed["reused_prefix_tokens"])
        # First call prefills everything; the other seven must reuse the
        # shared base prefix (question + tool suffix only).
        assert reused[0] == 0
        assert all(count > 0 for count in reused[1:])
        assert len(decisions) == 8
        # Drafting an NDA needs a document generator, not an appointment.
        assert decisions["generate_document"] == "yes"
    finally:
        await provider.unload()
