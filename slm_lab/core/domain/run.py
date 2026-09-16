"""Run: one actual execution of an experiment for a single model.

A 1-dataset x N-models experiment fans out into one Run per model; this keeps
runs homogeneous (one model, all cases) and benchmark comparison is simply a
grouping of runs that share an experiment.
"""

from datetime import datetime
from enum import StrEnum

from pydantic import BaseModel, ConfigDict, Field

from slm_lab.core.domain.experiment import ExperimentConfig, new_id, utc_now


class RunStatus(StrEnum):
    PENDING = "PENDING"
    RUNNING = "RUNNING"
    COMPLETED = "COMPLETED"
    FAILED = "FAILED"


class Run(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(default_factory=new_id)
    experiment_id: str
    model_id: str
    status: RunStatus = RunStatus.PENDING
    config_snapshot: ExperimentConfig = Field(
        description="Frozen copy of the experiment config used, for reproducibility"
    )
    started_at: datetime | None = None
    finished_at: datetime | None = None
    error_category: str | None = None
    error_message: str | None = None
    created_at: datetime = Field(default_factory=utc_now)

    def mark_running(self) -> None:
        self.status = RunStatus.RUNNING
        self.started_at = utc_now()

    def mark_completed(self) -> None:
        self.status = RunStatus.COMPLETED
        self.finished_at = utc_now()

    def mark_failed(self, category: str, message: str) -> None:
        self.status = RunStatus.FAILED
        self.finished_at = utc_now()
        self.error_category = category
        self.error_message = message
