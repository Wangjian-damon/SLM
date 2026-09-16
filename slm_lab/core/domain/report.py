"""Benchmark report models.

Every metric is optional: when the evaluator or runtime cannot produce it, the
report carries None (rendered as N/A) — never a fabricated value.
"""

from pydantic import BaseModel, ConfigDict


class ModelBenchmark(BaseModel):
    model_config = ConfigDict(extra="forbid")

    model_id: str
    case_count: int
    success_count: int
    failure_count: int
    # Structural quality
    json_valid_rate: float | None = None
    schema_compliance_rate: float | None = None
    # Overall pass rate (== strict semantic accuracy under evaluator "semantic_router")
    accuracy: float | None = None
    # Semantic quality (populated under evaluator "semantic_router", else None)
    intent_accuracy: float | None = None
    domain_accuracy: float | None = None
    stage_accuracy: float | None = None
    core_exact_match: float | None = None
    entity_precision: float | None = None
    entity_recall: float | None = None
    entity_f1: float | None = None
    entity_exact_match: float | None = None
    tool_precision: float | None = None
    tool_recall: float | None = None
    tool_f1: float | None = None
    tool_set_exact_match: float | None = None
    strict_semantic_accuracy: float | None = None
    # Runtime performance
    p50_latency_ms: float | None = None
    p95_latency_ms: float | None = None
    avg_latency_ms: float | None = None
    avg_tokens_per_second: float | None = None


class ExperimentBenchmarkReport(BaseModel):
    model_config = ConfigDict(extra="forbid")

    experiment_id: str
    experiment_name: str
    dataset_id: str
    dataset_version: str
    prompt_template_id: str
    evaluator_id: str
    generated_at: str
    models: list[ModelBenchmark]
