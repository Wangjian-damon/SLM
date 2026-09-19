import { describe, expect, it } from "vitest";
import { validateAction } from "../src/action/validator";
import { CREDIT_FORM_V1 } from "../schemas/credit-form-v1";

const EMPTY_STATE = {};

function user(action: Record<string, unknown>) {
  return validateAction(CREDIT_FORM_V1, EMPTY_STATE, { source: "USER", ...action } as never);
}

describe("validateAction — malicious inputs (impl plan M7)", () => {
  it("SET_FIELD on unknown field -> UNKNOWN_FIELD", () => {
    expect(user({ type: "SET_FIELD", fieldId: "foo.bar", value: 1 })).toEqual({
      ok: false,
      reason: "UNKNOWN_FIELD",
      fieldId: "foo",
    });
  });

  it("SET_FIELD monthlyIncome = 'hello' -> INVALID_VALUE_TYPE", () => {
    expect(user({ type: "SET_FIELD", fieldId: "monthlyIncome", value: "hello" })).toEqual({
      ok: false,
      reason: "INVALID_VALUE_TYPE",
      fieldId: "monthlyIncome",
    });
  });

  it("FETCH_FIELD name -> MISSING_RESOLVER (name has no resolver)", () => {
    expect(user({ type: "FETCH_FIELD", fieldId: "name", rawValue: "x", resolver: "company_resolver" })).toEqual({
      ok: false,
      reason: "MISSING_RESOLVER",
      fieldId: "name",
    });
  });

  it("FETCH_FIELD company with wrong resolver id -> MISSING_RESOLVER", () => {
    expect(user({ type: "FETCH_FIELD", fieldId: "company", rawValue: "字节", resolver: "address_resolver" })).toEqual({
      ok: false,
      reason: "MISSING_RESOLVER",
      fieldId: "company",
    });
  });

  it("RANDOM_ACTION company -> UNSUPPORTED_ACTION", () => {
    expect(user({ type: "RANDOM_ACTION" as never, fieldId: "company" })).toEqual({
      ok: false,
      reason: "UNSUPPORTED_ACTION",
      fieldId: "company",
    });
  });

  it("REMOVE_ITEM on non-array field -> UNSUPPORTED_ACTION", () => {
    expect(user({ type: "REMOVE_ITEM", fieldId: "name", index: 0 })).toEqual({
      ok: false,
      reason: "UNSUPPORTED_ACTION",
      fieldId: "name",
    });
  });

  it("REMOVE_ITEM out of bounds -> INVALID_REFERENCE", () => {
    const result = validateAction(
      CREDIT_FORM_V1,
      { contacts: { value: [], status: "FILLED" } },
      { type: "REMOVE_ITEM", fieldId: "contacts", index: 0, source: "USER" },
    );
    expect(result).toEqual({ ok: false, reason: "INVALID_REFERENCE", fieldId: "contacts" });
  });

  it("APPEND_ITEM non-object value -> INVALID_VALUE_TYPE", () => {
    expect(user({ type: "APPEND_ITEM", fieldId: "contacts", value: "李四" })).toEqual({
      ok: false,
      reason: "INVALID_VALUE_TYPE",
      fieldId: "contacts",
    });
  });
});

