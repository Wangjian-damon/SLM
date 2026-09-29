"""Built-in evaluators and the default registry assembly."""

from slm_lab.core.evaluation.base import Evaluator, EvaluatorRegistry

from .classification.evaluator import ClassificationEvaluator
from .direct_choice.evaluator import DirectChoiceEvaluator
from .direct_multi_choice.evaluator import DirectMultiChoiceEvaluator
from .hybrid_semantic_router.evaluator import HybridSemanticRouterEvaluator
from .semantic_router.evaluator import SemanticRouterEvaluator
from .structured_output.evaluator import StructuredOutputEvaluator

__all__ = [
    "ClassificationEvaluator",
    "DirectChoiceEvaluator",
    "DirectMultiChoiceEvaluator",
    "HybridSemanticRouterEvaluator",
    "Evaluator",
    "EvaluatorRegistry",
    "SemanticRouterEvaluator",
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
    registry.register(
        "semantic_router", lambda config: SemanticRouterEvaluator(**config)
    )
    registry.register("direct_choice", lambda config: DirectChoiceEvaluator(**config))
    registry.register(
        "direct_multi_choice", lambda config: DirectMultiChoiceEvaluator(**config)
    )
    registry.register(
        "hybrid_semantic_router", lambda config: HybridSemanticRouterEvaluator(**config)
    )
    return registry
