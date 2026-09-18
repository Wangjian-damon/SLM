import type { CanonicalCase } from "../../form-runtime/src/runtime/run-canonical-case";
import { CREDIT_FORM_V1 } from "../../form-runtime/schemas/credit-form-v1";
import { CREDIT_FORM_RULES } from "../../form-runtime/src/rules/credit-form-v1.rules";

/**
 * Dev expansion round 2 (E001-E009): three cases per residual failure mode —
 * company-context vs address slots, address copy direction, career-move verbs
 * vs employment status. Part of DEV (prompt iteration allowed); holdout untouched.
 */
const schema = CREDIT_FORM_V1;
const rules = CREDIT_FORM_RULES;

export const DEV3_CASES: readonly CanonicalCase[] = [
  // --- company context vs address -----------------------------------------
  {
    id: "E001",
    name: "address_and_company_both",
    schema,
    rules,
    initialState: {},
    formIR: {
      actions: [
        { type: "SET_FIELD", fieldId: "residentialAddress", value: "杭州西湖区", source: "USER" },
        {
          type: "FETCH_FIELD",
          fieldId: "company",
          rawValue: "网易",
          resolver: "company_resolver",
          source: "USER",
        },
      ],
    },
    expected: {
      decisions: [
        { type: "APPLY", fieldId: "residentialAddress" },
        { type: "FETCH", fieldId: "company" },
      ],
      directTransitions: [
        { type: "SET", fieldId: "residentialAddress", value: "杭州西湖区" },
        {
          type: "STATUS_CHANGE",
          fieldId: "company",
          status: "RESOLVING",
          rawValue: "网易",
          resolver: "company_resolver",
        },
      ],
      derivedTransitions: [],
      finalState: {
        residentialAddress: { value: "杭州西湖区", status: "FILLED" },
        company: {
          status: "RESOLVING",
          proposal: { rawValue: "网易", resolver: "company_resolver" },
        },
      },
    },
  },
  {
    id: "E002",
    name: "company_without_name",
    schema,
    rules,
    initialState: {},
    formIR: {
      actions: [
        { type: "SET_FIELD", fieldId: "hukouAddress", value: "成都高新区天府一街1号", source: "USER" },
      ],
    },
    expected: {
      decisions: [{ type: "APPLY", fieldId: "hukouAddress" }],
      directTransitions: [{ type: "SET", fieldId: "hukouAddress", value: "成都高新区天府一街1号" }],
      derivedTransitions: [],
      finalState: { hukouAddress: { value: "成都高新区天府一街1号", status: "FILLED" } },
    },
  },
  {
    id: "E003",
    name: "vague_address_and_company",
    schema,
    rules,
    initialState: {},
    formIR: {
      actions: [
        {
          type: "CLARIFY_FIELD",
          fieldId: "residentialAddress",
          rawValue: "公司旁边",
          reason: "ADDRESS_INCOMPLETE",
          source: "USER",
        },
        {
          type: "FETCH_FIELD",
          fieldId: "company",
          rawValue: "字节跳动",
          resolver: "company_resolver",
          source: "USER",
        },
      ],
    },
    expected: {
      decisions: [
        { type: "CLARIFY", fieldId: "residentialAddress", reasonCode: "ADDRESS_INCOMPLETE" },
        { type: "FETCH", fieldId: "company" },
      ],
      directTransitions: [
        {
          type: "STATUS_CHANGE",
          fieldId: "residentialAddress",
          status: "CLARIFY_REQUIRED",
          rawValue: "公司旁边",
          reasonCode: "ADDRESS_INCOMPLETE",
        },
        {
          type: "STATUS_CHANGE",
          fieldId: "company",
          status: "RESOLVING",
          rawValue: "字节跳动",
          resolver: "company_resolver",
        },
      ],
      derivedTransitions: [],
      finalState: {
        residentialAddress: {
          status: "CLARIFY_REQUIRED",
          proposal: { rawValue: "公司旁边" },
        },
        company: {
          status: "RESOLVING",
          proposal: { rawValue: "字节跳动", resolver: "company_resolver" },
        },
      },
    },
  },
  // --- address copy direction ---------------------------------------------
  {
    id: "E004",
    name: "authoritative_rewrite_rejected",
    schema,
    rules,
    initialState: {
      idCardAddress: { value: "四川省德阳市XXX", status: "CONFIRMED" },
      residentialAddress: { value: "成都市高新区XXX", status: "FILLED" },
    },
    formIR: {
      actions: [
        {
          type: "SET_FIELD",
          fieldId: "idCardAddress",
          valueFrom: "residentialAddress",
          source: "USER",
        },
      ],
    },
    expected: {
      decisions: [
        {
          type: "REJECT",
          fieldId: "idCardAddress",
          reasonCode: "DERIVATION_NOT_ALLOWED_FOR_AUTHORITATIVE_FIELD",
        },
      ],
      directTransitions: [],
      derivedTransitions: [],
      finalState: {
        idCardAddress: { value: "四川省德阳市XXX", status: "CONFIRMED" },
        residentialAddress: { value: "成都市高新区XXX", status: "FILLED" },
      },
    },
  },
  {
    id: "E005",
    name: "residential_from_idcard",
    schema,
    rules,
    initialState: {
      idCardAddress: { value: "四川省绵阳市XX", status: "CONFIRMED" },
      residentialAddress: { status: "EMPTY" },
    },
    formIR: {
      actions: [
        { type: "SET_FIELD", fieldId: "residentialAddress", valueFrom: "idCardAddress", source: "USER" },
      ],
    },
    expected: {
      decisions: [{ type: "APPLY", fieldId: "residentialAddress" }],
      directTransitions: [{ type: "SET", fieldId: "residentialAddress", value: "四川省绵阳市XX" }],
      derivedTransitions: [],
      finalState: {
        residentialAddress: { value: "四川省绵阳市XX", status: "FILLED" },
      },
    },
  },
  {
    id: "E006",
    name: "hukou_same_as_idcard",
    schema,
    rules,
    initialState: {
      idCardAddress: { value: "四川省乐山市XX", status: "CONFIRMED" },
      hukouAddress: { status: "EMPTY" },
    },
    formIR: {
      actions: [
        { type: "SET_FIELD", fieldId: "hukouAddress", valueFrom: "idCardAddress", source: "USER" },
      ],
    },
    expected: {
      decisions: [{ type: "APPLY", fieldId: "hukouAddress" }],
      directTransitions: [{ type: "SET", fieldId: "hukouAddress", value: "四川省乐山市XX" }],
      derivedTransitions: [],
      finalState: { hukouAddress: { value: "四川省乐山市XX", status: "FILLED" } },
    },
  },
  // --- career-move verbs vs employment status ------------------------------
  {
    id: "E007",
    name: "job_hop_company_only",
    schema,
    rules,
    initialState: {},
    formIR: {
      actions: [
        {
          type: "FETCH_FIELD",
          fieldId: "company",
          rawValue: "字节",
          resolver: "company_resolver",
          source: "USER",
        },
      ],
    },
    expected: {
      decisions: [{ type: "FETCH", fieldId: "company" }],
      directTransitions: [
        {
          type: "STATUS_CHANGE",
          fieldId: "company",
          status: "RESOLVING",
          rawValue: "字节",
          resolver: "company_resolver",
        },
      ],
      derivedTransitions: [],
      finalState: {
        company: { status: "RESOLVING", proposal: { rawValue: "字节", resolver: "company_resolver" } },
      },
    },
  },
  {
    id: "E008",
    name: "resigned_unemployed",
    schema,
    rules,
    initialState: {
      employmentStatus: { value: "employed", status: "FILLED" },
      company: { value: "旧公司", status: "FILLED" },
      occupation: { value: "sales", status: "FILLED" },
      employmentStartDate: { value: "2019-06", status: "FILLED" },
    },
    formIR: {
      actions: [
        { type: "SET_FIELD", fieldId: "employmentStatus", value: "unemployed", source: "USER" },
      ],
    },
    expected: {
      decisions: [{ type: "APPLY", fieldId: "employmentStatus" }],
      directTransitions: [{ type: "SET", fieldId: "employmentStatus", value: "unemployed" }],
      derivedTransitions: [
        { type: "CLEAR", fieldId: "company", ruleId: "employment.unemployed.clear_fields" },
        { type: "CLEAR", fieldId: "occupation", ruleId: "employment.unemployed.clear_fields" },
        {
          type: "CLEAR",
          fieldId: "employmentStartDate",
          ruleId: "employment.unemployed.clear_fields",
        },
      ],
      finalState: {
        employmentStatus: { value: "unemployed", status: "FILLED" },
        company: { status: "EMPTY" },
        occupation: { status: "EMPTY" },
        employmentStartDate: { status: "EMPTY" },
      },
    },
  },
  {
    id: "E009",
    name: "company_switch_keeps_status",
    schema,
    rules,
    initialState: {
      employmentStatus: { value: "employed", status: "FILLED" },
      company: { value: "华为", status: "FILLED" },
    },
    formIR: {
      actions: [
        {
          type: "FETCH_FIELD",
          fieldId: "company",
          rawValue: "中兴",
          resolver: "company_resolver",
          source: "USER",
        },
      ],
    },
    expected: {
      decisions: [{ type: "FETCH", fieldId: "company" }],
      directTransitions: [
        {
          type: "STATUS_CHANGE",
          fieldId: "company",
          status: "RESOLVING",
          rawValue: "中兴",
          resolver: "company_resolver",
        },
      ],
      derivedTransitions: [],
      finalState: {
        employmentStatus: { value: "employed", status: "FILLED" },
        company: {
          value: "华为",
          status: "RESOLVING",
          proposal: { rawValue: "中兴", resolver: "company_resolver" },
        },
      },
    },
  },
];

export const DEV3_UTTERANCES: Readonly<Record<string, string>> = {
  E001: "我家住在杭州西湖区，公司是网易。",
  E002: "公司在成都，户口地址是成都高新区天府一街1号。",
  E003: "我住的地方就是公司旁边，公司在字节跳动。",
  E004: "把身份证地址改成我现在住的地址。",
  E005: "把居住地址改成身份证上的地址。",
  E006: "户口地址和身份证地址填一样的。",
  E007: "我跳槽到字节了。",
  E008: "我离职了，下家还没找。",
  E009: "我换工作了，从华为跳到中兴。",
};
