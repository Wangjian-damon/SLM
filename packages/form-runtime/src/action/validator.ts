import type { FormAction, FormActionType } from "../ir/types";
import type { FieldValueType, FormSchema, FormFieldSchema } from "../schema/types";
import type { FormState } from "../state/types";
import type { RejectionReason } from "../runtime/types";
import { parseFieldPath, readPath, type ParsedPath } from "../state/selectors";

export interface ValidAction {
  readonly ok: true;
  readonly field: FormFieldSchema;
  readonly path: ParsedPath;
  /** Resolved candidate value for SET (literal or via valueFrom). */
  readonly resolvedValue?: unknown;
  readonly action: FormAction;
}

export interface InvalidAction {
  readonly ok: false;
  readonly reason: RejectionReason;
  readonly fieldId?: string;
}

export type ValidationResult = ValidAction | InvalidAction;

const FIELD_ACTION_TYPES: ReadonlySet<FormActionType> = new Set([
  "SET_FIELD",
  "CLEAR_FIELD",
  "KEEP_FIELD",
  "CONFIRM_FIELD",
  "CLARIFY_FIELD",
  "FETCH_FIELD",
  "APPEND_ITEM",
  "REMOVE_ITEM",
]);

/**
 * Static validation of a Form IR action (impl plan M5 order):
 * Action Type -> Field Exists -> Action Supported -> Required Value ->
 * Value Type -> Resolver -> Reference.
 */
export function validateAction(
  schema: FormSchema,
  state: FormState,
  action: FormAction,
): ValidationResult {
  if (!FIELD_ACTION_TYPES.has(action.type)) {
    return invalid("UNSUPPORTED_ACTION", action.fieldId);
  }
  if (action.type === "NO_OP") {
    return invalid("UNSUPPORTED_ACTION", action.fieldId);
  }
  if (!action.fieldId) {
    return invalid("UNKNOWN_FIELD");
  }
  const parsed = parseFieldPath(action.fieldId);
  if (!parsed) {
    return invalid("UNKNOWN_FIELD", action.fieldId);
  }
  const field = schema.fields[parsed.fieldId];
  if (!field) {
    return invalid("UNKNOWN_FIELD", parsed.fieldId);
  }

  switch (action.type) {
    case "SET_FIELD":
      return validateSet(schema, state, action, field, parsed);
    case "CLEAR_FIELD":
      return requireTopLevel(parsed, field) ?? ok(action, field, parsed);
    case "KEEP_FIELD":
      return ok(action, field, parsed);
    case "CONFIRM_FIELD":
      return validateConfirmLike(action, field, parsed, ["value", "rawValue"]);
    case "CLARIFY_FIELD":
      return validateConfirmLike(action, field, parsed, ["rawValue"]);
    case "FETCH_FIELD":
      return validateFetch(action, field, parsed);
    case "APPEND_ITEM":
      return validateAppend(action, field, parsed);
    case "REMOVE_ITEM":
      return validateRemove(state, action, field, parsed);
  }
}

function validateSet(
  schema: FormSchema,
  state: FormState,
  action: FormAction,
  field: FormFieldSchema,
  parsed: ParsedPath,
): ValidationResult {
  if (!field.writableSources.includes(action.source)) {
    return invalid("SOURCE_NOT_ALLOWED", field.fieldId);
  }
  // D4: derivation guard (authoritative fields).
  if (action.valueFrom !== undefined && !field.derivable) {
    return invalid("DERIVATION_NOT_ALLOWED_FOR_AUTHORITATIVE_FIELD", field.fieldId);
  }
  // Required value: literal or reference.
  let resolvedValue: unknown;
  if (action.valueFrom !== undefined) {
    const refPath = parseFieldPath(action.valueFrom);
    if (!refPath) return invalid("INVALID_REFERENCE", field.fieldId);
    if (!schema.fields[refPath.fieldId]) {
      return invalid("INVALID_REFERENCE", field.fieldId);
    }
    const read = readPath(state, refPath);
    if (!read.ok) return invalid("INVALID_REFERENCE", field.fieldId);
    if (!read.found) return invalid("MISSING_VALUE", field.fieldId);
    resolvedValue = read.value;
  } else if (action.value !== undefined) {
    resolvedValue = action.value;
  } else {
    return invalid("MISSING_VALUE", field.fieldId);
  }
  // Value type (top-level type or item schema for nested writes).
  const expectedType = expectedValueType(parsed, field);
  if (expectedType && !matchesType(resolvedValue, expectedType)) {
    return invalid("INVALID_VALUE_TYPE", field.fieldId);
  }
  // Enum values: deterministic guard against out-of-vocabulary commits.
  if (field.values && typeof resolvedValue === "string") {
    if (!field.values.includes(resolvedValue)) {
      return invalid("INVALID_ENUM_VALUE", field.fieldId);
    }
  }
  return { ok: true, field, path: parsed, resolvedValue, action };
}

