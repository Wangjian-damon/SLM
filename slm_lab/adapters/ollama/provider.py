"""Ollama provider stub.

Reserved for a future milestone; M0/M1 scope is MLX first. The class exists so
the registry can already reference `runtime: ollama` without a dead import.
"""

from collections.abc import Sequence

from slm_lab.core.domain.experiment import GenerationParams
from slm_lab.core.domain.model import ModelDefinition
from slm_lab.core.ports.provider import ChatMessage, ChatResponse, ModelProvider


class OllamaModelProvider(ModelProvider):
    def __init__(self, model: ModelDefinition) -> None:
        self._definition = model

    @property
    def model_id(self) -> str:
        return self._definition.id

    async def chat(
        self, messages: Sequence[ChatMessage], params: GenerationParams | None = None
    ) -> ChatResponse:
        raise NotImplementedError(
            "Ollama runtime is reserved for a future milestone; use runtime: mlx"
        )
