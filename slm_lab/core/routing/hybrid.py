"""Hybrid router building blocks shared by the evaluator, the runner and the
serving layer.

Note: the 8-way primary-tool distribution is saturated (argmax confidence
~1.0 at T=1, NLL 0), so its reported confidence cannot be calibrated
further; use the binary stage when a meaningful tools confidence is
required.

Pure functions and one executor over the provider/prompt-renderer ports —
no adapter imports, so core stays business- and runtime-agnostic.
"""

import asyncio
from typing import Any

from slm_lab.core.domain.metrics import PerformanceMetrics
from slm_lab.core.ports.prompt import PromptRenderer
from slm_lab.core.ports.provider import ModelProvider

_STAGE_KINDS = ("choice", "choice_multi", "generation")


def validate_stages(stages: list[dict[str, Any]]) -> None:
    """Raise ValueError unless every stage is well-formed and uniquely keyed."""
    if not stages:
        raise ValueError("hybrid router requires at least one stage")
    seen: set[str] = set()
    for stage in stages:
        if stage.get("kind") not in _STAGE_KINDS:
            raise ValueError(
                f"stage {stage.get('id')!r}: kind must be one of {_STAGE_KINDS}"
            )
        stage_id = stage.get("id")
        if not stage_id or stage_id in seen:
            raise ValueError(f"stage ids must be non-empty and unique: {stage_id!r}")
        seen.add(stage_id)


def normalize_decisions(
    decisions: list[Any], options: list[str], questions: list[str]
) -> dict[str, dict[str, Any]] | None:
    """Validated {normalized candidate -> decision}; None if malformed."""
    from slm_lab.core.text_norm import normalize_text

    by_candidate: dict[str, dict[str, Any]] = {}
    for item in decisions:
        if not isinstance(item, dict):
            return None
        candidate = item.get("candidate")
        predicted = item.get("predicted")
        if (
            not isinstance(candidate, str)
            or not isinstance(predicted, str)
            or not isinstance(item.get("probabilities"), dict)
        ):
            return None
        key = normalize_text(candidate, ["unicode", "whitespace"])
        if key in by_candidate:
            return None
        if predicted not in options:
            return None
        by_candidate[key] = {**item, "predicted": predicted}
    if set(by_candidate) != {
        normalize_text(question, ["unicode", "whitespace"]) for question in questions
    }:
        return None
    return by_candidate


def predicted_set(
    by_candidate: dict[str, dict[str, Any]],
    positive_label: str,
    primary_by_argmax: bool,
    positive_threshold: float | None,
) -> set[str]:
    """Membership decision over per-candidate probabilities.

    Default: the per-question predicted label is the vote. With
    primary_by_argmax the top P(positive_label) candidate is always in the
    set (a discrimination the readout is strong at), and remaining
    candidates join only above positive_threshold — this counters the
    yes-bias of binary membership framing.
    """
    if not primary_by_argmax and positive_threshold is None:
        return {
            candidate
            for candidate, decision in by_candidate.items()
            if decision["predicted"] == positive_label
        }
    probabilities = {
        candidate: float(decision["probabilities"].get(positive_label, 0.0))
        for candidate, decision in by_candidate.items()
    }
    if not primary_by_argmax:
        if positive_threshold is None:
            raise ValueError("positive_threshold is required without argmax primary")
        return {
            candidate
            for candidate, probability in probabilities.items()
            if probability >= positive_threshold
        }
    primary = max(probabilities, key=lambda candidate: probabilities[candidate])
    members = {primary}
    if positive_threshold is not None:
        members |= {
            candidate
            for candidate, probability in probabilities.items()
            if candidate != primary and probability >= positive_threshold
        }
    return members


async def execute_stage(
    provider: ModelProvider,
    prompt_renderer: PromptRenderer,
    case_input: str,
    stage: dict[str, Any],
    generation_params: Any = None,
) -> tuple[Any, str | None, PerformanceMetrics]:
    """Run one stage for one input: a readout, a membership question set, or
    a generation. Returns (parsed, parse_error, performance)."""
    kind: str = stage["kind"]
    template_id: str = stage["prompt_template_id"]
    parse_error: str | None = None
    if kind in ("choice", "choice_multi"):
        options = list(stage.get("options", []))
        variables: dict[str, Any] = {
            "input": case_input,
            "options": "\n".join(f"- {option}" for option in options),
        }
        if kind == "choice":
            messages = prompt_renderer.render(template_id, variables)
            result = await provider.score_choices(
                messages,
                options,
                generation_params,
                temperature=stage.get("choice_temperature"),
            )
            parsed: Any = result.parsed
        else:
            question_variable = stage.get("question_variable", "candidate")
            decisions: list[dict[str, Any]] = []
            for question in stage.get("questions", []):
                variables[question_variable] = question
                messages = prompt_renderer.render(template_id, variables)
                result = await provider.score_choices(
                    messages,
                    options,
                    generation_params,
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
                        "option_logprobs": stage_parsed.get("option_logprobs", {}),
                    }
                )
            parsed = {"decisions": decisions}
    else:  # generation
        messages = prompt_renderer.render(template_id, {"input": case_input})
        result = await provider.structured_output_shared(messages, generation_params)
        parsed = result.parsed
        parse_error = result.parse_error
    return parsed, parse_error, result.performance


