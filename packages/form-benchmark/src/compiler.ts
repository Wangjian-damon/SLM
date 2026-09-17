import type { ClarifyReason, FormAction } from "../../form-runtime/src/ir/types";
import type { FormSchema } from "../../form-runtime/src/schema/types";
import type { FormState } from "../../form-runtime/src/state/types";
import { parseFieldPath } from "../../form-runtime/src/state/selectors";
import type { Cfl } from "./types";

export interface CompileResult {
  readonly actions: FormAction[];
  readonly warnings: readonly string[];
}

/**
 * Deterministic CFL -> Form IR compiler (V0.1).
 * Replaces the second LLM step: mapping CFL commands to schema actions is
 * mechanical, so an SLM only carries the NL -> CFL understanding step.
 * Unresolvable REMOVE commands compile to index -1, which the runtime rejects
 * (INVALID_REFERENCE) — failures stay observable instead of being hidden.
 */
export function compileCflToIr(
  cfl: Cfl,
  schema: FormSchema,
  state: FormState,
): CompileResult {
  const actions: FormAction[] = [];
  const warnings: string[] = [];

  for (const command of cfl.commands) {
    // Slots may carry array paths ("employments[primary].monthlyIncome");
    // schema lookup uses the top-level field, the path passes through as-is.
    const parsed = parseFieldPath(command.field);
    const field = parsed ? schema.fields[parsed.fieldId] : undefined;
    if (!field) {
      warnings.push(`unknown slot: ${command.field}`);
      continue;
    }
    // Keep the full path (including array selectors) on the action.
    const fieldId = command.field;
    switch (command.cmd) {
      case "SET": {
        if (command.exact === false) {
          actions.push(clarify(fieldId, command.raw_value ?? command.value, command.reason));
        } else if (command.value !== undefined) {
          actions.push({
            type: "SET_FIELD",
            fieldId,
            value: command.value,
            rawValue: command.raw_value,
            source: "USER",
          });
        } else {
          actions.push(
            clarify(fieldId, command.raw_value, command.reason ?? "APPROXIMATE_VALUE"),
          );
        }
        break;
      }
      case "CONFIRM":
        actions.push({
          type: "CONFIRM_FIELD",
          fieldId,
          value: command.value,
          rawValue: command.raw_value,
          source: "USER",
        });
        break;
      case "CLARIFY":
        actions.push(clarify(fieldId, command.raw_value, command.reason));
        break;
      case "LOOKUP": {
        if (!field.resolver) {
          warnings.push(`no resolver configured for slot: ${fieldId}`);
          break;
        }
        actions.push({
          type: "FETCH_FIELD",
          fieldId,
          rawValue: command.lookup_value ?? command.raw_value,
          resolver: field.resolver,
          source: "USER",
        });
        break;
      }
      case "COPY": {
        const fromField = command.from_field;
        if (!fromField || !schema.fields[fromField]) {
          warnings.push(`COPY source slot invalid: ${fromField ?? "(missing)"}`);
          break;
        }
        actions.push({ type: "SET_FIELD", fieldId, valueFrom: fromField, source: "USER" });
        break;
      }
      case "CLEAR":
        actions.push({ type: "CLEAR_FIELD", fieldId, source: "USER" });
        break;
      case "KEEP":
        actions.push({ type: "KEEP_FIELD", fieldId, source: "USER" });
        break;
      case "APPEND":
        actions.push({
          type: "APPEND_ITEM",
          fieldId,
          value: command.item,
          source: "USER",
        });
        break;
      case "REMOVE": {
        actions.push({
          type: "REMOVE_ITEM",
          fieldId,
          index: resolveRemoveIndex(state, fieldId, command),
          source: "USER",
        });
        break;
      }
      default:
        warnings.push(`unknown CFL command: ${JSON.stringify(command)}`);
    }
  }
  return { actions, warnings };
}

function clarify(fieldId: string, rawValue: unknown, reason?: string): FormAction {
  return {
    type: "CLARIFY_FIELD",
    fieldId,
    rawValue,
    reason: (reason ?? "APPROXIMATE_VALUE") as ClarifyReason,
    source: "USER",
  };
}

function resolveRemoveIndex(
  state: FormState,
  fieldId: string,
  command: Cfl["commands"][number],
): number {
  if (command.index !== undefined) return command.index;
  const value = state[fieldId]?.value;
  const array = Array.isArray(value) ? value : [];
  const match = command.match ?? {};
  const matches = array
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => {
      if (typeof item !== "object" || item === null) return false;
      const record = item as Record<string, unknown>;
      return Object.entries(match).every(([key, expected]) => record[key] === expected);
    })
    .map(({ index }) => index);
  // Exactly one match -> that index; otherwise -1 so the runtime rejects loudly.
  return matches.length === 1 ? (matches[0] ?? -1) : -1;
}
