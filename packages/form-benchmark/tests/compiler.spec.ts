import { describe, expect, it } from "vitest";
import { CANONICAL_CASES } from "../../form-runtime/cases";
import { compileCflToIr } from "../src/compiler";
import type { Cfl } from "../src/types";
import { normalizeInitialState } from "../../form-runtime/src/state/reducer";

function goldenCase(id: string) {
  const c = CANONICAL_CASES.find((candidate) => candidate.id === id);
  if (!c) throw new Error(`missing case ${id}`);
  return c;
}

function compileFor(id: string, cfl: Cfl) {
  const c = goldenCase(id);
  const result = compileCflToIr(cfl, c.schema, normalizeInitialState(c.schema, c.initialState));
  // Golden round-trip: compiled actions must equal the case's golden IR.
  expect(result.actions).toEqual([...c.formIR.actions]);
  return result;
}

describe("deterministic CFL -> IR compiler (golden round-trip)", () => {
  it("C001: SET exact -> SET_FIELD", () => {
    const result = compileFor("C001", {
      commands: [{ cmd: "SET", field: "name", value: "张三", exact: true }],
    });
    expect(result.warnings).toEqual([]);
  });

  it("C004: LOOKUP -> FETCH_FIELD with resolver from schema", () => {
    const result = compileFor("C004", {
      commands: [{ cmd: "LOOKUP", field: "company", lookup_value: "字节" }],
    });
    expect(result.warnings).toEqual([]);
  });

  it("C009: CLEAR -> CLEAR_FIELD", () => {
    compileFor("C009", { commands: [{ cmd: "CLEAR", field: "residentialAddress" }] });
  });

  it("C011: CLARIFY -> CLARIFY_FIELD with frozen reason", () => {
    compileFor("C011", {
      commands: [
        { cmd: "CLARIFY", field: "monthlyIncome", raw_value: "两万多", reason: "APPROXIMATE_VALUE" },
      ],
    });
  });

  it("C014: CONFIRM -> CONFIRM_FIELD", () => {
    compileFor("C014", {
      commands: [
        { cmd: "CONFIRM", field: "employmentStartDate", value: "2025-03", raw_value: "去年三月份" },
      ],
    });
  });

  it("C019: COPY -> SET_FIELD valueFrom", () => {
    compileFor("C019", {
      commands: [{ cmd: "COPY", field: "hukouAddress", from_field: "idCardAddress" }],
    });
  });

  it("C024: unemployed SET compiles to exactly one action (no derived clears)", () => {
    const result = compileFor("C024", {
      commands: [{ cmd: "SET", field: "employmentStatus", value: "unemployed", exact: true }],
    });
    expect(result.actions).toHaveLength(1);
    expect(result.actions[0]?.type).toBe("SET_FIELD");
  });

  it("C026: APPEND -> APPEND_ITEM with item payload", () => {
    compileFor("C026", {
      commands: [{ cmd: "APPEND", field: "contacts", item: { relation: "spouse" } }],
    });
  });

  it("C027: REMOVE with match resolves the index from state", () => {
    compileFor("C027", {
      commands: [{ cmd: "REMOVE", field: "contacts", match: { name: "李四" } }],
    });
  });

  it("C029: SET with selector path passes through unchanged", () => {
    compileFor("C029", {
      commands: [
        { cmd: "SET", field: "employments[primary].monthlyIncome", value: 30000, exact: true },
        { cmd: "SET", field: "employments[part_time].monthlyIncome", value: 5000, exact: true },
      ],
    });
  });

  it("unresolvable REMOVE compiles to index -1 (runtime rejects loudly)", () => {
    const c = goldenCase("C027");
    const result = compileCflToIr(
      { commands: [{ cmd: "REMOVE", field: "contacts", match: { name: "不存在" } }] },
      c.schema,
      normalizeInitialState(c.schema, c.initialState),
    );
    expect(result.actions[0]?.index).toBe(-1);
  });

  it("unknown slot is skipped with a warning, not compiled", () => {
    const c = goldenCase("C001");
    const result = compileCflToIr(
      { commands: [{ cmd: "SET", field: "not_a_slot", value: "x", exact: true }] },
      c.schema,
      normalizeInitialState(c.schema, c.initialState),
    );
    expect(result.actions).toEqual([]);
    expect(result.warnings[0]).toContain("unknown slot");
  });

  it("non-exact SET compiles to CLARIFY_FIELD (C011 shape via SET path)", () => {
    const c = goldenCase("C011");
    const result = compileCflToIr(
      { commands: [{ cmd: "SET", field: "monthlyIncome", raw_value: "两万多", exact: false }] },
      c.schema,
      normalizeInitialState(c.schema, c.initialState),
    );
    const golden = [...c.formIR.actions];
    expect(result.actions).toEqual(golden);
  });

  it("COPY from unknown slot is skipped with a warning", () => {
    const c = goldenCase("C019");
    const result = compileCflToIr(
      { commands: [{ cmd: "COPY", field: "hukouAddress", from_field: "nope" }] },
      c.schema,
      normalizeInitialState(c.schema, c.initialState),
    );
    expect(result.actions).toEqual([]);
    expect(result.warnings.length).toBe(1);
  });
});
