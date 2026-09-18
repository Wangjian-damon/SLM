# Semantic Baseline — qwen3-4b-4bit (lab, compiler: deterministic, CFL prompt v2.8)

- generated_at: 2026-09-18T08:02:33.036Z
- pipeline: NL -> CFL (LLM) -> Form IR (deterministic compiler) -> runtime -> final state

| Metric | Value |
|---|---|
| Cases | 30 |
| CFL parse ok | 30 |
| IR parse ok | 30 |
| Final State Exact Match | 27 (90.0%) |
| Action Precision (mean) | 96.7% |
| Action Recall (mean) | 98.3% |
| Action F1 (mean) | 95.6% |
| Field Grounding (mean) | 100.0% |
| Mean LLM latency per case | 11194 ms |

| Failure taxonomy (case-count) | HALLUCINATED_ACTION=1 |

| Case | Parse CFL/IR | Act P | Act R | Act F1 | Grounding | Final EM | LLM ms | Error |
|---|---|---|---|---|---|---|---|---|
| H001 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 14292 |  |
| H002 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MISS | 13651 |  |
| H003 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 12806 |  |
| H004 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 12194 |  |
| H005 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MISS | 11064 |  |
| H006 | ok/ok | 100.0% | 50.0% | 66.7% | 100.0% | MATCH | 10682 |  |
| H007 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11007 |  |
| H008 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10846 |  |
| H009 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11092 |  |
| H010 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10907 |  |
| H011 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11714 |  |
| H012 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10721 |  |
| H013 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11418 |  |
| H014 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11179 |  |
| H015 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10484 |  |
| H016 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10499 |  |
| H017 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11170 |  |
| H018 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10480 |  |
| H019 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10564 |  |
| H020 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10524 |  |
| H021 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10673 |  |
| H022 | ok/ok | 0.0% | N/A | 0.0% | 100.0% | MISS | 10938 |  |
| H023 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11210 |  |
| H024 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10535 |  |
| H025 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10641 |  |
| H026 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10967 |  |
| H027 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11759 |  |
| H028 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10724 |  |
| H029 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10610 |  |
| H030 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10482 |  |

Notes: Action P/R/F1 compare predicted vs golden Form IR by multiset of
semantic signatures (type, fieldId, value, valueFrom, resolver, index, reason);
source and rawValue are provenance, not semantics. Final State Exact Match
compares the runtime output state against the golden-IR runtime output.
