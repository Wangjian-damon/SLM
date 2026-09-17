# Semantic Baseline — qwen3-1.7b-4bit (lab, compiler: deterministic)

- generated_at: 2026-09-17T13:06:04.069Z
- pipeline: NL -> CFL (LLM) -> Form IR (deterministic compiler) -> runtime -> final state

| Metric | Value |
|---|---|
| Cases | 30 |
| CFL parse ok | 29 |
| IR parse ok | 29 |
| Final State Exact Match | 5 (16.7%) |
| Action Precision (mean) | 23.3% |
| Action Recall (mean) | 34.5% |
| Action F1 (mean) | 26.7% |
| Field Grounding (mean) | 100.0% |
| Mean LLM latency per case | 1769 ms |

| Failure taxonomy (case-count) | HALLUCINATED_ACTION=13, WRONG_ACTION_TYPE=14, VALUE_MISMATCH=5, PARSE_ERROR=1, MISSING_ACTION=5 |

| Case | Parse CFL/IR | Act P | Act R | Act F1 | Grounding | Final EM | LLM ms | Error |
|---|---|---|---|---|---|---|---|---|
| C001 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2691 |  |
| C002 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 2104 |  |
| C003 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 1424 |  |
| C004 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 1377 |  |
| C005 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 1783 |  |
| C006 | NO/NO | N/A | N/A | N/A | N/A | MISS | 1514 | CFL step did not return valid JSON |
| C007 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 1951 |  |
| C008 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 1774 |  |
| C009 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 1201 |  |
| C010 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 1375 |  |
| C011 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 2640 |  |
| C012 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 1747 |  |
| C013 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 1264 |  |
| C014 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 1921 |  |
| C015 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 1600 |  |
| C016 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 1343 |  |
| C017 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 1726 |  |
| C018 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 1915 |  |
| C019 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 1899 |  |
| C020 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 1741 |  |
| C021 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 1822 |  |
| C022 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 1915 |  |
| C023 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 1785 |  |
| C024 | ok/ok | 25.0% | 100.0% | 40.0% | 100.0% | MATCH | 2540 |  |
| C025 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 1351 |  |
| C026 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 1618 |  |
| C027 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 1382 |  |
| C028 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 2065 |  |
| C029 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 2217 |  |
| C030 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 1367 |  |

Notes: Action P/R/F1 compare predicted vs golden Form IR by multiset of
semantic signatures (type, fieldId, value, valueFrom, resolver, index, reason);
source and rawValue are provenance, not semantics. Final State Exact Match
compares the runtime output state against the golden-IR runtime output.
