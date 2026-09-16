"""Built-in evaluators and the default registry assembly."""

from slm_lab.core.evaluation.base import Evaluator, EvaluatorRegistry

from .classification.evaluator import ClassificationEvaluator
from .structured_output.evaluator import StructuredOutputEvaluator

__all__ = [
    "ClassificationEvaluator",
    "Evaluator",
    "EvaluatorRegistry",
    "StructuredOutputEvaluator",
    "build_default_registry",
]


def build_default_registry() -> EvaluatorRegistry:
    registry = EvaluatorRegistry()
    registry.register(
        "structured_output", lambda config: StructuredOutputEvaluator(**config)
    )
    registry.register(
        "classification", lambda config: ClassificationEvaluator(**config)
    )
    return registry
