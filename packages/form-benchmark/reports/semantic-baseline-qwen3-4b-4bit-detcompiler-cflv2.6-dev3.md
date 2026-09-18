# Semantic Baseline — qwen3-4b-4bit (lab, compiler: deterministic, CFL prompt v2.6)

- generated_at: 2026-09-18T03:24:05.607Z
- pipeline: NL -> CFL (LLM) -> Form IR (deterministic compiler) -> runtime -> final state

| Metric | Value |
|---|---|
| Cases | 9 |
| CFL parse ok | 9 |
| IR parse ok | 9 |
| Final State Exact Match | 8 (88.9%) |
| Action Precision (mean) | 94.4% |
| Action Recall (mean) | 100.0% |
| Action F1 (mean) | 96.3% |
| Field Grounding (mean) | 100.0% |
| Mean LLM latency per case | 10971 ms |

| Failure taxonomy (case-count) | HALLUCINATED_ACTION=1 |

| Case | Parse CFL/IR | Act P | Act R | Act F1 | Grounding | Final EM | LLM ms | Error |
|---|---|---|---|---|---|---|---|---|
| E001 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10129 |  |
| E002 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 11354 |  |
| E003 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11108 |  |
| E004 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10891 |  |
| E005 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11184 |  |
| E006 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11193 |  |
| E007 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11098 |  |
| E008 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11495 |  |
| E009 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10289 |  |

Notes: Action P/R/F1 compare predicted vs golden Form IR by multiset of
semantic signatures (type, fieldId, value, valueFrom, resolver, index, reason);
source and rawValue are provenance, not semantics. Final State Exact Match
compares the runtime output state against the golden-IR runtime output.
