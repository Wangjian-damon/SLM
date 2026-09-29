import pytest
from slm_lab.core.domain.dataset import DatasetCase
from slm_lab.core.errors import ErrorCategory
from slm_lab.core.ports.provider import StructuredOutputResult
from slm_lab.evaluators import build_default_registry
from slm_lab.evaluators.semantic_router.evaluator import SemanticRouterEvaluator

ENUMS = {
    "intent": ["data_query", "calculation", "risk_assessment"],
    "domain": ["finance", "sales", "credit"],
    "stage": ["lead", "active", "renewal"],
}
CONFIG = {
    "required_fields": ["intent", "domain", "stage", "entities", "candidate_tools"],
    "field_types": {"entities": "object", "candidate_tools": "array"},
    "enums": ENUMS,
    "entity_normalizers": ["unicode", "whitespace"],
}

EXPECTED = {
    "intent": "data_query",
    "domain": "finance",
    "stage": "active",
    "entities": {"company": "Acme", "period": "Q3"},
    "candidate_tools": ["query_business_data", "run_calculation"],
}


def _case(expected: dict | None = None) -> DatasetCase:
    return DatasetCase(id="c1", input="q", expected=expected or EXPECTED)


def _output(text: str, parsed: object | None = None) -> StructuredOutputResult:
    return StructuredOutputResult(raw_text=text, parsed=parsed)


def _evaluator() -> SemanticRouterEvaluator:
    return SemanticRouterEvaluator(**CONFIG)  # type: ignore[arg-type]


def _correct_output() -> StructuredOutputResult:
    text = (
        '{"intent": "data_query", "domain": "finance", "stage": "active", '
        '"entities": {"company": "Acme", "period": "Q3"}, '
        '"candidate_tools": ["run_calculation", "query_business_data"]}'
    )
    import json

    return _output(text, json.loads(text))


