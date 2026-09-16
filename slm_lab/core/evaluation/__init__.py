"""Evaluation engine primitives."""

from slm_lab.core.evaluation.base import (
    Evaluator,
    EvaluatorRegistry,
    check_type,
    error_category_for_structural_failure,
)

__all__ = [
    "Evaluator",
    "EvaluatorRegistry",
    "check_type",
    "error_category_for_structural_failure",
]
