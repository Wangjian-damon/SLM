# Semantic Baseline — qwen3-1.7b-4bit (lab, compiler: deterministic, CFL prompt v3)

- generated_at: 2026-09-17T17:11:12.870Z
- pipeline: NL -> CFL (LLM) -> Form IR (deterministic compiler) -> runtime -> final state

| Metric | Value |
|---|---|
| Cases | 30 |
| CFL parse ok | 30 |
| IR parse ok | 30 |
| Final State Exact Match | 20 (66.7%) |
| Action Precision (mean) | 71.4% |
| Action Recall (mean) | 66.7% |
| Action F1 (mean) | 66.7% |
| Field Grounding (mean) | 100.0% |
| Mean LLM latency per case | 3199 ms |

| Failure taxonomy (case-count) | WRONG_ACTION_TYPE=3, VALUE_MISMATCH=3, MISSING_ACTION=3, HALLUCINATED_ACTION=1 |

| Case | Parse CFL/IR | Act P | Act R | Act F1 | Grounding | Final EM | LLM ms | Error |
|---|---|---|---|---|---|---|---|---|
| C001 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 3393 |  |
| C002 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 3191 |  |
| C003 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 3051 |  |
| C004 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 3074 |  |
| C005 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 3082 |  |
| C006 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 3031 |  |
| C007 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 3302 |  |
| C008 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 3118 |  |
| C009 | ok/ok | N/A | 0.0% | 0.0% | N/A | MISS | 2722 |  |
| C010 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 3203 |  |
| C011 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MISS | 3262 |  |
| C012 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 3253 |  |
| C013 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 3225 |  |
| C014 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 3106 |  |
| C015 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 3134 |  |
| C016 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2889 |  |
| C017 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2912 |  |
| C018 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2927 |  |
| C019 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 3069 |  |
| C020 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MATCH | 3485 |  |
| C021 | ok/ok | N/A | 0.0% | 0.0% | N/A | MISS | 2918 |  |
| C022 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 3074 |  |
| C023 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 3569 |  |
| C024 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 3226 |  |
| C025 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 3521 |  |
| C026 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 3026 |  |
| C027 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 3143 |  |
| C028 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 4142 |  |
| C029 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 3936 |  |
| C030 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2990 |  |

Notes: Action P/R/F1 compare predicted vs golden Form IR by multiset of
semantic signatures (type, fieldId, value, valueFrom, resolver, index, reason);
source and rawValue are provenance, not semantics. Final State Exact Match
compares the runtime output state against the golden-IR runtime output.
