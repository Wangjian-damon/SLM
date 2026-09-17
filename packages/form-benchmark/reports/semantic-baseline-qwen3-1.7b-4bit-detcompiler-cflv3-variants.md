# Semantic Baseline — qwen3-1.7b-4bit (lab, compiler: deterministic, CFL prompt v3)

- generated_at: 2026-09-17T17:22:56.812Z
- pipeline: NL -> CFL (LLM) -> Form IR (deterministic compiler) -> runtime -> final state

| Metric | Value |
|---|---|
| Cases | 30 |
| CFL parse ok | 30 |
| IR parse ok | 30 |
| Final State Exact Match | 16 (53.3%) |
| Action Precision (mean) | 67.2% |
| Action Recall (mean) | 65.0% |
| Action F1 (mean) | 65.0% |
| Field Grounding (mean) | 100.0% |
| Mean LLM latency per case | 2690 ms |

| Failure taxonomy (case-count) | MISSING_ACTION=3, WRONG_ACTION_TYPE=6, VALUE_MISMATCH=1, HALLUCINATED_ACTION=3 |

| Case | Parse CFL/IR | Act P | Act R | Act F1 | Grounding | Final EM | LLM ms | Error |
|---|---|---|---|---|---|---|---|---|
| C001 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 3422 |  |
| C002 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2747 |  |
| C003 | ok/ok | N/A | 0.0% | 0.0% | N/A | MISS | 2219 |  |
| C004 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 2721 |  |
| C005 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2701 |  |
| C006 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2500 |  |
| C007 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2819 |  |
| C008 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 2729 |  |
| C009 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 2415 |  |
| C010 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2461 |  |
| C011 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MISS | 2741 |  |
| C012 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MISS | 2690 |  |
| C013 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 2550 |  |
| C014 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 2741 |  |
| C015 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MISS | 2602 |  |
| C016 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2327 |  |
| C017 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2448 |  |
| C018 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2570 |  |
| C019 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 2422 |  |
| C020 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MATCH | 2764 |  |
| C021 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MISS | 2825 |  |
| C022 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2572 |  |
| C023 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2893 |  |
| C024 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2695 |  |
| C025 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 3016 |  |
| C026 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2430 |  |
| C027 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2570 |  |
| C028 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 3171 |  |
| C029 | ok/ok | 50.0% | 50.0% | 50.0% | 100.0% | MISS | 2958 |  |
| C030 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 2985 |  |

Notes: Action P/R/F1 compare predicted vs golden Form IR by multiset of
semantic signatures (type, fieldId, value, valueFrom, resolver, index, reason);
source and rawValue are provenance, not semantics. Final State Exact Match
compares the runtime output state against the golden-IR runtime output.
