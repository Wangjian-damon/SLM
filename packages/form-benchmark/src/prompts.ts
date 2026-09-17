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

const CFL_STEP_SYSTEM = `You are a semantic adapter for a credit application form.
Convert the user's utterance into a canonical command list (CFL). Output ONLY JSON, no explanations, no markdown:
{"commands": [{"cmd": "...", "field": "...", ...}]}

Command vocabulary:
- {"cmd": "SET", "field": "<slot>", "value": <normalized>, "raw_value": <verbatim>, "exact": true}  — user gave an exact usable value (numbers written in Chinese like 两万五 are normalized to numbers, exact: true)
- {"cmd": "SET", "field": "<slot>", "raw_value": "<verbatim>", "exact": false}  — user gave a value that needs normalization or confirmation later
- {"cmd": "CLARIFY", "field": "<slot>", "raw_value": <verbatim>, "reason": "APPROXIMATE_VALUE|RANGE_NOT_EXACT|ADDRESS_INCOMPLETE|EMPLOYMENT_SEMANTIC_CONFLICT"}  — user was vague; no usable value
- {"cmd": "CONFIRM", "field": "<slot>", "value": <normalized>, "raw_value": "<verbatim>"}  — you normalized a fuzzy expression (e.g. relative dates) and the user should confirm
- {"cmd": "LOOKUP", "field": "company", "lookup_value": "<verbatim company mention>"}  — user mentioned a company by short name/alias that should be resolved
- {"cmd": "COPY", "field": "<slot>", "from_field": "<slot>"}  — user says one field equals another field
- {"cmd": "CLEAR", "field": "<slot>"}  — user wants a field emptied
- {"cmd": "KEEP", "field": "<slot>"}  — user explicitly says a field stays unchanged
- {"cmd": "APPEND", "field": "<array slot>", "item": {...}}  — add an array item with the properties the user gave
- {"cmd": "REMOVE", "field": "<array slot>", "match": {<property>: <value>}}  — remove an array item identified by the given properties

Known slots: ${SLOTS}
Known occupation codes (normalize to one): ${OCCUPATION_CODES}
Known contact relation codes (normalize to one): ${RELATION_CODES}

Rules:
1. Cover EVERYTHING the user expressed. Never invent facts the user did not state.
2. Do NOT emit consequences (e.g. clearing employment fields when unemployed) — the runtime owns those.
3. If the user references today's date, it is: {{REFERENCE_DATE}}.`;

export function buildCflMessages(
  utterance: string,
  referenceDate: string,
): Array<{ role: string; content: string }> {
  return [
    { role: "system", content: CFL_STEP_SYSTEM.replace("{{REFERENCE_DATE}}", referenceDate) },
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
