"""Semantic Router evaluator: structural gate + golden-answer semantic scoring.

Contract: docs/semantic-router-metric-contract.md (v1.0). The structural gate
reuses StructuredOutputEvaluator; this evaluator adds deterministic comparison
against DatasetCase.expected for intent/domain/stage, entities (flattened
key-value sets) and candidate_tools (order-insensitive sets).

Primary error category priority (trace stores one value):
INVALID_JSON > SCHEMA_ERROR > CLASSIFICATION_ERROR > ENTITY_ERROR > TOOL_SELECTION_ERROR
Full mismatch detail lives in EvaluationResult.extra.
"""

import unicodedata
from typing import Any

from slm_lab.core.domain.dataset import DatasetCase
from slm_lab.core.domain.evaluation import EvaluationResult
from slm_lab.core.errors import ErrorCategory
from slm_lab.core.evaluation.base import Evaluator
from slm_lab.core.json_utils import parse_json_lenient
from slm_lab.core.ports.provider import StructuredOutputResult
from slm_lab.evaluators.structured_output.evaluator import StructuredOutputEvaluator

_CATEGORY_PRIORITY = [
    ErrorCategory.INVALID_JSON,
    ErrorCategory.SCHEMA_ERROR,
    ErrorCategory.CLASSIFICATION_ERROR,
    ErrorCategory.ENTITY_ERROR,
    ErrorCategory.TOOL_SELECTION_ERROR,
]

_CORE_FIELDS = ("intent", "domain", "stage")

_SEMANTIC_KEYS = (
    "intent_accuracy",
    "domain_accuracy",
    "stage_accuracy",
    "core_exact_match",
    "entity_precision",
    "entity_recall",
    "entity_f1",
    "entity_exact_match",
    "tool_precision",
    "tool_recall",
    "tool_f1",
    "tool_set_exact_match",
    "strict_semantic_accuracy",
    "strict_semantic_core",
    "strict_semantic_tolerant",
)


def normalize_text(value: Any, normalizers: list[str]) -> str:
    text = str(value)
    if "unicode" in normalizers:
        text = unicodedata.normalize("NFKC", text)
    if "whitespace" in normalizers:
        text = " ".join(text.split())
    return text.strip()


def _flatten_entities(raw: Any, normalizers: list[str]) -> set[tuple[str, str]]:
    flat: set[tuple[str, str]] = set()
    if not isinstance(raw, dict):
        return flat
    for key, value in raw.items():
        normalized_key = normalize_text(key, normalizers)
        if isinstance(value, list):
            for item in value:
                flat.add((normalized_key, normalize_text(item, normalizers)))
        else:
            flat.add((normalized_key, normalize_text(value, normalizers)))
    return flat


def _set_metrics(pred: set[Any], exp: set[Any]) -> dict[str, float]:
    """Set P/R/F1/EM. Both empty = perfect; one-sided empty = 0 (strict)."""
    tp = len(pred & exp)
    precision = tp / len(pred) if pred else (1.0 if not exp else 0.0)
    recall = tp / len(exp) if exp else (1.0 if not pred else 0.0)
    f1 = (
        2 * precision * recall / (precision + recall)
        if (precision + recall) > 0
        else 0.0
    )
    return {
        "precision": precision,
        "recall": recall,
        "f1": f1,
        "exact_match": 1.0 if pred == exp else 0.0,
    }


