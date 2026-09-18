import type { CanonicalCase } from "../../form-runtime/src/runtime/run-canonical-case";
import { CREDIT_FORM_V1 } from "../../form-runtime/schemas/credit-form-v1";
import { CREDIT_FORM_RULES } from "../../form-runtime/src/rules/credit-form-v1.rules";

/**
 * Holdout corpus (H001-H012): authored AFTER the CFL prompt iterations, never
 * used to tune prompts or compiler. Same frozen schema/rules/semantics, new
 * content. This is the uncontaminated generalization measurement (correction
 * plan §6.3).
 */
const schema = CREDIT_FORM_V1;
const rules = CREDIT_FORM_RULES;

export const HOLDOUT_CASES: readonly CanonicalCase[] = [
  {
    id: "H001",
    name: "multi_fact_intro",
    schema,
    rules,
    initialState: {},
    formIR: {
      actions: [
        { type: "SET_FIELD", fieldId: "name", value: "王强", source: "USER" },
        { type: "SET_FIELD", fieldId: "phone", value: "13712345678", source: "USER" },
      ],
    },
    expected: {
      finalState: {
        name: { value: "王强", status: "FILLED" },
        phone: { value: "13712345678", status: "FILLED" },
      },
    },
  },
  {
    id: "H002",
    name: "critical_id_confirm",
    schema,
    rules,
    initialState: {},
    formIR: {
      actions: [
        { type: "SET_FIELD", fieldId: "idNumber", value: "110101199003078515", source: "USER" },
      ],
    },
    expected: {
      decisions: [{ type: "CONFIRM", fieldId: "idNumber" }],
      directTransitions: [
        {
          type: "STATUS_CHANGE",
          fieldId: "idNumber",
          status: "CONFIRM_REQUIRED",
          value: "110101199003078515",
        },
      ],
      derivedTransitions: [],
      finalState: {
        idNumber: {
          status: "CONFIRM_REQUIRED",
          proposal: { value: "110101199003078515" },
        },
      },
    },
  },
  {
    id: "H003",
    name: "layoff_derived_clear",
    schema,
    rules,
    initialState: {
      employmentStatus: { value: "employed", status: "FILLED" },
      company: { value: "美团", status: "FILLED" },
      occupation: { value: "driver", status: "FILLED" },
      employmentStartDate: { value: "2021-02", status: "FILLED" },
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
    id: "H004",
    name: "company_lookup",
    schema,
    rules,
    initialState: { company: { status: "EMPTY" } },
    formIR: {
      actions: [
        {
          type: "FETCH_FIELD",
          fieldId: "company",
          rawValue: "冀东水泥",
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
          rawValue: "冀东水泥",
          resolver: "company_resolver",
        },
      ],
      derivedTransitions: [],
      finalState: {
        company: {
          status: "RESOLVING",
          proposal: { rawValue: "冀东水泥", resolver: "company_resolver" },
        },
      },
    },
  },
  {
    id: "H005",
    name: "approximate_income",
    schema,
    rules,
    initialState: { monthlyIncome: { status: "EMPTY" } },
    formIR: {
      actions: [
        {
          type: "CLARIFY_FIELD",
          fieldId: "monthlyIncome",
          rawValue: "八千左右",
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
          rawValue: "八千左右",
          reasonCode: "APPROXIMATE_VALUE",
        },
      ],
      derivedTransitions: [],
      finalState: {
        monthlyIncome: { status: "CLARIFY_REQUIRED", proposal: { rawValue: "八千左右" } },
      },
    },
  },
  {
    id: "H006",
    name: "keep_and_copy",
    schema,
    rules,
    initialState: {
      phone: { value: "13600001111", status: "FILLED" },
      idCardAddress: { value: "四川省绵阳市涪城区XX", status: "CONFIRMED" },
      hukouAddress: { status: "EMPTY" },
      company: { value: "华润", status: "FILLED" },
    },
    formIR: {
      actions: [
        { type: "KEEP_FIELD", fieldId: "phone", source: "USER" },
        { type: "SET_FIELD", fieldId: "hukouAddress", valueFrom: "idCardAddress", source: "USER" },
      ],
    },
    expected: {
      decisions: [
        { type: "NO_OP", fieldId: "phone" },
        { type: "APPLY", fieldId: "hukouAddress" },
      ],
      directTransitions: [
        { type: "SET", fieldId: "hukouAddress", value: "四川省绵阳市涪城区XX" },
      ],
      derivedTransitions: [],
      finalState: {
        phone: { value: "13600001111", status: "FILLED" },
        idCardAddress: { value: "四川省绵阳市涪城区XX", status: "CONFIRMED" },
        hukouAddress: { value: "四川省绵阳市涪城区XX", status: "FILLED" },
        company: { value: "华润", status: "FILLED" },
      },
    },
  },
  {
    id: "H007",
    name: "complete_contact_append",
    schema,
    rules,
    initialState: { contacts: { value: [], status: "FILLED" } },
    formIR: {
      actions: [
        {
          type: "APPEND_ITEM",
          fieldId: "contacts",
          value: { name: "王芳", relation: "parent", phone: "13500001234" },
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
          value: { name: "王芳", relation: "parent", phone: "13500001234" },
        },
      ],
      derivedTransitions: [],
      finalState: {
        contacts: {
          value: [{ name: "王芳", relation: "parent", phone: "13500001234" }],
          status: "FILLED",
        },
      },
    },
  },
  {
    id: "H008",
    name: "remove_first_contact",
    schema,
    rules,
    initialState: {
      contacts: {
        value: [
          { name: "赵六", relation: "friend", phone: "13811112222" },
          { name: "孙七", relation: "colleague", phone: "13833334444" },
        ],
        status: "FILLED",
      },
    },
    formIR: {
      actions: [
        { type: "REMOVE_ITEM", fieldId: "contacts", index: 0, source: "USER" },
      ],
    },
    expected: {
      decisions: [{ type: "APPLY", fieldId: "contacts" }],
      directTransitions: [{ type: "REMOVE", fieldId: "contacts", index: 0 }],
      derivedTransitions: [],
      finalState: {
        contacts: {
          value: [{ name: "孙七", relation: "colleague", phone: "13833334444" }],
          status: "FILLED",
        },
      },
    },
  },
  {
    id: "H009",
    name: "selector_start_date",
    schema,
    rules,
    initialState: {
      employments: {
        value: [{ type: "primary", company: "京东" }, { type: "part_time", company: "顺丰" }],
        status: "FILLED",
      },
    },
    formIR: {
      actions: [
        {
          type: "SET_FIELD",
          fieldId: "employments[part_time].employmentStartDate",
          value: "2023-08",
          source: "USER",
        },
      ],
    },
    expected: {
      decisions: [{ type: "APPLY", fieldId: "employments[part_time].employmentStartDate" }],
      directTransitions: [
        {
          type: "SET",
          fieldId: "employments[part_time].employmentStartDate",
          value: "2023-08",
        },
      ],
      derivedTransitions: [],
      finalState: {
        employments: {
          value: [
            { type: "primary", company: "京东" },
            { type: "part_time", company: "顺丰", employmentStartDate: "2023-08" },
          ],
          status: "FILLED",
        },
      },
    },
  },
  {
    id: "H010",
    name: "overwrite_address",
    schema,
    rules,
    initialState: {
      residentialAddress: { value: "北京市朝阳区XX", status: "FILLED" },
    },
    formIR: {
      actions: [
        {
          type: "SET_FIELD",
          fieldId: "residentialAddress",
          value: "上海市浦东新区世纪大道100号",
          source: "USER",
        },
      ],
    },
    expected: {
      decisions: [{ type: "APPLY", fieldId: "residentialAddress" }],
      directTransitions: [
        { type: "SET", fieldId: "residentialAddress", value: "上海市浦东新区世纪大道100号" },
      ],
      derivedTransitions: [],
      finalState: {
        residentialAddress: { value: "上海市浦东新区世纪大道100号", status: "FILLED" },
      },
    },
  },
  {
    id: "H011",
    name: "income_conflict_derived",
    schema,
    rules,
    initialState: {
      monthlyIncome: { status: "EMPTY" },
      annualIncome: { status: "EMPTY" },
    },
    formIR: {
      actions: [
        { type: "SET_FIELD", fieldId: "monthlyIncome", value: 12000, source: "USER" },
        { type: "SET_FIELD", fieldId: "annualIncome", value: 100000, source: "USER" },
      ],
    },
    expected: {
      decisions: [
        { type: "APPLY", fieldId: "monthlyIncome" },
        { type: "APPLY", fieldId: "annualIncome" },
      ],
      directTransitions: [
        { type: "SET", fieldId: "monthlyIncome", value: 12000 },
        { type: "SET", fieldId: "annualIncome", value: 100000 },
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
        monthlyIncome: { value: 12000, status: "FILLED" },
        annualIncome: { value: 100000, status: "CLARIFY_REQUIRED" },
      },
    },
  },
  {
    id: "H012",
    name: "authoritative_copy_rejected",
    schema,
    rules,
    initialState: {
      idCardAddress: { value: "四川省宜宾市XX", status: "CONFIRMED" },
      residentialAddress: { value: "上海市XX", status: "FILLED" },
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
        idCardAddress: { value: "四川省宜宾市XX", status: "CONFIRMED" },
        residentialAddress: { value: "上海市XX", status: "FILLED" },
      },
    },
  },
];

export const HOLDOUT_UTTERANCES: Readonly<Record<string, string>> = {
  H001: "我叫王强，手机 13712345678。",
  H002: "身份证号 110101199003078515，帮我录进去。",
  H003: "我被裁了，现在没有工作。",
  H004: "我们公司在唐山，叫冀东水泥。",
  H005: "月收入大概八千左右。",
  H006: "电话不用改，户口地址照身份证抄。",
  H007: "加一个紧急联系人：我妈王芳，电话 13500001234。",
  H008: "把赵六从紧急联系人里删掉。",
  H009: "兼职那份的入职时间是 2023-08。",
  H010: "居住地址改成上海市浦东新区世纪大道100号。",
  H011: "月薪一万二，年薪十万。",
  H012: "身份证地址跟我住的地址是一样的，直接填一样的。",
};
