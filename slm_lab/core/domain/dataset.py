"""Benchmark dataset and its cases.

Datasets are versioned assets stored as JSON files; the core only sees the
validated objects. Task type is an open string so the core stays business
agnostic — concrete task vocabularies live in dataset files.
"""

from typing import Any

from pydantic import BaseModel, ConfigDict, Field, model_validator


class DatasetCase(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1)
    input: str
    expected: dict[str, Any]
    metadata: dict[str, Any] = Field(default_factory=dict)
    tags: list[str] = Field(default_factory=list)


class Dataset(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1, pattern=r"^[a-z0-9][a-z0-9._-]*$")
    name: str
    version: str
    task_type: str = Field(min_length=1)
    description: str = ""
    synthetic: bool = Field(
        default=False,
        description="True for synthetic datasets; must never be presented as a formal benchmark",
    )
    cases: list[DatasetCase] = Field(min_length=1)
    tags: list[str] = Field(default_factory=list)

    @model_validator(mode="after")
    def _case_ids_unique(self) -> "Dataset":
        seen: set[str] = set()
        for case in self.cases:
            if case.id in seen:
                raise ValueError(f"duplicate case id: {case.id}")
            seen.add(case.id)
        return self
