"""Trace: complete execution record for a single case within a run."""

from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from slm_lab.core.domain.evaluation import EvaluationResult
from slm_lab.core.domain.experiment import new_id, utc_now
from slm_lab.core.domain.metrics import PerformanceMetrics
from slm_lab.core.errors import ErrorCategory


class Trace(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(default_factory=new_id)
    experiment_id: str
    run_id: str
    model_id: str
    case_id: str
    case_input: str = Field(default="", description="Snapshot of the case input text")
    case_expected: dict[str, Any] = Field(
        default_factory=dict, description="Snapshot of the case expected output"
    )
    request: dict[str, Any] = Field(
        description="Rendered messages and generation params sent to the provider"
    )
    response_text: str | None = None
    parsed_output: Any = None
    performance: PerformanceMetrics = Field(default_factory=PerformanceMetrics)
    evaluation: EvaluationResult | None = None
    error_category: ErrorCategory | None = None
    error_message: str | None = None
    created_at: datetime = Field(default_factory=utc_now)
