import type { FormState } from "./types";

/**
 * Field path grammar (frozen per R03 C029 / D4):
 *   fieldId
 *   fieldId[3]                 -> array index
 *   fieldId[primary]           -> selector shorthand for [type=primary]
 *   fieldId[key=value]         -> explicit array selector
 *   fieldId[0].subKey          -> nested read/write
 *
 * All transitions/events reference the TOP-LEVEL fieldId; segments address
 * into the field value.
 */
export type PathSegment =
  | { kind: "index"; index: number }
  | { kind: "selector"; key: string; value: string }
  | { kind: "key"; key: string };

export interface ParsedPath {
  fieldId: string;
  segments: readonly PathSegment[];
}

export function parseFieldPath(path: string): ParsedPath | null {
  const match = /^([a-zA-Z][a-zA-Z0-9]*)((?:\[[^\]]+\]|\.[a-zA-Z][a-zA-Z0-9]*)*)$/.exec(path);
  if (!match) return null;
  const fieldId = match[1];
  if (!fieldId) return null;
  const rest = match[2] ?? "";
  const segments: PathSegment[] = [];
  const tokenRegex = /\[([^\]]+)\]|\.([a-zA-Z][a-zA-Z0-9]*)/g;
  let token: RegExpExecArray | null;
  while ((token = tokenRegex.exec(rest)) !== null) {
    const bracket = token[1];
    const dotKey = token[2];
    if (dotKey !== undefined) {
      segments.push({ kind: "key", key: dotKey });
      continue;
    }
    if (bracket === undefined || bracket === "") return null;
    if (/^\d+$/.test(bracket)) {
      segments.push({ kind: "index", index: Number(bracket) });
      continue;
    }
    const keyValue = /^([a-zA-Z][a-zA-Z0-9]*)=(.+)$/.exec(bracket);
    if (keyValue) {
      const key = keyValue[1];
      const value = keyValue[2];
      if (!key || value === undefined) return null;
      segments.push({ kind: "selector", key, value });
      continue;
    }
    // Bare word inside brackets = selector on "type" (R03 C029 shorthand).
    segments.push({ kind: "selector", key: "type", value: bracket });
  }
  return { fieldId, segments };
}

export type ReadResult =
  | { ok: true; found: boolean; value?: unknown }
  | { ok: false };

/** Read a (possibly nested) path from committed field values. */
export function readPath(
  state: FormState,
  parsed: ParsedPath,
): ReadResult {
  const field = state[parsed.fieldId];
  if (!field) return { ok: true, found: false };
  if (parsed.segments.length === 0) {
    return field.value === undefined
      ? { ok: true, found: false }
      : { ok: true, found: true, value: field.value };
  }
  let current: unknown = field.value;
  for (const segment of parsed.segments) {
    if (segment.kind === "key") {
      if (typeof current !== "object" || current === null) return { ok: false };
      const container = current as Record<string, unknown>;
      if (!(segment.key in container)) return { ok: true, found: false };
      current = container[segment.key];
      continue;
    }
    if (!Array.isArray(current)) return { ok: false };
    const index = resolveArrayIndex(current, segment);
    if (index === null) return { ok: true, found: false };
    current = current[index];
  }
  return current === undefined
    ? { ok: true, found: false }
    : { ok: true, found: true, value: current };
}

/** Locate the single array index a selector points at. Ambiguity -> null. */
export function resolveArrayIndex(
  array: readonly unknown[],
  segment: { kind: "index" | "selector"; index?: number; key?: string; value?: string },
): number | null {
  if (segment.kind === "index") {
    const index = segment.index ?? -1;
    return index >= 0 && index < array.length ? index : null;
  }
  const key = segment.key;
  const value = segment.value;
  if (!key || value === undefined) return null;
  const matches: number[] = [];
  array.forEach((item, i) => {
    if (typeof item === "object" && item !== null) {
      const record = item as Record<string, unknown>;
      if (record[key] === value) matches.push(i);
    }
  });
  // D4: 0 matches or >1 match -> ambiguous/invalid.
  return matches.length === 1 ? (matches[0] ?? null) : null;
}
