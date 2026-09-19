import type { FormSchema } from "../../form-runtime/src/schema/types";
import type { FormState } from "../../form-runtime/src/state/types";
import type { Cfl } from "./types";

const SLOTS =
  "name, phone, idNumber, idCardAddress, residentialAddress, hukouAddress, " +
  "employmentStatus, company, occupation, employmentStartDate, monthlyIncome, " +
  "annualIncome, contacts, employments";

const OCCUPATION_CODES =
  "frontend_engineer, backend_engineer, algorithm_engineer, product_manager, " +
  "designer, sales, teacher, driver, nurse, accountant, lawyer, freelancer, worker, other";

const RELATION_CODES = "spouse, parent, sibling, child, friend, colleague, other";

export const CFL_PROMPT_VERSION = "v3.3";

const CFL_STEP_SYSTEM = `You are a semantic adapter for a credit application form.
Convert the user's utterance into a canonical command list (CFL). Respond with ONLY one JSON object, nothing else:
{"commands": [...]}

COMMANDS (closed set): SET | CLEAR | KEEP | COPY | LOOKUP | CONFIRM | CLARIFY | APPEND | REMOVE

DECIDE, per fact:
- company mentioned (any form/alias) -> LOOKUP company. No company name -> no command.
- exact value -> SET (normalize numbers 两万五=25000; absolute date "2021年1月" -> 2021-01)
- vague (两万多 / ranges / 高新区附近) -> CLARIFY reason APPROXIMATE_VALUE | RANGE_NOT_EXACT | ADDRESS_INCOMPLETE
- relative date (去年/今年/上个月) -> CONFIRM with normalized YYYY-MM
- "照X抄 / 和X一样 / 把A填成X的地址" -> COPY A from X (follow the utterance's target field)
- "还是/不换/保持" -> KEEP
- array: add item -> APPEND (only props given); remove one -> REMOVE with match; edit an item -> SET path like contacts[name=王芳].phone or employments[primary].monthlyIncome
- kinship: 我妈/我爸/母亲/父亲->parent, 媳妇/妻子/老婆->spouse, 同事->colleague, 朋友->friend, 弟弟/妹妹/兄弟->sibling
- occupations -> one code: frontend_engineer | backend_engineer | algorithm_engineer | product_manager | designer | sales | teacher | driver | nurse | accountant | lawyer | freelancer | worker | other
- education: 本科/本科学历/本科毕业 -> education=bachelor; 硕士->master; 博士->doctor; 大专->college; 高中->senior_high; 初中->junior_high. Do NOT emit degree — the runtime derives it from education.
- negation "不是X是Y" -> the affirmed Y only; "公司不是A是B" -> LOOKUP B only
- careers: 跳槽/换工作/入职/换到/去了新公司 -> company LOOKUP only, NEVER employmentStatus; 离职/失业/被裁/没工作了 -> employmentStatus unemployed

NEVER:
- company location words (city/district/park/street/那边/旁边 in company sentences) into address slots or as CLARIFY; address slots are filled only on 住/居住/家住/户口地址/身份证地址 + a concrete place
- two commands for one slot; commands for unmentioned slots; derived consequences (runtime applies rules)
- CLARIFY for a company mention (always LOOKUP)
- swap address slots: 身份证地址=idCardAddress, 户口地址=hukouAddress, 居住地址/住址=residentialAddress
- treat XX/XXX placeholders as approximate — they are part of the exact value

RULES:
- every expressed fact -> exactly one command (a single-fact intro -> one SET; empty "commands" only when the user changes nothing)
- use the current state ONLY to decide whether an array item already exists (edit via selector/COPY) vs APPEND new

SLOTS: name, phone, idNumber, idCardAddress, residentialAddress, hukouAddress, employmentStatus, company, occupation, employmentStartDate, monthlyIncome, annualIncome, education, degree, contacts, employments

EXAMPLES:
Utterance: "我在字节上班，月薪大概两万，家住高新区附近。"
{"commands": [
  {"cmd": "LOOKUP", "field": "company", "lookup_value": "字节"},
  {"cmd": "CLARIFY", "field": "monthlyIncome", "raw_value": "大概两万", "reason": "APPROXIMATE_VALUE"},
  {"cmd": "CLARIFY", "field": "residentialAddress", "raw_value": "高新区附近", "reason": "ADDRESS_INCOMPLETE"}
]}

Utterance: "公司还是腾讯不变，户口地址照抄身份证地址，把紧急联系人李四删掉。"
{"commands": [
  {"cmd": "KEEP", "field": "company"},
  {"cmd": "COPY", "field": "hukouAddress", "from_field": "idCardAddress"},
  {"cmd": "REMOVE", "field": "contacts", "match": {"name": "李四"}}
]}

Utterance: "我2024年5月入职的，月薪两万五。"
{"commands": [
  {"cmd": "SET", "field": "employmentStartDate", "value": "2024-05", "raw_value": "2024年5月", "exact": true},
  {"cmd": "SET", "field": "monthlyIncome", "value": 25000, "raw_value": "两万五", "exact": true}
]}

Utterance: "我在杭州的网易上班，我不是个体户，是全职员工。"
{"commands": [
  {"cmd": "LOOKUP", "field": "company", "lookup_value": "网易"},
  {"cmd": "SET", "field": "employmentStatus", "value": "employed", "raw_value": "全职员工", "exact": true}
]}

Utterance: "紧急联系人加我父亲王建国，电话 13955556666。"
{"commands": [
  {"cmd": "APPEND", "field": "contacts", "item": {"name": "王建国", "relation": "parent", "phone": "13955556666"}}
]}

Utterance: "公司在陆家嘴那边。"
{"commands": []}

Utterance: "公司换成了比亚迪。"
{"commands": [{"cmd": "LOOKUP", "field": "company", "lookup_value": "比亚迪"}]}

Utterance: "我离职了，准备休息一阵。"
{"commands": [{"cmd": "SET", "field": "employmentStatus", "value": "unemployed", "raw_value": "离职", "exact": true}]}

Utterance: "把联系人王芳的电话换成 13911112222，再加一个同事刘洋。"
{"commands": [
  {"cmd": "SET", "field": "contacts[name=王芳].phone", "value": "13911112222", "raw_value": "13911112222", "exact": true},
  {"cmd": "APPEND", "field": "contacts", "item": {"name": "刘洋", "relation": "colleague"}}
]}

Utterance: "公司换成了比亚迪。"
{"commands": [{"cmd": "LOOKUP", "field": "company", "lookup_value": "比亚迪"}]}

Utterance: "把居住地址改成身份证上的地址。"
{"commands": [
  {"cmd": "COPY", "field": "residentialAddress", "from_field": "idCardAddress"}
]}

Utterance: "两份工作：全职那份月薪八千，兼职那份月薪三千。"
{"commands": [
  {"cmd": "SET", "field": "employments[primary].monthlyIncome", "value": 8000, "exact": true},
  {"cmd": "SET", "field": "employments[part_time].monthlyIncome", "value": 3000, "exact": true}
]}

Utterance: "我是自由职业，任职公司那栏先填腾讯吧。"
{"commands": [
  {"cmd": "SET", "field": "employmentStatus", "value": "freelance", "raw_value": "自由职业", "exact": true},
  {"cmd": "CLARIFY", "field": "company", "raw_value": "腾讯", "reason": "EMPLOYMENT_SEMANTIC_CONFLICT"}
]}

Utterance: "加个紧急联系人，我朋友。"
{"commands": [
  {"cmd": "APPEND", "field": "contacts", "item": {"relation": "friend"}}
]}

Utterance: "我本科毕业，是会计。"
{"commands": [
  {"cmd": "SET", "field": "education", "value": "bachelor", "raw_value": "本科毕业", "exact": true},
  {"cmd": "SET", "field": "occupation", "value": "accountant", "raw_value": "会计", "exact": true}
]}

Utterance: "居住地址改成杭州市西湖区文三路100号。"
{"commands": [
  {"cmd": "SET", "field": "residentialAddress", "value": "杭州市西湖区文三路100号", "exact": true}
]}

Utterance: "我在字节上班，公司填字节。"
{"commands": [
  {"cmd": "LOOKUP", "field": "company", "lookup_value": "字节"}
]}

FINAL REMINDER: any location word in a company sentence is company context — never an address value, never a CLARIFY target. Today: {{REFERENCE_DATE}}.`;

