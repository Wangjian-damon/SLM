import type { FieldValueType, FormSchema } from "../schema/types";
import type { FormState } from "../state/types";
import type { RuntimeContext } from "../runtime/types";
import type { RuntimeDecision } from "../runtime/types";
import type { FormAction } from "../ir/types";

export interface PolicyInput {
  readonly schema: FormSchema;
  readonly state: FormState;
  readonly action: FormAction;
  readonly context: RuntimeContext;
}

/** evaluatePolicy = validate + decide. Thin composition kept for the M5 API. */
export type EvaluatePolicy = (input: PolicyInput) => RuntimeDecision;

export type {
  FormSchema,
  FormState,
  RuntimeContext,
  RuntimeDecision,
  FormAction,
};