class TestSemanticRouterEvaluator:
    def test_all_correct_with_reordered_tools(self) -> None:
        result = _evaluator().evaluate(_case(), _correct_output())
        assert result.passed is True
        assert result.score == 1.0
        assert result.metrics["strict_semantic_accuracy"] == 1.0
        assert result.metrics["core_exact_match"] == 1.0
        assert result.metrics["entity_exact_match"] == 1.0
        assert result.metrics["tool_set_exact_match"] == 1.0
        assert result.error_category is None
        assert result.extra["missing_tools"] == []
        assert result.extra["extra_entities"] == []

    def test_enum_valid_but_wrong_intent_is_semantic_failure(self) -> None:
        # The exact failure mode the correction plan was written for: the value
        # is inside the enum, so the structural gate passes, but the golden
        # answer says otherwise.
        text = (
            '{"intent": "calculation", "domain": "finance", "stage": "active", '
            '"entities": {"company": "Acme", "period": "Q3"}, '
            '"candidate_tools": ["query_business_data", "run_calculation"]}'
        )
        import json

        result = _evaluator().evaluate(_case(), _output(text, json.loads(text)))
        assert result.metrics["schema_compliance"] == 1.0  # structurally fine
        assert result.metrics["intent_accuracy"] == 0.0
        assert result.metrics["core_exact_match"] == 0.0
        assert result.metrics["strict_semantic_accuracy"] == 0.0
        assert result.error_category == ErrorCategory.CLASSIFICATION_ERROR
        assert "expected 'data_query'" in result.detail

    def test_invalid_json_zeroes_all_semantic_metrics(self) -> None:
        result = _evaluator().evaluate(
            _case(), _output("sorry, I cannot", parsed=None)
        )
        assert result.metrics["json_valid"] == 0.0
        for key in (
            "intent_accuracy",
            "core_exact_match",
            "entity_f1",
            "tool_f1",
            "strict_semantic_accuracy",
        ):
            assert result.metrics[key] == 0.0
        assert result.error_category == ErrorCategory.INVALID_JSON

    def test_non_object_json(self) -> None:
        result = _evaluator().evaluate(_case(), _output("[1, 2]", [1, 2]))
        assert result.error_category == ErrorCategory.SCHEMA_ERROR
        assert result.metrics["strict_semantic_accuracy"] == 0.0

    def test_missing_field_scores_zero_not_excluded(self) -> None:
        text = (
            '{"intent": "data_query", "domain": "finance", "stage": "active", '
            '"entities": {"company": "Acme", "period": "Q3"}}'
        )
        import json

        result = _evaluator().evaluate(_case(), _output(text, json.loads(text)))
        assert result.metrics["tool_recall"] == 0.0
        assert result.metrics["tool_f1"] == 0.0
        assert result.metrics["tool_set_exact_match"] == 0.0
        assert result.metrics["strict_semantic_accuracy"] == 0.0
        assert result.error_category == ErrorCategory.SCHEMA_ERROR  # primary
        assert result.extra["missing_tools"] == ["query_business_data", "run_calculation"]

    def test_entity_precision_recall(self) -> None:
        text = (
            '{"intent": "data_query", "domain": "finance", "stage": "active", '
            '"entities": {"company": "Acme", "region": "华北"}, '
            '"candidate_tools": ["query_business_data", "run_calculation"]}'
        )
        import json

        result = _evaluator().evaluate(_case(), _output(text, json.loads(text)))
        assert result.metrics["entity_precision"] == 0.5
        assert result.metrics["entity_recall"] == 0.5
        assert result.metrics["entity_f1"] == 0.5
        assert result.metrics["entity_exact_match"] == 0.0
        assert result.extra["missing_entities"] == [("period", "Q3")]
        assert result.extra["extra_entities"] == [("region", "华北")]
        assert result.error_category == ErrorCategory.ENTITY_ERROR

    def test_tool_extra_lowers_precision(self) -> None:
        text = (
            '{"intent": "data_query", "domain": "finance", "stage": "active", '
            '"entities": {"company": "Acme", "period": "Q3"}, '
            '"candidate_tools": ["query_business_data", "run_calculation", "manage_account"]}'
        )
        import json

        result = _evaluator().evaluate(_case(), _output(text, json.loads(text)))
        assert result.metrics["tool_precision"] == pytest.approx(2 / 3)
        assert result.metrics["tool_recall"] == 1.0
        assert result.metrics["tool_set_exact_match"] == 0.0
        assert result.error_category == ErrorCategory.TOOL_SELECTION_ERROR

    def test_whitespace_normalization(self) -> None:
        text = (
            '{"intent": "data_query", "domain": "finance", "stage": "active", '
            '"entities": {"company": "  Acme  ", "period": "Q3"}, '
            '"candidate_tools": ["query_business_data ", " run_calculation"]}'
        )
        import json

        result = _evaluator().evaluate(_case(), _output(text, json.loads(text)))
        assert result.metrics["entity_exact_match"] == 1.0
        assert result.metrics["tool_set_exact_match"] == 1.0
        assert result.passed is True

    def test_unicode_normalization(self) -> None:
        text = (
            '{"intent": "data_query", "domain": "finance", "stage": "active", '
            '"entities": {"company": "Ａｃｍｅ", "period": "Q3"}, '
            '"candidate_tools": ["query_business_data", "run_calculation"]}'
        )
        import json

        result = _evaluator().evaluate(_case(), _output(text, json.loads(text)))
        assert result.metrics["entity_exact_match"] == 1.0

    def test_both_entity_sets_empty_is_perfect(self) -> None:
        expected = {**EXPECTED, "entities": {}}
        text = (
            '{"intent": "data_query", "domain": "finance", "stage": "active", '
            '"entities": {}, '
            '"candidate_tools": ["query_business_data", "run_calculation"]}'
        )
        import json

        result = _evaluator().evaluate(_case(expected), _output(text, json.loads(text)))
        assert result.metrics["entity_precision"] == 1.0
        assert result.metrics["entity_recall"] == 1.0
        assert result.passed is True

    def test_invalid_enum_value_primary_category_is_schema(self) -> None:
        text = (
            '{"intent": "classification", "domain": "finance", "stage": "active", '
            '"entities": {"company": "Acme", "period": "Q3"}, '
            '"candidate_tools": ["query_business_data", "run_calculation"]}'
        )
        import json

        result = _evaluator().evaluate(_case(), _output(text, json.loads(text)))
        # SCHEMA_ERROR outranks CLASSIFICATION_ERROR in the primary priority.
        assert result.error_category == ErrorCategory.SCHEMA_ERROR
        assert result.metrics["intent_accuracy"] == 0.0

    def test_missing_expected_field_is_na_not_zero(self) -> None:
        expected = {k: v for k, v in EXPECTED.items() if k != "stage"}
        result = _evaluator().evaluate(_case(expected), _correct_output())
        assert result.metrics["stage_accuracy"] is None
        # core EM cannot be judged without the golden stage -> N/A, not a failure
        assert result.metrics["core_exact_match"] is None
        assert result.passed is False  # strict requires full golden comparison

    def test_registry_creation(self) -> None:
        evaluator = build_default_registry().create("semantic_router", CONFIG)
        assert isinstance(evaluator, SemanticRouterEvaluator)

    def test_order_sensitive_rejected(self) -> None:
        with pytest.raises(ValueError, match="tools_order_sensitive"):
            SemanticRouterEvaluator(**{**CONFIG, "tools_order_sensitive": True})  # type: ignore[arg-type]


