"""Executable model definition.

A model is configuration data, not code: repo ids, quantization and context
length all come from the model registry (config/models.yaml).
"""

from enum import StrEnum
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class ModelRuntime(StrEnum):
    MLX = "mlx"
    OLLAMA = "ollama"
    OPENAI_COMPATIBLE = "openai_compatible"


class ModelCapability(StrEnum):
    CHAT = "chat"
    STRUCTURED_OUTPUT = "structured_output"
    TOOL_CALLING = "tool_calling"


class ModelDefinition(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1, description="Stable identifier used by experiments")
    name: str
    family: str = ""
    parameter_count: str = Field(default="", description='e.g. "1.7B", "4B"')
    quantization: str | None = Field(default=None, description='e.g. "4bit"')
    runtime: ModelRuntime
    capabilities: list[ModelCapability] = Field(default_factory=list)
    context_length: int = Field(gt=0)
    model_path: str = Field(
        description="HF repo id / local path for local runtimes, model name for API runtimes"
    )
    endpoint: str | None = Field(default=None, description="Base URL for API-based runtimes")
    version: str | None = None
    enabled: bool = True
    extra: dict[str, Any] = Field(
        default_factory=dict,
        description="Runtime-specific options (e.g. chat template kwargs); core never reads them",
    )
