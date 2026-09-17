import type { FormAction } from "../../form-runtime/src/ir/types";
import type { FormSchema } from "../../form-runtime/src/schema/types";
import { parseFieldPath } from "../../form-runtime/src/state/selectors";

/**
 * Semantic action signature: type + field + payload. Provenance fields
 * (source, rawValue) are excluded — they are not part of semantic equality.
 */
export function actionSignature(action: FormAction): string {
  return JSON.stringify([
    action.type,
    action.fieldId ?? null,
    action.value ?? null,
    action.valueFrom ?? null,
    action.resolver ?? null,
    action.index ?? null,
    action.reason ?? null,
  ]);
}

function multisetCount(actions: readonly FormAction[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const action of actions) {
    const signature = actionSignature(action);
    counts.set(signature, (counts.get(signature) ?? 0) + 1);
  }
  return counts;
}

export interface Prf {
  precision: number | null;
  recall: number | null;
  f1: number | null;
}

/** Multiset precision/recall/F1 over action signatures. */
export function actionPrf(
  predicted: readonly FormAction[],
  golden: readonly FormAction[],
): Prf {
  if (golden.length === 0 && predicted.length === 0) {
    return { precision: 1, recall: 1, f1: 1 };
  }
  const goldenCounts = multisetCount(golden);
  const predictedCounts = multisetCount(predicted);
  let matches = 0;
  for (const [signature, count] of predictedCounts) {
    matches += Math.min(count, goldenCounts.get(signature) ?? 0);
  }
  const precision = predicted.length === 0 ? null : matches / predicted.length;
  const recall = golden.length === 0 ? null : matches / golden.length;
  const f1 =
    precision !== null && recall !== null && precision + recall > 0
      ? (2 * precision * recall) / (precision + recall)
      : (precision === null && recall === null ? null : 0);
  return { precision, recall, f1 };
}

/** Fraction of predicted actions grounded in the schema (top-level field exists). */
export function fieldGrounding(
  predicted: readonly FormAction[],
  schema: FormSchema,
): number | null {
  if (predicted.length === 0) return null;
  const grounded = predicted.filter((action) => {
    const parsed = parseFieldPath(action.fieldId ?? "");
    return parsed !== null && schema.fields[parsed.fieldId] !== undefined;
  }).length;
  return grounded / predicted.length;
}
