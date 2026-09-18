import { describe, expect, it } from "vitest";
import { DEV3_CASES, DEV3_UTTERANCES } from "../src/dev3-expansion";
import { runCanonicalCase } from "../../form-runtime/src/runtime/run-canonical-case";

describe("dev expansion round 2 (E001-E009) golden self-consistency", () => {
  it("has 9 uniquely-id'd cases, each with an utterance", () => {
    expect(DEV3_CASES).toHaveLength(9);
    expect(new Set(DEV3_CASES.map((c) => c.id)).size).toBe(9);
    for (const c of DEV3_CASES) expect(typeof DEV3_UTTERANCES[c.id]).toBe("string");
  });
  DEV3_CASES.forEach((c) => {
    it(`${c.id} — ${c.name}`, () => {
      const result = runCanonicalCase(c);
      expect(result.failures, `${c.id}: ${result.failures.join("\n")}`).toEqual([]);
    });
  });
});
