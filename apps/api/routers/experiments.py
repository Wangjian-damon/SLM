"""Experiments API: create, inspect, run, and compare."""

import asyncio

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, Field
from slm_lab.core.domain import Experiment, ExperimentConfig, GenerationParams
from slm_lab.core.errors import NotFoundError
from slm_lab.core.evaluation.base import EvaluatorRegistry
from slm_lab.core.experiments.report import build_model_benchmark
from slm_lab.core.experiments.runner import ExperimentRunner
from slm_lab.core.ports import (
    DatasetRepository,
    ExperimentRepository,
    ModelRegistryPort,
    PromptRenderer,
    RunRepository,
    TraceRepository,
)

from ..deps import (
    get_dataset_repo,
    get_evaluator_registry,
    get_experiment_repo,
    get_prompt_renderer,
    get_registry,
    get_run_repo,
    get_runner,
    get_runner_lock,
    get_trace_repo,
)

router = APIRouter(prefix="/experiments", tags=["experiments"])


class CreateExperimentBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1)
    description: str = ""
    model_ids: list[str] = Field(min_length=1)
    dataset_id: str
    dataset_version: str | None = None
    prompt_template_id: str
    evaluator_id: str
    evaluator_config: dict = Field(default_factory=dict)
    max_tokens: int = Field(default=512, gt=0)
    temperature: float = Field(default=0.0, ge=0.0, le=2.0)
    top_p: float = Field(default=1.0, gt=0.0, le=1.0)
    seed: int | None = None
    timeout_seconds: float | None = Field(default=None, gt=0)


@router.post("", status_code=status.HTTP_201_CREATED)
def create_experiment(
    body: CreateExperimentBody,
    registry: ModelRegistryPort = Depends(get_registry),
    dataset_repo: DatasetRepository = Depends(get_dataset_repo),
    experiment_repo: ExperimentRepository = Depends(get_experiment_repo),
    prompt_renderer: PromptRenderer = Depends(get_prompt_renderer),
    evaluator_registry: EvaluatorRegistry = Depends(get_evaluator_registry),
) -> dict:
    for model_id in body.model_ids:
        try:
            registry.get_model(model_id)
        except NotFoundError as exc:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc
    try:
        dataset_repo.get(body.dataset_id, body.dataset_version)
    except NotFoundError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc
    if body.prompt_template_id not in prompt_renderer.available_templates():
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"unknown prompt template '{body.prompt_template_id}'; "
            f"available: {prompt_renderer.available_templates()}",
        )
    if body.evaluator_id not in evaluator_registry.available():
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"unknown evaluator '{body.evaluator_id}'; "
            f"available: {evaluator_registry.available()}",
        )
    try:
        evaluator_registry.create(body.evaluator_id, body.evaluator_config)
    except Exception as exc:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST, f"invalid evaluator config: {exc}"
        ) from exc

    config = ExperimentConfig(
        model_ids=body.model_ids,
        dataset_id=body.dataset_id,
        dataset_version=body.dataset_version,
        prompt_template_id=body.prompt_template_id,
        evaluator_id=body.evaluator_id,
        evaluator_config=body.evaluator_config,
        generation=GenerationParams(
            max_tokens=body.max_tokens,
            temperature=body.temperature,
            top_p=body.top_p,
            seed=body.seed,
            timeout_seconds=body.timeout_seconds,
        ),
    )
    experiment = Experiment(name=body.name, description=body.description, config=config)
    experiment_repo.create(experiment)
    return experiment.model_dump(mode="json")


@router.get("")
def list_experiments(
    repo: ExperimentRepository = Depends(get_experiment_repo),
) -> list[dict]:
    return [experiment.model_dump(mode="json") for experiment in repo.list_experiments()]


@router.get("/{experiment_id}")
def get_experiment(
    experiment_id: str,
    repo: ExperimentRepository = Depends(get_experiment_repo),
) -> dict:
    try:
        experiment = repo.get(experiment_id)
    except NotFoundError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, str(exc)) from exc
    return experiment.model_dump(mode="json")


@router.post("/{experiment_id}/run")
async def run_experiment(
    experiment_id: str,
    background: BackgroundTasks,
    experiment_repo: ExperimentRepository = Depends(get_experiment_repo),
    runner: ExperimentRunner = Depends(get_runner),
    lock: asyncio.Lock = Depends(get_runner_lock),
) -> dict:
    try:
        experiment_repo.get(experiment_id)
    except NotFoundError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, str(exc)) from exc
    if lock.locked():
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "another experiment run is already in progress (single-model memory policy)",
        )

    async def execute() -> None:
        async with lock:
            await runner.run_experiment(experiment_id)

    background.add_task(execute)
    return {"experiment_id": experiment_id, "status": "started"}


@router.get("/{experiment_id}/runs")
def list_runs(
    experiment_id: str,
    repo: RunRepository = Depends(get_run_repo),
) -> list[dict]:
    return [run.model_dump(mode="json") for run in repo.list_for_experiment(experiment_id)]


@router.get("/{experiment_id}/traces")
def list_traces(
    experiment_id: str,
    run_id: str | None = Query(default=None),
    repo: TraceRepository = Depends(get_trace_repo),
) -> list[dict]:
    traces = (
        repo.list_for_run(run_id)
        if run_id is not None
        else repo.list_for_experiment(experiment_id)
    )
    return [trace.model_dump(mode="json") for trace in traces]


@router.get("/{experiment_id}/benchmark")
def get_benchmark(
    experiment_id: str,
    run_repo: RunRepository = Depends(get_run_repo),
    trace_repo: TraceRepository = Depends(get_trace_repo),
) -> list[dict]:
    runs = run_repo.list_for_experiment(experiment_id)
    if not runs:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            f"no runs found for experiment {experiment_id}",
        )
    return [
        build_model_benchmark(run, trace_repo.list_for_run(run.id)).model_dump(mode="json")
        for run in runs
    ]
