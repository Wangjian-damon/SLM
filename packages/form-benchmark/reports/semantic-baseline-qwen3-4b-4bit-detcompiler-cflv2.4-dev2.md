# Semantic Baseline — qwen3-4b-4bit (lab, compiler: deterministic, CFL prompt v2.4)

- generated_at: 2026-09-18T03:02:50.195Z
- pipeline: NL -> CFL (LLM) -> Form IR (deterministic compiler) -> runtime -> final state

| Metric | Value |
|---|---|
| Cases | 12 |
| CFL parse ok | 12 |
| IR parse ok | 12 |
| Final State Exact Match | 9 (75.0%) |
| Action Precision (mean) | 87.5% |
| Action Recall (mean) | 100.0% |
| Action F1 (mean) | 91.7% |
| Field Grounding (mean) | 100.0% |
| Mean LLM latency per case | 8963 ms |

| Failure taxonomy (case-count) | HALLUCINATED_ACTION=2 |

| Case | Parse CFL/IR | Act P | Act R | Act F1 | Grounding | Final EM | LLM ms | Error |
|---|---|---|---|---|---|---|---|---|
| D001 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 8813 |  |
| D002 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 8339 |  |
| D003 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 8673 |  |
| D004 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 8234 |  |
| D005 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 9169 |  |
| D006 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 8193 |  |
| D007 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 9737 |  |
| D008 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 9366 |  |
| D009 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 9722 |  |
| D010 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 9172 |  |
| D011 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 8919 |  |
| D012 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 9216 |  |

Notes: Action P/R/F1 compare predicted vs golden Form IR by multiset of
semantic signatures (type, fieldId, value, valueFrom, resolver, index, reason);
source and rawValue are provenance, not semantics. Final State Exact Match
compares the runtime output state against the golden-IR runtime output.
