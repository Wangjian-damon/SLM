# Semantic Baseline — qwen3-4b-4bit (lab, compiler: deterministic, CFL prompt v3.1)

- generated_at: 2026-09-18T09:14:58.215Z
- pipeline: NL -> CFL (LLM) -> Form IR (deterministic compiler) -> runtime -> final state

| Metric | Value |
|---|---|
| Cases | 30 |
| CFL parse ok | 30 |
| IR parse ok | 30 |
| Final State Exact Match | 24 (80.0%) |
| Action Precision (mean) | 90.0% |
| Action Recall (mean) | 91.7% |
| Action F1 (mean) | 90.0% |
| Field Grounding (mean) | 100.0% |
| Mean LLM latency per case | 6914 ms |

| Failure taxonomy (case-count) | HALLUCINATED_ACTION=3, VALUE_MISMATCH=1, MISSING_ACTION=1 |

| Case | Parse CFL/IR | Act P | Act R | Act F1 | Grounding | Final EM | LLM ms | Error |
|---|---|---|---|---|---|---|---|---|
| H001 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 8415 |  |
| H002 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MISS | 14113 |  |
| H003 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 8643 |  |
| H004 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 7960 |  |
| H005 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MISS | 7152 |  |
| H006 | ok/ok | 100.0% | 50.0% | 66.7% | 100.0% | MATCH | 7002 |  |
| H007 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 7401 |  |
| H008 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6450 |  |
| H009 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6443 |  |
| H010 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 5797 |  |
| H011 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6793 |  |
| H012 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 5894 |  |
| H013 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6636 |  |
| H014 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 7380 |  |
| H015 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6817 |  |
| H016 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 7021 |  |
| H017 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6472 |  |
| H018 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 5798 |  |
| H019 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 5806 |  |
| H020 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 6665 |  |
| H021 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6266 |  |
| H022 | ok/ok | 100.0% | 100.0% | 100.0% | N/A | MATCH | 5417 |  |
| H023 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6343 |  |
| H024 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 5731 |  |
| H025 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6179 |  |
| H026 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6474 |  |
| H027 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6949 |  |
| H028 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6315 |  |
| H029 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6364 |  |
| H030 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6720 |  |

Notes: Action P/R/F1 compare predicted vs golden Form IR by multiset of
semantic signatures (type, fieldId, value, valueFrom, resolver, index, reason);
source and rawValue are provenance, not semantics. Final State Exact Match
compares the runtime output state against the golden-IR runtime output.
