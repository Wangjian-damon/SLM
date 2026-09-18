# Semantic Baseline — qwen3-4b-4bit (lab, compiler: deterministic, CFL prompt v3.2)

- generated_at: 2026-09-18T09:28:27.266Z
- pipeline: NL -> CFL (LLM) -> Form IR (deterministic compiler) -> runtime -> final state

| Metric | Value |
|---|---|
| Cases | 30 |
| CFL parse ok | 30 |
| IR parse ok | 30 |
| Final State Exact Match | 25 (83.3%) |
| Action Precision (mean) | 91.7% |
| Action Recall (mean) | 94.8% |
| Action F1 (mean) | 91.1% |
| Field Grounding (mean) | 100.0% |
| Mean LLM latency per case | 7037 ms |

| Failure taxonomy (case-count) | HALLUCINATED_ACTION=3, MISSING_ACTION=1 |

| Case | Parse CFL/IR | Act P | Act R | Act F1 | Grounding | Final EM | LLM ms | Error |
|---|---|---|---|---|---|---|---|---|
| H001 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 9163 |  |
| H002 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MISS | 8540 |  |
| H003 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 7652 |  |
| H004 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 7918 |  |
| H005 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MISS | 6859 |  |
| H006 | ok/ok | 100.0% | 50.0% | 66.7% | 100.0% | MATCH | 6875 |  |
| H007 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 7919 |  |
| H008 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 7453 |  |
| H009 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 7819 |  |
| H010 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 7334 |  |
| H011 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 7697 |  |
| H012 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 6211 |  |
| H013 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 7039 |  |
| H014 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6632 |  |
| H015 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 5888 |  |
| H016 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 7022 |  |
| H017 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 7688 |  |
| H018 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 7249 |  |
| H019 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6033 |  |
| H020 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6836 |  |
| H021 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 7174 |  |
| H022 | ok/ok | 0.0% | N/A | 0.0% | 100.0% | MISS | 6198 |  |
| H023 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 7046 |  |
| H024 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6040 |  |
| H025 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6339 |  |
| H026 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6539 |  |
| H027 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 7257 |  |
| H028 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6473 |  |
| H029 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6140 |  |
| H030 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6069 |  |

Notes: Action P/R/F1 compare predicted vs golden Form IR by multiset of
semantic signatures (type, fieldId, value, valueFrom, resolver, index, reason);
source and rawValue are provenance, not semantics. Final State Exact Match
compares the runtime output state against the golden-IR runtime output.