/** Compact state: only non-empty fields, minimal shape (cuts prefill tokens). */
function compactState(state: FormState): string {
  const rows: Record<string, unknown> = {};
  for (const [fieldId, field] of Object.entries(state)) {
    if (field.status === "EMPTY") continue;
    const row: Record<string, unknown> = { status: field.status };
    if (field.value !== undefined) row.value = field.value;
    if (field.proposal) {
      const proposal: Record<string, unknown> = {};
      if (field.proposal.value !== undefined) proposal.value = field.proposal.value;
      if (field.proposal.rawValue !== undefined && field.proposal.rawValue !== field.proposal.value) {
        proposal.rawValue = field.proposal.rawValue;
      }
      if (field.proposal.resolver) proposal.resolver = field.proposal.resolver;
      if (Object.keys(proposal).length) row.proposal = proposal;
    }
    rows[fieldId] = row;
  }
  return JSON.stringify(rows);
}

export function buildCflMessages(
  utterance: string,
  referenceDate: string,
  state?: FormState,
): Array<{ role: string; content: string }> {
  const system = CFL_STEP_SYSTEM.replace("{{REFERENCE_DATE}}", referenceDate);
  if (state === undefined) {
    return [
      { role: "system", content: system },
      { role: "user", content: `Utterance: ${utterance}` },
    ];
  }
  const stateBlock = `\n\n## Current form state (committed facts; arrays show existing items)\n${compactState(state)}`;
  return [
    { role: "system", content: system + stateBlock },
    { role: "user", content: `Utterance: ${utterance}` },
  ];
}

