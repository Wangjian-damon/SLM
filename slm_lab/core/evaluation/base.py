"""Evaluation engine: evaluator contract and registry.

An evaluator never sees runtime internals — only the dataset case and the
model-stage output. It must return both a score and a failure reason: a bare
number without a category cannot drive failure analysis.
"""

from abc import ABC, abstractmethod
from collections.abc import Callable
from typing import Any

from slm_lab.core.domain.dataset import DatasetCase
from slm_lab.core.domain.evaluation import EvaluationResult
from slm_lab.core.errors import ErrorCategory, NotFoundError, ValidationError
from slm_lab.core.ports.provider import StructuredOutputResult

_TYPE_ALIASES: dict[str, tuple[type, ...]] = {
    "object": (dict,),
    "array": (list,),
    "string": (str,),
    "boolean": (bool,),
    "number": (int, float),
}


class Evaluator(ABC):
    """Evaluates one case output. Must be deterministic and side-effect free."""

    evaluator_id: str

    output_kind: str = "structured"
    """How the runner obtains the output for this evaluator:

    - "structured": provider.structured_output (generated text, parsed)
    - "choice": provider.score_choices (direct logit readout); the evaluator
      must also expose `options: list[str]`.
    """

    options: list[str] | None = None
    """Closed option set; only meaningful for output_kind == "choice"."""

    @abstractmethod
    def evaluate(
        self, case: DatasetCase, output: StructuredOutputResult
    ) -> EvaluationResult: ...


EvaluatorFactory = Callable[[dict[str, Any]], "Evaluator"]


class EvaluatorRegistry:
    """Stores evaluator factories; instances are built per experiment config."""

    def __init__(self) -> None:
        self._factories: dict[str, EvaluatorFactory] = {}

    def register(self, evaluator_id: str, factory: EvaluatorFactory) -> None:
        if evaluator_id in self._factories:
            raise ValueError(f"evaluator already registered: {evaluator_id}")
        self._factories[evaluator_id] = factory

    def create(self, evaluator_id: str, config: dict[str, Any]) -> Evaluator:
        factory = self._factories.get(evaluator_id)
        if factory is None:
            raise NotFoundError("evaluator", evaluator_id)
        try:
            return factory(config)
        except TypeError as exc:
            raise ValidationError(f"invalid evaluator config for '{evaluator_id}': {exc}") from exc

    def available(self) -> list[str]:
        return sorted(self._factories)


def check_type(value: object, expected_type: str) -> bool:
    types = _TYPE_ALIASES.get(expected_type)
    if types is None:
        raise ValueError(f"unknown field type: {expected_type}")
    # bool is a subclass of int; exclude it from "number".
    if expected_type == "number" and isinstance(value, bool):
        return False
    return isinstance(value, types)


def error_category_for_structural_failure(json_valid: bool) -> ErrorCategory:
    return ErrorCategory.INVALID_JSON if not json_valid else ErrorCategory.SCHEMA_ERROR
