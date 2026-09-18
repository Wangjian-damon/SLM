# Semantic Baseline — qwen3-4b-4bit (lab, compiler: deterministic, CFL prompt v2.4)

- generated_at: 2026-09-18T03:11:27.164Z
- pipeline: NL -> CFL (LLM) -> Form IR (deterministic compiler) -> runtime -> final state

| Metric | Value |
|---|---|
| Cases | 12 |
| CFL parse ok | 12 |
| IR parse ok | 12 |
| Final State Exact Match | 9 (75.0%) |
| Action Precision (mean) | 95.8% |
| Action Recall (mean) | 100.0% |
| Action F1 (mean) | 97.2% |
| Field Grounding (mean) | 100.0% |
| Mean LLM latency per case | 11648 ms |

| Failure taxonomy (case-count) | HALLUCINATED_ACTION=1 |

| Case | Parse CFL/IR | Act P | Act R | Act F1 | Grounding | Final EM | LLM ms | Error |
|---|---|---|---|---|---|---|---|---|
| H001 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 12260 |  |
| H002 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MISS | 12411 |  |
| H003 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11144 |  |
| H004 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 12178 |  |
| H005 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MISS | 11426 |  |
| H006 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11513 |  |
| H007 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11857 |  |
| H008 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11265 |  |
| H009 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 12122 |  |
| H010 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 12195 |  |
| H011 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11765 |  |
| H012 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 9646 |  |

Notes: Action P/R/F1 compare predicted vs golden Form IR by multiset of
semantic signatures (type, fieldId, value, valueFrom, resolver, index, reason);
source and rawValue are provenance, not semantics. Final State Exact Match
compares the runtime output state against the golden-IR runtime output.
