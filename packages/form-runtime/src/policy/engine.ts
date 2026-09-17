import { validateAction, type ValidationResult } from "../action/validator";
import type { RuntimeDecision, DecisionType } from "../runtime/types";
import type { FormFieldSchema } from "../schema/types";
import type { EvaluatePolicy, PolicyInput } from "./types";

/**
 * Policy decision from a validated action (impl plan M5).
 * The risk matrix for golden IR (compiler encodes uncertainty as action type):
 *   CRITICAL + SET_FIELD        -> CONFIRM (never direct APPLY, R03 I04)
 *   CRITICAL + CONFIRM_FIELD    -> CONFIRM
 *   everything structurally ok -> APPLY / CLARIFY / FETCH / NO_OP by action type
 */
export function decide(
  validation: ValidationResult,
): Omit<RuntimeDecision, "actionId"> {
  if (!validation.ok) {
    return { type: "REJECT", fieldId: validation.fieldId, reasonCode: validation.reason };
  }
  const fieldId = validation.action.fieldId ?? validation.field.fieldId;
  const { action, field } = validation;
  switch (action.type) {
    case "SET_FIELD":
      return riskDecision(field, fieldId);
    case "CLEAR_FIELD":
    case "APPEND_ITEM":
    case "REMOVE_ITEM":
      return { type: "APPLY", fieldId };
    case "CONFIRM_FIELD":
      return { type: "CONFIRM", fieldId };
    case "CLARIFY_FIELD":
      return { type: "CLARIFY", fieldId, reasonCode: action.reason };
    case "FETCH_FIELD":
      return { type: "FETCH", fieldId };
    case "KEEP_FIELD":
      return { type: "NO_OP", fieldId };
    case "NO_OP":
      return { type: "NO_OP", fieldId };
  }
}

function riskDecision(field: FormFieldSchema, fieldId: string): Omit<RuntimeDecision, "actionId"> {
  if (field.risk === "CRITICAL") {
    return { type: "CONFIRM", fieldId };
  }
  return { type: "APPLY", fieldId };
}

/** Full M5 entry point: validate + decide in one call. */
export function evaluatePolicy(input: PolicyInput): RuntimeDecision {
  const actionId = input.action.actionId ?? "";
  const validation = validateAction(input.schema, input.state, input.action);
  return { actionId, ...decide(validation) };
}

export type { EvaluatePolicy };
