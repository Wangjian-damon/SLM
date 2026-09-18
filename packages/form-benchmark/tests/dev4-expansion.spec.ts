import { describe, expect, it } from "vitest";
import { DEV4_CASES, DEV4_UTTERANCES } from "../src/dev4-expansion";
import { runCanonicalCase } from "../../form-runtime/src/runtime/run-canonical-case";

describe("dev expansion round 3 (F001-F012) golden self-consistency", () => {
  it("has 12 uniquely-id'd cases, each with an utterance", () => {
    expect(DEV4_CASES).toHaveLength(12);
    expect(new Set(DEV4_CASES.map((c) => c.id)).size).toBe(12);
    for (const c of DEV4_CASES) expect(typeof DEV4_UTTERANCES[c.id]).toBe("string");
  });
  DEV4_CASES.forEach((c) => {
    it(`${c.id} — ${c.name}`, () => {
      const result = runCanonicalCase(c);
      expect(result.failures, `${c.id}: ${result.failures.join("\n")}`).toEqual([]);
    });
  });
});