const IR_STEP_SYSTEM = `You are the Form Compiler for the credit_form_v1 schema.
Compile CFL commands into Form IR actions. Output ONLY JSON, no explanations, no markdown:
{"actions": [{"type": "...", "fieldId": "...", ...}]}

Action vocabulary (exactly these types):
- {"type": "SET_FIELD", "fieldId": "<slot>", "value": <normalized>, "rawValue": <verbatim>, "source": "USER"}
- {"type": "CLEAR_FIELD", "fieldId": "<slot>", "source": "USER"}
- {"type": "KEEP_FIELD", "fieldId": "<slot>", "source": "USER"}
- {"type": "CONFIRM_FIELD", "fieldId": "<slot>", "value": <normalized>, "rawValue": <verbatim>, "source": "USER"}
- {"type": "CLARIFY_FIELD", "fieldId": "<slot>", "rawValue": <verbatim>, "reason": "<same reason as CFL>", "source": "USER"}
- {"type": "FETCH_FIELD", "fieldId": "company", "rawValue": "<lookup value>", "resolver": "company_resolver", "source": "USER"}
- {"type": "SET_FIELD", "fieldId": "<slot>", "valueFrom": "<source slot>", "source": "USER"}  — for COPY commands
- {"type": "APPEND_ITEM", "fieldId": "<array slot>", "value": {...}, "source": "USER"}
- {"type": "REMOVE_ITEM", "fieldId": "<array slot>", "index": <number>, "source": "USER"}  — resolve the index from the CURRENT STATE given below

Array element paths use selectors: "employments[primary].monthlyIncome" means the
element whose "type" == "primary"; "contacts[0].phone" means element index 0.

Rules:
1. One IR action per CFL command, in the same order. Map cmd -> type:
   SET(exact) -> SET_FIELD with value; SET(not exact) -> CLARIFY_FIELD with rawValue
   and reason APPROXIMATE_VALUE; CONFIRM -> CONFIRM_FIELD; CLARIFY -> CLARIFY_FIELD;
   LOOKUP -> FETCH_FIELD; COPY -> SET_FIELD with valueFrom; CLEAR -> CLEAR_FIELD;
   KEEP -> KEEP_FIELD; APPEND -> APPEND_ITEM; REMOVE -> REMOVE_ITEM.
2. Always set "source": "USER".
3. Do NOT invent actions beyond the CFL. Do NOT emit consequences of actions
   (clearing dependent fields etc.) — the runtime applies domain rules itself.
4. For REMOVE_ITEM, look up the matching element in the CURRENT STATE to find its index.

CURRENT STATE:
{{STATE}}`;

export function buildIrMessages(cfl: Cfl, schema: FormSchema, state: FormState): Array<{ role: string; content: string }> {
  const schemaSummary = JSON.stringify(
    Object.fromEntries(
      Object.entries(schema.fields).map(([fieldId, field]) => [
        fieldId,
        {
          type: field.type,
          risk: field.risk,
          required: field.required,
          resolver: field.resolver,
          derivable: field.derivable,
        },
      ]),
    ),
  );
  const system = IR_STEP_SYSTEM.replace(
    "{{STATE}}",
    JSON.stringify(state),
  );
  return [
    { role: "system", content: system },
    {
      role: "user",
      content: `SCHEMA: ${schemaSummary}\nCFL: ${JSON.stringify(cfl)}\nCompile the CFL into Form IR actions. Output the JSON object only.`,
    },
  ];
}
