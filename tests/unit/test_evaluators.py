import pytest
from slm_lab.core.domain.dataset import DatasetCase
from slm_lab.core.errors import ErrorCategory, NotFoundError, ValidationError
from slm_lab.core.ports.provider import StructuredOutputResult
from slm_lab.evaluators import build_default_registry
from slm_lab.evaluators.classification.evaluator import ClassificationEvaluator
from slm_lab.evaluators.structured_output.evaluator import StructuredOutputEvaluator


def _case(expected: dict, case_id: str = "c1") -> DatasetCase:
    return DatasetCase(id=case_id, input="some input", expected=expected)


def _output(text: str, parsed: object = None) -> StructuredOutputResult:
    if parsed is None:
        value, _err = __import__("json").loads(text), None  # noqa: SIM115
        parsed = value
    return StructuredOutputResult(raw_text=text, parsed=parsed)


class TestRegistry:
    def test_default_registry_contains_all_builtins(self) -> None:
        registry = build_default_registry()
        assert registry.available() == [
            "classification",
            "direct_choice",
            "direct_multi_choice",
            "hybrid_semantic_router",
            "semantic_router",
            "structured_output",
        ]

    def test_create_with_config(self) -> None:
        registry = build_default_registry()
        evaluator = registry.create(
            "structured_output", {"required_fields": ["intent"]}
        )
        assert isinstance(evaluator, StructuredOutputEvaluator)

    def test_unknown_evaluator_raises(self) -> None:
        registry = build_default_registry()
        with pytest.raises(NotFoundError):
            registry.create("entity", {})

    def test_invalid_config_raises(self) -> None:
        registry = build_default_registry()
        with pytest.raises(ValidationError):
            registry.create("classification", {"no_such_option": 1})


class TestStructuredOutputEvaluator:
    def _evaluator(self) -> StructuredOutputEvaluator:
        return StructuredOutputEvaluator(
            required_fields=["intent", "domain"],
            field_types={"entities": "object", "candidate_tools": "array"},
            enums={"intent": ["billing", "data_query"], "domain": ["finance", "ops"]},
        )

    def test_all_checks_pass(self) -> None:
        case = _case({})
        output = _output(
            '{"intent": "billing", "domain": "finance", "entities": {}, "candidate_tools": []}'
        )
        result = self._evaluator().evaluate(case, output)
        assert result.passed is True
        assert result.score == 1.0
        assert result.metrics["json_valid"] == 1.0
        assert result.metrics["schema_compliance"] == 1.0
        assert result.metrics["enum_accuracy"] == 1.0
        assert result.error_category is None

    def test_invalid_json(self) -> None:
        result = self._evaluator().evaluate(
            _case({}), StructuredOutputResult(raw_text="sorry I cannot", parsed=None)
        )
        assert result.passed is False
        assert result.metrics["json_valid"] == 0.0
        assert result.error_category == ErrorCategory.INVALID_JSON
        assert "not valid JSON" in result.detail

    def test_missing_required_field(self) -> None:
        output = _output('{"intent": "billing"}')
        result = self._evaluator().evaluate(_case({}), output)
        assert result.passed is False
        assert result.error_category == ErrorCategory.SCHEMA_ERROR
        assert result.metrics["required_fields_ratio"] == 0.5
        assert "missing required field: domain" in result.detail

    def test_wrong_type(self) -> None:
        output = _output(
            '{"intent": "billing", "domain": "finance", "entities": [], "candidate_tools": []}'
        )
        result = self._evaluator().evaluate(_case({}), output)
        assert result.passed is False
        assert result.error_category == ErrorCategory.SCHEMA_ERROR
        assert "should be object" in result.detail

    def test_enum_accuracy_partial(self) -> None:
        payload = (
            '{"intent": "unknown_intent", "domain": "finance", '
            '"entities": {}, "candidate_tools": []}'
        )
        output = _output(payload)
        result = self._evaluator().evaluate(_case({}), output)
        assert result.passed is False
        assert result.metrics["enum_accuracy"] == 0.5
        assert result.error_category == ErrorCategory.SCHEMA_ERROR

    def test_no_config_all_valid_json_passes(self) -> None:
        evaluator = StructuredOutputEvaluator()
        result = evaluator.evaluate(_case({}), _output('{"anything": true}'))
        assert result.passed is True
        assert result.metrics["enum_accuracy"] is None
        assert result.metrics["required_fields_ratio"] is None

    def test_non_object_json_fails(self) -> None:
        evaluator = StructuredOutputEvaluator(required_fields=["x"])
        result = evaluator.evaluate(_case({}), _output("[1, 2, 3]"))
        assert result.passed is False
        assert "expected a JSON object" in result.detail


class TestClassificationEvaluator:
    def test_correct_bare_string(self) -> None:
        evaluator = ClassificationEvaluator()
        output = _output('"billing"', parsed="billing")
        result = evaluator.evaluate(_case({"label": "billing"}), output)
        assert result.passed is True
        assert result.score == 1.0
        assert result.extra["predicted"] == "billing"
        assert result.extra["expected"] == "billing"

    def test_correct_label_in_object(self) -> None:
        evaluator = ClassificationEvaluator()
        output = _output('{"label": "ops"}')
        result = evaluator.evaluate(_case({"label": "ops"}), output)
        assert result.passed is True

    def test_wrong_label(self) -> None:
        evaluator = ClassificationEvaluator()
        output = _output('"data_query"', parsed="data_query")
        result = evaluator.evaluate(_case({"label": "billing"}), output)
        assert result.passed is False
        assert result.error_category == ErrorCategory.CLASSIFICATION_ERROR
        assert "expected 'billing'" in result.detail

    def test_unknown_class_rejected(self) -> None:
        evaluator = ClassificationEvaluator(classes=["billing", "ops"])
        output = _output('"hallucinated"', parsed="hallucinated")
        result = evaluator.evaluate(_case({"label": "billing"}), output)
        assert result.passed is False
        assert "not a known class" in result.detail

    def test_invalid_json(self) -> None:
        evaluator = ClassificationEvaluator()
        result = evaluator.evaluate(
            _case({"label": "billing"}),
            StructuredOutputResult(raw_text="nope", parsed=None),
        )
        assert result.passed is False
        assert result.error_category == ErrorCategory.INVALID_JSON

    def test_whitespace_normalized(self) -> None:
        evaluator = ClassificationEvaluator()
        output = _output('" billing "', parsed=" billing ")
        result = evaluator.evaluate(_case({"label": "billing"}), output)
        assert result.passed is True
