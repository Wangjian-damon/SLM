"""OpenAI-compatible chat-completions provider.

Works with any server exposing /chat/completions (vLLM, SGLang, LM Studio,
OpenAI itself). Non-streaming by design for MVP: TTFT is therefore reported as
N/A while latency and token counts come from the response usage block.
"""

import time
from collections.abc import Sequence
from typing import Any

import httpx

from slm_lab.core.domain.experiment import GenerationParams
from slm_lab.core.domain.metrics import PerformanceMetrics
from slm_lab.core.domain.model import ModelDefinition
from slm_lab.core.errors import ValidationError
from slm_lab.core.ports.provider import (
    ChatMessage,
    ChatResponse,
    ModelProvider,
    ProviderHealth,
)

_DEFAULT_TIMEOUT_SECONDS = 120.0


class OpenAICompatibleProvider(ModelProvider):
    def __init__(self, model: ModelDefinition) -> None:
        if not model.endpoint:
            raise ValidationError(
                f"model '{model.id}' uses runtime '{model.runtime}' but has no endpoint configured"
            )
        self._definition = model
        self._timeout = _DEFAULT_TIMEOUT_SECONDS

    @property
    def model_id(self) -> str:
        return self._definition.id

    async def chat(
        self, messages: Sequence[ChatMessage], params: GenerationParams | None = None
    ) -> ChatResponse:
        effective = params or GenerationParams()
        payload: dict[str, Any] = {
            "model": self._definition.model_path,
            "messages": [{"role": m.role, "content": m.content} for m in messages],
            "max_tokens": effective.max_tokens,
            "temperature": effective.temperature,
            "top_p": effective.top_p,
        }
        if effective.seed is not None:
            payload["seed"] = effective.seed

        start = time.perf_counter()
        async with httpx.AsyncClient(timeout=self._timeout) as client:
            response = await client.post(
                f"{self._definition.endpoint}/chat/completions", json=payload
            )
        total_ms = (time.perf_counter() - start) * 1000.0
        response.raise_for_status()
        body = response.json()

        text = body["choices"][0]["message"]["content"] or ""
        usage = body.get("usage") or {}
        input_tokens = usage.get("prompt_tokens")
        output_tokens = usage.get("completion_tokens")
        tokens_per_second = (
            output_tokens / (total_ms / 1000.0)
            if isinstance(output_tokens, int) and output_tokens > 0 and total_ms > 0
            else None
        )
        return ChatResponse(
            text=text,
            performance=PerformanceMetrics(
                total_latency_ms=total_ms,
                ttft_ms=None,
                input_tokens=input_tokens,
                output_tokens=output_tokens,
                tokens_per_second=tokens_per_second,
                peak_memory_mb=None,
            ),
        )

    async def health(self) -> ProviderHealth:
        assert self._definition.endpoint is not None
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                response = await client.get(f"{self._definition.endpoint}/models")
            healthy = response.status_code == httpx.codes.OK
            return ProviderHealth(
                healthy=healthy, detail=f"endpoint responded {response.status_code}"
            )
        except httpx.HTTPError as exc:
            return ProviderHealth(healthy=False, detail=str(exc))
