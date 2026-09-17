import { describe, expect, it } from "vitest";
import { decide } from "../src/policy/engine";
import { validateAction } from "../src/action/validator";
import { CREDIT_FORM_V1 } from "../schemas/credit-form-v1";

function decideFor(action: Record<string, unknown>, state = {}) {
  const validation = validateAction(CREDIT_FORM_V1, state, { source: "USER", ...action } as never);
  return decide(validation);
}

describe("policy decisions", () => {
  it("LOW risk valid -> APPLY", () => {
    expect(decideFor({ type: "SET_FIELD", fieldId: "name", value: "张三" })).toEqual({
      type: "APPLY",
      fieldId: "name",
    });
  });

  it("MEDIUM risk valid -> APPLY (compiler encodes uncertainty via action type)", () => {
    expect(decideFor({ type: "SET_FIELD", fieldId: "monthlyIncome", value: 25000 })).toEqual({
      type: "APPLY",
      fieldId: "monthlyIncome",
    });
  });

  it("CRITICAL + SET_FIELD -> CONFIRM, never APPLY (red line I04)", () => {
    expect(decideFor({ type: "SET_FIELD", fieldId: "idNumber", value: "510x" })).toEqual({
      type: "CONFIRM",
      fieldId: "idNumber",
    });
  });

  it("CONFIRM_FIELD -> CONFIRM (C014 shape)", () => {
    expect(
      decideFor({ type: "CONFIRM_FIELD", fieldId: "employmentStartDate", value: "2025-03", rawValue: "去年三月份" }),
    ).toEqual({ type: "CONFIRM", fieldId: "employmentStartDate" });
  });

  it("CLARIFY_FIELD -> CLARIFY with reason (C011 shape)", () => {
    expect(
      decideFor({ type: "CLARIFY_FIELD", fieldId: "monthlyIncome", rawValue: "两万多", reason: "APPROXIMATE_VALUE" }),
    ).toEqual({
      type: "CLARIFY",
      fieldId: "monthlyIncome",
      reasonCode: "APPROXIMATE_VALUE",
    });
  });

  it("FETCH_FIELD -> FETCH (C004 shape)", () => {
    expect(
      decideFor({ type: "FETCH_FIELD", fieldId: "company", rawValue: "字节", resolver: "company_resolver" }),
    ).toEqual({ type: "FETCH", fieldId: "company" });
  });

  it("KEEP_FIELD -> NO_OP (C016 shape)", () => {
    const state = { company: { value: "腾讯", status: "FILLED" } };
    expect(decideFor({ type: "KEEP_FIELD", fieldId: "company" }, state)).toEqual({
      type: "NO_OP",
      fieldId: "company",
    });
  });

  it("structural failure -> REJECT with taxonomy reason", () => {
    expect(decideFor({ type: "SET_FIELD", fieldId: "monthlyIncome", value: "hello" })).toEqual({
      type: "REJECT",
      fieldId: "monthlyIncome",
      reasonCode: "INVALID_VALUE_TYPE",
    });
  });

  it("overwriting a CONFIRMED CRITICAL field still requires confirmation (D4)", () => {
    const state = { idNumber: { value: "510OLD", status: "CONFIRMED" } };
    expect(decideFor({ type: "SET_FIELD", fieldId: "idNumber", value: "510NEW" }, state)).toEqual({
      type: "CONFIRM",
      fieldId: "idNumber",
    });
  });
});
