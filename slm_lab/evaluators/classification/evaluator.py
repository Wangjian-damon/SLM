"""Classification evaluator.

Per case: predict a label, compare with expected.
Aggregate accuracy / precision / recall / F1 (macro + per-class) are computed
by the benchmark report from the per-case `extra` predictions.

Config (experiment.evaluator_config):
    label_field: str = "label"          # key inside case.expected
    classes: list[str] | None           # when set, predictions outside classes fail

Accepted prediction shapes: a bare JSON string ("billing") or an object
containing the label field ({"label": "billing"}).
"""

from slm_lab.core.domain.dataset import DatasetCase
from slm_lab.core.domain.evaluation import EvaluationResult
from slm_lab.core.errors import ErrorCategory
from slm_lab.core.evaluation.base import Evaluator
from slm_lab.core.json_utils import parse_json_lenient
from slm_lab.core.ports.provider import StructuredOutputResult


class ClassificationEvaluator(Evaluator):
    evaluator_id = "classification"

    def __init__(self, label_field: str = "label", classes: list[str] | None = None) -> None:
        self._label_field = label_field
        self._classes = set(classes) if classes else None

    def evaluate(
        self, case: DatasetCase, output: StructuredOutputResult
    ) -> EvaluationResult:
        parsed = output.parsed
        if parsed is None and output.raw_text is not None:
            parsed, _ = parse_json_lenient(output.raw_text)

        predicted = self._extract_label(parsed)
        expected = case.expected.get(self._label_field)
        json_valid = parsed is not None

        metrics: dict[str, float | None] = {"accuracy": 1.0 if predicted == expected else 0.0}
        extra: dict[str, object] = {
            "predicted": predicted,
            "expected": expected,
        }

        if predicted is None:
            category = (
                ErrorCategory.INVALID_JSON if not json_valid
                else ErrorCategory.CLASSIFICATION_ERROR
            )
            detail = (
                "no label could be extracted from model output"
                if json_valid
                else "output is not valid JSON"
            )
            return EvaluationResult(
                score=0.0,
                passed=False,
                metrics=metrics,
                error_category=category,
                detail=detail,
                extra=extra
            )

        if self._classes is not None and predicted not in self._classes:
            return EvaluationResult(
                score=0.0,
                passed=False,
                metrics=metrics,
                error_category=ErrorCategory.CLASSIFICATION_ERROR,
                detail=f"predicted label '{predicted}' is not a known class",
                extra=extra
            )

        passed = predicted == expected
        return EvaluationResult(
            score=1.0 if passed else 0.0,
            passed=passed,
            metrics=metrics,
            error_category=None if passed else ErrorCategory.CLASSIFICATION_ERROR,
            detail="correct" if passed else f"expected '{expected}', predicted '{predicted}'",
            extra=extra
        )

    def _extract_label(self, parsed: object) -> str | None:
        if isinstance(parsed, str):
            return parsed.strip()
        if isinstance(parsed, dict):
            value = parsed.get(self._label_field)
            if isinstance(value, str):
                return value.strip()
        return None
