import type { DomainRule, RuleContext, StateTransitionDraft } from "./types";
import type { FormSchema } from "../schema/types";
import type { FormState } from "../state/types";
import type { StateTransition } from "../runtime/types";
import { reduceTransition } from "../state/reducer";
import { deepEqual } from "../state/deep-equal";

export const MAX_RULE_PASSES = 10;

export interface RuleRunResult {
  readonly derived: readonly StateTransition[];
  readonly state: FormState;
  readonly cycleDetected: boolean;
}

export function transitionSignature(draft: StateTransitionDraft): string {
  return JSON.stringify([
    draft.type,
    draft.fieldId,
    draft.value ?? null,
    draft.rawValue ?? null,
    draft.status ?? null,
    draft.reasonCode ?? null,
    draft.resolver ?? null,
  ]);
}

/**
 * Iterate rules to a fixed point on the post-direct-action temporary state
 * (impl plan M10). Convergence criterion (D5): a pass whose transitions leave
 * the state unchanged. Oscillation keeps changing the state and hits
 * MAX_RULE_PASSES -> cycleDetected (I10). No-ops are never emitted.
 */
export function runRuleSet(
  rules: readonly DomainRule[],
  schema: FormSchema,
  initialState: FormState,
  nextTransitionId: () => string,
): RuleRunResult {
  let state = initialState;
  const derived: StateTransition[] = [];

  for (let pass = 1; pass <= MAX_RULE_PASSES; pass++) {
    const drafts: Array<{ draft: StateTransitionDraft; ruleId: string }> = [];
    for (const rule of rules) {
      const context: RuleContext = { schema, state };
      for (const draft of rule.evaluate(context)) {
        drafts.push({ draft, ruleId: rule.ruleId });
      }
    }
    if (drafts.length === 0) {
      return { derived, state, cycleDetected: false };
    }
    // Within-pass dedup: identical drafts from multiple rules apply once.
    const unique = new Map<string, { draft: StateTransitionDraft; ruleId: string }>();
    for (const entry of drafts) {
      const signature = transitionSignature(entry.draft);
      if (!unique.has(signature)) unique.set(signature, entry);
    }
    const transitions: StateTransition[] = [...unique.values()].map(({ draft, ruleId }) => ({
      transitionId: nextTransitionId(),
      origin: "DERIVED" as const,
      ...draft,
      ruleId,
    }));
    let nextState = state;
    for (const transition of transitions) {
      nextState = reduceTransition(nextState, transition);
    }
    if (deepEqual(nextState, state)) {
      // No effective change: fixed point reached; discard no-op transitions.
      return { derived, state, cycleDetected: false };
    }
    for (const transition of transitions) {
      derived.push(transition);
    }
    state = nextState;
  }
  return { derived, state, cycleDetected: true };
}