def merge_stage_results(
    stages: list[dict[str, Any]],
    stage_results: dict[str, dict[str, Any]],
) -> tuple[dict[str, Any], list[str]]:
    """Merge stage outputs into the router JSON shape.

    stage_results maps stage id -> {"kind", "parsed", "parse_error"} as
    stored in traces. Returns (merged, merge_errors).
    """
    merged: dict[str, Any] = {}
    errors: list[str] = []
    for stage in stages:
        stage_id = stage["id"]
        stage_result = stage_results.get(stage_id)
        if stage_result is None:
            errors.append(f"{stage_id}: no stage result")
            continue
        parsed = stage_result.get("parsed")
        field = stage.get("field", stage_id)
        if stage["kind"] == "choice":
            if isinstance(parsed, dict) and isinstance(parsed.get("predicted"), str):
                # wrap_as_list adapts a single-label stage to set-valued
                # fields (e.g. the primary-tool readout feeding
                # candidate_tools).
                merged[field] = (
                    [parsed["predicted"]] if stage.get("wrap_as_list") else parsed["predicted"]
                )
            else:
                errors.append(f"{stage_id}: missing predicted label")
        elif stage["kind"] == "choice_multi":
            raw_decisions = (
                parsed.get("decisions") if isinstance(parsed, dict) else []
            )
            decisions = normalize_decisions(
                list(raw_decisions or []),
                list(stage.get("options", [])),
                list(stage.get("questions", [])),
            )
            if decisions is None:
                errors.append(f"{stage_id}: malformed decisions")
                continue
            merged[field] = sorted(
                predicted_set(
                    decisions,
                    positive_label=str(stage.get("positive_label", "yes")),
                    primary_by_argmax=bool(stage.get("primary_by_argmax", False)),
                    positive_threshold=stage.get("positive_threshold"),
                )
            )
        else:  # generation
            if isinstance(parsed, dict):
                merged[field] = parsed
            else:
                # Lenient: extraction failure degrades to empty and shows up
                # in the entity metrics instead of failing the case.
                merged[field] = {}
    return merged, errors




class HybridRouter:
    """Serving-side hybrid router: executes the configured stages for one
    question and returns the merged decision with per-field confidence.

    Stateless beyond the injected provider/renderer — no trace or experiment
    persistence. Sequential per question; batch callers should drive this
    stage-major themselves (same-family prompts back to back) to benefit
    from the provider's prefix cache.
    """

    def __init__(
        self,
        stages: list[dict[str, Any]],
        prompt_renderer: PromptRenderer,
        provider: ModelProvider,
        model_id: str,
        generation_params: Any = None,
        timeout_seconds: float | None = None,
    ) -> None:
        validate_stages(stages)
        self.stages = stages
        self._prompt_renderer = prompt_renderer
        self._provider = provider
        self._model_id = model_id
        self._generation_params = generation_params
        self._timeout_seconds = timeout_seconds

    async def route(self, question: str) -> dict[str, Any]:
        return (await self.route_batch([question]))[0]

    async def route_batch(self, questions: list[str]) -> list[dict[str, Any]]:
        """Route a batch of questions STAGE-MAJOR: every question of one
        stage before the next stage starts.

        Consecutive prompts within a stage share their head, so the
        provider's prefix cache serves the family as one warm prefill plus
        per-question suffixes — several times the throughput of
        per-question routing on large batches. Results keep the input
        order; a failed (stage, question) call degrades only that stage.
        """
        import time

        stage_results: dict[int, dict[str, dict[str, Any]]] = {
            index: {} for index in range(len(questions))
        }
        stage_errors: dict[int, list[str]] = {index: [] for index in range(len(questions))}
        latency: dict[int, float] = {index: 0.0 for index in range(len(questions))}

        for stage in self.stages:
            for index, question in enumerate(questions):
                start = time.perf_counter()
                try:
                    coro = execute_stage(
                        self._provider,
                        self._prompt_renderer,
                        question,
                        stage,
                        self._generation_params,
                    )
                    if self._timeout_seconds is not None:
                        parsed, parse_error, _ = await asyncio.wait_for(
                            coro, timeout=self._timeout_seconds
                        )
                    else:
                        parsed, parse_error, _ = await coro
                except Exception as exc:
                    stage_results[index][stage["id"]] = {
                        "kind": stage["kind"],
                        "parsed": None,
                        "parse_error": f"{type(exc).__name__}: {exc}",
                    }
                    stage_errors[index].append(
                        f"{stage['id']}: {type(exc).__name__}: {exc}"
                    )
                    continue
                stage_results[index][stage["id"]] = {
                    "kind": stage["kind"],
                    "parsed": parsed,
                    "parse_error": parse_error,
                }
                latency[index] += (time.perf_counter() - start) * 1000.0

        results: list[dict[str, Any]] = []
        for index, question in enumerate(questions):
            merged, merge_errors = merge_stage_results(
                self.stages, stage_results[index]
            )
            errors = stage_errors[index] + merge_errors
            results.append(
                {
                    "model_id": self._model_id,
                    "input": question,
                    "decision": merged,
                    "confidence": self._confidence(stage_results[index]),
                    "stage_errors": errors,
                    "latency_ms": round(latency[index], 1),
                }
            )
        return results

    def _confidence(
        self, stage_results: dict[str, dict[str, Any]]
    ) -> dict[str, dict[str, float]]:
        confidence: dict[str, dict[str, float]] = {}
        for stage in self.stages:
            stage_result = stage_results.get(stage["id"]) or {}
            parsed = stage_result.get("parsed")
            if stage["kind"] == "choice" and isinstance(parsed, dict):
                probabilities = parsed.get("probabilities")
                if isinstance(probabilities, dict):
                    confidence[stage["id"]] = {
                        str(k): float(v) for k, v in probabilities.items()
                    }
            elif stage["kind"] == "choice_multi" and isinstance(parsed, dict):
                for item in parsed.get("decisions", []):
                    if isinstance(item.get("probabilities"), dict):
                        confidence[f"{stage['id']}:{item.get('candidate')}"] = {
                            str(k): float(v)
                            for k, v in item["probabilities"].items()
                        }
        return confidence
