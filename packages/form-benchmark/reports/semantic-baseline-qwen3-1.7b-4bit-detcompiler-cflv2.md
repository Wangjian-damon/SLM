# Semantic Baseline — qwen3-1.7b-4bit (lab, compiler: deterministic, CFL prompt v2)

- generated_at: 2026-09-17T13:17:47.579Z
- pipeline: NL -> CFL (LLM) -> Form IR (deterministic compiler) -> runtime -> final state

| Metric | Value |
|---|---|
| Cases | 30 |
| CFL parse ok | 30 |
| IR parse ok | 30 |
| Final State Exact Match | 17 (56.7%) |
| Action Precision (mean) | 68.8% |
| Action Recall (mean) | 56.7% |
| Action F1 (mean) | 55.6% |
| Field Grounding (mean) | 100.0% |
| Mean LLM latency per case | 1873 ms |

| Failure taxonomy (case-count) | MISSING_ACTION=8, WRONG_ACTION_TYPE=2, VALUE_MISMATCH=2, HALLUCINATED_ACTION=2 |

| Case | Parse CFL/IR | Act P | Act R | Act F1 | Grounding | Final EM | LLM ms | Error |
|---|---|---|---|---|---|---|---|---|
| C001 | ok/ok | N/A | 0.0% | 0.0% | N/A | MISS | 2499 |  |
| C002 | ok/ok | N/A | 0.0% | 0.0% | N/A | MISS | 1434 |  |
| C003 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2045 |  |
| C004 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 1831 |  |
| C005 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2141 |  |
| C006 | ok/ok | N/A | 0.0% | 0.0% | N/A | MISS | 1765 |  |
| C007 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2078 |  |
| C008 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MATCH | 1760 |  |
| C009 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 1591 |  |
| C010 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 1640 |  |
| C011 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MISS | 1745 |  |
| C012 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 1795 |  |
| C013 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 1663 |  |
| C014 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 1856 |  |
| C015 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 1786 |  |
| C016 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 1557 |  |
| C017 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 1695 |  |
| C018 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 1747 |  |
| C019 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 1781 |  |
| C020 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 1888 |  |
| C021 | ok/ok | N/A | 0.0% | 0.0% | N/A | MISS | 1698 |  |
| C022 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MATCH | 1780 |  |
| C023 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2459 |  |
| C024 | ok/ok | N/A | 0.0% | 0.0% | N/A | MISS | 1693 |  |
| C025 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 2397 |  |
| C026 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 1908 |  |
| C027 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 1922 |  |
| C028 | ok/ok | N/A | 0.0% | 0.0% | N/A | MISS | 1702 |  |
| C029 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 2477 |  |
| C030 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 1855 |  |

Notes: Action P/R/F1 compare predicted vs golden Form IR by multiset of
semantic signatures (type, fieldId, value, valueFrom, resolver, index, reason);
source and rawValue are provenance, not semantics. Final State Exact Match
compares the runtime output state against the golden-IR runtime output.
