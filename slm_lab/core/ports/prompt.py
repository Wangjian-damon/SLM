"""Prompt rendering port: turns a template id + variables into chat messages."""

from typing import Any, Protocol, runtime_checkable

from slm_lab.core.ports.provider import ChatMessage


@runtime_checkable
class PromptRenderer(Protocol):
    def render(self, template_id: str, variables: dict[str, Any]) -> list[ChatMessage]: ...

    def available_templates(self) -> list[str]: ...
