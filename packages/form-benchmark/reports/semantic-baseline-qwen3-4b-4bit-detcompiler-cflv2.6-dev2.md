# Semantic Baseline — qwen3-4b-4bit (lab, compiler: deterministic, CFL prompt v2.6)

- generated_at: 2026-09-18T03:31:27.580Z
- pipeline: NL -> CFL (LLM) -> Form IR (deterministic compiler) -> runtime -> final state

| Metric | Value |
|---|---|
| Cases | 12 |
| CFL parse ok | 12 |
| IR parse ok | 12 |
| Final State Exact Match | 10 (83.3%) |
| Action Precision (mean) | 87.5% |
| Action Recall (mean) | 91.7% |
| Action F1 (mean) | 88.9% |
| Field Grounding (mean) | 100.0% |
| Mean LLM latency per case | 9795 ms |

| Failure taxonomy (case-count) | HALLUCINATED_ACTION=2, WRONG_ACTION_TYPE=1 |

| Case | Parse CFL/IR | Act P | Act R | Act F1 | Grounding | Final EM | LLM ms | Error |
|---|---|---|---|---|---|---|---|---|
| D001 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 9581 |  |
| D002 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 10060 |  |
| D003 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10035 |  |
| D004 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 9789 |  |
| D005 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 10456 |  |
| D006 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 9453 |  |
| D007 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 9994 |  |
| D008 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 9502 |  |
| D009 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 9926 |  |
| D010 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 9650 |  |
| D011 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 9279 |  |
| D012 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 9821 |  |

Notes: Action P/R/F1 compare predicted vs golden Form IR by multiset of
semantic signatures (type, fieldId, value, valueFrom, resolver, index, reason);
source and rawValue are provenance, not semantics. Final State Exact Match
compares the runtime output state against the golden-IR runtime output.
