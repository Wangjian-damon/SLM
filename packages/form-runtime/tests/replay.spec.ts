import { describe, expect, it } from "vitest";
import { CANONICAL_CASES } from "../cases";
import { runCanonicalCase } from "../src/runtime/run-canonical-case";
import { reduceTransition, normalizeInitialState } from "../src/state/reducer";
import { deepEqual } from "../src/state/deep-equal";

/**
 * I09 replay invariant (D1): replaying the recorded Transition Log over the
 * initial state reproduces the final state exactly. This is the foundation
 * for debug / audit / undo / datasets in later phases.
 */
describe("deterministic replay", () => {
  it("Initial State + Transition Log == Final State, for every canonical case", () => {
    for (const c of CANONICAL_CASES) {
      const { result } = runCanonicalCase(c);
      let replayed = normalizeInitialState(c.schema, c.initialState);
      for (const transition of result.transitions) {
        replayed = reduceTransition(replayed, transition);
      }
      expect(
        deepEqual(replayed, result.nextState),
        `${c.id}: replay diverged from final state`,
      ).toBe(true);
    }
  });

  it("running the same case twice yields byte-identical transitions and events", () => {
    for (const c of CANONICAL_CASES) {
      const first = runCanonicalCase(c).result;
      const second = runCanonicalCase(c).result;
      expect(
        JSON.stringify(first.transitions),
        `${c.id}: transitions differ between runs`,
      ).toBe(JSON.stringify(second.transitions));
      expect(
        JSON.stringify(first.events),
        `${c.id}: events differ between runs`,
      ).toBe(JSON.stringify(second.events));
      expect(
        JSON.stringify(first.nextState),
        `${c.id}: final state differs between runs`,
      ).toBe(JSON.stringify(second.nextState));
    }
  });
});
