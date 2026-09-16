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
