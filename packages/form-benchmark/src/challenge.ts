import type { CanonicalCase } from "../../form-runtime/src/runtime/run-canonical-case";
import { CREDIT_FORM_V1 } from "../../form-runtime/schemas/credit-form-v1";
import { CREDIT_FORM_RULES } from "../../form-runtime/src/rules/credit-form-v1.rules";

/**
 * Challenge corpus (X001-X003): retraction, negation, and long compound
 * utterances. Deterministic goldens, but deliberately harder phrasing.
 */
const schema = CREDIT_FORM_V1;
const rules = CREDIT_FORM_RULES;

export const CHALLENGE_CASES: readonly CanonicalCase[] = [
  {
    id: "X001",
    name: "retracted_value",
    schema,
    rules,
    initialState: { phone: { status: "EMPTY" } },
    formIR: {
      actions: [{ type: "SET_FIELD", fieldId: "phone", value: "13833334444", source: "USER" }],
    },
    expected: {
      decisions: [{ type: "APPLY", fieldId: "phone" }],
      directTransitions: [{ type: "SET", fieldId: "phone", value: "13833334444" }],
      derivedTransitions: [],
      finalState: { phone: { value: "13833334444", status: "FILLED" } },
    },
  },
  {
    id: "X002",
    name: "negation_and_lookup",
    schema,
    rules,
    initialState: {
      employmentStatus: { value: "freelance", status: "FILLED" },
      company: { status: "EMPTY" },
    },
    formIR: {
      actions: [
        { type: "SET_FIELD", fieldId: "employmentStatus", value: "employed", source: "USER" },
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
      decisions: [
        { type: "APPLY", fieldId: "employmentStatus" },
        { type: "FETCH", fieldId: "company" },
      ],
      directTransitions: [
        { type: "SET", fieldId: "employmentStatus", value: "employed" },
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
        employmentStatus: { value: "employed", status: "FILLED" },
        company: {
          status: "RESOLVING",
          proposal: { rawValue: "字节", resolver: "company_resolver" },
        },
      },
    },
  },
  {
    id: "X003",
    name: "long_compound_with_critical",
    schema,
    rules,
    initialState: {},
    formIR: {
      actions: [
        { type: "SET_FIELD", fieldId: "name", value: "李建国", source: "USER" },
        { type: "SET_FIELD", fieldId: "idNumber", value: "110105198806062336", source: "USER" },
        {
          type: "SET_FIELD",
          fieldId: "residentialAddress",
          value: "北京市海淀区中关村大街1号",
          source: "USER",
        },
        { type: "SET_FIELD", fieldId: "monthlyIncome", value: 15000, source: "USER" },
      ],
    },
    expected: {
      decisions: [
        { type: "APPLY", fieldId: "name" },
        { type: "CONFIRM", fieldId: "idNumber" },
        { type: "APPLY", fieldId: "residentialAddress" },
        { type: "APPLY", fieldId: "monthlyIncome" },
      ],
      directTransitions: [
        { type: "SET", fieldId: "name", value: "李建国" },
        {
          type: "STATUS_CHANGE",
          fieldId: "idNumber",
          status: "CONFIRM_REQUIRED",
          value: "110105198806062336",
        },
        { type: "SET", fieldId: "residentialAddress", value: "北京市海淀区中关村大街1号" },
        { type: "SET", fieldId: "monthlyIncome", value: 15000 },
      ],
      derivedTransitions: [],
      finalState: {
        name: { value: "李建国", status: "FILLED" },
        idNumber: {
          status: "CONFIRM_REQUIRED",
          proposal: { value: "110105198806062336" },
        },
        residentialAddress: { value: "北京市海淀区中关村大街1号", status: "FILLED" },
        monthlyIncome: { value: 15000, status: "FILLED" },
      },
    },
  },
];

export const CHALLENGE_UTTERANCES: Readonly<Record<string, string>> = {
  X001: "电话先填 13811112222——哎不对，重新说，是 13833334444。",
  X002: "我不是自由职业，我是正式员工，公司是字节。",
  X003:
    "我叫李建国，身份证号 110105198806062336，现住北京市海淀区中关村大街1号，月收入一万五。",
};
