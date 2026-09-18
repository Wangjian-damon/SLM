# Semantic Baseline — qwen3-4b-4bit (lab, compiler: deterministic, CFL prompt v2.7)

- generated_at: 2026-09-18T06:38:03.947Z
- pipeline: NL -> CFL (LLM) -> Form IR (deterministic compiler) -> runtime -> final state

| Metric | Value |
|---|---|
| Cases | 12 |
| CFL parse ok | 12 |
| IR parse ok | 12 |
| Final State Exact Match | 7 (58.3%) |
| Action Precision (mean) | 70.8% |
| Action Recall (mean) | 100.0% |
| Action F1 (mean) | 75.0% |
| Field Grounding (mean) | 100.0% |
| Mean LLM latency per case | 10525 ms |

| Failure taxonomy (case-count) | HALLUCINATED_ACTION=5 |

| Case | Parse CFL/IR | Act P | Act R | Act F1 | Grounding | Final EM | LLM ms | Error |
|---|---|---|---|---|---|---|---|---|
| F001 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 11769 |  |
| F002 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 10811 |  |
| F003 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 11216 |  |
| F004 | ok/ok | 0.0% | N/A | 0.0% | 100.0% | MISS | 10158 |  |
| F005 | ok/ok | 0.0% | N/A | 0.0% | 100.0% | MISS | 10578 |  |
| F006 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10632 |  |
| F007 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10696 |  |
| F008 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 9938 |  |
| F009 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10019 |  |
| F010 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10302 |  |
| F011 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10178 |  |
| F012 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10011 |  |

Notes: Action P/R/F1 compare predicted vs golden Form IR by multiset of
semantic signatures (type, fieldId, value, valueFrom, resolver, index, reason);
source and rawValue are provenance, not semantics. Final State Exact Match
compares the runtime output state against the golden-IR runtime output.
