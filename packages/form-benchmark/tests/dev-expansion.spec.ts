import { describe, expect, it } from "vitest";
import { DEV2_CASES, DEV2_UTTERANCES } from "../src/dev-expansion";
import { runCanonicalCase } from "../../form-runtime/src/runtime/run-canonical-case";

describe("dev expansion round 1 (D001-D012) golden self-consistency", () => {
  it("has 12 uniquely-id'd cases, each with an utterance", () => {
    expect(DEV2_CASES).toHaveLength(12);
    expect(new Set(DEV2_CASES.map((c) => c.id)).size).toBe(12);
    for (const c of DEV2_CASES) {
      expect(typeof DEV2_UTTERANCES[c.id]).toBe("string");
    }
  });

  DEV2_CASES.forEach((c) => {
    it(`${c.id} — ${c.name}`, () => {
      const result = runCanonicalCase(c);
      expect(result.failures, `${c.id}: ${result.failures.join("\n")}`).toEqual([]);
      expect(result.pass, c.id).toBe(true);
    });
  });
});
