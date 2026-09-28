"""Direct-choice evaluator (direct logit readout, SemIf-style).

The runner obtains the output via provider.score_choices: one forward pass
reads the option distribution straight from logits — no generated answer, no
JSON parsing. This evaluator compares the argmax option against the golden
label. The full distribution is kept in `extra` for calibration analysis.

Config (experiment.evaluator_config):
    options: list[str]        # closed option set, rendered into the prompt
    expected_field: str = "label"   # key inside case.expected

Unlike the generative path this cannot fail with INVALID_JSON/SCHEMA_ERROR:
the only failure mode is picking the wrong option (CLASSIFICATION_ERROR).
"""

from typing import Any

from slm_lab.core.domain.dataset import DatasetCase
from slm_lab.core.domain.evaluation import EvaluationResult
from slm_lab.core.errors import ErrorCategory
from slm_lab.core.evaluation.base import Evaluator
from slm_lab.core.ports.provider import StructuredOutputResult
from slm_lab.evaluators.semantic_router.evaluator import normalize_text


class DirectChoiceEvaluator(Evaluator):
    evaluator_id = "direct_choice"
    output_kind = "choice"

    options: list[str]  # narrowed from Evaluator: always set for choice evaluators

    def __init__(
        self,
        options: list[str],
        expected_field: str = "label",
        choice_temperature: float | None = None,
    ) -> None:
        """`choice_temperature` is consumed by the runner/provider (softmax
        temperature over option logprobs) and accepted here only so the
        evaluator_config can carry it as one auditable dict."""
        cleaned = [str(option).strip() for option in options]
        if len(cleaned) < 2:
            raise ValueError("direct_choice requires at least 2 options")
        if len(set(cleaned)) != len(cleaned):
            raise ValueError("direct_choice options must be unique")
        self.options = cleaned
        self._expected_field = expected_field
        self.choice_temperature = choice_temperature

    def evaluate(
        self, case: DatasetCase, output: StructuredOutputResult
    ) -> EvaluationResult:
        parsed = output.parsed
        if not isinstance(parsed, dict) or not isinstance(
            parsed.get("probabilities"), dict
        ):
            return EvaluationResult(
                score=None,
                passed=False,
                metrics={"accuracy": None},
                error_category=ErrorCategory.MODEL_ERROR,
                detail=(
                    "choice output is malformed: expected "
                    "{'predicted': str, 'probabilities': dict} from score_choices"
                ),
                extra={"predicted": parsed},
            )

        probabilities: dict[str, float] = {
            str(option): float(prob)
            for option, prob in parsed["probabilities"].items()
        }
        predicted = parsed.get("predicted")
        expected = case.expected.get(self._expected_field)

        metrics: dict[str, float | None] = {
            "top1_probability": max(probabilities.values(), default=None),
            "top2_margin": self._top2_margin(probabilities),
        }
        extra: dict[str, Any] = {
            "probabilities": probabilities,
            "predicted": predicted,
            "expected": expected,
        }

        if expected is None:
            # Data defect signal (contract §2): N/A, not a model failure.
            metrics["accuracy"] = None
            extra["field_mismatches"] = [
                f"expected.{self._expected_field} missing from golden answer"
            ]
            return EvaluationResult(
                score=None,
                passed=False,
                metrics=metrics,
                error_category=None,
                detail=f"expected.{self._expected_field} missing from golden answer",
                extra=extra,
            )

        expected_label = normalize_text(str(expected), ["unicode", "whitespace"])
        option_labels = {
            normalize_text(option, ["unicode", "whitespace"]) for option in self.options
        }
        if expected_label not in option_labels:
            # Golden answer outside the declared option set: config defect.
            metrics["accuracy"] = None
            extra["field_mismatches"] = [
                f"expected '{expected}' is not among the declared options"
            ]
            return EvaluationResult(
                score=None,
                passed=False,
                metrics=metrics,
                error_category=None,
                detail=f"expected '{expected}' is not among the declared options",
                extra=extra,
            )

        predicted_label = (
            normalize_text(str(predicted), ["unicode", "whitespace"])
            if isinstance(predicted, str)
            else None
        )
        correct = predicted_label == expected_label
        metrics["accuracy"] = 1.0 if correct else 0.0
        return EvaluationResult(
            score=metrics["accuracy"],
            passed=correct,
            metrics=metrics,
            error_category=None if correct else ErrorCategory.CLASSIFICATION_ERROR,
            detail=(
                "correct"
                if correct
                else f"expected '{expected}', predicted '{predicted}'"
            ),
            extra=extra,
        )

    @staticmethod
    def _top2_margin(probabilities: dict[str, float]) -> float | None:
        if len(probabilities) < 2:
            return None
        top_two = sorted(probabilities.values(), reverse=True)[:2]
        return top_two[0] - top_two[1]
