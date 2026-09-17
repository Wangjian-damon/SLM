import { describe, expect, it } from "vitest";
import { reduceTransition, normalizeInitialState } from "../src/state/reducer";
import type { StateTransition } from "../src/runtime/types";
import type { FormState } from "../src/state/types";
import { CREDIT_FORM_V1 } from "../schemas/credit-form-v1";

function transition(overrides: Partial<StateTransition> & { type: StateTransition["type"]; fieldId: string }): StateTransition {
  return { transitionId: "t-x", origin: "DIRECT", ...overrides };
}

const FILLED_NAME: FormState = {
  name: { value: "张三", status: "FILLED" },
};

describe("reduceTransition", () => {
  it("EMPTY -> FILLED", () => {
    const next = reduceTransition({ name: { status: "EMPTY" } }, transition({ type: "SET", fieldId: "name", value: "张三" }));
    expect(next.name?.status).toBe("FILLED");
    expect(next.name?.value).toBe("张三");
    expect(next.name?.proposal).toBeUndefined();
  });

  it("FILLED -> FILLED overwrites committed value", () => {
    const next = reduceTransition(FILLED_NAME, transition({ type: "SET", fieldId: "name", value: "张山" }));
    expect(next.name?.value).toBe("张山");
    expect(next.name?.status).toBe("FILLED");
  });

  it("FILLED -> EMPTY via CLEAR", () => {
    const next = reduceTransition(FILLED_NAME, transition({ type: "CLEAR", fieldId: "name" }));
    expect(next.name).toEqual({ status: "EMPTY" });
  });

  it("is pure: nextState !== oldState, old state untouched", () => {
    const next = reduceTransition(FILLED_NAME, transition({ type: "SET", fieldId: "name", value: "张山" }));
    expect(next).not.toBe(FILLED_NAME);
    expect(FILLED_NAME.name?.value).toBe("张三");
  });

  it("array APPEND", () => {
    const state: FormState = { contacts: { value: [], status: "FILLED" } };
    const next = reduceTransition(state, transition({ type: "APPEND", fieldId: "contacts", value: { name: "李四" } }));
    expect(next.contacts?.value).toEqual([{ name: "李四" }]);
  });

  it("array REMOVE by index", () => {
    const state: FormState = {
      contacts: { value: [{ name: "张三" }, { name: "李四" }], status: "FILLED" },
    };
    const next = reduceTransition(state, transition({ type: "REMOVE", fieldId: "contacts", index: 1 }));
    expect(next.contacts?.value).toEqual([{ name: "张三" }]);
  });

  it("CONFIRM_REQUIRED keeps committed value and stores proposal", () => {
    const next = reduceTransition(
      { idNumber: { status: "EMPTY" } },
      transition({ type: "STATUS_CHANGE", fieldId: "idNumber", status: "CONFIRM_REQUIRED", value: "510x", causedByActionId: "a-1" }),
    );
    expect(next.idNumber?.status).toBe("CONFIRM_REQUIRED");
    expect(next.idNumber?.proposal?.value).toBe("510x");
    expect(next.idNumber?.proposal?.sourceActionId).toBe("a-1");
    expect(next.idNumber?.value).toBeUndefined();
  });

  it("RESOLVING keeps committed value and stores rawValue + resolver", () => {
    const state: FormState = { company: { value: "腾讯", status: "FILLED" } };
    const next = reduceTransition(
      state,
      transition({ type: "STATUS_CHANGE", fieldId: "company", status: "RESOLVING", rawValue: "字节", resolver: "company_resolver" }),
    );
    expect(next.company?.value).toBe("腾讯");
    expect(next.company?.status).toBe("RESOLVING");
    expect(next.company?.proposal?.rawValue).toBe("字节");
    expect(next.company?.proposal?.resolver).toBe("company_resolver");
  });

  it("nested SET via array index", () => {
    const state: FormState = {
      contacts: { value: [{ name: "李四", relation: "spouse" }], status: "FILLED" },
    };
    const next = reduceTransition(state, transition({ type: "SET", fieldId: "contacts[0].phone", value: "13800138000" }));
    expect(next.contacts?.value).toEqual([{ name: "李四", relation: "spouse", phone: "13800138000" }]);
  });

  it("nested SET via type selector", () => {
    const state: FormState = {
      employments: { value: [{ type: "primary" }, { type: "part_time" }], status: "FILLED" },
    };
    const next = reduceTransition(state, transition({ type: "SET", fieldId: "employments[part_time].monthlyIncome", value: 5000 }));
    expect(next.employments?.value).toEqual([
      { type: "primary" },
      { type: "part_time", monthlyIncome: 5000 },
    ]);
  });

  it("invalid nested path leaves state unchanged", () => {
    const state: FormState = { contacts: { value: [], status: "FILLED" } };
    const next = reduceTransition(state, transition({ type: "SET", fieldId: "contacts[3].phone", value: "x" }));
    expect(next).toBe(state);
  });

  it("normalizeInitialState fills missing schema fields with EMPTY", () => {
    const normalized = normalizeInitialState(CREDIT_FORM_V1, { name: { value: "张三", status: "FILLED" } });
    expect(Object.keys(normalized).sort()).toEqual(Object.keys(CREDIT_FORM_V1.fields).sort());
    expect(normalized.company).toEqual({ status: "EMPTY" });
    expect(normalized.name?.value).toBe("张三");
  });
});
