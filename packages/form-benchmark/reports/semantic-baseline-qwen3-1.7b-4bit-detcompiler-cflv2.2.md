# Semantic Baseline — qwen3-1.7b-4bit (lab, compiler: deterministic, CFL prompt v2.2)

- generated_at: 2026-09-17T16:53:56.616Z
- pipeline: NL -> CFL (LLM) -> Form IR (deterministic compiler) -> runtime -> final state

| Metric | Value |
|---|---|
| Cases | 30 |
| CFL parse ok | 29 |
| IR parse ok | 29 |
| Final State Exact Match | 18 (60.0%) |
| Action Precision (mean) | 75.9% |
| Action Recall (mean) | 72.4% |
| Action F1 (mean) | 71.3% |
| Field Grounding (mean) | 100.0% |
| Mean LLM latency per case | 2568 ms |

| Failure taxonomy (case-count) | VALUE_MISMATCH=2, WRONG_ACTION_TYPE=2, MISSING_ACTION=4, PARSE_ERROR=1, HALLUCINATED_ACTION=2 |

| Case | Parse CFL/IR | Act P | Act R | Act F1 | Grounding | Final EM | LLM ms | Error |
|---|---|---|---|---|---|---|---|---|
| C001 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 3473 |  |
| C002 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2919 |  |
| C003 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 2655 |  |
| C004 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 2660 |  |
| C005 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 2734 |  |
| C006 | ok/ok | N/A | 0.0% | 0.0% | N/A | MISS | 2322 |  |
| C007 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2904 |  |
| C008 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MATCH | 2696 |  |
| C009 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2485 |  |
| C010 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2529 |  |
| C011 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MISS | 2414 |  |
| C012 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MISS | 2376 |  |
| C013 | NO/NO | N/A | N/A | N/A | N/A | MISS | 0 | The operation was aborted due to timeout |
| C014 | ok/ok | N/A | 0.0% | 0.0% | N/A | MISS | 2869 |  |
| C015 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2757 |  |
| C016 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2465 |  |
| C017 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2516 |  |
| C018 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2545 |  |
| C019 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 2572 |  |
| C020 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 3047 |  |
| C021 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MISS | 2816 |  |
| C022 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2653 |  |
| C023 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 3218 |  |
| C024 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2282 |  |
| C025 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2966 |  |
| C026 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2405 |  |
| C027 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2180 |  |
| C028 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 2669 |  |
| C029 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2761 |  |
| C030 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2167 |  |

Notes: Action P/R/F1 compare predicted vs golden Form IR by multiset of
semantic signatures (type, fieldId, value, valueFrom, resolver, index, reason);
source and rawValue are provenance, not semantics. Final State Exact Match
compares the runtime output state against the golden-IR runtime output.
