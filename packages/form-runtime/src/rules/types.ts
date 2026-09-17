import type { FormSchema } from "../schema/types";
import type { FormState } from "../state/types";
import type { StateTransition, TransitionType } from "../runtime/types";
import type { FieldStatus } from "../state/types";

export interface StateTransitionDraft {
  readonly type: TransitionType;
  readonly fieldId: string;
  readonly value?: unknown;
  readonly rawValue?: unknown;
  readonly status?: FieldStatus;
  readonly reasonCode?: string;
  readonly resolver?: string;
}

export interface RuleContext {
  readonly schema: FormSchema;
  readonly state: FormState;
}

export interface DomainRule {
  readonly ruleId: string;
  readonly description: string;
  /** Must be deterministic: same context -> same drafts, no side effects. */
  evaluate(context: RuleContext): readonly StateTransitionDraft[];
}
