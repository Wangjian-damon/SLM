# Semantic Baseline — qwen3-8b-4bit (lab, compiler: deterministic, CFL prompt v3)

- generated_at: 2026-09-18T02:32:37.597Z
- pipeline: NL -> CFL (LLM) -> Form IR (deterministic compiler) -> runtime -> final state

| Metric | Value |
|---|---|
| Cases | 12 |
| CFL parse ok | 12 |
| IR parse ok | 12 |
| Final State Exact Match | 8 (66.7%) |
| Action Precision (mean) | 83.3% |
| Action Recall (mean) | 83.3% |
| Action F1 (mean) | 83.3% |
| Field Grounding (mean) | 100.0% |
| Mean LLM latency per case | 11423 ms |

| Failure taxonomy (case-count) | VALUE_MISMATCH=1, HALLUCINATED_ACTION=1, MISSING_ACTION=1 |

| Case | Parse CFL/IR | Act P | Act R | Act F1 | Grounding | Final EM | LLM ms | Error |
|---|---|---|---|---|---|---|---|---|
| H001 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 15133 |  |
| H002 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MISS | 12101 |  |
| H003 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10854 |  |
| H004 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10429 |  |
| H005 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MISS | 10742 |  |
| H006 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10949 |  |
| H007 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 11010 |  |
| H008 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10915 |  |
| H009 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11367 |  |
| H010 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11309 |  |
| H011 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11632 |  |
| H012 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 10635 |  |

Notes: Action P/R/F1 compare predicted vs golden Form IR by multiset of
semantic signatures (type, fieldId, value, valueFrom, resolver, index, reason);
source and rawValue are provenance, not semantics. Final State Exact Match
compares the runtime output state against the golden-IR runtime output.
