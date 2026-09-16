"""Performance metrics captured per model execution.

Every field is optional: runtimes differ in what they can report (e.g. TTFT is
only available with streaming runtimes). Missing values are rendered as N/A
downstream — never fabricated.
"""

from pydantic import BaseModel, Field


class PerformanceMetrics(BaseModel):
    total_latency_ms: float | None = None
    ttft_ms: float | None = Field(
        default=None, description="Time to first token; None when runtime cannot report it"
    )
    input_tokens: int | None = None
    output_tokens: int | None = None
    tokens_per_second: float | None = None
    peak_memory_mb: float | None = None
