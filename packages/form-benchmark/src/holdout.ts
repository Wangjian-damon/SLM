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


export const HOLDOUT_CASES_2: readonly CanonicalCase[] = [
  {
    id: "H013",
    name: "name_and_occupation",
    schema,
    rules,
    initialState: {},
    formIR: {
      actions: [
        { type: "SET_FIELD", fieldId: "name", value: "陈静", source: "USER" },
        { type: "SET_FIELD", fieldId: "occupation", value: "accountant", source: "USER" },
      ],
    },
    expected: {
      finalState: {
        name: { value: "陈静", status: "FILLED" },
        occupation: { value: "accountant", status: "FILLED" },
      },
    },
  },
  {
    id: "H014",
    name: "phone_with_area_code",
    schema,
    rules,
    initialState: {},
    formIR: {
      actions: [{ type: "SET_FIELD", fieldId: "phone", value: "020-88888888", source: "USER" }],
    },
    expected: {
      finalState: { phone: { value: "020-88888888", status: "FILLED" } },
    },
  },
  {
    id: "H015",
    name: "clear_company",
    schema,
    rules,
    initialState: { company: { value: "顺丰", status: "FILLED" } },
    formIR: {
      actions: [{ type: "CLEAR_FIELD", fieldId: "company", source: "USER" }],
    },
    expected: {
      decisions: [{ type: "APPLY", fieldId: "company" }],
      directTransitions: [{ type: "CLEAR", fieldId: "company" }],
      derivedTransitions: [],
      finalState: { company: { status: "EMPTY" } },
    },
  },
  {
    id: "H016",
    name: "keep_residential",
    schema,
    rules,
    initialState: { residentialAddress: { value: "广州市天河区XX", status: "FILLED" } },
    formIR: {
      actions: [{ type: "KEEP_FIELD", fieldId: "residentialAddress", source: "USER" }],
    },
    expected: {
      decisions: [{ type: "NO_OP", fieldId: "residentialAddress" }],
      directTransitions: [],
      derivedTransitions: [],
      finalState: { residentialAddress: { value: "广州市天河区XX", status: "FILLED" } },
    },
  },
  {
    id: "H017",
    name: "absolute_start_date",
    schema,
    rules,
    initialState: {},
    formIR: {
      actions: [
        { type: "SET_FIELD", fieldId: "employmentStartDate", value: "2023-09", source: "USER" },
      ],
    },
    expected: {
      decisions: [{ type: "APPLY", fieldId: "employmentStartDate" }],
      directTransitions: [{ type: "SET", fieldId: "employmentStartDate", value: "2023-09" }],
      derivedTransitions: [],
      finalState: { employmentStartDate: { value: "2023-09", status: "FILLED" } },
    },
  },
  {
    id: "H018",
    name: "company_alias_lookup",
    schema,
    rules,
    initialState: {},
    formIR: {
      actions: [
        {
          type: "FETCH_FIELD",
          fieldId: "company",
          rawValue: "阿里妈妈",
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
          rawValue: "阿里妈妈",
          resolver: "company_resolver",
        },
      ],
      derivedTransitions: [],
      finalState: {
        company: {
          status: "RESOLVING",
          proposal: { rawValue: "阿里妈妈", resolver: "company_resolver" },
        },
      },
    },
  },
  {
    id: "H019",
    name: "company_replace_lookup",
    schema,
    rules,
    initialState: { company: { value: "百度", status: "FILLED" } },
    formIR: {
      actions: [
        {
          type: "FETCH_FIELD",
          fieldId: "company",
          rawValue: "360",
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
          rawValue: "360",
          resolver: "company_resolver",
        },
      ],
      derivedTransitions: [],
      finalState: {
        company: {
          value: "百度",
          status: "RESOLVING",
          proposal: { rawValue: "360", resolver: "company_resolver" },
        },
      },
    },
  },
  {
    id: "H020",
    name: "company_district_distractor",
    schema,
    rules,
    initialState: {},
    formIR: {
      actions: [
        {
          type: "FETCH_FIELD",
          fieldId: "company",
          rawValue: "科大讯飞",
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
          rawValue: "科大讯飞",
          resolver: "company_resolver",
        },
      ],
      derivedTransitions: [],
      finalState: {
        company: {
          status: "RESOLVING",
          proposal: { rawValue: "科大讯飞", resolver: "company_resolver" },
        },
      },
    },
  },
  {
    id: "H021",
    name: "negation_retired",
    schema,
    rules,
    initialState: {},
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
    id: "H022",
    name: "company_no_name_noop",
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
    id: "H023",
    name: "append_sibling_contact",
    schema,
    rules,
    initialState: { contacts: { value: [], status: "FILLED" } },
    formIR: {
      actions: [
        {
          type: "APPEND_ITEM",
          fieldId: "contacts",
          value: { name: "张明", relation: "sibling", phone: "13700001111" },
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
          value: { name: "张明", relation: "sibling", phone: "13700001111" },
        },
      ],
      derivedTransitions: [],
      finalState: {
        contacts: {
          value: [{ name: "张明", relation: "sibling", phone: "13700001111" }],
          status: "FILLED",
        },
      },
    },
  },
  {
    id: "H024",
    name: "append_friend_incomplete",
    schema,
    rules,
    initialState: { contacts: { value: [], status: "FILLED" } },
    formIR: {
      actions: [
        { type: "APPEND_ITEM", fieldId: "contacts", value: { relation: "friend" }, source: "USER" },
      ],
    },
    expected: {
      decisions: [{ type: "APPLY", fieldId: "contacts" }],
      directTransitions: [
        { type: "APPEND", fieldId: "contacts", value: { relation: "friend" } },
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
        contacts: { value: [{ relation: "friend" }], status: "CLARIFY_REQUIRED" },
      },
    },
  },
  {
    id: "H025",
    name: "remove_by_name_three",
    schema,
    rules,
    initialState: {
      contacts: {
        value: [
          { name: "周婷", relation: "friend", phone: "13800001111" },
          { name: "吴磊", relation: "colleague", phone: "13800002222" },
          { name: "郑爽", relation: "sibling", phone: "13800003333" },
        ],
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
      finalState: {
        contacts: {
          value: [
            { name: "吴磊", relation: "colleague", phone: "13800002222" },
            { name: "郑爽", relation: "sibling", phone: "13800003333" },
          ],
          status: "FILLED",
        },
      },
    },
  },
  {
    id: "H026",
    name: "selector_income_raise",
    schema,
    rules,
    initialState: {
      employments: {
        value: [
          { type: "primary", monthlyIncome: 20000 },
          { type: "part_time", monthlyIncome: 8000 },
        ],
        status: "FILLED",
      },
    },
    formIR: {
      actions: [
        {
          type: "SET_FIELD",
          fieldId: "employments[primary].monthlyIncome",
          value: 22000,
          source: "USER",
        },
      ],
    },
    expected: {
      decisions: [{ type: "APPLY", fieldId: "employments[primary].monthlyIncome" }],
      directTransitions: [
        { type: "SET", fieldId: "employments[primary].monthlyIncome", value: 22000 },
      ],
      derivedTransitions: [],
      finalState: {
        employments: {
          value: [
            { type: "primary", monthlyIncome: 22000 },
            { type: "part_time", monthlyIncome: 8000 },
          ],
          status: "FILLED",
        },
      },
    },
  },
  {
    id: "H027",
    name: "income_conflict_8000",
    schema,
    rules,
    initialState: {
      monthlyIncome: { status: "EMPTY" },
      annualIncome: { status: "EMPTY" },
    },
    formIR: {
      actions: [
        { type: "SET_FIELD", fieldId: "monthlyIncome", value: 8000, source: "USER" },
        { type: "SET_FIELD", fieldId: "annualIncome", value: 100000, source: "USER" },
      ],
    },
    expected: {
      decisions: [
        { type: "APPLY", fieldId: "monthlyIncome" },
        { type: "APPLY", fieldId: "annualIncome" },
      ],
      directTransitions: [
        { type: "SET", fieldId: "monthlyIncome", value: 8000 },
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
        monthlyIncome: { value: 8000, status: "FILLED" },
        annualIncome: { value: 100000, status: "CLARIFY_REQUIRED" },
      },
    },
  },
  {
    id: "H028",
    name: "quit_freelance_clears",
    schema,
    rules,
    initialState: {
      employmentStatus: { value: "freelance", status: "FILLED" },
      company: { value: "星巴克", status: "FILLED" },
      occupation: { value: "barista", status: "FILLED" },
      employmentStartDate: { value: "2022-11", status: "FILLED" },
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
    id: "H029",
    name: "authoritative_use_residential",
    schema,
    rules,
    initialState: {
      idCardAddress: { value: "四川省成都市XX", status: "CONFIRMED" },
      residentialAddress: { value: "重庆市渝北区XX", status: "FILLED" },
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
        idCardAddress: { value: "四川省成都市XX", status: "CONFIRMED" },
        residentialAddress: { value: "重庆市渝北区XX", status: "FILLED" },
      },
    },
  },
  {
    id: "H030",
    name: "hukou_copy_from_idcard",
    schema,
    rules,
    initialState: {
      idCardAddress: { value: "安徽省合肥市XX", status: "CONFIRMED" },
      hukouAddress: { status: "EMPTY" },
    },
    formIR: {
      actions: [
        { type: "SET_FIELD", fieldId: "hukouAddress", valueFrom: "idCardAddress", source: "USER" },
      ],
    },
    expected: {
      decisions: [{ type: "APPLY", fieldId: "hukouAddress" }],
      directTransitions: [{ type: "SET", fieldId: "hukouAddress", value: "安徽省合肥市XX" }],
      derivedTransitions: [],
      finalState: { hukouAddress: { value: "安徽省合肥市XX", status: "FILLED" } },
    },
  },
];

export const HOLDOUT_UTTERANCES_2: Readonly<Record<string, string>> = {
  H013: "我叫陈静，是一名会计。",
  H014: "联系电话 020-88888888。",
  H015: "公司信息先清空吧，不填了。",
  H016: "居住地址保持原来的就行。",
  H017: "我 2023 年 9 月入职现在这家公司的。",
  H018: "我在阿里妈妈上班。",
  H019: "公司改成 360 了。",
  H020: "我在武汉光谷上班，公司在科大讯飞。",
  H021: "我不是退休的，我还干着活。",
  H022: "公司在望京那边。",
  H023: "紧急联系人加我弟弟张明，电话 13700001111。",
  H024: "加个紧急联系人，我朋友。",
  H025: "把周婷从联系人里删掉。",
  H026: "全职那份月收入涨到两万二了。",
  H027: "月薪 8000，年收入 10 万。",
  H028: "我不干了，辞职了。",
  H029: "身份证地址用居住地址的就行。",
  H030: "户口地址抄身份证上的。",
};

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

export const HOLDOUT_CASES_ALL: readonly CanonicalCase[] = [
  ...HOLDOUT_CASES,
  ...HOLDOUT_CASES_2,
];

export const HOLDOUT_UTTERANCES_ALL: Readonly<Record<string, string>> = {
  ...HOLDOUT_UTTERANCES,
  ...HOLDOUT_UTTERANCES_2,
};
