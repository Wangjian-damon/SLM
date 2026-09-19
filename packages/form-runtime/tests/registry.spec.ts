import { describe, expect, it } from "vitest";
import { SchemaRegistry } from "../src/schema/registry";
import { CREDIT_FORM_V1 } from "../schemas/credit-form-v1";
import { CREDIT_FORM_RULES } from "../src/rules/credit-form-v1.rules";

const registry = new SchemaRegistry(CREDIT_FORM_V1, CREDIT_FORM_RULES);

describe("SchemaRegistry", () => {
  it("hasField for existing top-level fields", () => {
    expect(registry.hasField("company")).toBe(true);
    expect(registry.hasField("monthlyIncome")).toBe(true);
  });

  it("hasField handles nested and array paths", () => {
    expect(registry.hasField("contacts[0].phone")).toBe(true);
    expect(registry.hasField("employments[primary].monthlyIncome")).toBe(true);
    expect(registry.hasField("contacts[0]")).toBe(true);
  });

  it("rejects unknown fields and malformed paths", () => {
    expect(registry.hasField("company.address.street")).toBe(false); // unknown top-level
    expect(registry.hasField("foo")).toBe(false);
    expect(registry.hasField("foo.bar")).toBe(false);
    expect(registry.hasField("contacts[x]y")).toBe(false);
    expect(registry.hasField("")).toBe(false);
  });

  it("getField returns the frozen schema entry", () => {
    const company = registry.getField("company");
    expect(company?.resolver).toBe("company_resolver");
    expect(company?.risk).toBe("MEDIUM");
    expect(registry.getField("nope")).toBeUndefined();
  });

  it("getRules returns the attached domain rule set", () => {
    expect(registry.getRules().map((rule) => rule.ruleId)).toEqual([
      "employment.unemployed.clear_fields",
      "employment.income_conflict.clarify",
      "education.degree.derive",
      "contacts.incomplete.clarify",
    ]);
  });

  it("schema carries no UI concerns", () => {
    const serialized = JSON.stringify(CREDIT_FORM_V1);
    for (const banned of ["placeholder", "inputWidth", "labelColor", "css", "widget"]) {
      expect(serialized.includes(banned)).toBe(false);
    }
  });
});
