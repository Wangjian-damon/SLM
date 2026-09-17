# Semantic Baseline — qwen3-8b-4bit (lab, compiler: deterministic, CFL prompt v2.2)

- generated_at: 2026-09-17T16:39:33.203Z
- pipeline: NL -> CFL (LLM) -> Form IR (deterministic compiler) -> runtime -> final state

| Metric | Value |
|---|---|
| Cases | 30 |
| CFL parse ok | 30 |
| IR parse ok | 30 |
| Final State Exact Match | 24 (80.0%) |
| Action Precision (mean) | 90.0% |
| Action Recall (mean) | 90.0% |
| Action F1 (mean) | 90.0% |
| Field Grounding (mean) | 100.0% |
| Mean LLM latency per case | 11869 ms |

| Failure taxonomy (case-count) | HALLUCINATED_ACTION=2, MISSING_ACTION=2, VALUE_MISMATCH=1 |

| Case | Parse CFL/IR | Act P | Act R | Act F1 | Grounding | Final EM | LLM ms | Error |
|---|---|---|---|---|---|---|---|---|
| C001 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 15619 |  |
| C002 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 12732 |  |
| C003 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11834 |  |
| C004 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11115 |  |
| C005 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11967 |  |
| C006 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11993 |  |
| C007 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 12174 |  |
| C008 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11008 |  |
| C009 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10825 |  |
| C010 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11049 |  |
| C011 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MISS | 11767 |  |
| C012 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MISS | 11657 |  |
| C013 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11470 |  |
| C014 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11783 |  |
| C015 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11490 |  |
| C016 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10581 |  |
| C017 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10508 |  |
| C018 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10894 |  |
| C019 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11280 |  |
| C020 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 12283 |  |
| C021 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MISS | 12107 |  |
| C022 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11494 |  |
| C023 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 13031 |  |
| C024 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11429 |  |
| C025 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 13100 |  |
| C026 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 11422 |  |
| C027 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11281 |  |
| C028 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 13288 |  |
| C029 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 13798 |  |
| C030 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11096 |  |

Notes: Action P/R/F1 compare predicted vs golden Form IR by multiset of
semantic signatures (type, fieldId, value, valueFrom, resolver, index, reason);
source and rawValue are provenance, not semantics. Final State Exact Match
compares the runtime output state against the golden-IR runtime output.
