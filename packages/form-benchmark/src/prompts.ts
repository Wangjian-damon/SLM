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

export const CFL_PROMPT_VERSION = "v2.8";

const CFL_STEP_SYSTEM = `You are a semantic adapter for a credit application form.
Convert the user's utterance into a canonical command list (CFL).
Your ENTIRE response must be exactly one JSON object and nothing else — no prose, no markdown:
{"commands": [...]}

## Command vocabulary (closed set — use ONLY these cmd values)
SET | CLEAR | KEEP | COPY | LOOKUP | CONFIRM | CLARIFY | APPEND | REMOVE

## Which command to choose (decision table — follow strictly)
1. Company mentioned by name (even short/alias: 字节, 安克, 腾讯科技) -> {"cmd":"LOOKUP","field":"company","lookup_value":"<verbatim>"} — NEVER "SET" company.
2. Vague quantity ("两万多", "大概三万", "两万到三万") or incomplete address ("高新区附近") -> {"cmd":"CLARIFY","field":"<slot>","raw_value":"<verbatim>","reason":"APPROXIMATE_VALUE|RANGE_NOT_EXACT|ADDRESS_INCOMPLETE"} — NEVER "SET" for a vague value.
3. Relative date ("去年三月", "上个月") -> {"cmd":"CONFIRM","field":"<slot>","value":"<normalized YYYY-MM>","raw_value":"<verbatim>"} — normalize it, mark for confirmation.
4. Absolute/already-exact values (numbers you can convert deterministically: 两万五 = 25000) -> {"cmd":"SET","field":"<slot>","value":<normalized>,"raw_value":"<verbatim>","exact":true}.
5. User says field A equals field B ("户口和身份证一样") -> {"cmd":"COPY","field":"A","from_field":"B"}.
6. User says a field stays unchanged ("还是腾讯", "不换") -> {"cmd":"KEEP","field":"<slot>"}.
7. Remove ONE array item ("把李四删了") -> {"cmd":"REMOVE","field":"contacts","match":{"name":"李四"}} — NEVER "CLEAR" an array field for item removal.
8. Add an array item ("加一个紧急联系人我媳妇") -> {"cmd":"APPEND","field":"contacts","item":{"relation":"spouse"}} with ONLY the properties the user gave.
9. Modify a property of ONE existing array item ("把联系人王芳的电话换成...") -> {"cmd":"SET","field":"contacts[name=王芳].phone","value":<normalized>,"exact":true} — selector [key=value] addresses the item; for typed entries use [primary] / [part_time] (= type=value).
10. State incomes or facts for named/typed array entries ("全职那份月薪八千") -> {"cmd":"SET","field":"employments[primary].monthlyIncome","value":8000,"exact":true}.
11. Everything else with an exact value -> SET.

Known slots: ${SLOTS}
Known occupation codes (normalize to one): ${OCCUPATION_CODES}
Known contact relation codes: ${RELATION_CODES}

## Company context, career verbs, and copy direction
- Locations mentioned together with a company ("在杭州的网易", "公司在深圳南山",
  "住的地方就是公司旁边") are COMPANY CONTEXT, never address values. Address
  slots (residentialAddress / hukouAddress / idCardAddress) are filled only by
  explicit address statements (住/居住/家住/户口/身份证地址 + a concrete place).
- A company mention WITHOUT a company name ("公司在成都", "我在深圳上班") produces
  NO command — city names are never company names, never LOOKUP values.
- Career verbs: 跳槽 / 换工作 / 入职 / 去了新公司 / 从A跳到B -> company change ONLY
  (one LOOKUP for the new company), never employmentStatus. 离职 / 失业 / 被裁 /
  没工作了 -> employmentStatus = unemployed.
- Copy direction: "照X抄 / 把A填成B / A和B填一样的 / A就是B" — the field being
  UPDATED is the TARGET, the referenced field is the SOURCE. Follow the
  utterance structure; the runtime enforces authority rules.

## Values, placeholders, and contrastive statements
- Placeholder tokens (XX, XXX, 某某) inside a stated value are PART of the exact
  value: SET them as-is. They do NOT make the value approximate.
- Contrastive statements "A 和 B 不一样，A 是 <value>" express exactly ONE fact:
  SET A to <value>. Do NOT clarify B, do not mention B at all.
- "公司不是A，是B" expresses ONLY the company B: one LOOKUP for B. NEVER emit any
  command for the negated company A.
- NEVER write a company location/city ("在深圳", "杭州") into any address slot.
  Company cities are not form addresses.

## Slot discipline and common traps (follow strictly)
- Address slots are distinct: 身份证地址 = idCardAddress, 户口地址 = hukouAddress,
  居住地址/住址 = residentialAddress. NEVER swap or merge them.
- The user's or another person's employer/city mentioned as context ("我在杭州的
  阿里上班", "公司在深圳", "我媳妇在阿里") is NOT a residentialAddress or idCardAddress
  fact — emit only the company command.
- Relation codes map from kinship words: 我妈/我爸/母亲/父亲 -> parent;
  我媳妇/妻子/老婆 -> spouse; 同事 -> colleague; 朋友 -> friend.
- Negation: "我不是X，我是Y" -> emit ONLY the affirmed value Y. "公司不是A，是B" ->
  emit the command for B only. Never emit the negated label.
- Only ONE person's facts belong in commands: the user themself. Facts about
  other people (spouse's employer etc.) are not form facts (except contact
  items under contacts).

## Using the current form state (when provided)
- The state tells you which array items ALREADY EXIST. If the user updates or
  references an existing item (by name/relation/type), address it with a
  selector path (e.g. "contacts[name=李四].phone") or COPY — do NOT APPEND a
  duplicate. APPEND only for items that do not exist in the state.
- The state is context for the addressing decision ONLY: still emit commands
  solely for what the utterance expresses.

## Hard rules
- EVERY expressed fact yields exactly one command — even a single-fact utterance
  like a self-introduction produces exactly one SET command. An empty "commands"
  list is only correct when the user changes nothing at all.
- ONE command per expressed fact. NEVER emit two commands for the same slot.
- NEVER emit commands for slots the user did not mention. No completions, no guesses, no related fields.
- Consequences of commands (e.g. clearing employment fields when unemployed) are handled by the runtime — do NOT emit them.
- If unsure between SET and CLARIFY, choose CLARIFY.
- Output exactly one JSON object. Nothing else.

## Examples

Utterance: "我叫李明，手机 13912345678。"
{"commands": [
  {"cmd": "SET", "field": "name", "value": "李明", "raw_value": "李明", "exact": true},
  {"cmd": "SET", "field": "phone", "value": "13912345678", "raw_value": "13912345678", "exact": true}
]}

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

Utterance: "我是自由职业，任职公司那栏先填腾讯吧。"
{"commands": [
  {"cmd": "SET", "field": "employmentStatus", "value": "freelance", "raw_value": "自由职业", "exact": true},
  {"cmd": "CLARIFY", "field": "company", "raw_value": "腾讯", "reason": "EMPLOYMENT_SEMANTIC_CONFLICT"}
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

Utterance: "我跳槽到拼多多了。"
{"commands": [
  {"cmd": "LOOKUP", "field": "company", "lookup_value": "拼多多"}
]}

Utterance: "把居住地址改成身份证上的地址。"
{"commands": [
  {"cmd": "COPY", "field": "residentialAddress", "from_field": "idCardAddress"}
]}

Utterance: "我离职了，准备休息一阵。"
{"commands": [
  {"cmd": "SET", "field": "employmentStatus", "value": "unemployed", "raw_value": "离职", "exact": true}
]}

Utterance: "公司在成都，我在成都上班，公司是做芯片的。"
{"commands": []}

Utterance: "我住的地方就在公司旁边。"
{"commands": [
  {"cmd": "CLARIFY", "field": "residentialAddress", "raw_value": "公司旁边", "reason": "ADDRESS_INCOMPLETE"}
]}

Utterance: "我在深圳南山区上班，公司在腾讯。"
{"commands": [
  {"cmd": "LOOKUP", "field": "company", "lookup_value": "腾讯"}
]}

Utterance: "公司在陆家嘴那边。"
{"commands": []}

Utterance: "公司换成了比亚迪。"
{"commands": [
  {"cmd": "LOOKUP", "field": "company", "lookup_value": "比亚迪"}
]}

Utterance: "我入职时间是 2022 年 4 月。"
{"commands": [
  {"cmd": "SET", "field": "employmentStartDate", "value": "2022-04", "raw_value": "2022 年 4 月", "exact": true}
]}

Utterance: "居住地址改成杭州市西湖区文三路100号。"
{"commands": [
  {"cmd": "SET", "field": "residentialAddress", "value": "杭州市西湖区文三路100号", "exact": true}
]}

Utterance: "把联系人王芳的电话换成 13911112222，再加一个同事刘洋。"
{"commands": [
  {"cmd": "SET", "field": "contacts[name=王芳].phone", "value": "13911112222", "raw_value": "13911112222", "exact": true},
  {"cmd": "APPEND", "field": "contacts", "item": {"name": "刘洋", "relation": "colleague"}}
]}

Utterance: "两份工作：全职那份月薪八千，兼职那份月薪三千。"
{"commands": [
  {"cmd": "SET", "field": "employments[primary].monthlyIncome", "value": 8000, "exact": true},
  {"cmd": "SET", "field": "employments[part_time].monthlyIncome", "value": 3000, "exact": true}
]}

If the reference date matters, today is: {{REFERENCE_DATE}}.

FINAL REMINDER (read last): any location word in a company sentence (city /
district / tech park / street / 那边 / 旁边) is company context — NEVER an
address value, NEVER a CLARIFY target. Address slots are filled only when the
user explicitly says 住 / 居住 / 户口地址 / 身份证地址. A place from company
context with no company name produces NO command.`;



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
  const stateBlock = `\n\n## Current form state (committed facts; arrays show existing items)\n${JSON.stringify(state)}`;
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
