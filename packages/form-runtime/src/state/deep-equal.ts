/** Structural deep equality used by tests and expected-state matching. */
export function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== typeof b) return false;
  if (a === null || b === null || typeof a !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    return a.every((item, i) => deepEqual(item, b[i]));
  }
  const recordA = a as Record<string, unknown>;
  const recordB = b as Record<string, unknown>;
  const keysA = Object.keys(recordA).sort();
  const keysB = Object.keys(recordB).sort();
  if (keysA.length !== keysB.length) return false;
  if (!keysA.every((key, i) => key === keysB[i])) return false;
  return keysA.every((key) => deepEqual(recordA[key], recordB[key]));
}

/** Every key present in `expected` must deep-equal the value in `actual`. */
export function partialMatches(
  actual: Record<string, unknown>,
  expected: Record<string, unknown>,
): boolean {
  return Object.entries(expected).every(([key, value]) =>
    deepEqual(actual[key], value),
  );
}
