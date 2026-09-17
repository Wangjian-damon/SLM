# Semantic Baseline — qwen3-8b-4bit (lab)

- generated_at: 2026-09-17T10:18:24.209Z
- pipeline: NL -> CFL -> Form IR -> deterministic runtime -> final state

| Metric | Value |
|---|---|
| Cases | 30 |
| CFL parse ok | 28 |
| IR parse ok | 27 |
| Final State Exact Match | 16 (53.3%) |
| Action Precision (mean) | 66.7% |
| Action Recall (mean) | 74.1% |
| Action F1 (mean) | 69.1% |
| Field Grounding (mean) | 100.0% |
| Mean LLM latency per case | 13801 ms |

| Case | Parse CFL/IR | Act P | Act R | Act F1 | Grounding | Final EM | LLM ms | Error |
|---|---|---|---|---|---|---|---|---|
| C001 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 16222 |  |
| C002 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 14727 |  |
| C003 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 13293 |  |
| C004 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 15171 |  |
| C005 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 13568 |  |
| C006 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 13216 |  |
| C007 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 14713 |  |
| C008 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 15777 |  |
| C009 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 12087 |  |
| C010 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 12712 |  |
| C011 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 13237 |  |
| C012 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 13495 |  |
| C013 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 12830 |  |
| C014 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 13295 |  |
| C015 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 15776 |  |
| C016 | ok/ok | 50.0% | 100.0% | 66.7% | 100.0% | MISS | 13886 |  |
| C017 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 12092 |  |
| C018 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 11993 |  |
| C019 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 12829 |  |
| C020 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 17670 |  |
| C021 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 14473 |  |
| C022 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 13973 |  |
| C023 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 16452 |  |
| C024 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 13527 |  |
| C025 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 15501 |  |
| C026 | ok/NO | N/A | N/A | N/A | N/A | MISS | 13263 | IR step did not return valid JSON |
| C027 | ok/ok | 0.0% | 0.0% | 0.0% | 100.0% | MISS | 12699 |  |
| C028 | NO/NO | N/A | N/A | N/A | N/A | MISS | 8837 | CFL step did not return valid JSON |
| C029 | NO/NO | N/A | N/A | N/A | N/A | MISS | 13904 | CFL step did not return valid JSON |
| C030 | ok/ok | 100.0% | 100.0% | 100.0% | 100.0% | MATCH | 12798 |  |

Notes: Action P/R/F1 compare predicted vs golden Form IR by multiset of
semantic signatures (type, fieldId, value, valueFrom, resolver, index, reason);
source and rawValue are provenance, not semantics. Final State Exact Match
compares the runtime output state against the golden-IR runtime output.
