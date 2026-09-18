# Semantic Baseline — qwen3-4b-4bit (lab, compiler: deterministic, CFL prompt v2.5)

- generated_at: 2026-09-18T03:21:38.115Z
- pipeline: NL -> CFL (LLM) -> Form IR (deterministic compiler) -> runtime -> final state

| Metric | Value |
|---|---|
| Cases | 9 |
| CFL parse ok | 9 |
| IR parse ok | 9 |
| Final State Exact Match | 7 (77.8%) |
| Action Precision (mean) | 88.9% |
| Action Recall (mean) | 94.4% |
| Action F1 (mean) | 90.7% |
| Field Grounding (mean) | 100.0% |
| Mean LLM latency per case | 10167 ms |

| Failure taxonomy (case-count) | HALLUCINATED_ACTION=1, WRONG_ACTION_TYPE=1 |

| Case | Parse CFL/IR | Act P | Act R | Act F1 | Grounding | Final EM | LLM ms | Error |
|---|---|---|---|---|---|---|---|---|
| E001 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 12151 |  |
| E002 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 10956 |  |
| E003 | ok/ok | 50.0% | 50.0% | 50.0% | 100.0% | MISS | 10717 |  |
| E004 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10088 |  |
| E005 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10145 |  |
| E006 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10074 |  |
| E007 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 9162 |  |
| E008 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 9210 |  |
| E009 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 8996 |  |

Notes: Action P/R/F1 compare predicted vs golden Form IR by multiset of
semantic signatures (type, fieldId, value, valueFrom, resolver, index, reason);
source and rawValue are provenance, not semantics. Final State Exact Match
compares the runtime output state against the golden-IR runtime output.
