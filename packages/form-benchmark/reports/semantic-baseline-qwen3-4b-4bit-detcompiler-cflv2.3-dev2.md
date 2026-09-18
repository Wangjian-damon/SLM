# Semantic Baseline — qwen3-4b-4bit (lab, compiler: deterministic, CFL prompt v3)

- generated_at: 2026-09-18T02:48:38.104Z
- pipeline: NL -> CFL (LLM) -> Form IR (deterministic compiler) -> runtime -> final state

| Metric | Value |
|---|---|
| Cases | 12 |
| CFL parse ok | 12 |
| IR parse ok | 12 |
| Final State Exact Match | 7 (58.3%) |
| Action Precision (mean) | 70.8% |
| Action Recall (mean) | 83.3% |
| Action F1 (mean) | 75.0% |
| Field Grounding (mean) | 100.0% |
| Mean LLM latency per case | 9323 ms |

| Failure taxonomy (case-count) | HALLUCINATED_ACTION=3, WRONG_ACTION_TYPE=3 |

| Case | Parse CFL/IR | Act P | Act R | Act F1 | Grounding | Final EM | LLM ms | Error |
|---|---|---|---|---|---|---|---|---|
| D001 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 8991 |  |
| D002 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 9990 |  |
| D003 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 10105 |  |
| D004 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 10709 |  |
| D005 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 10242 |  |
| D006 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 8960 |  |
| D007 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 9767 |  |
| D008 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 9501 |  |
| D009 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 9223 |  |
| D010 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 8302 |  |
| D011 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 8283 |  |
| D012 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 7800 |  |

Notes: Action P/R/F1 compare predicted vs golden Form IR by multiset of
semantic signatures (type, fieldId, value, valueFrom, resolver, index, reason);
source and rawValue are provenance, not semantics. Final State Exact Match
compares the runtime output state against the golden-IR runtime output.
