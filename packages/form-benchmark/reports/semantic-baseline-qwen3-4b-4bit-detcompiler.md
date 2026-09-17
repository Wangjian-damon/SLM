# Semantic Baseline — qwen3-4b-4bit (lab, compiler: deterministic)

- generated_at: 2026-09-17T13:07:43.213Z
- pipeline: NL -> CFL (LLM) -> Form IR (deterministic compiler) -> runtime -> final state

| Metric | Value |
|---|---|
| Cases | 30 |
| CFL parse ok | 30 |
| IR parse ok | 30 |
| Final State Exact Match | 12 (40.0%) |
| Action Precision (mean) | 50.8% |
| Action Recall (mean) | 63.3% |
| Action F1 (mean) | 54.7% |
| Field Grounding (mean) | 100.0% |
| Mean LLM latency per case | 3270 ms |

| Failure taxonomy (case-count) | WRONG_ACTION_TYPE=7, VALUE_MISMATCH=5, HALLUCINATED_ACTION=7, MISSING_ACTION=2 |

| Case | Parse CFL/IR | Act P | Act R | Act F1 | Grounding | Final EM | LLM ms | Error |
|---|---|---|---|---|---|---|---|---|
| C001 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 4829 |  |
| C002 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 3485 |  |
| C003 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 3095 |  |
| C004 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 3075 |  |
| C005 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 2973 |  |
| C006 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 3277 |  |
| C007 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MATCH | 3560 |  |
| C008 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 3036 |  |
| C009 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2686 |  |
| C010 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2869 |  |
| C011 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 3532 |  |
| C012 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MISS | 2856 |  |
| C013 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2462 |  |
| C014 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 3484 |  |
| C015 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 3266 |  |
| C016 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 2440 |  |
| C017 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2372 |  |
| C018 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 3245 |  |
| C019 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 3137 |  |
| C020 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 4589 |  |
| C021 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MISS | 3348 |  |
| C022 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 3831 |  |
| C023 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 3448 |  |
| C024 | ok/ok | 25.0% | 100.0% | 40.0% | 100.0% | MATCH | 3493 |  |
| C025 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 3678 |  |
| C026 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 2605 |  |
| C027 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2468 |  |
| C028 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 3914 |  |
| C029 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 4543 |  |
| C030 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2508 |  |

Notes: Action P/R/F1 compare predicted vs golden Form IR by multiset of
semantic signatures (type, fieldId, value, valueFrom, resolver, index, reason);
source and rawValue are provenance, not semantics. Final State Exact Match
compares the runtime output state against the golden-IR runtime output.
