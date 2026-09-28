"""Shared test doubles. FakeProvider implements the provider port so core
logic (runner, API) can be exercised without any model runtime."""

import asyncio
import json
from collections.abc import Sequence

from slm_lab.core.domain import (
    GenerationParams,
    ModelCapability,
    ModelDefinition,
    ModelRuntime,
    PerformanceMetrics,
)
from slm_lab.core.errors import NotFoundError
from slm_lab.core.ports.provider import (
    ChatMessage,
    ChatResponse,
    ModelProvider,
    ProviderHealth,
    StructuredOutputResult,
)


def fake_model_def(model_id: str = "fake-model", **overrides: object) -> ModelDefinition:
    base: dict[str, object] = {
        "id": model_id,
        "name": f"Fake {model_id}",
        "family": "fake",
        "parameter_count": "0.5B",
        "runtime": ModelRuntime.OPENAI_COMPATIBLE,
        "capabilities": [ModelCapability.CHAT],
        "context_length": 4096,
        "model_path": "fake/model",
        "endpoint": "http://localhost:9/v1",
    }
    base.update(overrides)
    return ModelDefinition.model_validate(base)


class FakeProvider(ModelProvider):
    def __init__(
        self,
        model: ModelDefinition,
        *,
        text: str = '{"ok": true}',
        texts: list[str] | None = None,
        delay_seconds: float = 0.0,
        fail_with: Exception | None = None,
        choice_outputs: list[str] | None = None,
    ) -> None:
        self._model = model
        self.text = text
        self.texts = texts
        self.delay_seconds = delay_seconds
        self.fail_with = fail_with
        self.choice_outputs = choice_outputs
        self.calls: list[tuple[list[ChatMessage], GenerationParams | None]] = []
        self.choice_calls: list[
            tuple[list[ChatMessage], list[str], GenerationParams | None, float | None]
        ] = []
        self.load_count = 0
        self.unload_count = 0
        self.loaded = False
        self._call_count = 0
        self._choice_call_count = 0

    @property
    def model_id(self) -> str:
        return self._model.id

    async def chat(
        self, messages: list[ChatMessage], params: GenerationParams | None = None
    ) -> ChatResponse:
        if self.delay_seconds:
            await asyncio.sleep(self.delay_seconds)
        if self.fail_with is not None:
            raise self.fail_with
        self.calls.append((list(messages), params))
        texts = self.texts or [self.text]
        text = texts[self._call_count % len(texts)]
        self._call_count += 1
        return ChatResponse(
            text=text,
            performance=PerformanceMetrics(
                total_latency_ms=1.5,
                ttft_ms=0.4,
                input_tokens=5,
                output_tokens=3,
                tokens_per_second=100.0,
            ),
        )

    async def score_choices(
        self,
        messages: Sequence[ChatMessage],
        options: Sequence[str],
        params: GenerationParams | None = None,
        temperature: float | None = None,
    ) -> StructuredOutputResult:
        """Choice double: when choice_outputs is unset, falls through to the
        port default (NotImplementedError) to exercise unsupported runtimes."""
        if self.choice_outputs is None:
            return await super().score_choices(messages, options, params, temperature)
        if self.delay_seconds:
            await asyncio.sleep(self.delay_seconds)
        if self.fail_with is not None:
            raise self.fail_with
        self.choice_calls.append((list(messages), list(options), params, temperature))
        predicted = self.choice_outputs[self._choice_call_count % len(self.choice_outputs)]
        self._choice_call_count += 1
        share = round(0.2 / max(len(options) - 1, 1), 6)
        probabilities = {option: share for option in options}
        probabilities[predicted] = 1.0 - share * max(len(options) - 1, 1)
        parsed = {"predicted": predicted, "probabilities": probabilities}
        return StructuredOutputResult(
            raw_text=json.dumps(parsed, ensure_ascii=False),
            parsed=parsed,
            parse_error=None,
            performance=PerformanceMetrics(
                total_latency_ms=0.8,
                ttft_ms=0.8,
                input_tokens=7,
                output_tokens=0,
                tokens_per_second=None,
            ),
        )

    async def load(self) -> None:
        self.loaded = True
        self.load_count += 1

    async def unload(self) -> None:
        self.loaded = False
        self.unload_count += 1

    def is_loaded(self) -> bool:
        return self.loaded


class FakeRegistry:
    def __init__(self, models: list[ModelDefinition]) -> None:
        self._models = {model.id: model for model in models}

    def list_models(self, include_disabled: bool = False) -> list[ModelDefinition]:
        return list(self._models.values())

    def get_model(self, model_id: str) -> ModelDefinition:
        try:
            return self._models[model_id]
        except KeyError:
            raise NotFoundError("model", model_id) from None


def fake_health(healthy: bool = True) -> ProviderHealth:
    return ProviderHealth(healthy=healthy, detail="fake")


class FakePool:
    """ProviderPool over pre-built FakeProviders (no runtime instantiation)."""

    def __init__(self, providers: list[FakeProvider]) -> None:
        self._providers = {provider.model_id: provider for provider in providers}

    def get(self, model_id: str) -> FakeProvider:
        try:
            return self._providers[model_id]
        except KeyError:
            raise NotFoundError("model", model_id) from None

    async def get_loaded(self, model_id: str) -> FakeProvider:
        provider = self.get(model_id)
        provider.loaded = True
        return provider

    async def release_all(self) -> None:
        for provider in self._providers.values():
            await provider.unload()


class FakePromptRenderer:
    def __init__(self, template_id: str = "tpl_test") -> None:
        self._template_id = template_id

    def render(self, template_id: str, variables: dict[str, object]) -> list[ChatMessage]:
        assert template_id == self._template_id
        return [
            ChatMessage(role="system", content="fake system prompt"),
            ChatMessage(role="user", content=str(variables.get("input", ""))),
        ]

    def available_templates(self) -> list[str]:
        return [self._template_id]
