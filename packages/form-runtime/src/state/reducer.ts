import type { FieldState, FormState } from "./types";
import type { StateTransition } from "../runtime/types";
import type { FormSchema } from "../schema/types";
import { parseFieldPath, resolveArrayIndex, type ParsedPath } from "./selectors";
import { EMPTY_FIELD } from "./types";

/** All state mutation goes through this pure reducer (R03 I08). */
export function reduceTransition(
  state: FormState,
  transition: StateTransition,
): FormState {
  switch (transition.type) {
    case "SET":
      return reduceSet(state, transition);
    case "CLEAR":
      return reduceClear(state, transition);
    case "APPEND":
      return reduceAppend(state, transition);
    case "REMOVE":
      return reduceRemove(state, transition);
    case "STATUS_CHANGE":
      return reduceStatusChange(state, transition);
  }
}

function reduceSet(state: FormState, transition: StateTransition): FormState {
  const parsed = parseFieldPath(transition.fieldId);
  if (!parsed) return state;
  const field = ensureField(state, parsed);
  if (parsed.segments.length === 0) {
    const next: FieldState = {
      value: transition.value,
      status: "FILLED",
      provenance: transition.source
        ? { source: transition.source }
        : field.provenance,
    };
    return withField(state, parsed.fieldId, next);
  }
  const current = field.value;
  const written = setSegments(current, parsed, transition.value);
  if (written === null) return state; // invalid path: defensive, validator guards
  return withField(state, parsed.fieldId, {
    ...field,
    value: written,
    status: "FILLED",
    proposal: undefined,
    provenance: transition.source ? { source: transition.source } : field.provenance,
  });
}

function reduceClear(state: FormState, transition: StateTransition): FormState {
  const parsed = parseFieldPath(transition.fieldId);
  if (!parsed || parsed.segments.length > 0) return state; // V0.1: top-level clear only
  return withField(state, parsed.fieldId, { status: "EMPTY" });
}

function reduceAppend(state: FormState, transition: StateTransition): FormState {
  const parsed = parseFieldPath(transition.fieldId);
  if (!parsed || parsed.segments.length > 0) return state;
  const field = ensureField(state, parsed);
  const array = Array.isArray(field.value) ? [...field.value] : [];
  array.push(transition.value);
  return withField(state, parsed.fieldId, {
    ...field,
    value: array,
    status: "FILLED",
    provenance: transition.source ? { source: transition.source } : field.provenance,
  });
}

function reduceRemove(state: FormState, transition: StateTransition): FormState {
  const parsed = parseFieldPath(transition.fieldId);
  if (!parsed || parsed.segments.length > 0) return state;
  const field = state[parsed.fieldId];
  if (!field || !Array.isArray(field.value)) return state;
  const index = transition.index;
  if (index === undefined || index < 0 || index >= field.value.length) return state;
  const array = [...field.value];
  array.splice(index, 1);
  return withField(state, parsed.fieldId, { ...field, value: array });
}

function reduceStatusChange(
  state: FormState,
  transition: StateTransition,
): FormState {
  const parsed = parseFieldPath(transition.fieldId);
  if (!parsed || parsed.segments.length > 0 || !transition.status) return state;
  const field = ensureField(state, parsed);
  const hasProposalPayload =
    transition.value !== undefined ||
    transition.rawValue !== undefined ||
    transition.resolver !== undefined;
  const proposal = hasProposalPayload
    ? {
        value: transition.value,
        rawValue: transition.rawValue,
        resolver: transition.resolver,
        sourceActionId: transition.causedByActionId,
      }
    : field.proposal;
  return withField(state, parsed.fieldId, { ...field, status: transition.status, proposal });
}

// -- helpers -----------------------------------------------------------------

function ensureField(state: FormState, parsed: ParsedPath): FieldState {
  return state[parsed.fieldId] ?? { ...EMPTY_FIELD };
}

function withField(
  state: FormState,
  fieldId: string,
  field: FieldState,
): FormState {
  return { ...state, [fieldId]: field };
}

/** Immutable nested write. Returns null when the path cannot be traversed. */
function setSegments(
  current: unknown,
  parsed: ParsedPath,
  value: unknown,
): unknown | null {
  const [segment, ...rest] = parsed.segments;
  if (!segment) return value;
  if (segment.kind === "key") {
    if (typeof current !== "object" || current === null) return null;
    const container = { ...(current as Record<string, unknown>) };
    const key = segment.key;
    if (rest.length === 0) {
      container[key] = value;
    } else {
      const nested = setSegments(container[key], { ...parsed, segments: rest }, value);
      if (nested === null) return null;
      container[key] = nested;
    }
    return container;
  }
  if (!Array.isArray(current)) return null;
  const array = [...current];
  const index = resolveArrayIndex(array, segment);
  if (index === null) return null;
  if (rest.length === 0) {
    array[index] = value;
  } else {
    const nested = setSegments(array[index], { ...parsed, segments: rest }, value);
    if (nested === null) return null;
    array[index] = nested;
  }
  return array;
}

/** Fill every schema field missing from a partial initial state with EMPTY. */
export function normalizeInitialState(
  schema: FormSchema,
  partial: FormState,
): FormState {
  const normalized: Record<string, FieldState> = {};
  for (const fieldId of Object.keys(schema.fields)) {
    normalized[fieldId] = partial[fieldId] ?? { ...EMPTY_FIELD };
  }
  return normalized;
}
