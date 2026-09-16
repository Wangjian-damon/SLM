"""YAML-file prompt template library.

Template file layout (prompts/<id>.yaml):
    id: semantic_router_v1
    version: "1.0"
    system: |
      ...
    user: |
      {input}

`user` is rendered with str.format(**variables); `system` is static. Template
ids are versioned by filename — changing the text means shipping a new id, so
runs stay reproducible.
"""

from pathlib import Path
from typing import Any

import yaml
from pydantic import BaseModel, ConfigDict
from slm_lab.core.errors import NotFoundError, ValidationError
from slm_lab.core.ports.provider import ChatMessage


class PromptTemplate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    version: str
    description: str = ""
    system: str = ""
    user: str


class YamlPromptRenderer:
    def __init__(self, prompts_dir: Path) -> None:
        self._dir = prompts_dir
        self._templates: dict[str, PromptTemplate] = {}
        self._load()

    def _load(self) -> None:
        self._templates = {}
        if not self._dir.exists():
            return
        for path in sorted(self._dir.glob("*.yaml")):
            raw = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
            try:
                template = PromptTemplate.model_validate(raw)
            except Exception as exc:
                raise ValidationError(f"invalid prompt template {path}: {exc}") from exc
            if template.id != path.stem:
                raise ValidationError(
                    f"prompt template id '{template.id}' does not match filename '{path.stem}'"
                )
            self._templates[template.id] = template

    def render(self, template_id: str, variables: dict[str, Any]) -> list[ChatMessage]:
        template = self._get(template_id)
        try:
            user_content = template.user.format(**variables)
        except KeyError as exc:
            raise ValidationError(
                f"prompt template '{template_id}' is missing variable {exc}"
            ) from exc
        messages: list[ChatMessage] = []
        if template.system:
            messages.append(ChatMessage(role="system", content=template.system))
        messages.append(ChatMessage(role="user", content=user_content))
        return messages

    def available_templates(self) -> list[str]:
        return sorted(self._templates)

    def get_template(self, template_id: str) -> PromptTemplate:
        return self._get(template_id)

    def _get(self, template_id: str) -> PromptTemplate:
        try:
            return self._templates[template_id]
        except KeyError:
            raise NotFoundError("prompt template", template_id) from None