function validateConfirmLike(
  action: FormAction,
  field: FormFieldSchema,
  parsed: ParsedPath,
  required: readonly ("value" | "rawValue")[],
): ValidationResult {
  if (!field.writableSources.includes(action.source)) {
    return invalid("SOURCE_NOT_ALLOWED", field.fieldId);
  }
  const hasAny = required.some((key) => action[key] !== undefined);
  if (!hasAny) {
    return invalid("MISSING_VALUE", field.fieldId);
  }
  return ok(action, field, parsed);
}

function validateFetch(
  action: FormAction,
  field: FormFieldSchema,
  parsed: ParsedPath,
): ValidationResult {
  if (field.resolver === undefined) {
    return invalid("MISSING_RESOLVER", field.fieldId);
  }
  if (!action.resolver) {
    return invalid("MISSING_RESOLVER", field.fieldId);
  }
  if (action.resolver !== field.resolver) {
    return invalid("MISSING_RESOLVER", field.fieldId);
  }
  if (action.rawValue === undefined) {
    return invalid("MISSING_VALUE", field.fieldId);
  }
  return ok(action, field, parsed);
}

function validateAppend(
  action: FormAction,
  field: FormFieldSchema,
  parsed: ParsedPath,
): ValidationResult {
  if (field.type !== "array" || parsed.segments.length > 0) {
    return invalid("UNSUPPORTED_ACTION", field.fieldId);
  }
  if (action.value === undefined) {
    return invalid("MISSING_VALUE", field.fieldId);
  }
  if (typeof action.value !== "object" || action.value === null || Array.isArray(action.value)) {
    return invalid("INVALID_VALUE_TYPE", field.fieldId);
  }
  return ok(action, field, parsed);
}

function validateRemove(
  state: FormState,
  action: FormAction,
  field: FormFieldSchema,
  parsed: ParsedPath,
): ValidationResult {
  if (field.type !== "array" || parsed.segments.length > 0) {
    return invalid("UNSUPPORTED_ACTION", field.fieldId);
  }
  if (action.index === undefined) {
    return invalid("MISSING_VALUE", field.fieldId);
  }
  const current = state[parsed.fieldId]?.value;
  const array = Array.isArray(current) ? current : [];
  if (action.index < 0 || action.index >= array.length) {
    return invalid("INVALID_REFERENCE", field.fieldId);
  }
  return ok(action, field, parsed);
}

function expectedValueType(
  parsed: ParsedPath,
  field: FormFieldSchema,
): FormFieldSchema["type"] | undefined {
  if (parsed.segments.length === 0) return field.type;
  const lastSegment = parsed.segments[parsed.segments.length - 1];
  if (field.itemSchema && lastSegment && lastSegment.kind === "key") {
    return field.itemSchema[lastSegment.key];
  }
  return undefined; // nested writes against selectors: no V0.1 type pin
}

function matchesType(value: unknown, type: FieldValueType): boolean {
  switch (type) {
    case "string":
      return typeof value === "string";
    case "number":
      return typeof value === "number" && Number.isFinite(value);
    case "boolean":
      return typeof value === "boolean";
    case "array":
      return Array.isArray(value);
    case "object":
      return typeof value === "object" && value !== null && !Array.isArray(value);
    default:
      return false;
  }
}

function requireTopLevel(
  parsed: ParsedPath,
  field: FormFieldSchema,
): ValidationResult | null {
  if (parsed.segments.length > 0) {
    return invalid("UNSUPPORTED_ACTION", field.fieldId);
  }
  return null;
}

function ok(
  action: FormAction,
  field: FormFieldSchema,
  path: ParsedPath,
  resolvedValue?: unknown,
): ValidAction {
  return { ok: true, field, path, resolvedValue, action };
}

function invalid(reason: RejectionReason, fieldId?: string): InvalidAction {
  return { ok: false, reason, fieldId };
}
