"""Experiment Runner: executes one experiment as 1 dataset x N models.

Per model the runner creates a Run, executes every case through the provider
abstraction, evaluates the output, and persists a Trace per case. Execution
errors are captured per case with a taxonomy category — a broken case never
aborts the whole run.
"""

import asyncio
from typing import Any

from slm_lab.core.domain import Dataset, DatasetCase, Experiment, ExperimentConfig, Run, Trace
from slm_lab.core.errors import ErrorCategory, LabError
from slm_lab.core.evaluation.base import Evaluator, EvaluatorRegistry
from slm_lab.core.ports import (
    DatasetRepository,
    ExperimentRepository,
    ModelProvider,
    ModelRegistryPort,
    PromptRenderer,
    ProviderPool,
    RunRepository,
    TraceRepository,
)
from slm_lab.core.ports.provider import StructuredOutputResult


def categorize_exception(exc: Exception) -> ErrorCategory:
    if isinstance(exc, asyncio.TimeoutError | TimeoutError):
        return ErrorCategory.TIMEOUT
    if isinstance(exc, LabError):
        return exc.category
    if isinstance(exc, NotImplementedError):
        return ErrorCategory.MODEL_ERROR
    return ErrorCategory.UNKNOWN


class ExperimentRunner:
    def __init__(
        self,
        registry: ModelRegistryPort,
        dataset_repo: DatasetRepository,
        experiment_repo: ExperimentRepository,
        run_repo: RunRepository,
        trace_repo: TraceRepository,
        evaluator_registry: EvaluatorRegistry,
        providers: ProviderPool,
        prompt_renderer: PromptRenderer,
    ) -> None:
        self._registry = registry
        self._dataset_repo = dataset_repo
        self._experiment_repo = experiment_repo
        self._run_repo = run_repo
        self._trace_repo = trace_repo
        self._evaluator_registry = evaluator_registry
        self._providers = providers
        self._prompt_renderer = prompt_renderer

    async def run_experiment(self, experiment_id: str) -> list[Run]:
        experiment = self._experiment_repo.get(experiment_id)
        config = experiment.config
        dataset = self._dataset_repo.get(config.dataset_id, config.dataset_version)
        for model_id in config.model_ids:
            self._registry.get_model(model_id)  # fail fast on unknown models

        runs: list[Run] = []
        try:
            for model_id in config.model_ids:
                runs.append(
                    await self._run_single_model(experiment, dataset, model_id)
                )
        finally:
            await self._providers.release_all()
        return runs

    async def _run_single_model(
        self, experiment: Experiment, dataset: Dataset, model_id: str
    ) -> Run:
        config = experiment.config
        snapshot: ExperimentConfig = config.model_copy(update={"model_ids": [model_id]})
        run = Run(experiment_id=experiment.id, model_id=model_id, config_snapshot=snapshot)
        self._run_repo.create(run)
        run.mark_running()
        self._run_repo.update(run)

        try:
            provider = await self._providers.get_loaded(model_id)
        except Exception as exc:
            category = categorize_exception(exc)
            run.mark_failed(category.value, str(exc))
            self._run_repo.update(run)
            return run

        try:
            evaluator = self._evaluator_registry.create(
                config.evaluator_id, config.evaluator_config
            )
            choice_options: list[str] | None = None
            if evaluator.output_kind == "choice":
                options = getattr(evaluator, "options", None)
                if not options:
                    raise LabError(
                        ErrorCategory.ARGUMENT_ERROR,
                        f"evaluator '{evaluator.evaluator_id}' declares output_kind "
                        "'choice' but exposes no options list",
                    )
                choice_options = list(options)
            for case in dataset.cases:
                trace = await self._execute_case(
                    experiment.id,
                    run.id,
                    model_id,
                    case,
                    provider,
                    evaluator,
                    config,
                    choice_options,
                )
                self._trace_repo.add(trace)
            run.mark_completed()
        except Exception as exc:
            # Infrastructure failure (storage, evaluator wiring): attribute it
            # to the run instead of leaving it stuck in RUNNING, and let the
            # remaining models still execute.
            category = categorize_exception(exc)
            run.mark_failed(category.value, f"{type(exc).__name__}: {exc}")
        self._run_repo.update(run)
        return run

    async def _execute_case(
        self,
        experiment_id: str,
        run_id: str,
        model_id: str,
        case: DatasetCase,
        provider: ModelProvider,
        evaluator: Evaluator,
        config: ExperimentConfig,
        choice_options: list[str] | None,
    ) -> Trace:
        variables: dict[str, Any] = {"input": case.input}
        choice_options_for_prompt: list[str] | None = None
        if evaluator.output_kind == "choice":
            choice_options_for_prompt = choice_options or []
            variables["options"] = "\n".join(
                f"- {option}" for option in choice_options_for_prompt
            )
        messages = self._prompt_renderer.render(config.prompt_template_id, variables)
        request: dict[str, Any] = {
            "messages": [message.model_dump() for message in messages],
            "generation": config.generation.model_dump(),
        }
        if evaluator.output_kind == "choice":
            request["choice_options"] = choice_options_for_prompt
        trace = Trace(
            experiment_id=experiment_id,
            run_id=run_id,
            model_id=model_id,
            case_id=case.id,
            case_input=case.input,
            case_expected=case.expected,
            request=request,
        )

        try:
            output = await self._invoke(provider, messages, config, evaluator)
        except Exception as exc:
            category = categorize_exception(exc)
            trace.error_category = category
            trace.error_message = f"{type(exc).__name__}: {exc}"
            return trace

        trace.response_text = output.raw_text
        trace.parsed_output = output.parsed
        trace.performance = output.performance
        if output.parse_error is not None:
            trace.error_category = ErrorCategory.INVALID_JSON
            trace.error_message = output.parse_error

        try:
            trace.evaluation = evaluator.evaluate(case, output)
        except Exception as exc:
            trace.error_category = trace.error_category or categorize_exception(exc)
            trace.error_message = trace.error_message or f"evaluation failed: {exc}"
        return trace

    async def _invoke(
        self,
        provider: ModelProvider,
        messages: list,
        config: ExperimentConfig,
        evaluator: Evaluator,
    ) -> StructuredOutputResult:
        schema = config.evaluator_config.get("schema")

        async def call() -> StructuredOutputResult:
            if evaluator.output_kind == "choice":
                if evaluator.options is None:
                    raise LabError(
                        ErrorCategory.ARGUMENT_ERROR,
                        f"evaluator '{evaluator.evaluator_id}' declares output_kind "
                        "'choice' but exposes no options list",
                    )
                return await provider.score_choices(
                    messages,
                    evaluator.options,
                    config.generation,
                    temperature=config.evaluator_config.get("choice_temperature"),
                )
            return await provider.structured_output(
                messages, config.generation, schema=schema
            )
        if config.generation.timeout_seconds is not None:
            return await asyncio.wait_for(call(), timeout=config.generation.timeout_seconds)
        return await call()
