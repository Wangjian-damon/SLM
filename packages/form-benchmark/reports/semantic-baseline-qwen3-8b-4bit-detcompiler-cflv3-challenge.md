# Semantic Baseline — qwen3-8b-4bit (lab, compiler: deterministic, CFL prompt v3)

- generated_at: 2026-09-18T02:33:43.742Z
- pipeline: NL -> CFL (LLM) -> Form IR (deterministic compiler) -> runtime -> final state

| Metric | Value |
|---|---|
| Cases | 3 |
| CFL parse ok | 3 |
| IR parse ok | 3 |
| Final State Exact Match | 1 (33.3%) |
| Action Precision (mean) | 83.3% |
| Action Recall (mean) | 83.3% |
| Action F1 (mean) | 83.3% |
| Field Grounding (mean) | 100.0% |
| Mean LLM latency per case | 13553 ms |

| Failure taxonomy (case-count) | WRONG_ACTION_TYPE=1 |

| Case | Parse CFL/IR | Act P | Act R | Act F1 | Grounding | Final EM | LLM ms | Error |
|---|---|---|---|---|---|---|---|---|
| X001 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 14579 |  |
| X002 | ok/ok | 50.0% | 50.0% | 50.0% | 100.0% | MISS | 11449 |  |
| X003 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MISS | 14632 |  |

Notes: Action P/R/F1 compare predicted vs golden Form IR by multiset of
semantic signatures (type, fieldId, value, valueFrom, resolver, index, reason);
source and rawValue are provenance, not semantics. Final State Exact Match
compares the runtime output state against the golden-IR runtime output.
