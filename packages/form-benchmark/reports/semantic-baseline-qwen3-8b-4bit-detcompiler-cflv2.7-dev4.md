# Semantic Baseline — qwen3-8b-4bit (lab, compiler: deterministic, CFL prompt v2.7)

- generated_at: 2026-09-18T06:41:45.718Z
- pipeline: NL -> CFL (LLM) -> Form IR (deterministic compiler) -> runtime -> final state

| Metric | Value |
|---|---|
| Cases | 12 |
| CFL parse ok | 12 |
| IR parse ok | 12 |
| Final State Exact Match | 8 (66.7%) |
| Action Precision (mean) | 79.2% |
| Action Recall (mean) | 100.0% |
| Action F1 (mean) | 83.3% |
| Field Grounding (mean) | 100.0% |
| Mean LLM latency per case | 18388 ms |

| Failure taxonomy (case-count) | HALLUCINATED_ACTION=4 |

| Case | Parse CFL/IR | Act P | Act R | Act F1 | Grounding | Final EM | LLM ms | Error |
|---|---|---|---|---|---|---|---|---|
| F001 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 23344 |  |
| F002 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 18666 |  |
| F003 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 19005 |  |
| F004 | ok/ok | 100.0% | 100.0% | 100.0% | N/A | MATCH | 16801 |  |
| F005 | ok/ok | 0.0% | N/A | 0.0% | 100.0% | MISS | 17339 |  |
| F006 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 18495 |  |
| F007 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 18607 |  |
| F008 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 17503 |  |
| F009 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 17397 |  |
| F010 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 17992 |  |
| F011 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 17760 |  |
| F012 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 17749 |  |

Notes: Action P/R/F1 compare predicted vs golden Form IR by multiset of
semantic signatures (type, fieldId, value, valueFrom, resolver, index, reason);
source and rawValue are provenance, not semantics. Final State Exact Match
compares the runtime output state against the golden-IR runtime output.
