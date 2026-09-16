"""YAML file based model registry (config/models.yaml)."""

from pathlib import Path

import yaml

from slm_lab.core.domain.model import ModelDefinition
from slm_lab.core.errors import NotFoundError, ValidationError


class YamlModelRegistry:
    def __init__(self, path: Path) -> None:
        self._path = path
        self._models: dict[str, ModelDefinition] = {}
        self._load()

    def _load(self) -> None:
        if not self._path.exists():
            raise FileNotFoundError(f"model registry not found: {self._path}")
        raw = yaml.safe_load(self._path.read_text(encoding="utf-8")) or {}
        entries = raw.get("models")
        if not isinstance(entries, list) or not entries:
            raise ValidationError(
                f"model registry {self._path} must contain a non-empty 'models' list"
            )
        models: dict[str, ModelDefinition] = {}
        for i, entry in enumerate(entries):
            try:
                model = ModelDefinition.model_validate(entry)
            except Exception as exc:  # surface which entry failed
                raise ValidationError(f"invalid model registry entry #{i}: {exc}") from exc
            if model.id in models:
                raise ValidationError(f"duplicate model id in registry: {model.id}")
            models[model.id] = model
        self._models = models

    def list_models(self, include_disabled: bool = False) -> list[ModelDefinition]:
        return [
            model
            for model in self._models.values()
            if include_disabled or model.enabled
        ]

    def get_model(self, model_id: str) -> ModelDefinition:
        try:
            return self._models[model_id]
        except KeyError:
            raise NotFoundError("model", model_id) from None

    def reload(self) -> None:
        self._load()
