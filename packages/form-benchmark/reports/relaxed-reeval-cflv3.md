# Relaxed (verbatim-excluded) re-evaluation — CFL v3 runs

| Model | Corpus | Strict EM | Relaxed EM |
|---|---|---|---|
| qwen3-1.7b-4bit | original | 20/30 | 22/30 |
| qwen3-1.7b-4bit | variants | 16/30 | 20/30 |
| qwen3-4b-4bit | original | 26/30 | 28/30 |
| qwen3-4b-4bit | variants | 20/30 | 26/30 |
| qwen3-8b-4bit | original | 23/30 | 26/30 |
| qwen3-8b-4bit | variants | 20/30 | 27/30 |

Relaxed comparison excludes proposal.rawValue (utterance-verbatim
provenance) from final-state equality: paraphrased utterances cannot
reproduce the original corpus' verbatim text, so pinning rawValue would
score semantically-correct CLARIFY/CONFIRM/FETCH outcomes as failures.
