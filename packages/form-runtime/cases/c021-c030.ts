import type { CanonicalCase } from "../src/runtime/run-canonical-case";
import { CREDIT_FORM_V1 } from "../schemas/credit-form-v1";
import { CREDIT_FORM_RULES } from "../src/rules/credit-form-v1.rules";

const schema = CREDIT_FORM_V1;
const rules = CREDIT_FORM_RULES;

export const C021_C030: CanonicalCase[] = [
  {
    id: "C021",
    name: "critical_field_requires_confirmation",
    schema,
    rules,
    initialState: { idNumber: { status: "EMPTY" } },
    formIR: {
      actions: [
        { type: "SET_FIELD", fieldId: "idNumber", value: "510XXXXXXXXXXXXXXX", source: "USER" },
      ],
    },
    expected: {
      decisions: [{ type: "CONFIRM", fieldId: "idNumber" }],
      directTransitions: [
        {
          type: "STATUS_CHANGE",
          fieldId: "idNumber",
          status: "CONFIRM_REQUIRED",
          value: "510XXXXXXXXXXXXXXX",
        },
      ],
      derivedTransitions: [],
      finalState: {
        idNumber: {
          status: "CONFIRM_REQUIRED",
          proposal: { value: "510XXXXXXXXXXXXXXX" },
        },
      },
      events: [{ type: "FIELD_CONFIRMATION_REQUIRED", fieldId: "idNumber" }],
    },
  },
  {
    id: "C022",
    name: "reject_derived_identity_address",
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
      },
      events: [
        {
          type: "ACTION_REJECTED",
          fieldId: "idCardAddress",
          reasonCode: "DERIVATION_NOT_ALLOWED_FOR_AUTHORITATIVE_FIELD",
        },
      ],
    },
  },
  {
    id: "C023",
    name: "detect_income_conflict",
    schema,
    rules,
    initialState: {
      monthlyIncome: { status: "EMPTY" },
      annualIncome: { status: "EMPTY" },
    },
    formIR: {
      actions: [
        { type: "SET_FIELD", fieldId: "monthlyIncome", value: 30000, source: "USER" },
        { type: "SET_FIELD", fieldId: "annualIncome", value: 200000, source: "USER" },
      ],
    },
    expected: {
      decisions: [
        { type: "APPLY", fieldId: "monthlyIncome" },
        { type: "APPLY", fieldId: "annualIncome" },
      ],
      directTransitions: [
        { type: "SET", fieldId: "monthlyIncome", value: 30000 },
        { type: "SET", fieldId: "annualIncome", value: 200000 },
      ],
      derivedTransitions: [
        {
          type: "STATUS_CHANGE",
          fieldId: "annualIncome",
          status: "CLARIFY_REQUIRED",
          reasonCode: "CROSS_FIELD_INCOME_CONFLICT",
          ruleId: "employment.income_conflict.clarify",
        },
      ],
      finalState: {
        monthlyIncome: { value: 30000, status: "FILLED" },
        annualIncome: { value: 200000, status: "CLARIFY_REQUIRED" },
      },
      events: [
        { type: "FIELD_UPDATED", fieldId: "monthlyIncome" },
        { type: "FIELD_UPDATED", fieldId: "annualIncome" },
        { type: "FIELD_CLARIFICATION_REQUIRED", fieldId: "annualIncome" },
      ],
    },
  },
  {
    id: "C024",
    name: "unemployed_clears_employment_fields",
    schema,
    rules,
    initialState: {
      employmentStatus: { value: "employed", status: "FILLED" },
      company: { value: "腾讯", status: "FILLED" },
      occupation: { value: "frontend_engineer", status: "FILLED" },
      employmentStartDate: { value: "2020-05", status: "FILLED" },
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
    id: "C025",
    name: "freelance_company_conflict",
    schema,
    rules,
    initialState: {
      employmentStatus: { status: "EMPTY" },
      company: { status: "EMPTY" },
    },
    formIR: {
      actions: [
        { type: "SET_FIELD", fieldId: "employmentStatus", value: "freelance", source: "USER" },
        {
          type: "CLARIFY_FIELD",
          fieldId: "company",
          rawValue: "腾讯",
          reason: "EMPLOYMENT_SEMANTIC_CONFLICT",
          source: "USER",
        },
      ],
    },
    expected: {
      decisions: [
        { type: "APPLY", fieldId: "employmentStatus" },
        { type: "CLARIFY", fieldId: "company", reasonCode: "EMPLOYMENT_SEMANTIC_CONFLICT" },
      ],
      directTransitions: [
        { type: "SET", fieldId: "employmentStatus", value: "freelance" },
        {
          type: "STATUS_CHANGE",
          fieldId: "company",
          status: "CLARIFY_REQUIRED",
          rawValue: "腾讯",
          reasonCode: "EMPLOYMENT_SEMANTIC_CONFLICT",
        },
      ],
      derivedTransitions: [],
      finalState: {
        employmentStatus: { value: "freelance", status: "FILLED" },
        company: { status: "CLARIFY_REQUIRED", proposal: { rawValue: "腾讯" } },
      },
    },
  },
  {
    id: "C026",
    name: "append_incomplete_contact",
    schema,
    rules,
    initialState: { contacts: { value: [], status: "FILLED" } },
    formIR: {
      actions: [{ type: "APPEND_ITEM", fieldId: "contacts", value: { relation: "spouse" }, source: "USER" }],
    },
    expected: {
      decisions: [{ type: "APPLY", fieldId: "contacts" }],
      directTransitions: [{ type: "APPEND", fieldId: "contacts", value: { relation: "spouse" } }],
      derivedTransitions: [
        {
          type: "STATUS_CHANGE",
          fieldId: "contacts",
          status: "CLARIFY_REQUIRED",
          reasonCode: "CONTACT_INCOMPLETE",
          ruleId: "contacts.incomplete.clarify",
        },
      ],
      finalState: {
        contacts: { value: [{ relation: "spouse" }], status: "CLARIFY_REQUIRED" },
      },
      events: [
        { type: "FIELD_UPDATED", fieldId: "contacts" },
        { type: "FIELD_CLARIFICATION_REQUIRED", fieldId: "contacts" },
      ],
    },
  },
  {
    id: "C027",
    name: "remove_second_contact",
    schema,
    rules,
    initialState: {
      contacts: {
        value: [
          { name: "张三", relation: "parent", phone: "13800000001" },
          { name: "李四", relation: "spouse", phone: "13800000002" },
        ],
        status: "FILLED",
      },
    },
    formIR: {
      actions: [{ type: "REMOVE_ITEM", fieldId: "contacts", index: 1, source: "USER" }],
    },
    expected: {
      decisions: [{ type: "APPLY", fieldId: "contacts" }],
      directTransitions: [{ type: "REMOVE", fieldId: "contacts", index: 1 }],
      derivedTransitions: [],
      finalState: {
        contacts: {
          value: [{ name: "张三", relation: "parent", phone: "13800000001" }],
          status: "FILLED",
        },
      },
    },
  },
  {
    id: "C028",
    name: "create_primary_and_part_time_employment",
    schema,
    rules,
    initialState: { employments: { value: [], status: "FILLED" } },
    formIR: {
      actions: [
        { type: "APPEND_ITEM", fieldId: "employments", value: { type: "primary" }, source: "USER" },
        { type: "APPEND_ITEM", fieldId: "employments", value: { type: "part_time" }, source: "USER" },
      ],
    },
    expected: {
      decisions: [
        { type: "APPLY", fieldId: "employments" },
        { type: "APPLY", fieldId: "employments" },
      ],
      directTransitions: [
        { type: "APPEND", fieldId: "employments", value: { type: "primary" } },
        { type: "APPEND", fieldId: "employments", value: { type: "part_time" } },
      ],
      derivedTransitions: [],
      finalState: {
        employments: {
          value: [{ type: "primary" }, { type: "part_time" }],
          status: "FILLED",
        },
      },
    },
  },
  {
    id: "C029",
    name: "set_income_for_multiple_employments",
    schema,
    rules,
    initialState: {
      employments: {
        value: [{ type: "primary" }, { type: "part_time" }],
        status: "FILLED",
      },
    },
    formIR: {
      actions: [
        {
          type: "SET_FIELD",
          fieldId: "employments[primary].monthlyIncome",
          value: 30000,
          source: "USER",
        },
        {
          type: "SET_FIELD",
          fieldId: "employments[part_time].monthlyIncome",
          value: 5000,
          source: "USER",
        },
      ],
    },
    expected: {
      decisions: [
        { type: "APPLY", fieldId: "employments[primary].monthlyIncome" },
        { type: "APPLY", fieldId: "employments[part_time].monthlyIncome" },
      ],
      directTransitions: [
        { type: "SET", fieldId: "employments[primary].monthlyIncome", value: 30000 },
        { type: "SET", fieldId: "employments[part_time].monthlyIncome", value: 5000 },
      ],
      derivedTransitions: [],
      finalState: {
        employments: {
          value: [
            { type: "primary", monthlyIncome: 30000 },
            { type: "part_time", monthlyIncome: 5000 },
          ],
          status: "FILLED",
        },
      },
    },
  },
  {
    id: "C030",
    name: "resolve_company_alias",
    schema,
    rules,
    initialState: { company: { status: "EMPTY" } },
    formIR: {
      actions: [
        {
          type: "FETCH_FIELD",
          fieldId: "company",
          rawValue: "安克",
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
          rawValue: "安克",
          resolver: "company_resolver",
        },
      ],
      derivedTransitions: [],
      finalState: {
        company: { status: "RESOLVING", proposal: { rawValue: "安克", resolver: "company_resolver" } },
      },
      events: [{ type: "FIELD_RESOLUTION_REQUESTED", fieldId: "company" }],
    },
  },
];
