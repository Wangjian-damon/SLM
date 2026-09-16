"""Provider assembly: map a ModelDefinition to its runtime adapter and manage
which model holds memory.

Policy: at most ONE provider keeps weights loaded at a time. Local machines
(e.g. M-series unified memory) should never accumulate several resident models
during long experiment runs; the manager unloads the previous active model
before loading the next.
"""

from pathlib import Path

from slm_lab.core.domain.model import ModelDefinition, ModelRuntime
from slm_lab.core.errors import ValidationError
from slm_lab.core.ports import ModelProvider, ModelRegistryPort


def create_provider(
    model: ModelDefinition, local_models_dir: Path | None = None
) -> ModelProvider:
    from slm_lab.adapters.mlx.provider import MLXModelProvider
    from slm_lab.adapters.ollama.provider import OllamaModelProvider
    from slm_lab.adapters.openai.provider import OpenAICompatibleProvider

    if model.runtime == ModelRuntime.MLX:
        return MLXModelProvider(model, local_models_dir)
    if model.runtime == ModelRuntime.OPENAI_COMPATIBLE:
        return OpenAICompatibleProvider(model)
    if model.runtime == ModelRuntime.OLLAMA:
        return OllamaModelProvider(model)
    raise ValidationError(f"unsupported model runtime: {model.runtime}")


class ProviderManager:
    def __init__(
        self, registry: ModelRegistryPort, models_dir: Path | None = None
    ) -> None:
        self._registry = registry
        self._models_dir = models_dir
        self._providers: dict[str, ModelProvider] = {}
        self._active_model_id: str | None = None

    def get(self, model_id: str) -> ModelProvider:
        if model_id not in self._providers:
            model = self._registry.get_model(model_id)
            self._providers[model_id] = create_provider(model, self._models_dir)
        return self._providers[model_id]

    async def get_loaded(self, model_id: str) -> ModelProvider:
        """Return the provider with weights guaranteed loaded; enforces the
        single-resident-model policy for runtimes that hold memory."""
        provider = self.get(model_id)
        if self._active_model_id != model_id or not provider.is_loaded():
            if self._active_model_id is not None and self._active_model_id != model_id:
                await self._providers[self._active_model_id].unload()
            await provider.load()
            self._active_model_id = model_id
        return provider

    async def release_all(self) -> None:
        for provider in self._providers.values():
            await provider.unload()
        self._active_model_id = None
