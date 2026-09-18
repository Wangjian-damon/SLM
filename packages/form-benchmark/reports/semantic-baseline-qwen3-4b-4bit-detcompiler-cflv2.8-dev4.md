# Semantic Baseline — qwen3-4b-4bit (lab, compiler: deterministic, CFL prompt v2.8)

- generated_at: 2026-09-18T06:45:05.625Z
- pipeline: NL -> CFL (LLM) -> Form IR (deterministic compiler) -> runtime -> final state

| Metric | Value |
|---|---|
| Cases | 12 |
| CFL parse ok | 12 |
| IR parse ok | 12 |
| Final State Exact Match | 9 (75.0%) |
| Action Precision (mean) | 83.3% |
| Action Recall (mean) | 100.0% |
| Action F1 (mean) | 86.1% |
| Field Grounding (mean) | 100.0% |
| Mean LLM latency per case | 11757 ms |

| Failure taxonomy (case-count) | HALLUCINATED_ACTION=3 |

| Case | Parse CFL/IR | Act P | Act R | Act F1 | Grounding | Final EM | LLM ms | Error |
|---|---|---|---|---|---|---|---|---|
| F001 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 11826 |  |
| F002 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10179 |  |
| F003 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 10730 |  |
| F004 | ok/ok | 100.0% | 100.0% | 100.0% | N/A | MATCH | 9688 |  |
| F005 | ok/ok | 0.0% | N/A | 0.0% | 100.0% | MISS | 11245 |  |
| F006 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 12358 |  |
| F007 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 13423 |  |
| F008 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 12371 |  |
| F009 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 12360 |  |
| F010 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 12574 |  |
| F011 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 12122 |  |
| F012 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 12208 |  |

Notes: Action P/R/F1 compare predicted vs golden Form IR by multiset of
semantic signatures (type, fieldId, value, valueFrom, resolver, index, reason);
source and rawValue are provenance, not semantics. Final State Exact Match
compares the runtime output state against the golden-IR runtime output.
