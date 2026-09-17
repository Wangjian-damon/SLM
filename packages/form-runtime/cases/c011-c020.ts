import type { CanonicalCase } from "../src/runtime/run-canonical-case";
import { CREDIT_FORM_V1 } from "../schemas/credit-form-v1";
import { CREDIT_FORM_RULES } from "../src/rules/credit-form-v1.rules";

const schema = CREDIT_FORM_V1;
const rules = CREDIT_FORM_RULES;

export const C011_C020: CanonicalCase[] = [
  {
    id: "C011",
    name: "clarify_approximate_income",
    schema,
    rules,
    initialState: { monthlyIncome: { status: "EMPTY" } },
    formIR: {
      actions: [
        {
          type: "CLARIFY_FIELD",
          fieldId: "monthlyIncome",
          rawValue: "两万多",
          reason: "APPROXIMATE_VALUE",
          source: "USER",
        },
      ],
    },
    expected: {
      decisions: [{ type: "CLARIFY", fieldId: "monthlyIncome", reasonCode: "APPROXIMATE_VALUE" }],
      directTransitions: [
        {
          type: "STATUS_CHANGE",
          fieldId: "monthlyIncome",
          status: "CLARIFY_REQUIRED",
          rawValue: "两万多",
          reasonCode: "APPROXIMATE_VALUE",
        },
      ],
      derivedTransitions: [],
      finalState: {
        monthlyIncome: { status: "CLARIFY_REQUIRED", proposal: { rawValue: "两万多" } },
      },
      events: [{ type: "FIELD_CLARIFICATION_REQUIRED", fieldId: "monthlyIncome" }],
    },
  },
  {
    id: "C012",
    name: "clarify_income_range",
    schema,
    rules,
    initialState: { monthlyIncome: { status: "EMPTY" } },
    formIR: {
      actions: [
        {
          type: "CLARIFY_FIELD",
          fieldId: "monthlyIncome",
          rawValue: { min: 20000, max: 30000 },
          reason: "RANGE_NOT_EXACT",
          source: "USER",
        },
      ],
    },
    expected: {
      decisions: [{ type: "CLARIFY", fieldId: "monthlyIncome", reasonCode: "RANGE_NOT_EXACT" }],
      directTransitions: [
        {
          type: "STATUS_CHANGE",
          fieldId: "monthlyIncome",
          status: "CLARIFY_REQUIRED",
          rawValue: { min: 20000, max: 30000 },
          reasonCode: "RANGE_NOT_EXACT",
        },
      ],
      derivedTransitions: [],
      finalState: {
        monthlyIncome: {
          status: "CLARIFY_REQUIRED",
          proposal: { rawValue: { min: 20000, max: 30000 } },
        },
      },
    },
  },
  {
    id: "C013",
    name: "resolve_uncertain_company",
    schema,
    rules,
    initialState: { company: { status: "EMPTY" } },
    formIR: {
      actions: [
        {
          type: "FETCH_FIELD",
          fieldId: "company",
          rawValue: "腾讯科技",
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
          rawValue: "腾讯科技",
          resolver: "company_resolver",
        },
      ],
      derivedTransitions: [],
      finalState: {
        company: {
          status: "RESOLVING",
          proposal: { rawValue: "腾讯科技", resolver: "company_resolver" },
        },
      },
      events: [{ type: "FIELD_RESOLUTION_REQUESTED", fieldId: "company" }],
    },
  },
  {
    id: "C014",
    name: "confirm_approximate_start_date",
    schema,
    rules,
    // Compiler already normalized 去年三月份 -> 2025-03; runtime does no date math.
    context: { referenceDate: "2026-09-17" },
    initialState: { employmentStartDate: { status: "EMPTY" } },
    formIR: {
      actions: [
        {
          type: "CONFIRM_FIELD",
          fieldId: "employmentStartDate",
          value: "2025-03",
          rawValue: "去年三月份",
          source: "USER",
        },
      ],
    },
    expected: {
      decisions: [{ type: "CONFIRM", fieldId: "employmentStartDate" }],
      directTransitions: [
        {
          type: "STATUS_CHANGE",
          fieldId: "employmentStartDate",
          status: "CONFIRM_REQUIRED",
          value: "2025-03",
          rawValue: "去年三月份",
        },
      ],
      derivedTransitions: [],
      finalState: {
        employmentStartDate: {
          status: "CONFIRM_REQUIRED",
          proposal: { value: "2025-03", rawValue: "去年三月份" },
        },
      },
      events: [{ type: "FIELD_CONFIRMATION_REQUIRED", fieldId: "employmentStartDate" }],
    },
  },
  {
    id: "C015",
    name: "clarify_partial_address",
    schema,
    rules,
    initialState: { residentialAddress: { status: "EMPTY" } },
    formIR: {
      actions: [
        {
          type: "CLARIFY_FIELD",
          fieldId: "residentialAddress",
          rawValue: "高新区附近",
          reason: "ADDRESS_INCOMPLETE",
          source: "USER",
        },
      ],
    },
    expected: {
      decisions: [
        { type: "CLARIFY", fieldId: "residentialAddress", reasonCode: "ADDRESS_INCOMPLETE" },
      ],
      directTransitions: [
        {
          type: "STATUS_CHANGE",
          fieldId: "residentialAddress",
          status: "CLARIFY_REQUIRED",
          rawValue: "高新区附近",
          reasonCode: "ADDRESS_INCOMPLETE",
        },
      ],
      derivedTransitions: [],
      finalState: {
        residentialAddress: {
          status: "CLARIFY_REQUIRED",
          proposal: { rawValue: "高新区附近" },
        },
      },
    },
  },
  {
    id: "C016",
    name: "keep_company",
    schema,
    rules,
    initialState: { company: { value: "腾讯", status: "FILLED" } },
    formIR: {
      actions: [{ type: "KEEP_FIELD", fieldId: "company", source: "USER" }],
    },
    expected: {
      decisions: [{ type: "NO_OP", fieldId: "company" }],
      directTransitions: [],
      derivedTransitions: [],
      finalState: { company: { value: "腾讯", status: "FILLED" } },
    },
  },
  {
    id: "C017",
    name: "keep_address",
    schema,
    rules,
    initialState: {
      residentialAddress: { value: "成都市高新区天府三街", status: "FILLED" },
    },
    formIR: {
      actions: [{ type: "KEEP_FIELD", fieldId: "residentialAddress", source: "USER" }],
    },
    expected: {
      decisions: [{ type: "NO_OP", fieldId: "residentialAddress" }],
      directTransitions: [],
      derivedTransitions: [],
      finalState: {
        residentialAddress: { value: "成都市高新区天府三街", status: "FILLED" },
      },
    },
  },
  {
    id: "C018",
    name: "keep_previous_phone",
    schema,
    rules,
    initialState: { phone: { value: "13800138000", status: "FILLED" } },
    formIR: {
      actions: [{ type: "KEEP_FIELD", fieldId: "phone", source: "USER" }],
    },
    expected: {
      decisions: [{ type: "NO_OP", fieldId: "phone" }],
      directTransitions: [],
      derivedTransitions: [],
      finalState: { phone: { value: "13800138000", status: "FILLED" } },
    },
  },
  {
    id: "C019",
    name: "copy_id_address_to_hukou",
    schema,
    rules,
    initialState: {
      idCardAddress: { value: "四川省德阳市旌阳区XXX", status: "CONFIRMED" },
      hukouAddress: { status: "EMPTY" },
    },
    formIR: {
      actions: [
        {
          type: "SET_FIELD",
          fieldId: "hukouAddress",
          valueFrom: "idCardAddress",
          source: "USER",
        },
      ],
    },
    expected: {
      decisions: [{ type: "APPLY", fieldId: "hukouAddress" }],
      directTransitions: [
        { type: "SET", fieldId: "hukouAddress", value: "四川省德阳市旌阳区XXX" },
      ],
      derivedTransitions: [],
      finalState: {
        idCardAddress: { value: "四川省德阳市旌阳区XXX", status: "CONFIRMED" },
        hukouAddress: { value: "四川省德阳市旌阳区XXX", status: "FILLED" },
      },
    },
  },
  {
    id: "C020",
    name: "copy_phone_to_contact",
    schema,
    rules,
    initialState: {
      phone: { value: "13800138000", status: "CONFIRMED" },
      contacts: { value: [{ name: "李四", relation: "spouse" }], status: "FILLED" },
    },
    formIR: {
      actions: [
        {
          type: "SET_FIELD",
          fieldId: "contacts[0].phone",
          valueFrom: "phone",
          source: "USER",
        },
      ],
    },
    expected: {
      decisions: [{ type: "APPLY", fieldId: "contacts[0].phone" }],
      directTransitions: [
        { type: "SET", fieldId: "contacts[0].phone", value: "13800138000" },
      ],
      derivedTransitions: [],
      finalState: {
        contacts: {
          value: [{ name: "李四", relation: "spouse", phone: "13800138000" }],
          status: "FILLED",
        },
      },
    },
  },
];
