# Semantic Baseline — qwen3-4b-4bit (lab, compiler: deterministic, CFL prompt v3.2)

- generated_at: 2026-09-18T09:31:38.609Z
- pipeline: NL -> CFL (LLM) -> Form IR (deterministic compiler) -> runtime -> final state

| Metric | Value |
|---|---|
| Cases | 30 |
| CFL parse ok | 30 |
| IR parse ok | 30 |
| Final State Exact Match | 25 (83.3%) |
| Action Precision (mean) | 91.4% |
| Action Recall (mean) | 90.0% |
| Action F1 (mean) | 88.9% |
| Field Grounding (mean) | 100.0% |
| Mean LLM latency per case | 6341 ms |

| Failure taxonomy (case-count) | MISSING_ACTION=1, HALLUCINATED_ACTION=1, VALUE_MISMATCH=1 |

| Case | Parse CFL/IR | Act P | Act R | Act F1 | Grounding | Final EM | LLM ms | Error |
|---|---|---|---|---|---|---|---|---|
| C001 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6414 |  |
| C002 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6607 |  |
| C003 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6282 |  |
| C004 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6066 |  |
| C005 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6363 |  |
| C006 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6306 |  |
| C007 | ok/ok | N/A | 0.0% | 0.0% | N/A | MISS | 6274 |  |
| C008 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 6687 |  |
| C009 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6302 |  |
| C010 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6173 |  |
| C011 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6319 |  |
| C012 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MISS | 6356 |  |
| C013 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6056 |  |
| C014 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6385 |  |
| C015 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6259 |  |
| C016 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 5827 |  |
| C017 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6027 |  |
| C018 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 5946 |  |
| C019 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6153 |  |
| C020 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MATCH | 6293 |  |
| C021 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MISS | 6390 |  |
| C022 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6134 |  |
| C023 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 7080 |  |
| C024 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6409 |  |
| C025 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 7011 |  |
| C026 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6044 |  |
| C027 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6221 |  |
| C028 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 6880 |  |
| C029 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 6998 |  |
| C030 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 5964 |  |

Notes: Action P/R/F1 compare predicted vs golden Form IR by multiset of
semantic signatures (type, fieldId, value, valueFrom, resolver, index, reason);
source and rawValue are provenance, not semantics. Final State Exact Match
compares the runtime output state against the golden-IR runtime output.
