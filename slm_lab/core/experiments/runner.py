"""Experiment Runner: executes one experiment as 1 dataset x N models.

Per model the runner creates a Run, executes every case through the provider
abstraction, evaluates the output, and persists a Trace per case. Execution
errors are captured per case with a taxonomy category — a broken case never
aborts the whole run.
"""

import asyncio
import json
from typing import Any

from slm_lab.core.domain import Dataset, DatasetCase, Experiment, ExperimentConfig, Run, Trace
from slm_lab.core.domain.metrics import PerformanceMetrics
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
            if evaluator.output_kind in ("choice", "choice_multi"):
                options = getattr(evaluator, "options", None)
                if not options:
                    raise LabError(
                        ErrorCategory.ARGUMENT_ERROR,
                        f"evaluator '{evaluator.evaluator_id}' declares output_kind "
                        f"'{evaluator.output_kind}' but exposes no options list",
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
        if evaluator.output_kind in ("choice", "choice_multi"):
            choice_options_for_prompt = choice_options or []
            variables["options"] = "\n".join(
                f"- {option}" for option in choice_options_for_prompt
            )
        elif evaluator.output_kind == "hybrid":
            stages = getattr(evaluator, "stages", None)
            if not stages:
                raise LabError(
                    ErrorCategory.ARGUMENT_ERROR,
                    f"evaluator '{evaluator.evaluator_id}' declares output_kind "
                    "'hybrid' but exposes no stages",
                )
            first = stages[0]
            variables["options"] = "\n".join(
                f"- {option}" for option in first.get("options", [])
            )
            if first.get("kind") == "choice_multi":
                variables[first.get("question_variable", "candidate")] = first["questions"][0]
        if evaluator.output_kind == "choice_multi":
            question_variable = getattr(evaluator, "question_variable", None)
            questions = getattr(evaluator, "questions", None)
            if not question_variable or not questions:
                raise LabError(
                    ErrorCategory.ARGUMENT_ERROR,
                    f"evaluator '{evaluator.evaluator_id}' declares output_kind "
                    "'choice_multi' but exposes no questions/question_variable",
                )
            variables[question_variable] = questions[0]
        messages = self._prompt_renderer.render(config.prompt_template_id, variables)
        request: dict[str, Any] = {
            "messages": [message.model_dump() for message in messages],
            "generation": config.generation.model_dump(),
        }
        if evaluator.output_kind in ("choice", "choice_multi"):
            request["choice_options"] = choice_options_for_prompt
        if evaluator.output_kind == "choice_multi":
            # One score_choices call per question; messages above show the
            # first question's prompt, the template + this list reproduce all.
            request["choice_multi_questions"] = questions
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
            if evaluator.output_kind == "choice_multi":
                output = await self._invoke_choice_multi(
                    provider, case, config, evaluator
                )
            elif evaluator.output_kind == "hybrid":
                output = await self._invoke_hybrid(provider, case, config, evaluator)
            else:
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

    async def _invoke_choice_multi(
        self,
        provider: ModelProvider,
        case: DatasetCase,
        config: ExperimentConfig,
        evaluator: Evaluator,
    ) -> StructuredOutputResult:
        """One score_choices call per question (e.g. per candidate tool).

        Prompts share their head across questions and cases, so the MLX
        prefix cache turns this into one base prefill plus N short suffixes.
        """
        questions: list[str] = list(getattr(evaluator, "questions", []) or [])
        question_variable: str = getattr(evaluator, "question_variable", "")
        options: list[str] = list(evaluator.options or [])
        temperature = config.evaluator_config.get("choice_temperature")
        options_block = "\n".join(f"- {option}" for option in options)

        async def call() -> StructuredOutputResult:
            decisions: list[dict[str, Any]] = []
            total_latency_ms = 0.0
            total_input_tokens = 0
            ttft_ms: float | None = None
            for question in questions:
                variables: dict[str, Any] = {
                    "input": case.input,
                    "options": options_block,
                    question_variable: question,
                }
                messages = self._prompt_renderer.render(
                    config.prompt_template_id, variables
                )
                result = await provider.score_choices(
                    messages, options, config.generation, temperature=temperature
                )
                parsed = result.parsed if isinstance(result.parsed, dict) else {}
                decisions.append(
                    {
                        "candidate": question,
                        "predicted": parsed.get("predicted"),
                        "probabilities": parsed.get("probabilities", {}),
                        "option_logprobs": parsed.get("option_logprobs", {}),
                    }
                )
                performance = result.performance
                total_latency_ms += performance.total_latency_ms or 0.0
                total_input_tokens += performance.input_tokens or 0
                if ttft_ms is None:
                    ttft_ms = performance.ttft_ms
            combined: dict[str, Any] = {"decisions": decisions}
            return StructuredOutputResult(
                raw_text=json.dumps(combined, ensure_ascii=False),
                parsed=combined,
                parse_error=None,
                performance=PerformanceMetrics(
                    total_latency_ms=total_latency_ms,
                    ttft_ms=ttft_ms,
                    input_tokens=total_input_tokens,
                    output_tokens=0,
                    tokens_per_second=None,
                    peak_memory_mb=None,
                ),
            )

        if config.generation.timeout_seconds is not None:
            return await asyncio.wait_for(call(), timeout=config.generation.timeout_seconds)
        return await call()

    async def _invoke_hybrid(
        self,
        provider: ModelProvider,
        case: DatasetCase,
        config: ExperimentConfig,
        evaluator: Evaluator,
    ) -> StructuredOutputResult:
        """Execute the evaluator's declarative stages in order.

        choice / choice_multi stages go through provider.score_choices (KV
        prefix reuse applies), generation stages through
        provider.structured_output. Performance is aggregated across stages:
        sequential wall time, summed tokens.
        """
        stages: list[dict[str, Any]] = list(getattr(evaluator, "stages", []) or [])

        async def call() -> StructuredOutputResult:
            stage_outputs: dict[str, dict[str, Any]] = {}
            total_latency_ms = 0.0
            total_input_tokens = 0
            total_output_tokens = 0
            ttft_ms: float | None = None
            for stage in stages:
                kind: str = stage["kind"]
                template_id: str = stage["prompt_template_id"]
                parse_error: str | None = None
                if kind in ("choice", "choice_multi"):
                    options = list(stage.get("options", []))
                    variables: dict[str, Any] = {
                        "input": case.input,
                        "options": "\n".join(f"- {option}" for option in options),
                    }
                    if kind == "choice":
                        messages = self._prompt_renderer.render(template_id, variables)
                        result = await provider.score_choices(
                            messages,
                            options,
                            config.generation,
                            temperature=stage.get("choice_temperature"),
                        )
                        parsed: Any = result.parsed
                    else:
                        question_variable = stage.get("question_variable", "candidate")
                        decisions: list[dict[str, Any]] = []
                        for question in stage.get("questions", []):
                            variables[question_variable] = question
                            messages = self._prompt_renderer.render(template_id, variables)
                            result = await provider.score_choices(
                                messages,
                                options,
                                config.generation,
                                temperature=stage.get("choice_temperature"),
                            )
                            stage_parsed = (
                                result.parsed if isinstance(result.parsed, dict) else {}
                            )
                            decisions.append(
                                {
                                    "candidate": question,
                                    "predicted": stage_parsed.get("predicted"),
                                    "probabilities": stage_parsed.get("probabilities", {}),
                                    "option_logprobs": stage_parsed.get(
                                        "option_logprobs", {}
                                    ),
                                }
                            )
                        parsed = {"decisions": decisions}
                else:  # generation
                    messages = self._prompt_renderer.render(
                        template_id, {"input": case.input}
                    )
                    result = await provider.structured_output(
                        messages, config.generation
                    )
                    parsed = result.parsed
                    parse_error = result.parse_error
                stage_outputs[stage["id"]] = {
                    "kind": kind,
                    "parsed": parsed,
                    "parse_error": parse_error,
                }
                performance = result.performance
                total_latency_ms += performance.total_latency_ms or 0.0
                total_input_tokens += performance.input_tokens or 0
                total_output_tokens += performance.output_tokens or 0
                if ttft_ms is None:
                    ttft_ms = performance.ttft_ms
            combined: dict[str, Any] = {"stages": stage_outputs}
            return StructuredOutputResult(
                raw_text=json.dumps(combined, ensure_ascii=False),
                parsed=combined,
                parse_error=None,
                performance=PerformanceMetrics(
                    total_latency_ms=total_latency_ms,
                    ttft_ms=ttft_ms,
                    input_tokens=total_input_tokens,
                    output_tokens=total_output_tokens,
                    tokens_per_second=None,
                    peak_memory_mb=None,
                ),
            )

        if config.generation.timeout_seconds is not None:
            return await asyncio.wait_for(call(), timeout=config.generation.timeout_seconds)
        return await call()
