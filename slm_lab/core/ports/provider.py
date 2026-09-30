"""Model provider port: the only way core code talks to a model runtime.

Implementations live under slm_lab/adapters/. The Experiment Runner depends on
this abstraction only — it must never know which runtime is behind it.
"""

from abc import ABC, abstractmethod
from collections.abc import AsyncIterator, Sequence
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from slm_lab.core.domain.experiment import GenerationParams
from slm_lab.core.domain.metrics import PerformanceMetrics
from slm_lab.core.json_utils import parse_json_lenient

Role = str  # "system" | "user" | "assistant"


class ChatMessage(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: Role
    content: str


class ChatResponse(BaseModel):
    text: str
    performance: PerformanceMetrics = Field(default_factory=PerformanceMetrics)


class StructuredOutputResult(BaseModel):
    raw_text: str
    parsed: Any = None
    parse_error: str | None = None
    performance: PerformanceMetrics = Field(default_factory=PerformanceMetrics)


class ProviderHealth(BaseModel):
    healthy: bool
    detail: str = ""


class ModelProvider(ABC):
    """Abstract provider; shared behavior is implemented here so concrete
    adapters only supply runtime-specific transport."""

    @property
    @abstractmethod
    def model_id(self) -> str: ...

    @abstractmethod
    async def chat(
        self, messages: Sequence[ChatMessage], params: GenerationParams | None = None
    ) -> ChatResponse: ...

    async def generate(
        self, prompt: str, params: GenerationParams | None = None
    ) -> ChatResponse:
        return await self.chat([ChatMessage(role="user", content=prompt)], params)

    async def structured_output(
        self,
        messages: Sequence[ChatMessage],
        params: GenerationParams | None = None,
        schema: dict[str, Any] | None = None,
    ) -> StructuredOutputResult:
        """Default implementation: chat + lenient JSON parse.

        Runtimes with native schema-constrained decoding should override this
        and pass `schema` down to the engine.
        """
        response = await self.chat(messages, params)
        parsed, error = parse_json_lenient(response.text)
        return StructuredOutputResult(
            raw_text=response.text,
            parsed=parsed,
            parse_error=error,
            performance=response.performance,
        )

    async def score_choices(
        self,
        messages: Sequence[ChatMessage],
        options: Sequence[str],
        params: GenerationParams | None = None,
        temperature: float | None = None,
    ) -> StructuredOutputResult:
        """Direct choice readout: probability per option, no generated tokens.

        Reads the option distribution straight from model logits in a single
        forward pass instead of generating an answer and parsing it back. The
        returned StructuredOutputResult carries:

        - parsed: {"predicted": <argmax option>, "probabilities": {option: p},
          "option_logprobs": {option: raw logprob}}
        - raw_text: the same object as JSON (so traces stay auditable)

        Options must be rendered into the prompt by the caller (the choice
        prompt template lists them verbatim); implementations map each option
        to its answer-position token(s) to score it.

        `temperature` (softmax over the option logprobs, > 0) reshapes the
        reported distribution without changing the argmax; None/1.0 keeps the
        raw softmax. Fitted per-workload values come from
        scripts/fit_choice_temperature.py.

        Raising NotImplementedError is expected for runtimes without logit
        access; the runner attributes it per case as MODEL_ERROR.
        """
        raise NotImplementedError(
            f"provider '{self.model_id}' does not support direct choice scoring"
        )

    async def structured_output_shared(
        self,
        messages: Sequence[ChatMessage],
        params: GenerationParams | None = None,
        schema: dict[str, Any] | None = None,
    ) -> StructuredOutputResult:
        """Structured output that reuses a provider-managed prompt-prefix
        cache across calls. Runtimes without cache support fall back to
        structured_output; cache-aware runtimes (MLX) make consecutive calls
        with a shared prompt head much cheaper. Cache reuse can flip rare
        16-bit argmaxes — measure when enabling."""
        return await self.structured_output(messages, params, schema)

    async def health(self) -> ProviderHealth:
        return ProviderHealth(healthy=True)

    def is_loaded(self) -> bool:
        """Whether runtime resources are currently held (default: stateless)."""
        return False

    async def stream_chat(
        self, messages: Sequence[ChatMessage], params: GenerationParams | None = None
    ) -> AsyncIterator[dict]:
        """Stream chat deltas. Default: non-streaming runtimes yield the full
        text in one chunk followed by the done/performance chunk."""
        response = await self.chat(messages, params)
        yield {"text": response.text, "ttft_ms": None}
        yield {"done": True, "performance": response.performance}

    async def load(self) -> None:  # noqa: B027  (intentional no-op hook)
        """Explicitly load the model (runtimes with heavy load, e.g. MLX)."""

    async def unload(self) -> None:  # noqa: B027  (intentional no-op hook)
        """Release runtime resources (e.g. loaded weights)."""

    def stats(self) -> dict[str, Any] | None:
        """Runtime-level stats (e.g. loaded memory). None when unsupported."""
        return None
