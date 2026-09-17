# Semantic Baseline — qwen3-1.7b-4bit (lab, compiler: deterministic, CFL prompt v2.1)

- generated_at: 2026-09-17T14:19:18.030Z
- pipeline: NL -> CFL (LLM) -> Form IR (deterministic compiler) -> runtime -> final state

| Metric | Value |
|---|---|
| Cases | 30 |
| CFL parse ok | 30 |
| IR parse ok | 30 |
| Final State Exact Match | 18 (60.0%) |
| Action Precision (mean) | 61.7% |
| Action Recall (mean) | 63.3% |
| Action F1 (mean) | 62.2% |
| Field Grounding (mean) | 100.0% |
| Mean LLM latency per case | 3300 ms |

| Failure taxonomy (case-count) | WRONG_ACTION_TYPE=4, VALUE_MISMATCH=3, HALLUCINATED_ACTION=4, MISSING_ACTION=3 |

| Case | Parse CFL/IR | Act P | Act R | Act F1 | Grounding | Final EM | LLM ms | Error |
|---|---|---|---|---|---|---|---|---|
| C001 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 3526 |  |
| C002 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 4923 |  |
| C003 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 1894 |  |
| C004 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 1737 |  |
| C005 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 2627 |  |
| C006 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 12396 |  |
| C007 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2057 |  |
| C008 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MATCH | 2079 |  |
| C009 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 3100 |  |
| C010 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 1808 |  |
| C011 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MISS | 1910 |  |
| C012 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 2286 |  |
| C013 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 5282 |  |
| C014 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2000 |  |
| C015 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 1964 |  |
| C016 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2071 |  |
| C017 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 7923 |  |
| C018 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 1717 |  |
| C019 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 1858 |  |
| C020 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 3103 |  |
| C021 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MISS | 1974 |  |
| C022 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MATCH | 1729 |  |
| C023 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 2582 |  |
| C024 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 8066 |  |
| C025 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2205 |  |
| C026 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2068 |  |
| C027 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 7197 |  |
| C028 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 1807 |  |
| C029 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 2267 |  |
| C030 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2851 |  |

Notes: Action P/R/F1 compare predicted vs golden Form IR by multiset of
semantic signatures (type, fieldId, value, valueFrom, resolver, index, reason);
source and rawValue are provenance, not semantics. Final State Exact Match
compares the runtime output state against the golden-IR runtime output.
