"""Structured output evaluator.

Metrics (per case):
- json_valid: 1.0 when the output parsed to JSON at all
- schema_compliance: 1.0 when required fields, their types and enum constraints hold
- required_fields_ratio: fraction of required fields present (None when none configured)
- enum_accuracy: fraction of enum-constrained fields with an allowed value
  (None when none configured)

Config (experiment.evaluator_config):
    required_fields: list[str]
    field_types: dict[str, str]         # object|array|string|number|boolean
    enums: dict[str, list]              # field -> allowed values
"""

from typing import Any

from slm_lab.core.domain.dataset import DatasetCase
from slm_lab.core.domain.evaluation import EvaluationResult
from slm_lab.core.errors import ErrorCategory
from slm_lab.core.evaluation.base import Evaluator, check_type
from slm_lab.core.json_utils import parse_json_lenient
from slm_lab.core.ports.provider import StructuredOutputResult


class StructuredOutputEvaluator(Evaluator):
    evaluator_id = "structured_output"

    def __init__(
        self,
        required_fields: list[str] | None = None,
        field_types: dict[str, str] | None = None,
        enums: dict[str, list[Any]] | None = None,
    ) -> None:
        self._required_fields = required_fields or []
        self._field_types = field_types or {}
        self._enums = enums or {}

    def evaluate(
        self, case: DatasetCase, output: StructuredOutputResult
    ) -> EvaluationResult:
        # Model stage already attempted a lenient parse; retry defensively so
        # the evaluator is usable standalone.
        parsed = output.parsed
        if parsed is None and output.raw_text is not None:
            parsed, _ = parse_json_lenient(output.raw_text)

        json_valid = parsed is not None
        checks: list[tuple[bool, str, ErrorCategory | None]] = []
        metrics: dict[str, float | None] = {
            "json_valid": 1.0 if json_valid else 0.0,
            "schema_compliance": 0.0,
            "required_fields_ratio": None,
            "enum_accuracy": None,
        }
        parsed_dict: dict[str, Any] | None = None

        if not json_valid:
            checks.append((False, "output is not valid JSON", ErrorCategory.INVALID_JSON))
        elif not isinstance(parsed, dict):
            detail = f"expected a JSON object, got {type(parsed).__name__}"
            checks.append((False, detail, ErrorCategory.SCHEMA_ERROR))
        else:
            parsed_dict = parsed

        if parsed_dict is not None and self._required_fields:
            present = [field for field in self._required_fields if field in parsed_dict]
            metrics["required_fields_ratio"] = len(present) / len(self._required_fields)
            for field in self._required_fields:
                if field not in parsed_dict:
                    checks.append(
                        (False, f"missing required field: {field}", ErrorCategory.SCHEMA_ERROR)
                    )

        if isinstance(parsed_dict, dict):
            for field, expected_type in self._field_types.items():
                if field not in parsed_dict:
                    continue  # absence is reported by required fields
                if not check_type(parsed_dict[field], expected_type):
                    checks.append(
                        (
                            False,
                            f"field '{field}' should be {expected_type}, "
                            f"got {type(parsed_dict[field]).__name__}",
                            ErrorCategory.SCHEMA_ERROR,
                        )
                    )

        enum_ok: float | None = None
        if isinstance(parsed_dict, dict) and self._enums:
            passed_enums = 0
            for field, allowed in self._enums.items():
                value = parsed_dict.get(field)
                if isinstance(value, str) and value in allowed:
                    passed_enums += 1
                else:
                    checks.append(
                        (
                            False,
                            f"field '{field}' value {value!r} not in allowed values {allowed!r}",
                            ErrorCategory.SCHEMA_ERROR,
                        )
                    )
            enum_ok = passed_enums / len(self._enums)
            metrics["enum_accuracy"] = enum_ok

        metrics["schema_compliance"] = 1.0 if all(ok for ok, _, _ in checks) else 0.0

        failed = [detail for ok, detail, _ in checks if not ok]
        passed = not failed
        category = next((cat for _, _, cat in checks if cat is not None), None)
        score = (
            1.0
            if passed
            else (len(checks) - len(failed)) / len(checks)
        )

        return EvaluationResult(
            score=score,
            passed=passed,
            metrics=metrics,
            error_category=None if passed else (category or ErrorCategory.UNKNOWN),
            detail="all checks passed" if passed else "; ".join(failed[:5]),
        )
