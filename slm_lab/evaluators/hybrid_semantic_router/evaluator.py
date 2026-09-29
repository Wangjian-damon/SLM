"""Hybrid semantic router: direct readout where it wins, generation where it must.

Composes the router output from declarative stages and evaluates the merged
result under the full semantic_router metric contract:

- kind "choice": one closed-set readout per case (intent / domain / stage)
- kind "choice_multi": per-candidate membership readouts (candidate_tools)
- kind "generation": short focused extraction (entities) — the one stage
  that still generates

The runner executes the stages and hands this evaluator
{"stages": {stage_id: {"kind", "parsed", "parse_error"}}}; evaluate() merges
the stage results into the router JSON shape and delegates to
SemanticRouterEvaluator, so every contract metric (intent/domain/stage
accuracy, entity P/R/F1/EM, tool P/R/F1/EM, strict) is comparable 1:1 with
the generative path.

Config (experiment.evaluator_config):
    stages: list[dict]; stage ids double as router field names:
      {"id": "intent", "kind": "choice", "prompt_template_id": "...",
       "options": [...], "choice_temperature": 5.54}
      {"id": "candidate_tools", "kind": "choice_multi",
       "prompt_template_id": "...", "questions": [...], "options": ["no","yes"],
       "question_variable": "candidate", "positive_label": "yes",
       "primary_by_argmax": true, "positive_threshold": 0.95,
       "choice_temperature": 8.20}
      {"id": "entities", "kind": "generation", "prompt_template_id": "..."}

    required_fields / field_types / enums: passed through to the underlying
    SemanticRouterEvaluator (contract v1.0 defaults when omitted).
"""

import json
from typing import Any

from slm_lab.core.domain.dataset import DatasetCase
from slm_lab.core.domain.evaluation import EvaluationResult
from slm_lab.core.errors import ErrorCategory
from slm_lab.core.evaluation.base import Evaluator
from slm_lab.core.ports.provider import StructuredOutputResult
from slm_lab.evaluators.direct_multi_choice.evaluator import DirectMultiChoiceEvaluator
from slm_lab.evaluators.semantic_router.evaluator import SemanticRouterEvaluator

_STAGE_KINDS = ("choice", "choice_multi", "generation")


class HybridSemanticRouterEvaluator(Evaluator):
    evaluator_id = "hybrid_semantic_router"
    output_kind = "hybrid"

    def __init__(
        self,
        stages: list[dict[str, Any]],
        required_fields: list[str] | None = None,
        field_types: dict[str, str] | None = None,
        enums: dict[str, list[Any]] | None = None,
    ) -> None:
        if not stages:
            raise ValueError("hybrid_semantic_router requires at least one stage")
        seen: set[str] = set()
        self._multi_by_stage: dict[str, DirectMultiChoiceEvaluator] = {}
        for stage in stages:
            if stage.get("kind") not in _STAGE_KINDS:
                raise ValueError(
                    f"stage {stage.get('id')!r}: kind must be one of {_STAGE_KINDS}"
                )
            stage_id = stage.get("id")
            if not stage_id or stage_id in seen:
                raise ValueError(
                    f"stage ids must be non-empty and unique: {stage_id!r}"
                )
            seen.add(stage_id)
            if stage["kind"] == "choice_multi":
                self._multi_by_stage[stage_id] = DirectMultiChoiceEvaluator(
                    questions=list(stage["questions"]),
                    options=list(stage["options"]),
                    expected_field=str(stage.get("field", stage_id)),
                    question_variable=str(stage.get("question_variable", "candidate")),
                    positive_label=str(stage.get("positive_label", "yes")),
                    choice_temperature=stage.get("choice_temperature"),
                    primary_by_argmax=bool(stage.get("primary_by_argmax", False)),
                    positive_threshold=stage.get("positive_threshold"),
                )
        self.stages = stages
        # The merged output is judged under the unchanged semantic-router
        # contract, so numbers compare 1:1 with the generative path.
        self._semantic = SemanticRouterEvaluator(
            required_fields=required_fields,
            field_types=field_types,
            enums=enums,
        )

    def evaluate(
        self, case: DatasetCase, output: StructuredOutputResult
    ) -> EvaluationResult:
        parsed = output.parsed
        stages = parsed.get("stages") if isinstance(parsed, dict) else None
        if not isinstance(stages, dict) or set(stages) != {s["id"] for s in self.stages}:
            return EvaluationResult(
                score=None,
                passed=False,
                metrics={},
                error_category=ErrorCategory.MODEL_ERROR,
                detail="hybrid output malformed: expected all stage results",
                extra={"predicted": parsed},
            )

        merged, merge_errors = self._merge(stages)
        if merge_errors:
            return EvaluationResult(
                score=None,
                passed=False,
                metrics={},
                error_category=ErrorCategory.MODEL_ERROR,
                detail=f"stage merge failed: {'; '.join(merge_errors)}",
                extra={"stages": stages},
            )

        merged_output = StructuredOutputResult(
            raw_text=json.dumps(merged, ensure_ascii=False),
            parsed=merged,
        )
        result = self._semantic.evaluate(case, merged_output)
        result.extra["merged_output"] = merged
        return result

    def _merge(
        self, stages: dict[str, dict[str, Any]]
    ) -> tuple[dict[str, Any], list[str]]:
        merged: dict[str, Any] = {}
        errors: list[str] = []
        for stage in self.stages:
            stage_id = stage["id"]
            stage_result = stages[stage_id]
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
                multi = self._multi_by_stage[stage_id]
                raw_decisions = (
                    parsed.get("decisions") if isinstance(parsed, dict) else []
                )
                decisions = DirectMultiChoiceEvaluator.normalize_decisions(
                    list(raw_decisions or []),
                    multi.options,
                    multi.questions,
                )
                if decisions is None:
                    errors.append(f"{stage_id}: malformed decisions")
                    continue
                merged[field] = sorted(multi.predicted_set(decisions))
            else:  # generation
                if isinstance(parsed, dict):
                    merged[field] = parsed
                else:
                    # Lenient: extraction failure degrades to empty and shows
                    # up in the entity metrics instead of failing the case.
                    merged[field] = {}
        return merged, errors
