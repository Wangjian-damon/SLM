"""Experiment: model(s) + dataset + prompt template + generation params + evaluator."""

from datetime import UTC, datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator


def utc_now() -> datetime:
    return datetime.now(UTC)


def new_id() -> str:
    import uuid

    return uuid.uuid4().hex


class GenerationParams(BaseModel):
    model_config = ConfigDict(extra="forbid")

    max_tokens: int = Field(default=512, gt=0)
    temperature: float = Field(default=0.0, ge=0.0, le=2.0)
    top_p: float = Field(default=1.0, gt=0.0, le=1.0)
    seed: int | None = None
    timeout_seconds: float | None = Field(
        default=None,
        gt=0,
        description="Per-case execution timeout; None disables the timeout",
    )


class ExperimentConfig(BaseModel):
    model_config = ConfigDict(extra="forbid")

    model_ids: list[str] = Field(min_length=1)
    dataset_id: str
    dataset_version: str | None = Field(
        default=None, description="None = latest available version"
    )
    prompt_template_id: str = Field(
        description="Id of a versioned template under prompts/, e.g. semantic_router_v1"
    )
    evaluator_id: str = Field(description="Registered evaluator id, e.g. structured_output")
    evaluator_config: dict[str, Any] = Field(default_factory=dict)
    generation: GenerationParams = Field(default_factory=GenerationParams)

    @field_validator("model_ids")
    @classmethod
    def _model_ids_unique(cls, value: list[str]) -> list[str]:
        if len(set(value)) != len(value):
            raise ValueError("model_ids must be unique")
        return value


class Experiment(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(default_factory=new_id)
    name: str
    description: str = ""
    config: ExperimentConfig
    created_at: datetime = Field(default_factory=utc_now)
