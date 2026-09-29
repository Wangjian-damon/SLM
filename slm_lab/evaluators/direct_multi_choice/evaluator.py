"""Direct multi-choice evaluator: N closed questions per case (SemIf-style).

Set-membership decisions — e.g. "which tools apply?" — are decomposed into
one binary (or closed-set) question per candidate. The runner asks each
question via provider.score_choices (one forward pass each, sharing the
prompt prefix through the KV cache) and hands this evaluator the combined
output:

    parsed = {"decisions": [{"candidate": str, "predicted": str,
                             "probabilities": {option: float}}, ...]}

The evaluator derives the predicted set (candidates answered with the
positive label) and compares it against the golden set.

Config (experiment.evaluator_config):
    questions: list[str]        # candidate items, rendered via {question_variable}
    options: list[str]          # per-question label set, e.g. ["no", "yes"]
    expected_field: str         # key inside case.expected holding the golden set
    question_variable: str = "candidate"   # template variable receiving the question
    positive_label: str = "yes" # option that means "member of the set"
    choice_temperature: float   # optional; consumed by the runner/provider

Metrics reuse the semantic_router tool names (tool_precision / tool_recall /
tool_f1 / tool_set_exact_match) so reports compare the two output paths
directly. Like direct_choice, the only failure mode is a wrong decision —
no JSON parsing is involved.
"""

from typing import Any

from slm_lab.core.domain.dataset import DatasetCase
from slm_lab.core.domain.evaluation import EvaluationResult
from slm_lab.core.errors import ErrorCategory
from slm_lab.core.evaluation.base import Evaluator
from slm_lab.core.ports.provider import StructuredOutputResult
from slm_lab.evaluators.semantic_router.evaluator import _set_metrics, normalize_text


class DirectMultiChoiceEvaluator(Evaluator):
    evaluator_id = "direct_multi_choice"
    output_kind = "choice_multi"

    options: list[str]  # narrowed from Evaluator: always set for choice evaluators

    def __init__(
        self,
        questions: list[str],
        options: list[str],
        expected_field: str,
        question_variable: str = "candidate",
        positive_label: str = "yes",
        choice_temperature: float | None = None,
    ) -> None:
        self.questions = [str(question).strip() for question in questions]
        if len(self.questions) < 1:
            raise ValueError("direct_multi_choice requires at least 1 question")
        if len(set(self.questions)) != len(self.questions):
            raise ValueError("direct_multi_choice questions must be unique")
        cleaned_options = [str(option).strip() for option in options]
        if len(set(cleaned_options)) != len(cleaned_options) or len(cleaned_options) < 2:
            raise ValueError("direct_multi_choice options must be unique and >= 2")
        if positive_label not in cleaned_options:
            raise ValueError(
                f"positive_label '{positive_label}' must be among the options"
            )
        self.options = cleaned_options
        self._expected_field = expected_field
        self.question_variable = question_variable
        self.positive_label = positive_label
        self.choice_temperature = choice_temperature

    def evaluate(
        self, case: DatasetCase, output: StructuredOutputResult
    ) -> EvaluationResult:
        parsed = output.parsed
        if not isinstance(parsed, dict) or not isinstance(parsed.get("decisions"), list):
            return EvaluationResult(
                score=None,
                passed=False,
                metrics={},
                error_category=ErrorCategory.MODEL_ERROR,
                detail=(
                    "multi-choice output is malformed: expected "
                    "{'decisions': [{candidate, predicted, probabilities}]} "
                    "from score_choices"
                ),
                extra={"predicted": parsed},
            )

        by_candidate = self._decisions_by_candidate(parsed["decisions"])
        if by_candidate is None:
            return self._malformed()

        predicted_set = {
            candidate
            for candidate, decision in by_candidate.items()
            if decision["predicted"] == self.positive_label
        }
        expected = case.expected.get(self._expected_field)
        expected_set = (
            {normalize_text(item, ["unicode", "whitespace"]) for item in expected}
            if isinstance(expected, list)
            else None
        )
        extra: dict[str, Any] = {
            "decisions": parsed["decisions"],
            "predicted_set": sorted(predicted_set),
            "expected": expected,
        }

        if expected_set is None:
            # Data defect signal: N/A, not a model failure.
            extra["field_mismatches"] = [
                f"expected.{self._expected_field} missing or not a list"
            ]
            return EvaluationResult(
                score=None,
                passed=False,
                metrics={},
                error_category=None,
                detail=f"expected.{self._expected_field} missing or not a list",
                extra=extra,
            )

        set_metrics = _set_metrics(predicted_set, expected_set)
        metrics: dict[str, float | None] = {
            "tool_precision": set_metrics["precision"],
            "tool_recall": set_metrics["recall"],
            "tool_f1": set_metrics["f1"],
            "tool_set_exact_match": set_metrics["exact_match"],
        }
        extra["missing_tools"] = sorted(expected_set - predicted_set)
        extra["extra_tools"] = sorted(predicted_set - expected_set)
        passed = metrics["tool_set_exact_match"] == 1.0
        return EvaluationResult(
            score=metrics["tool_set_exact_match"],
            passed=passed,
            metrics=metrics,
            error_category=None if passed else ErrorCategory.TOOL_SELECTION_ERROR,
            detail=(
                "correct"
                if passed
                else (
                    f"tools: missing {sorted(expected_set - predicted_set)}, "
                    f"extra {sorted(predicted_set - expected_set)}"
                )
            ),
            extra=extra,
        )

    def _decisions_by_candidate(
        self, decisions: list[Any]
    ) -> dict[str, dict[str, Any]] | None:
        """Validated {normalized candidate -> decision}; None if malformed."""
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
            if predicted not in self.options:
                return None
            by_candidate[key] = {**item, "predicted": predicted}
        if set(by_candidate) != {
            normalize_text(question, ["unicode", "whitespace"])
            for question in self.questions
        }:
            return None
        return by_candidate

    def _malformed(self) -> EvaluationResult:
        return EvaluationResult(
            score=None,
            passed=False,
            metrics={},
            error_category=ErrorCategory.MODEL_ERROR,
            detail=(
                "multi-choice decisions malformed: every candidate must map to "
                "exactly one valid option with probabilities"
            ),
            extra={},
        )
