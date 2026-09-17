# Semantic Baseline — qwen3-1.7b-4bit (lab)

- generated_at: 2026-09-17T10:06:28.102Z
- pipeline: NL -> CFL -> Form IR -> deterministic runtime -> final state

| Metric | Value |
|---|---|
| Cases | 30 |
| CFL parse ok | 29 |
| IR parse ok | 29 |
| Final State Exact Match | 5 (16.7%) |
| Action Precision (mean) | 19.0% |
| Action Recall (mean) | 27.6% |
| Action F1 (mean) | 21.8% |
| Field Grounding (mean) | 100.0% |
| Mean LLM latency per case | 3944 ms |

| Case | Parse CFL/IR | Act P | Act R | Act F1 | Grounding | Final EM | LLM ms | Error |
|---|---|---|---|---|---|---|---|---|
| C001 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 3331 |  |
| C002 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 4777 |  |
| C003 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 3307 |  |
| C004 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 3205 |  |
| C005 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 4164 |  |
| C006 | NO/NO | N/A | N/A | N/A | N/A | MISS | 1472 | CFL step did not return valid JSON |
| C007 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MATCH | 4329 |  |
| C008 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 3930 |  |
| C009 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2874 |  |
| C010 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 3383 |  |
| C011 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 6052 |  |
| C012 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 4163 |  |
| C013 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 3091 |  |
| C014 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 4141 |  |
| C015 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 3884 |  |
| C016 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MATCH | 3256 |  |
| C017 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 4034 |  |
| C018 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 4213 |  |
| C019 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 4336 |  |
| C020 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 3878 |  |
| C021 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 4223 |  |
| C022 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 4245 |  |
| C023 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 4134 |  |
| C024 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 6254 |  |
| C025 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 3164 |  |
| C026 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 3720 |  |
| C027 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 3412 |  |
| C028 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 5048 |  |
| C029 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 5009 |  |
| C030 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 3290 |  |

Notes: Action P/R/F1 compare predicted vs golden Form IR by multiset of
semantic signatures (type, fieldId, value, valueFrom, resolver, index, reason);
source and rawValue are provenance, not semantics. Final State Exact Match
compares the runtime output state against the golden-IR runtime output.
