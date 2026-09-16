"""Shared FastAPI dependencies. All state lives on app.state so tests can swap
implementations without monkeypatching module globals."""

from asyncio import Lock

from fastapi import Request
from slm_lab.config import Settings
from slm_lab.core.evaluation.base import EvaluatorRegistry
from slm_lab.core.experiments.runner import ExperimentRunner
from slm_lab.core.ports import (
    DatasetRepository,
    ExperimentRepository,
    ModelRegistryPort,
    PromptRenderer,
    RunRepository,
    TraceRepository,
)
from slm_lab.factory import ProviderManager


def get_settings(request: Request) -> Settings:
    settings: Settings = request.app.state.settings
    return settings


def get_registry(request: Request) -> ModelRegistryPort:
    registry: ModelRegistryPort = request.app.state.registry
    return registry


def get_providers(request: Request) -> ProviderManager:
    providers: ProviderManager = request.app.state.providers
    return providers


def get_dataset_repo(request: Request) -> DatasetRepository:
    repo: DatasetRepository = request.app.state.dataset_repo
    return repo


def get_experiment_repo(request: Request) -> ExperimentRepository:
    repo: ExperimentRepository = request.app.state.experiment_repo
    return repo


def get_run_repo(request: Request) -> RunRepository:
    repo: RunRepository = request.app.state.run_repo
    return repo


def get_trace_repo(request: Request) -> TraceRepository:
    repo: TraceRepository = request.app.state.trace_repo
    return repo


def get_evaluator_registry(request: Request) -> EvaluatorRegistry:
    registry: EvaluatorRegistry = request.app.state.evaluator_registry
    return registry


def get_prompt_renderer(request: Request) -> PromptRenderer:
    renderer: PromptRenderer = request.app.state.prompt_renderer
    return renderer


def get_runner(request: Request) -> ExperimentRunner:
    runner: ExperimentRunner = request.app.state.runner
    return runner


def get_runner_lock(request: Request) -> Lock:
    lock: Lock = request.app.state.runner_lock
    return lock
