import { describe, expect, it } from "vitest";
import { CANONICAL_CASES } from "../cases";
import { runCanonicalCase, type CanonicalCaseResult } from "../src/runtime/run-canonical-case";
import { parseFieldPath } from "../src/state/selectors";

const results: CanonicalCaseResult[] = CANONICAL_CASES.map(runCanonicalCase);

describe("canonical cases C001-C030", () => {
  it("corpus has exactly 30 cases", () => {
    expect(CANONICAL_CASES).toHaveLength(30);
    expect(new Set(CANONICAL_CASES.map((c) => c.id)).size).toBe(30);
  });

  CANONICAL_CASES.forEach((c, i) => {
    it(`${c.id} — ${c.name}`, () => {
      const result = results[i];
      const message = result.failures.join("\n") || "passed";
      expect(result.pass, `${c.id}: ${message}`).toBe(true);
      expect(result.failures).toEqual([]);
    });
  });
});

describe("runtime invariants across all cases (R03 §9)", () => {
  it("I01: no unknown-field mutation (every transition targets a schema field)", () => {
    for (const [i, c] of CANONICAL_CASES.entries()) {
      const result = results[i];
      for (const transition of result?.result.transitions ?? []) {
        const parsed = parseFieldPath(transition.fieldId);
        expect(parsed, `${c.id} ${transition.transitionId} unparsable`).not.toBeNull();
        expect(
          c.schema.fields[parsed?.fieldId ?? ""],
          `${c.id} mutates unknown field ${transition.fieldId}`,
        ).toBeDefined();
      }
    }
  });

  it("I02+I04: CRITICAL + SET_FIELD is never APPLY", () => {
    for (const [i, c] of CANONICAL_CASES.entries()) {
      const result = results[i];
      for (const decision of result?.result.decisions ?? []) {
        if (decision.type !== "APPLY") continue;
        // Runtime assigns a-{n}; map back to the case action by position.
        const actionIndex = Number(/^a-(\d+)$/.exec(decision.actionId)?.[1] ?? 0) - 1;
        const action = actionIndex >= 0 ? c.formIR.actions[actionIndex] : undefined;
        expect(action, `${c.id} ${decision.actionId} no source action`).toBeDefined();
        if (action?.type !== "SET_FIELD") continue;
        const topFieldId = parseFieldPath(action.fieldId ?? "")?.fieldId ?? "";
        const field = c.schema.fields[topFieldId];
        expect(
          field?.risk === "CRITICAL",
          `${c.id}: CRITICAL field ${topFieldId} was auto-applied`,
        ).toBe(false);
      }
    }
  });

  it("I03+I05: no unsupported action execution (transitions == executed decisions)", () => {
    for (const [i, c] of CANONICAL_CASES.entries()) {
      const result = results[i];
      const executed = (result?.result.decisions ?? []).filter(
        (d) => d.type !== "REJECT" && d.type !== "NO_OP",
      ).length;
      expect(result?.result.directTransitions.length, c.id).toBe(executed);
    }
  });

  it("I10: rule engine terminates without cycles", () => {
    for (const [i, c] of CANONICAL_CASES.entries()) {
      expect(results[i]?.result.ruleCycleDetected, c.id).toBe(false);
    }
  });
});
