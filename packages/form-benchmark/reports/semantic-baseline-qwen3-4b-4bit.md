# Semantic Baseline — qwen3-4b-4bit (lab)

- generated_at: 2026-09-17T10:11:29.061Z
- pipeline: NL -> CFL -> Form IR -> deterministic runtime -> final state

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
| Mean LLM latency per case | 8504 ms |

| Case | Parse CFL/IR | Act P | Act R | Act F1 | Grounding | Final EM | LLM ms | Error |
|---|---|---|---|---|---|---|---|---|
| C001 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 8937 |  |
| C002 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 8272 |  |
| C003 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 7424 |  |
| C004 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 8664 |  |
| C005 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 7564 |  |
| C006 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 7584 |  |
| C007 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MATCH | 8949 |  |
| C008 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 7824 |  |
| C009 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6718 |  |
| C010 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 7075 |  |
| C011 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 9349 |  |
| C012 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MISS | 7770 |  |
| C013 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 7172 |  |
| C014 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 9534 |  |
| C015 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 9215 |  |
| C016 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 7084 |  |
| C017 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6708 |  |
| C018 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 8253 |  |
| C019 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 8062 |  |
| C020 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 11657 |  |
| C021 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MISS | 7771 |  |
| C022 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 9327 |  |
| C023 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 9314 |  |
| C024 | ok/ok | 25.0% | 100.0% | 40.0% | 100.0% | MATCH | 9871 |  |
| C025 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 9958 |  |
| C026 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 7402 |  |
| C027 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 7077 |  |
| C028 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 10908 |  |
| C029 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 12469 |  |
| C030 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 7217 |  |

Notes: Action P/R/F1 compare predicted vs golden Form IR by multiset of
semantic signatures (type, fieldId, value, valueFrom, resolver, index, reason);
source and rawValue are provenance, not semantics. Final State Exact Match
compares the runtime output state against the golden-IR runtime output.
