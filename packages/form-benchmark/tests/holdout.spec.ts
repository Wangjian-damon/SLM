import { describe, expect, it } from "vitest";
import { HOLDOUT_CASES_ALL, HOLDOUT_UTTERANCES_ALL } from "../src/holdout";
import { CHALLENGE_CASES, CHALLENGE_UTTERANCES } from "../src/challenge";
import { runCanonicalCase } from "../../form-runtime/src/runtime/run-canonical-case";

/**
 * Golden self-consistency: the hand-authored golden IR, executed by the frozen
 * reference runtime, must reproduce the hand-authored expected final state.
 * This validates the holdout/challenge authoring BEFORE any model sees them.
 */
describe("holdout corpus golden self-consistency", () => {
  it("has 30 uniquely-id'd cases, each with an utterance", () => {
    expect(HOLDOUT_CASES_ALL).toHaveLength(30);
    expect(new Set(HOLDOUT_CASES_ALL.map((c) => c.id)).size).toBe(30);
    for (const c of HOLDOUT_CASES_ALL) {
      expect(typeof HOLDOUT_UTTERANCES_ALL[c.id]).toBe("string");
    }
  });

  HOLDOUT_CASES_ALL.forEach((c) => {
    it(`${c.id} — ${c.name}`, () => {
      const result = runCanonicalCase(c);
      expect(result.failures, `${c.id}: ${result.failures.join("\n")}`).toEqual([]);
      expect(result.pass, c.id).toBe(true);
    });
  });
});

describe("challenge corpus golden self-consistency", () => {
  it("has 3 uniquely-id'd cases, each with an utterance", () => {
    expect(CHALLENGE_CASES).toHaveLength(3);
    expect(new Set(CHALLENGE_CASES.map((c) => c.id)).size).toBe(3);
    for (const c of CHALLENGE_CASES) {
      expect(typeof CHALLENGE_UTTERANCES[c.id]).toBe("string");
    }
  });

  CHALLENGE_CASES.forEach((c) => {
    it(`${c.id} — ${c.name}`, () => {
      const result = runCanonicalCase(c);
      expect(result.failures, `${c.id}: ${result.failures.join("\n")}`).toEqual([]);
      expect(result.pass, c.id).toBe(true);
    });
  });
});
