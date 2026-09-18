# Relaxed (verbatim-excluded) re-evaluation — v2.4 / v2.6 runs

| Model | Corpus | Strict EM | Relaxed EM |
|---|---|---|---|
| qwen3-4b-4bit | holdout-v2.4 | 9/12 | 11/12 |
| qwen3-4b-4bit | holdout-v2.6 | 23/30 | 25/30 |
| qwen3-4b-4bit | holdout-v2.8 | 27/30 | 29/30 |
| qwen3-4b-4bit | dev2-v2.6 | 10/12 | 10/12 |
| qwen3-8b-4bit | holdout-v2.4 | 9/12 | 11/12 |
| qwen3-8b-4bit | holdout-v2.6 | 24/30 | 26/30 |
| qwen3-8b-4bit | holdout-v2.8 | 27/30 | 29/30 |
| qwen3-4b-4bit | original-v2.6 | 28/30 | 30/30 |

Relaxed comparison excludes proposal.rawValue (utterance-verbatim
provenance) from final-state equality: paraphrased utterances cannot
reproduce the original corpus' verbatim text, so pinning rawValue would
score semantically-correct CLARIFY/CONFIRM/FETCH outcomes as failures.
