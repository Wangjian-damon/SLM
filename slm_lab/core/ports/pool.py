"""Provider pool port: manages provider instances and model memory residency."""

from typing import Protocol, runtime_checkable

from slm_lab.core.ports.provider import ModelProvider


@runtime_checkable
class ProviderPool(Protocol):
    def get(self, model_id: str) -> ModelProvider: ...

    async def get_loaded(self, model_id: str) -> ModelProvider: ...

    async def release_all(self) -> None: ...
