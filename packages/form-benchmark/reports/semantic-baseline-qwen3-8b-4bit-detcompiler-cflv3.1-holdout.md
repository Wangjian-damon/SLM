# Semantic Baseline — qwen3-8b-4bit (lab, compiler: deterministic, CFL prompt v3.1)

- generated_at: 2026-09-18T09:21:02.525Z
- pipeline: NL -> CFL (LLM) -> Form IR (deterministic compiler) -> runtime -> final state

| Metric | Value |
|---|---|
| Cases | 30 |
| CFL parse ok | 30 |
| IR parse ok | 30 |
| Final State Exact Match | 25 (83.3%) |
| Action Precision (mean) | 95.0% |
| Action Recall (mean) | 96.7% |
| Action F1 (mean) | 95.0% |
| Field Grounding (mean) | 100.0% |
| Mean LLM latency per case | 12105 ms |

| Failure taxonomy (case-count) | WRONG_ACTION_TYPE=2 |

| Case | Parse CFL/IR | Act P | Act R | Act F1 | Grounding | Final EM | LLM ms | Error |
|---|---|---|---|---|---|---|---|---|
| H001 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 17996 |  |
| H002 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MISS | 12090 |  |
| H003 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10936 |  |
| H004 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 11857 |  |
| H005 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MISS | 10798 |  |
| H006 | ok/ok | 100.0% | 50.0% | 66.7% | 100.0% | MATCH | 12279 |  |
| H007 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 12947 |  |
| H008 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 12447 |  |
| H009 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 13289 |  |
| H010 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 13068 |  |
| H011 | ok/ok | 50.0% | 50.0% | 50.0% | 100.0% | MISS | 13896 |  |
| H012 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 12296 |  |
| H013 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 13838 |  |
| H014 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 13194 |  |
| H015 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11709 |  |
| H016 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11697 |  |
| H017 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 12146 |  |
| H018 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10493 |  |
| H019 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10385 |  |
| H020 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 13264 |  |
| H021 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11840 |  |
| H022 | ok/ok | 100.0% | 100.0% | 100.0% | N/A | MATCH | 11261 |  |
| H023 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 12676 |  |
| H024 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10449 |  |
| H025 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10585 |  |
| H026 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11198 |  |
| H027 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 12145 |  |
| H028 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11155 |  |
| H029 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10606 |  |
| H030 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10603 |  |

Notes: Action P/R/F1 compare predicted vs golden Form IR by multiset of
semantic signatures (type, fieldId, value, valueFrom, resolver, index, reason);
source and rawValue are provenance, not semantics. Final State Exact Match
compares the runtime output state against the golden-IR runtime output.