class TestGradedStrictMetrics:
    """Contract v1.1: strict_core and strict_tolerant (additive to EM strict)."""

    def test_extra_entities_tolerated_by_tolerant_not_by_em(self) -> None:
        result = _evaluator().evaluate(
            _case(),
            _output(
                "",
                {
                    "intent": "data_query",
                    "domain": "finance",
                    "stage": "active",
                    "entities": {"company": "Acme", "period": "Q3", "seats": "5"},
                    "candidate_tools": ["query_business_data", "run_calculation"],
                },
            ),
        )
        assert result.metrics["strict_semantic_core"] == 1.0
        assert result.metrics["strict_semantic_tolerant"] == 1.0
        assert result.metrics["strict_semantic_accuracy"] == 0.0  # EM still fails

    def test_missing_entity_breaks_tolerant_but_not_core(self) -> None:
        result = _evaluator().evaluate(
            _case(),
            _output(
                "",
                {
                    "intent": "data_query",
                    "domain": "finance",
                    "stage": "active",
                    "entities": {"company": "Acme"},
                    "candidate_tools": ["query_business_data", "run_calculation"],
                },
            ),
        )
        assert result.metrics["strict_semantic_core"] == 1.0
        assert result.metrics["strict_semantic_tolerant"] == 0.0
        assert result.metrics["entity_recall"] == 0.5

    def test_wrong_intent_breaks_core_and_tolerant(self) -> None:
        result = _evaluator().evaluate(
            _case(),
            _output(
                "",
                {
                    "intent": "calculation",
                    "domain": "finance",
                    "stage": "active",
                    "entities": {"company": "Acme", "period": "Q3"},
                    "candidate_tools": ["query_business_data", "run_calculation"],
                },
            ),
        )
        assert result.metrics["strict_semantic_core"] == 0.0
        assert result.metrics["strict_semantic_tolerant"] == 0.0

    def test_unjudgeable_core_is_na_for_graded_stricts(self) -> None:
        expected = dict(EXPECTED)
        expected.pop("intent")
        result = _evaluator().evaluate(
            _case(expected),
            _output(
                "",
                {
                    "domain": "finance",
                    "stage": "active",
                    "entities": {"company": "Acme", "period": "Q3"},
                    "candidate_tools": ["query_business_data", "run_calculation"],
                },
            ),
        )
        assert result.metrics["strict_semantic_core"] is None
        assert result.metrics["strict_semantic_tolerant"] is None
