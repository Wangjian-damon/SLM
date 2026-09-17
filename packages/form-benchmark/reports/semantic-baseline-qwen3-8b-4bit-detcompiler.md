# Semantic Baseline — qwen3-8b-4bit (lab, compiler: deterministic)

- generated_at: 2026-09-17T13:10:46.826Z
- pipeline: NL -> CFL (LLM) -> Form IR (deterministic compiler) -> runtime -> final state

| Metric | Value |
|---|---|
| Cases | 30 |
| CFL parse ok | 28 |
| IR parse ok | 28 |
| Final State Exact Match | 14 (46.7%) |
| Action Precision (mean) | 57.1% |
| Action Recall (mean) | 64.3% |
| Action F1 (mean) | 59.5% |
| Field Grounding (mean) | 100.0% |
| Mean LLM latency per case | 6084 ms |

| Failure taxonomy (case-count) | VALUE_MISMATCH=7, WRONG_ACTION_TYPE=5, HALLUCINATED_ACTION=2, MISSING_ACTION=1, PARSE_ERROR=2 |

| Case | Parse CFL/IR | Act P | Act R | Act F1 | Grounding | Final EM | LLM ms | Error |
|---|---|---|---|---|---|---|---|---|
| C001 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 9097 |  |
| C002 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 5754 |  |
| C003 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 4804 |  |
| C004 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 5358 |  |
| C005 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 5675 |  |
| C006 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 5753 |  |
| C007 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 6739 |  |
| C008 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 6597 |  |
| C009 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 4909 |  |
| C010 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 5055 |  |
| C011 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 5339 |  |
| C012 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 5545 |  |
| C013 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 5302 |  |
| C014 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 6137 |  |
| C015 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 6578 |  |
| C016 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 5515 |  |
| C017 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 4895 |  |
| C018 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 4855 |  |
| C019 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 4987 |  |
| C020 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 5943 |  |
| C021 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 6123 |  |
| C022 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 5821 |  |
| C023 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 7104 |  |
| C024 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 7662 |  |
| C025 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 6818 |  |
| C026 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 5580 |  |
| C027 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 4463 |  |
| C028 | NO/NO | N/A | N/A | N/A | N/A | MISS | 7439 | CFL step did not return valid JSON |
| C029 | NO/NO | N/A | N/A | N/A | N/A | MISS | 11935 | CFL step did not return valid JSON |
| C030 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 4724 |  |

Notes: Action P/R/F1 compare predicted vs golden Form IR by multiset of
semantic signatures (type, fieldId, value, valueFrom, resolver, index, reason);
source and rawValue are provenance, not semantics. Final State Exact Match
compares the runtime output state against the golden-IR runtime output.
