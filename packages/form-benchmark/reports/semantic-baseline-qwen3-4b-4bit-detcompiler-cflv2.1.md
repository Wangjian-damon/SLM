# Semantic Baseline — qwen3-4b-4bit (lab, compiler: deterministic, CFL prompt v2.1)

- generated_at: 2026-09-17T14:28:41.878Z
- pipeline: NL -> CFL (LLM) -> Form IR (deterministic compiler) -> runtime -> final state

| Metric | Value |
|---|---|
| Cases | 30 |
| CFL parse ok | 30 |
| IR parse ok | 30 |
| Final State Exact Match | 23 (76.7%) |
| Action Precision (mean) | 81.7% |
| Action Recall (mean) | 90.0% |
| Action F1 (mean) | 84.4% |
| Field Grounding (mean) | 100.0% |
| Mean LLM latency per case | 18758 ms |

| Failure taxonomy (case-count) | HALLUCINATED_ACTION=3, WRONG_ACTION_TYPE=1, MISSING_ACTION=2, VALUE_MISMATCH=1 |

| Case | Parse CFL/IR | Act P | Act R | Act F1 | Grounding | Final EM | LLM ms | Error |
|---|---|---|---|---|---|---|---|---|
| C001 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6686 |  |
| C002 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 7568 |  |
| C003 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6531 |  |
| C004 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6181 |  |
| C005 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6416 |  |
| C006 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MATCH | 116013 |  |
| C007 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MATCH | 8623 |  |
| C008 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 43924 |  |
| C009 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 4170 |  |
| C010 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 5394 |  |
| C011 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 5453 |  |
| C012 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MISS | 117668 |  |
| C013 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 5401 |  |
| C014 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 4848 |  |
| C015 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 5235 |  |
| C016 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 7097 |  |
| C017 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 4203 |  |
| C018 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 9549 |  |
| C019 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6004 |  |
| C020 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 4817 |  |
| C021 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MISS | 5912 |  |
| C022 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 120179 |  |
| C023 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10927 |  |
| C024 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MATCH | 4829 |  |
| C025 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 5737 |  |
| C026 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 5705 |  |
| C027 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 5926 |  |
| C028 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 7089 |  |
| C029 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 9165 |  |
| C030 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 5486 |  |

Notes: Action P/R/F1 compare predicted vs golden Form IR by multiset of
semantic signatures (type, fieldId, value, valueFrom, resolver, index, reason);
source and rawValue are provenance, not semantics. Final State Exact Match
compares the runtime output state against the golden-IR runtime output.
