import { describe, expect, it } from "vitest";
import { runRuleSet, MAX_RULE_PASSES, transitionSignature } from "../src/rules/engine";
import type { DomainRule, StateTransitionDraft } from "../src/rules/types";
import { CREDIT_FORM_V1 } from "../schemas/credit-form-v1";
import { CREDIT_FORM_RULES } from "../src/rules/credit-form-v1.rules";

let idCounter = 0;
const nextId = () => `t-${++idCounter}`;

describe("credit domain rules", () => {
  it("R001: unemployed clears filled employment fields (C024 shape)", () => {
    const result = runRuleSet(
      CREDIT_FORM_RULES,
      CREDIT_FORM_V1,
      {
        employmentStatus: { value: "unemployed", status: "FILLED" },
        company: { value: "腾讯", status: "FILLED" },
        occupation: { value: "frontend_engineer", status: "FILLED" },
        employmentStartDate: { value: "2020-05", status: "FILLED" },
      },
      nextId,
    );
    expect(result.derived.map((t) => `${t.type} ${t.fieldId}`)).toEqual([
      "CLEAR company",
      "CLEAR occupation",
      "CLEAR employmentStartDate",
    ]);
    expect(result.derived.every((t) => t.ruleId === "employment.unemployed.clear_fields")).toBe(true);
    expect(result.state.company).toEqual({ status: "EMPTY" });
    expect(result.cycleDetected).toBe(false);
  });

  it("R001: does not clear already-empty fields", () => {
    const result = runRuleSet(
      CREDIT_FORM_RULES,
      CREDIT_FORM_V1,
      { employmentStatus: { value: "unemployed", status: "FILLED" } },
      nextId,
    );
    expect(result.derived).toEqual([]);
  });

  it("R002: income conflict clarifies annualIncome (C023 shape)", () => {
    const result = runRuleSet(
      CREDIT_FORM_RULES,
      CREDIT_FORM_V1,
      {
        monthlyIncome: { value: 30000, status: "FILLED" },
        annualIncome: { value: 200000, status: "FILLED" },
      },
      nextId,
    );
    expect(result.derived).toHaveLength(1);
    const draft = result.derived[0];
    expect(draft?.type).toBe("STATUS_CHANGE");
    expect(draft?.fieldId).toBe("annualIncome");
    expect(draft?.reasonCode).toBe("CROSS_FIELD_INCOME_CONFLICT");
    // committed value is preserved; only the status changes (I05)
    expect(result.state.annualIncome?.value).toBe(200000);
    expect(result.state.annualIncome?.status).toBe("CLARIFY_REQUIRED");
  });

  it("R002: consistent incomes do not trigger", () => {
    const result = runRuleSet(
      CREDIT_FORM_RULES,
      CREDIT_FORM_V1,
      {
        monthlyIncome: { value: 30000, status: "FILLED" },
        annualIncome: { value: 360000, status: "FILLED" },
      },
      nextId,
    );
    expect(result.derived).toEqual([]);
  });

  it("R005: incomplete contact clarifies the array field (C026 shape)", () => {
    const result = runRuleSet(
      CREDIT_FORM_RULES,
      CREDIT_FORM_V1,
      { contacts: { value: [{ relation: "spouse" }], status: "FILLED" } },
      nextId,
    );
    expect(result.derived).toHaveLength(1);
    expect(result.derived[0]?.reasonCode).toBe("CONTACT_INCOMPLETE");
    expect(result.state.contacts?.status).toBe("CLARIFY_REQUIRED");
    expect(result.state.contacts?.value).toEqual([{ relation: "spouse" }]);
  });

  it("rule output converges: second pass produces no new transitions", () => {
    const result = runRuleSet(
      CREDIT_FORM_RULES,
      CREDIT_FORM_V1,
      { contacts: { value: [{ relation: "spouse" }], status: "FILLED" } },
      nextId,
    );
    expect(result.cycleDetected).toBe(false);
    expect(result.derived).toHaveLength(1);
  });
});

describe("rule safety (M8 / I10)", () => {
  const flipRule: DomainRule = {
    ruleId: "test.flip",
    description: "oscillates forever",
    evaluate: ({ state }) => {
      const company = state.company;
      const drafts: StateTransitionDraft[] = [
        company?.value === "A"
          ? { type: "SET", fieldId: "company", value: "B" }
          : { type: "SET", fieldId: "company", value: "A" },
      ];
      return drafts;
    },
  };

  it("oscillating rules hit MAX_RULE_PASSES -> RUNTIME_RULE_CYCLE, no hang", () => {
    const result = runRuleSet([flipRule], CREDIT_FORM_V1, { company: { status: "EMPTY" } }, nextId);
    expect(result.cycleDetected).toBe(true);
    expect(result.derived.length).toBe(MAX_RULE_PASSES);
  });

  it("fixed-point rules converge before the pass cap", () => {
    const rule: DomainRule = {
      ruleId: "test.fixed",
      description: "fires once",
      evaluate: ({ state }) =>
        state.name?.status === "EMPTY" ? [{ type: "SET", fieldId: "name", value: "x" }] : [],
    };
    const result = runRuleSet([rule], CREDIT_FORM_V1, { name: { status: "EMPTY" } }, nextId);
    expect(result.cycleDetected).toBe(false);
    expect(result.derived).toHaveLength(1);
  });

  it("signature dedup treats identical drafts as already applied", () => {
    const draft: StateTransitionDraft = { type: "CLEAR", fieldId: "company" };
    expect(transitionSignature(draft)).toBe(transitionSignature({ ...draft }));
    expect(transitionSignature(draft)).not.toBe(
      transitionSignature({ ...draft, fieldId: "occupation" }),
    );
  });
});

describe("R006 education -> degree derivation", () => {
  it("bachelor education derives bachelor degree", () => {
    const result = runRuleSet(
      CREDIT_FORM_RULES,
      CREDIT_FORM_V1,
      { education: { value: "bachelor", status: "FILLED" } },
      nextId,
    );
    expect(result.derived.map((t) => `${t.type} ${t.fieldId}=${t.value}`)).toEqual([
      "SET degree=bachelor",
    ]);
    expect(result.state.degree?.value).toBe("bachelor");
    expect(result.cycleDetected).toBe(false);
  });

  it("master and doctor derive respectively", () => {
    const master = runRuleSet(CREDIT_FORM_RULES, CREDIT_FORM_V1, { education: { value: "master", status: "FILLED" } }, nextId);
    expect(master.state.degree?.value).toBe("master");
    const doctor = runRuleSet(CREDIT_FORM_RULES, CREDIT_FORM_V1, { education: { value: "doctor", status: "FILLED" } }, nextId);
    expect(doctor.state.degree?.value).toBe("doctor");
  });

  it("college (no degree) derives nothing", () => {
    const result = runRuleSet(
      CREDIT_FORM_RULES,
      CREDIT_FORM_V1,
      { education: { value: "college", status: "FILLED" } },
      nextId,
    );
    expect(result.derived).toEqual([]);
    expect(result.state.degree?.value).toBeUndefined();
  });

  it("converges when degree already matches", () => {
    const result = runRuleSet(
      CREDIT_FORM_RULES,
      CREDIT_FORM_V1,
      { education: { value: "bachelor", status: "FILLED" }, degree: { value: "bachelor", status: "FILLED" } },
      nextId,
    );
    expect(result.derived).toEqual([]);
  });
});