class SemanticRouterEvaluator(Evaluator):
    evaluator_id = "semantic_router"

    def __init__(
        self,
        required_fields: list[str] | None = None,
        field_types: dict[str, str] | None = None,
        enums: dict[str, list[Any]] | None = None,
        entity_normalizers: list[str] | None = None,
        tools_order_sensitive: bool = False,
    ) -> None:
        self._normalizers = entity_normalizers or ["unicode", "whitespace"]
        if tools_order_sensitive:
            raise ValueError("tools_order_sensitive is fixed to false in contract v1.0")
        self._structural = StructuredOutputEvaluator(
            required_fields=required_fields,
            field_types=field_types,
            enums=enums,
        )

    def evaluate(
        self, case: DatasetCase, output: StructuredOutputResult
    ) -> EvaluationResult:
        expected = case.expected
        structural = self._structural.evaluate(case, output)

        metrics: dict[str, float | None] = {
            "json_valid": structural.metrics.get("json_valid"),
            "schema_compliance": structural.metrics.get("schema_compliance"),
            "required_fields_ratio": structural.metrics.get("required_fields_ratio"),
            "enum_accuracy": structural.metrics.get("enum_accuracy"),
        }
        mismatches: list[str] = []
        extra: dict[str, Any] = {"expected": expected, "predicted": None}

        parsed = output.parsed
        if parsed is None and output.raw_text is not None:
            parsed, _ = parse_json_lenient(output.raw_text)

        if not isinstance(parsed, dict):
            # Invalid JSON or non-object: all semantic metrics fail (contract §4.6).
            for key in _SEMANTIC_KEYS:
                metrics[key] = 0.0
            extra["field_mismatches"] = ["output is not a JSON object"]
            return self._result(metrics, mismatches, structural, extra, parsed)

        extra["predicted"] = parsed
        categories: list[ErrorCategory] = []

        core_ok = True
        core_judgeable = True
        for field in _CORE_FIELDS:
            exp_value = expected.get(field)
            if exp_value is None:
                # Data defect signal (contract §2): N/A, not a model failure.
                metrics[f"{field}_accuracy"] = None
                mismatches.append(f"expected.{field} missing from golden answer")
                core_judgeable = False
                continue
            pred_value = parsed.get(field)
            ok = isinstance(pred_value, str) and normalize_text(
                pred_value, self._normalizers
            ) == normalize_text(exp_value, self._normalizers)
            metrics[f"{field}_accuracy"] = 1.0 if ok else 0.0
            if not ok:
                core_ok = False
                mismatches.append(f"{field}: expected {exp_value!r}, got {pred_value!r}")
                categories.append(ErrorCategory.CLASSIFICATION_ERROR)
        metrics["core_exact_match"] = (
            (1.0 if core_ok else 0.0) if core_judgeable else None
        )

        exp_entities = _flatten_entities(expected.get("entities"), self._normalizers)
        pred_entities = _flatten_entities(parsed.get("entities"), self._normalizers)
        entity_metrics = _set_metrics(pred_entities, exp_entities)
        for suffix in ("precision", "recall", "f1", "exact_match"):
            metrics[f"entity_{suffix}"] = entity_metrics[suffix]
        if entity_metrics["exact_match"] == 0.0:
            categories.append(ErrorCategory.ENTITY_ERROR)
            mismatches.append(
                f"entities: missing {sorted(exp_entities - pred_entities)}, "
                f"extra {sorted(pred_entities - exp_entities)}"
            )
        extra["missing_entities"] = sorted(exp_entities - pred_entities)
        extra["extra_entities"] = sorted(pred_entities - exp_entities)

        raw_exp_tools = expected.get("candidate_tools") or []
        raw_pred_tools = parsed.get("candidate_tools")
        exp_tools = {normalize_text(t, self._normalizers) for t in raw_exp_tools}
        pred_tools = (
            {normalize_text(t, self._normalizers) for t in raw_pred_tools}
            if isinstance(raw_pred_tools, list)
            else set()
        )
        tool_metrics = _set_metrics(pred_tools, exp_tools)
        metrics["tool_precision"] = tool_metrics["precision"]
        metrics["tool_recall"] = tool_metrics["recall"]
        metrics["tool_f1"] = tool_metrics["f1"]
        metrics["tool_set_exact_match"] = tool_metrics["exact_match"]
        if tool_metrics["exact_match"] == 0.0:
            categories.append(ErrorCategory.TOOL_SELECTION_ERROR)
            mismatches.append(
                f"tools: missing {sorted(exp_tools - pred_tools)}, "
                f"extra {sorted(pred_tools - exp_tools)}"
            )
        extra["missing_tools"] = sorted(exp_tools - pred_tools)
        extra["extra_tools"] = sorted(pred_tools - exp_tools)
        extra["field_mismatches"] = mismatches

        strict = (
            1.0
            if structural.passed and core_judgeable and core_ok
            and entity_metrics["exact_match"] == 1.0
            and tool_metrics["exact_match"] == 1.0
            else 0.0
        )
        metrics["strict_semantic_accuracy"] = strict
        # Contract v1.1 additions (additive; EM strict above is unchanged):
        # - strict_semantic_core isolates the decision pipeline (intent /
        #   domain / stage / tools) from extraction quality.
        # - strict_semantic_tolerant tolerates EXTRA entities (harmless
        #   context downstream) but keeps zero tolerance for missing or
        #   wrong-valued ones (entity_recall == 1.0). Trace analysis
        #   (v2/v3, 2026-09-29) showed pure-missing is rare (<=3%) while
        #   extras are common (27-53%); EM conflates the two.
        if core_judgeable:
            strict_core = (
                1.0
                if structural.passed and core_ok
                and tool_metrics["exact_match"] == 1.0
                else 0.0
            )
            metrics["strict_semantic_core"] = strict_core
            metrics["strict_semantic_tolerant"] = (
                1.0 if strict_core == 1.0 and entity_metrics["recall"] == 1.0 else 0.0
            )
        else:
            metrics["strict_semantic_core"] = None
            metrics["strict_semantic_tolerant"] = None
        return self._result(metrics, mismatches, structural, extra, parsed)

    def _result(
        self,
        metrics: dict[str, float | None],
        mismatches: list[str],
        structural: EvaluationResult,
        extra: dict[str, Any],
        parsed: Any,
    ) -> EvaluationResult:
        strict = metrics["strict_semantic_accuracy"]
        passed = strict == 1.0
        category: ErrorCategory | None = None
        if not passed:
            candidates: set[ErrorCategory] = set()
            if metrics.get("json_valid") == 0.0:
                candidates.add(ErrorCategory.INVALID_JSON)
            if not structural.passed and structural.error_category is not None:
                candidates.add(structural.error_category)
            if metrics.get("core_exact_match") == 0.0:
                candidates.add(ErrorCategory.CLASSIFICATION_ERROR)
            if metrics.get("entity_exact_match") == 0.0:
                candidates.add(ErrorCategory.ENTITY_ERROR)
            if metrics.get("tool_set_exact_match") == 0.0:
                candidates.add(ErrorCategory.TOOL_SELECTION_ERROR)
            category = next(
                (c for c in _CATEGORY_PRIORITY if c in candidates),
                ErrorCategory.UNKNOWN,
            )
        detail = (
            "all semantic checks passed"
            if passed
            else "; ".join(mismatches[:5]) if mismatches else "semantic checks failed"
        )
        return EvaluationResult(
            score=strict,
            passed=passed,
            metrics=metrics,
            error_category=category,
            detail=detail,
            extra=extra,
        )
