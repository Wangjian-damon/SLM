"""Repository ports: how core code reads/writes registries, datasets and runs."""

from typing import Protocol, runtime_checkable

from slm_lab.core.domain.dataset import Dataset
from slm_lab.core.domain.experiment import Experiment
from slm_lab.core.domain.model import ModelDefinition
from slm_lab.core.domain.run import Run
from slm_lab.core.domain.trace import Trace


@runtime_checkable
class ModelRegistryPort(Protocol):
    def list_models(self, include_disabled: bool = False) -> list[ModelDefinition]: ...

    def get_model(self, model_id: str) -> ModelDefinition: ...


@runtime_checkable
class DatasetRepository(Protocol):
    def save(self, dataset: Dataset) -> None: ...

    def get(self, dataset_id: str, version: str | None = None) -> Dataset: ...

    def list_datasets(self) -> list[Dataset]: ...

    def list_versions(self, dataset_id: str) -> list[str]: ...


@runtime_checkable
class ExperimentRepository(Protocol):
    def create(self, experiment: Experiment) -> Experiment: ...

    def get(self, experiment_id: str) -> Experiment: ...

    def list_experiments(self) -> list[Experiment]: ...


@runtime_checkable
class RunRepository(Protocol):
    def create(self, run: Run) -> Run: ...

    def update(self, run: Run) -> Run: ...

    def get(self, run_id: str) -> Run: ...

    def list_for_experiment(self, experiment_id: str) -> list[Run]: ...


@runtime_checkable
class TraceRepository(Protocol):
    def add(self, trace: Trace) -> None: ...

    def get(self, trace_id: str) -> Trace: ...

    def list_for_run(self, run_id: str) -> list[Trace]: ...

    def list_for_experiment(self, experiment_id: str) -> list[Trace]: ...
