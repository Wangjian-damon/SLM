import type { CanonicalCase } from "../../form-runtime/src/runtime/run-canonical-case";
import { CREDIT_FORM_V1 } from "../../form-runtime/schemas/credit-form-v1";
import { CREDIT_FORM_RULES } from "../../form-runtime/src/rules/credit-form-v1.rules";

/**
 * Dev expansion round 3 (F001-F012): targets the shared holdout hard patterns
 * (company-district -> address, company without name) and model-specific ones
 * (company replace mis-clarify, absolute date over-confirm, address overwrite
 * mis-copy, copy direction). DEV only; holdout untouched during iteration.
 */
const schema = CREDIT_FORM_V1;
const rules = CREDIT_FORM_RULES;

export const DEV4_CASES: readonly CanonicalCase[] = [
  // --- company district / city context -------------------------------------
  {
    id: "F001",
    name: "district_distractor",
    schema,
    rules,
    initialState: {},
    formIR: {
      actions: [
        {
          type: "FETCH_FIELD",
          fieldId: "company",
          rawValue: "哔哩哔哩",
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
          rawValue: "哔哩哔哩",
          resolver: "company_resolver",
        },
      ],
      derivedTransitions: [],
      finalState: {
        company: {
          status: "RESOLVING",
          proposal: { rawValue: "哔哩哔哩", resolver: "company_resolver" },
        },
      },
    },
  },
  {
    id: "F002",
    name: "techpark_distractor",
    schema,
    rules,
    initialState: {},
    formIR: {
      actions: [
        {
          type: "FETCH_FIELD",
          fieldId: "company",
          rawValue: "迅雷",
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
          rawValue: "迅雷",
          resolver: "company_resolver",
        },
      ],
      derivedTransitions: [],
      finalState: {
        company: {
          status: "RESOLVING",
          proposal: { rawValue: "迅雷", resolver: "company_resolver" },
        },
      },
    },
  },
  {
    id: "F003",
    name: "company_city_plus_residence",
    schema,
    rules,
    initialState: {},
    formIR: {
      actions: [
        { type: "SET_FIELD", fieldId: "residentialAddress", value: "西湖区文三路", source: "USER" },
      ],
    },
    expected: {
      decisions: [{ type: "APPLY", fieldId: "residentialAddress" }],
      directTransitions: [{ type: "SET", fieldId: "residentialAddress", value: "西湖区文三路" }],
      derivedTransitions: [],
      finalState: { residentialAddress: { value: "西湖区文三路", status: "FILLED" } },
    },
  },
  // --- company without a name ----------------------------------------------
  {
    id: "F004",
    name: "company_place_no_name",
    schema,
    rules,
    initialState: {},
    formIR: { actions: [] },
    expected: {
      decisions: [],
      directTransitions: [],
      derivedTransitions: [],
      finalState: {},
    },
  },
  {
    id: "F005",
    name: "company_street_no_name",
    schema,
    rules,
    initialState: {},
    formIR: { actions: [] },
    expected: {
      decisions: [],
      directTransitions: [],
      derivedTransitions: [],
      finalState: {},
    },
  },
  // --- absolute dates are exact --------------------------------------------
  {
    id: "F006",
    name: "absolute_start_year_month",
    schema,
    rules,
    initialState: {},
    formIR: {
      actions: [
        { type: "SET_FIELD", fieldId: "employmentStartDate", value: "2021-01", source: "USER" },
      ],
    },
    expected: {
      decisions: [{ type: "APPLY", fieldId: "employmentStartDate" }],
      directTransitions: [{ type: "SET", fieldId: "employmentStartDate", value: "2021-01" }],
      derivedTransitions: [],
      finalState: { employmentStartDate: { value: "2021-01", status: "FILLED" } },
    },
  },
  {
    id: "F007",
    name: "absolute_start_full_date",
    schema,
    rules,
    initialState: {},
    formIR: {
      actions: [
        { type: "SET_FIELD", fieldId: "employmentStartDate", value: "2019-06", source: "USER" },
      ],
    },
    expected: {
      decisions: [{ type: "APPLY", fieldId: "employmentStartDate" }],
      directTransitions: [{ type: "SET", fieldId: "employmentStartDate", value: "2019-06" }],
      derivedTransitions: [],
      finalState: { employmentStartDate: { value: "2019-06", status: "FILLED" } },
    },
  },
  // --- company replace -> LOOKUP only ---------------------------------------
  {
    id: "F008",
    name: "company_replaced_lookup",
    schema,
    rules,
    initialState: { company: { value: "旧公司", status: "FILLED" } },
    formIR: {
      actions: [
        {
          type: "FETCH_FIELD",
          fieldId: "company",
          rawValue: "比亚迪",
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
          rawValue: "比亚迪",
          resolver: "company_resolver",
        },
      ],
      derivedTransitions: [],
      finalState: {
        company: {
          value: "旧公司",
          status: "RESOLVING",
          proposal: { rawValue: "比亚迪", resolver: "company_resolver" },
        },
      },
    },
  },
  {
    id: "F009",
    name: "company_switch_lookup",
    schema,
    rules,
    initialState: {},
    formIR: {
      actions: [
        {
          type: "FETCH_FIELD",
          fieldId: "company",
          rawValue: "饿了么",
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
          rawValue: "饿了么",
          resolver: "company_resolver",
        },
      ],
      derivedTransitions: [],
      finalState: {
        company: {
          status: "RESOLVING",
          proposal: { rawValue: "饿了么", resolver: "company_resolver" },
        },
      },
    },
  },
  // --- concrete address value -> SET, not COPY -----------------------------
  {
    id: "F010",
    name: "address_overwrite_concrete",
    schema,
    rules,
    initialState: {
      residentialAddress: { value: "北京市朝阳区XX", status: "FILLED" },
    },
    formIR: {
      actions: [
        { type: "SET_FIELD", fieldId: "residentialAddress", value: "杭州市西湖区文三路100号", source: "USER" },
      ],
    },
    expected: {
      decisions: [{ type: "APPLY", fieldId: "residentialAddress" }],
      directTransitions: [
        { type: "SET", fieldId: "residentialAddress", value: "杭州市西湖区文三路100号" },
      ],
      derivedTransitions: [],
      finalState: {
        residentialAddress: { value: "杭州市西湖区文三路100号", status: "FILLED" },
      },
    },
  },
  // --- copy direction -------------------------------------------------------
  {
    id: "F011",
    name: "hukou_from_idcard_direction",
    schema,
    rules,
    initialState: {
      idCardAddress: { value: "四川省德阳市XX", status: "CONFIRMED" },
      hukouAddress: { status: "EMPTY" },
    },
    formIR: {
      actions: [
        { type: "SET_FIELD", fieldId: "hukouAddress", valueFrom: "idCardAddress", source: "USER" },
      ],
    },
    expected: {
      decisions: [{ type: "APPLY", fieldId: "hukouAddress" }],
      directTransitions: [{ type: "SET", fieldId: "hukouAddress", value: "四川省德阳市XX" }],
      derivedTransitions: [],
      finalState: { hukouAddress: { value: "四川省德阳市XX", status: "FILLED" } },
    },
  },
  {
    id: "F012",
    name: "residential_from_hukou_direction",
    schema,
    rules,
    initialState: {
      hukouAddress: { value: "四川省德阳市XX", status: "FILLED" },
      residentialAddress: { status: "EMPTY" },
    },
    formIR: {
      actions: [
        { type: "SET_FIELD", fieldId: "residentialAddress", valueFrom: "hukouAddress", source: "USER" },
      ],
    },
    expected: {
      decisions: [{ type: "APPLY", fieldId: "residentialAddress" }],
      directTransitions: [{ type: "SET", fieldId: "residentialAddress", value: "四川省德阳市XX" }],
      derivedTransitions: [],
      finalState: { residentialAddress: { value: "四川省德阳市XX", status: "FILLED" } },
    },
  },
];

export const DEV4_UTTERANCES: Readonly<Record<string, string>> = {
  F001: "我在上海张江上班，公司在哔哩哔哩。",
  F002: "我在南山科技园上班，公司在迅雷。",
  F003: "公司在杭州，我住西湖区文三路。",
  F004: "公司在陆家嘴那边。",
  F005: "我在浦东上班，公司在世纪大道。",
  F006: "我入职时间是 2021 年 1 月。",
  F007: "2019 年 6 月 15 号开始上班的。",
  F008: "公司换成了比亚迪。",
  F009: "从美团换到饿了么了。",
  F010: "居住地址改成杭州市西湖区文三路100号。",
  F011: "把户口地址改成身份证上的。",
  F012: "把居住地址改成户口上的。",
};
