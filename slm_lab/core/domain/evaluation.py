"""Evaluation result produced by an evaluator for a single case."""

from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from slm_lab.core.errors import ErrorCategory


class EvaluationResult(BaseModel):
    model_config = ConfigDict(extra="forbid")

    score: float | None = Field(
        default=None,
        ge=0.0,
        le=1.0,
        description="Overall score in [0, 1]; None when the evaluator could not compute one",
    )
    passed: bool
    metrics: dict[str, float | None] = Field(default_factory=dict)
    error_category: ErrorCategory | None = None
    detail: str = Field(default="", description="Human-readable failure reason / summary")
    extra: dict[str, Any] = Field(default_factory=dict)
