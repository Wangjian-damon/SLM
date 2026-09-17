# Semantic Baseline — qwen3-4b-4bit (lab, compiler: deterministic, CFL prompt v3)

- generated_at: 2026-09-17T17:15:12.146Z
- pipeline: NL -> CFL (LLM) -> Form IR (deterministic compiler) -> runtime -> final state

| Metric | Value |
|---|---|
| Cases | 30 |
| CFL parse ok | 30 |
| IR parse ok | 30 |
| Final State Exact Match | 20 (66.7%) |
| Action Precision (mean) | 82.2% |
| Action Recall (mean) | 86.7% |
| Action F1 (mean) | 83.2% |
| Field Grounding (mean) | 100.0% |
| Mean LLM latency per case | 6989 ms |

| Failure taxonomy (case-count) | WRONG_ACTION_TYPE=2, VALUE_MISMATCH=2 |

| Case | Parse CFL/IR | Act P | Act R | Act F1 | Grounding | Final EM | LLM ms | Error |
|---|---|---|---|---|---|---|---|---|
| C001 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 7343 |  |
| C002 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 7162 |  |
| C003 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6799 |  |
| C004 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MISS | 6317 |  |
| C005 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6416 |  |
| C006 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6273 |  |
| C007 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6992 |  |
| C008 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 7116 |  |
| C009 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 6267 |  |
| C010 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6337 |  |
| C011 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MISS | 6588 |  |
| C012 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MISS | 7084 |  |
| C013 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6704 |  |
| C014 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 6617 |  |
| C015 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MISS | 6423 |  |
| C016 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6081 |  |
| C017 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6193 |  |
| C018 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6111 |  |
| C019 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6508 |  |
| C020 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MATCH | 7058 |  |
| C021 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MISS | 7161 |  |
| C022 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6455 |  |
| C023 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 7170 |  |
| C024 | ok/ok | 16.7% | 100.0% | 28.6% | 100.0% | MATCH | 7768 |  |
| C025 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 7893 |  |
| C026 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 7083 |  |
| C027 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 7527 |  |
| C028 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 7979 |  |
| C029 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10088 |  |
| C030 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MISS | 8156 |  |

Notes: Action P/R/F1 compare predicted vs golden Form IR by multiset of
semantic signatures (type, fieldId, value, valueFrom, resolver, index, reason);
source and rawValue are provenance, not semantics. Final State Exact Match
compares the runtime output state against the golden-IR runtime output.