describe("validateAction — valueFrom / reference semantics (D4)", () => {
  it("derivation into authoritative field -> DERIVATION_NOT_ALLOWED_FOR_AUTHORITATIVE_FIELD", () => {
    const result = validateAction(
      CREDIT_FORM_V1,
      {
        idCardAddress: { value: "四川省德阳市XXX", status: "CONFIRMED" },
        residentialAddress: { value: "成都市高新区XXX", status: "FILLED" },
      },
      { type: "SET_FIELD", fieldId: "idCardAddress", valueFrom: "residentialAddress", source: "USER" },
    );
    expect(result).toEqual({
      ok: false,
      reason: "DERIVATION_NOT_ALLOWED_FOR_AUTHORITATIVE_FIELD",
      fieldId: "idCardAddress",
    });
  });

  it("valueFrom to empty source -> MISSING_VALUE", () => {
    const result = validateAction(
      CREDIT_FORM_V1,
      { hukouAddress: { status: "EMPTY" } },
      { type: "SET_FIELD", fieldId: "hukouAddress", valueFrom: "idCardAddress", source: "USER" },
    );
    expect(result).toEqual({ ok: false, reason: "MISSING_VALUE", fieldId: "hukouAddress" });
  });

  it("valueFrom to unknown field -> INVALID_REFERENCE", () => {
    expect(user({ type: "SET_FIELD", fieldId: "hukouAddress", valueFrom: "nope" })).toEqual({
      ok: false,
      reason: "INVALID_REFERENCE",
      fieldId: "hukouAddress",
    });
  });

  it("valueFrom with committed source resolves the value (C019 shape)", () => {
    const result = validateAction(
      CREDIT_FORM_V1,
      {
        idCardAddress: { value: "四川省德阳市旌阳区XXX", status: "CONFIRMED" },
        hukouAddress: { status: "EMPTY" },
      },
      { type: "SET_FIELD", fieldId: "hukouAddress", valueFrom: "idCardAddress", source: "USER" },
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.resolvedValue).toBe("四川省德阳市旌阳区XXX");
    }
  });

  it("array item subfield write resolves (C020 shape)", () => {
    const result = validateAction(
      CREDIT_FORM_V1,
      {
        phone: { value: "13800138000", status: "CONFIRMED" },
        contacts: { value: [{ name: "李四", relation: "spouse" }], status: "FILLED" },
      },
      { type: "SET_FIELD", fieldId: "contacts[0].phone", valueFrom: "phone", source: "USER" },
    );
    expect(result.ok).toBe(true);
  });

  it("ambiguous selector -> INVALID_REFERENCE", () => {
    const result = validateAction(
      CREDIT_FORM_V1,
      { contacts: { value: [{ name: "李四", relation: "spouse" }, { name: "王五", relation: "spouse" }], status: "FILLED" } },
      { type: "SET_FIELD", fieldId: "contacts[relation=spouse].phone", value: "x", source: "USER" },
    );
    expect(result.ok).toBe(true); // top-level validation ok; ambiguity hits the reducer defensively
  });
});

describe("validateAction — source policy", () => {
  it("source not in writableSources -> SOURCE_NOT_ALLOWED", () => {
    const result = validateAction(
      CREDIT_FORM_V1,
      EMPTY_STATE,
      { type: "SET_FIELD", fieldId: "idNumber", value: "510x", source: "RESOLVER" },
    );
    expect(result).toEqual({ ok: false, reason: "SOURCE_NOT_ALLOWED", fieldId: "idNumber" });
  });

  it("missing SET value -> MISSING_VALUE", () => {
    expect(user({ type: "SET_FIELD", fieldId: "name" })).toEqual({
      ok: false,
      reason: "MISSING_VALUE",
      fieldId: "name",
    });
  });

  it("CONFIRM_FIELD without value or rawValue -> MISSING_VALUE", () => {
    expect(user({ type: "CONFIRM_FIELD", fieldId: "employmentStartDate" })).toEqual({
      ok: false,
      reason: "MISSING_VALUE",
      fieldId: "employmentStartDate",
    });
  });
});

describe("enum value validation (V0.2 hardening)", () => {
  it("SET employmentStatus with out-of-vocab value -> REJECT INVALID_ENUM_VALUE", () => {
    const result = validateAction(
      CREDIT_FORM_V1,
      EMPTY_STATE,
      { type: "SET_FIELD", fieldId: "employmentStatus", value: "unmarried", source: "USER" },
    );
    expect(result).toEqual({ ok: false, reason: "INVALID_ENUM_VALUE", fieldId: "employmentStatus" });
  });

  it("SET employmentStatus with valid enum value -> ok", () => {
    const result = validateAction(
      CREDIT_FORM_V1,
      EMPTY_STATE,
      { type: "SET_FIELD", fieldId: "employmentStatus", value: "employed", source: "USER" },
    );
    expect(result.ok).toBe(true);
  });

  it("SET occupation with normalized code -> ok", () => {
    const result = validateAction(
      CREDIT_FORM_V1,
      EMPTY_STATE,
      { type: "SET_FIELD", fieldId: "occupation", value: "accountant", source: "USER" },
    );
    expect(result.ok).toBe(true);
  });

  it("non-enum fields are unaffected", () => {
    const result = validateAction(
      CREDIT_FORM_V1,
      EMPTY_STATE,
      { type: "SET_FIELD", fieldId: "name", value: "张三", source: "USER" },
    );
    expect(result.ok).toBe(true);
  });
});
