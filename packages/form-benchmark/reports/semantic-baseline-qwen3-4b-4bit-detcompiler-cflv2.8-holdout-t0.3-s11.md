# Semantic Baseline — qwen3-4b-4bit (lab, compiler: deterministic, CFL prompt v2.8)

- generated_at: 2026-09-18T07:56:56.039Z
- pipeline: NL -> CFL (LLM) -> Form IR (deterministic compiler) -> runtime -> final state

| Metric | Value |
|---|---|
| Cases | 30 |
| CFL parse ok | 30 |
| IR parse ok | 30 |
| Final State Exact Match | 27 (90.0%) |
| Action Precision (mean) | 96.7% |
| Action Recall (mean) | 98.3% |
| Action F1 (mean) | 95.6% |
| Field Grounding (mean) | 100.0% |
| Mean LLM latency per case | 11977 ms |

| Failure taxonomy (case-count) | HALLUCINATED_ACTION=1 |

| Case | Parse CFL/IR | Act P | Act R | Act F1 | Grounding | Final EM | LLM ms | Error |
|---|---|---|---|---|---|---|---|---|
| H001 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 14226 |  |
| H002 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MISS | 13777 |  |
| H003 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 13475 |  |
| H004 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 12465 |  |
| H005 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MISS | 12332 |  |
| H006 | ok/ok | 100.0% | 50.0% | 66.7% | 100.0% | MATCH | 10616 |  |
| H007 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10831 |  |
| H008 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10534 |  |
| H009 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10795 |  |
| H010 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10444 |  |
| H011 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11417 |  |
| H012 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10532 |  |
| H013 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11164 |  |
| H014 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11096 |  |
| H015 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10454 |  |
| H016 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11598 |  |
| H017 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10891 |  |
| H018 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10416 |  |
| H019 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 13823 |  |
| H020 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 13976 |  |
| H021 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 14317 |  |
| H022 | ok/ok | 0.0% | N/A | 0.0% | 100.0% | MISS | 14151 |  |
| H023 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 14922 |  |
| H024 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10699 |  |
| H025 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10674 |  |
| H026 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 10858 |  |
| H027 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11710 |  |
| H028 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 13435 |  |
| H029 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11196 |  |
| H030 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 12489 |  |

Notes: Action P/R/F1 compare predicted vs golden Form IR by multiset of
semantic signatures (type, fieldId, value, valueFrom, resolver, index, reason);
source and rawValue are provenance, not semantics. Final State Exact Match
compares the runtime output state against the golden-IR runtime output.
