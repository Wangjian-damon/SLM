import type { CanonicalCase } from "../../form-runtime/src/runtime/run-canonical-case";
import { CREDIT_FORM_V1 } from "../../form-runtime/schemas/credit-form-v1";
import { CREDIT_FORM_RULES } from "../../form-runtime/src/rules/credit-form-v1.rules";

/**
 * Dev expansion round 1 (D001-D012): three cases per failure mode found on
 * holdout — contextual distractors, idCard/hukou/residential slot confusion,
 * relation misextraction, negation. Part of the DEV set (prompt iteration is
 * allowed against these); holdout is never touched during iteration.
 */
const schema = CREDIT_FORM_V1;
const rules = CREDIT_FORM_RULES;

export const DEV2_CASES: readonly CanonicalCase[] = [
  // --- contextual distractors --------------------------------------------
  {
    id: "D001",
    name: "company_location_distractor",
    schema,
    rules,
    initialState: { company: { status: "EMPTY" } },
    formIR: {
      actions: [
        {
          type: "FETCH_FIELD",
          fieldId: "company",
          rawValue: "阿里",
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
          rawValue: "阿里",
          resolver: "company_resolver",
        },
      ],
      derivedTransitions: [],
      finalState: {
        company: { status: "RESOLVING", proposal: { rawValue: "阿里", resolver: "company_resolver" } },
      },
    },
  },
  {
    id: "D002",
    name: "company_city_distractor",
    schema,
    rules,
    initialState: { company: { status: "EMPTY" } },
    formIR: {
      actions: [
        {
          type: "FETCH_FIELD",
          fieldId: "company",
          rawValue: "华为",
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
          rawValue: "华为",
          resolver: "company_resolver",
        },
      ],
      derivedTransitions: [],
      finalState: {
        company: { status: "RESOLVING", proposal: { rawValue: "华为", resolver: "company_resolver" } },
      },
    },
  },
  {
    id: "D003",
    name: "spouse_employer_distractor",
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
        company: { status: "RESOLVING", proposal: { rawValue: "字节", resolver: "company_resolver" } },
      },
    },
  },
  // --- slot discipline: idCard vs hukou vs residential --------------------
  {
    id: "D004",
    name: "hukou_address_set",
    schema,
    rules,
    initialState: { hukouAddress: { status: "EMPTY" } },
    formIR: {
      actions: [
        { type: "SET_FIELD", fieldId: "hukouAddress", value: "北京市东城区XX", source: "USER" },
      ],
    },
    expected: {
      decisions: [{ type: "APPLY", fieldId: "hukouAddress" }],
      directTransitions: [{ type: "SET", fieldId: "hukouAddress", value: "北京市东城区XX" }],
      derivedTransitions: [],
      finalState: { hukouAddress: { value: "北京市东城区XX", status: "FILLED" } },
    },
  },
  {
    id: "D005",
    name: "idcard_address_direct_set",
    schema,
    rules,
    initialState: { idCardAddress: { status: "EMPTY" } },
    formIR: {
      actions: [
        { type: "SET_FIELD", fieldId: "idCardAddress", value: "上海市徐汇区XX", source: "USER" },
      ],
    },
    expected: {
      decisions: [{ type: "CONFIRM", fieldId: "idCardAddress" }],
      directTransitions: [
        {
          type: "STATUS_CHANGE",
          fieldId: "idCardAddress",
          status: "CONFIRM_REQUIRED",
          value: "上海市徐汇区XX",
        },
      ],
      derivedTransitions: [],
      finalState: {
        idCardAddress: {
          status: "CONFIRM_REQUIRED",
          proposal: { value: "上海市徐汇区XX" },
        },
      },
    },
  },
  {
    id: "D006",
    name: "residential_copy_from_idcard",
    schema,
    rules,
    initialState: {
      idCardAddress: { value: "四川省绵阳市涪城区XX", status: "CONFIRMED" },
      residentialAddress: { status: "EMPTY" },
    },
    formIR: {
      actions: [
        { type: "SET_FIELD", fieldId: "residentialAddress", valueFrom: "idCardAddress", source: "USER" },
      ],
    },
    expected: {
      decisions: [{ type: "APPLY", fieldId: "residentialAddress" }],
      directTransitions: [
        { type: "SET", fieldId: "residentialAddress", value: "四川省绵阳市涪城区XX" },
      ],
      derivedTransitions: [],
      finalState: {
        residentialAddress: { value: "四川省绵阳市涪城区XX", status: "FILLED" },
      },
    },
  },
  // --- relation extraction -------------------------------------------------
  {
    id: "D007",
    name: "append_parent_contact",
    schema,
    rules,
    initialState: { contacts: { value: [], status: "FILLED" } },
    formIR: {
      actions: [
        {
          type: "APPEND_ITEM",
          fieldId: "contacts",
          value: { name: "李大山", relation: "parent", phone: "13877776666" },
          source: "USER",
        },
      ],
    },
    expected: {
      decisions: [{ type: "APPLY", fieldId: "contacts" }],
      directTransitions: [
        {
          type: "APPEND",
          fieldId: "contacts",
          value: { name: "李大山", relation: "parent", phone: "13877776666" },
        },
      ],
      derivedTransitions: [],
      finalState: {
        contacts: {
          value: [{ name: "李大山", relation: "parent", phone: "13877776666" }],
          status: "FILLED",
        },
      },
    },
  },
  {
    id: "D008",
    name: "append_spouse_contact_incomplete",
    schema,
    rules,
    initialState: { contacts: { value: [], status: "FILLED" } },
    formIR: {
      actions: [
        { type: "APPEND_ITEM", fieldId: "contacts", value: { name: "周莉", relation: "spouse" }, source: "USER" },
      ],
    },
    expected: {
      decisions: [{ type: "APPLY", fieldId: "contacts" }],
      directTransitions: [
        { type: "APPEND", fieldId: "contacts", value: { name: "周莉", relation: "spouse" } },
      ],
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
        contacts: { value: [{ name: "周莉", relation: "spouse" }], status: "CLARIFY_REQUIRED" },
      },
    },
  },
  {
    id: "D009",
    name: "append_colleague_contact",
    schema,
    rules,
    initialState: { contacts: { value: [], status: "FILLED" } },
    formIR: {
      actions: [
        {
          type: "APPEND_ITEM",
          fieldId: "contacts",
          value: { name: "刘洋", relation: "colleague", phone: "13900009999" },
          source: "USER",
        },
      ],
    },
    expected: {
      decisions: [{ type: "APPLY", fieldId: "contacts" }],
      directTransitions: [
        {
          type: "APPEND",
          fieldId: "contacts",
          value: { name: "刘洋", relation: "colleague", phone: "13900009999" },
        },
      ],
      derivedTransitions: [],
      finalState: {
        contacts: {
          value: [{ name: "刘洋", relation: "colleague", phone: "13900009999" }],
          status: "FILLED",
        },
      },
    },
  },
  // --- negation -------------------------------------------------------------
  {
    id: "D010",
    name: "negation_employment",
    schema,
    rules,
    initialState: { employmentStatus: { status: "EMPTY" } },
    formIR: {
      actions: [
        { type: "SET_FIELD", fieldId: "employmentStatus", value: "employed", source: "USER" },
      ],
    },
    expected: {
      decisions: [{ type: "APPLY", fieldId: "employmentStatus" }],
      directTransitions: [{ type: "SET", fieldId: "employmentStatus", value: "employed" }],
      derivedTransitions: [],
      finalState: { employmentStatus: { value: "employed", status: "FILLED" } },
    },
  },
  {
    id: "D011",
    name: "negation_company_correction",
    schema,
    rules,
    initialState: { company: { status: "EMPTY" } },
    formIR: {
      actions: [
        {
          type: "FETCH_FIELD",
          fieldId: "company",
          rawValue: "京东",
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
          rawValue: "京东",
          resolver: "company_resolver",
        },
      ],
      derivedTransitions: [],
      finalState: {
        company: { status: "RESOLVING", proposal: { rawValue: "京东", resolver: "company_resolver" } },
      },
    },
  },
  {
    id: "D012",
    name: "double_negation_employed",
    schema,
    rules,
    initialState: { employmentStatus: { status: "EMPTY" } },
    formIR: {
      actions: [
        { type: "SET_FIELD", fieldId: "employmentStatus", value: "employed", source: "USER" },
      ],
    },
    expected: {
      decisions: [{ type: "APPLY", fieldId: "employmentStatus" }],
      directTransitions: [{ type: "SET", fieldId: "employmentStatus", value: "employed" }],
      derivedTransitions: [],
      finalState: { employmentStatus: { value: "employed", status: "FILLED" } },
    },
  },
];

export const DEV2_UTTERANCES: Readonly<Record<string, string>> = {
  D001: "我在杭州的阿里上班。",
  D002: "公司在深圳南山，名字是华为。",
  D003: "我媳妇在阿里上班，我自己在字节。",
  D004: "我的户口迁到北京了，现在户口地址是北京市东城区XX。",
  D005: "身份证地址和户口本地址不一样，身份证地址是上海市徐汇区XX，帮我更新一下。",
  D006: "居住地址就是身份证上的地址。",
  D007: "加紧急联系人，我爸李大山，电话 13877776666。",
  D008: "紧急联系人加我媳妇周莉。",
  D009: "加一个同事刘洋当紧急联系人，电话 13900009999。",
  D010: "我不是个体户，我是正式员工。",
  D011: "公司不是腾讯，是京东。",
  D012: "我还没有失业呢，我还在职。",
};
