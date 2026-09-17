import type { CanonicalCase } from "../src/runtime/run-canonical-case";
import { CREDIT_FORM_V1 } from "../schemas/credit-form-v1";
import { CREDIT_FORM_RULES } from "../src/rules/credit-form-v1.rules";

const schema = CREDIT_FORM_V1;
const rules = CREDIT_FORM_RULES;

export const C001_C010: CanonicalCase[] = [
  {
    id: "C001",
    name: "set_name",
    schema,
    rules,
    initialState: { name: { status: "EMPTY" } },
    formIR: {
      actions: [{ type: "SET_FIELD", fieldId: "name", value: "张三", source: "USER" }],
    },
    expected: {
      decisions: [{ type: "APPLY", fieldId: "name" }],
      directTransitions: [{ type: "SET", fieldId: "name", value: "张三" }],
      derivedTransitions: [],
      finalState: { name: { value: "张三", status: "FILLED" } },
      events: [{ type: "FIELD_UPDATED", fieldId: "name" }],
    },
  },
  {
    id: "C002",
    name: "set_phone",
    schema,
    rules,
    initialState: { phone: { status: "EMPTY" } },
    formIR: {
      actions: [{ type: "SET_FIELD", fieldId: "phone", value: "13800138000", source: "USER" }],
    },
    expected: {
      decisions: [{ type: "APPLY", fieldId: "phone" }],
      directTransitions: [{ type: "SET", fieldId: "phone", value: "13800138000" }],
      derivedTransitions: [],
      finalState: { phone: { value: "13800138000", status: "FILLED" } },
      events: [{ type: "FIELD_UPDATED", fieldId: "phone" }],
    },
  },
  {
    id: "C003",
    name: "set_normalized_occupation",
    schema,
    rules,
    initialState: { occupation: { status: "EMPTY" } },
    formIR: {
      actions: [
        {
          type: "SET_FIELD",
          fieldId: "occupation",
          value: "frontend_engineer",
          rawValue: "前端开发",
          source: "USER",
        },
      ],
    },
    expected: {
      decisions: [{ type: "APPLY", fieldId: "occupation" }],
      directTransitions: [{ type: "SET", fieldId: "occupation", value: "frontend_engineer" }],
      derivedTransitions: [],
      finalState: { occupation: { value: "frontend_engineer", status: "FILLED" } },
    },
  },
  {
    id: "C004",
    name: "resolve_company",
    schema,
    rules,
    initialState: { company: { status: "EMPTY" } },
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
        company: {
          status: "RESOLVING",
          proposal: { rawValue: "字节", resolver: "company_resolver" },
        },
      },
      events: [{ type: "FIELD_RESOLUTION_REQUESTED", fieldId: "company" }],
    },
  },
  {
    id: "C005",
    name: "set_monthly_income",
    schema,
    rules,
    initialState: { monthlyIncome: { status: "EMPTY" } },
    formIR: {
      actions: [{ type: "SET_FIELD", fieldId: "monthlyIncome", value: 25000, source: "USER" }],
    },
    expected: {
      decisions: [{ type: "APPLY", fieldId: "monthlyIncome" }],
      directTransitions: [{ type: "SET", fieldId: "monthlyIncome", value: 25000 }],
      derivedTransitions: [],
      finalState: { monthlyIncome: { value: 25000, status: "FILLED" } },
    },
  },
  {
    id: "C006",
    name: "correct_name",
    schema,
    rules,
    initialState: { name: { value: "张三", status: "FILLED" } },
    formIR: {
      actions: [{ type: "SET_FIELD", fieldId: "name", value: "张山", source: "USER" }],
    },
    expected: {
      decisions: [{ type: "APPLY", fieldId: "name" }],
      directTransitions: [{ type: "SET", fieldId: "name", value: "张山" }],
      finalState: { name: { value: "张山", status: "FILLED" } },
    },
  },
  {
    id: "C007",
    name: "correct_phone",
    schema,
    rules,
    initialState: { phone: { value: "13800138000", status: "FILLED" } },
    formIR: {
      actions: [{ type: "SET_FIELD", fieldId: "phone", value: "13900139000", source: "USER" }],
    },
    expected: {
      decisions: [{ type: "APPLY", fieldId: "phone" }],
      directTransitions: [{ type: "SET", fieldId: "phone", value: "13900139000" }],
      finalState: { phone: { value: "13900139000", status: "FILLED" } },
    },
  },
  {
    id: "C008",
    name: "replace_company",
    schema,
    rules,
    initialState: { company: { value: "腾讯", status: "FILLED" } },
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
      finalState: {
        company: {
          value: "腾讯",
          status: "RESOLVING",
          proposal: { rawValue: "字节", resolver: "company_resolver" },
        },
      },
      events: [{ type: "FIELD_RESOLUTION_REQUESTED", fieldId: "company" }],
    },
  },
  {
    id: "C009",
    name: "clear_residential_address",
    schema,
    rules,
    initialState: { residentialAddress: { value: "成都市高新区天府三街", status: "FILLED" } },
    formIR: {
      actions: [{ type: "CLEAR_FIELD", fieldId: "residentialAddress", source: "USER" }],
    },
    expected: {
      decisions: [{ type: "APPLY", fieldId: "residentialAddress" }],
      directTransitions: [{ type: "CLEAR", fieldId: "residentialAddress" }],
      derivedTransitions: [],
      finalState: { residentialAddress: { status: "EMPTY" } },
    },
  },
  {
    id: "C010",
    name: "remove_contact",
    schema,
    rules,
    initialState: {
      contacts: {
        value: [{ name: "李四", relation: "friend", phone: "13900139000" }],
        status: "FILLED",
      },
    },
    formIR: {
      actions: [{ type: "REMOVE_ITEM", fieldId: "contacts", index: 0, source: "USER" }],
    },
    expected: {
      decisions: [{ type: "APPLY", fieldId: "contacts" }],
      directTransitions: [{ type: "REMOVE", fieldId: "contacts", index: 0 }],
      derivedTransitions: [],
      finalState: { contacts: { value: [], status: "FILLED" } },
    },
  },
];
