import type { FormIR, FormAction } from "../ir/types";
import type { FormSchema } from "../schema/types";
import type { FormState } from "../state/types";
import type {
  FormRuntimeResult,
  RuntimeContext,
  RuntimeDecision,
  StateTransition,
} from "./types";
import type { DomainRule } from "../rules/types";
import { validateAction, type ValidAction } from "../action/validator";
import { decide } from "../policy/engine";
import { runRuleSet } from "../rules/engine";
import { createIdAllocator, eventForTransition, rejectionEvent } from "../events/factory";
import { reduceTransition, normalizeInitialState } from "../state/reducer";

export interface ExecuteFormIROptions {
  readonly rules?: readonly DomainRule[];
}

/**
 * Main reference runtime (impl plan M10):
 *   for action: Validate -> Policy -> Decision -> Direct Transition -> Reducer
 *   then: Rule Engine on the temporary state -> Derived Transition -> Reducer
 *   -> Events -> Next State.
 * Fully deterministic: no clock, no randomness, no IO (R03 §2 / I07).
 */
export function executeFormIR(
  schema: FormSchema,
  state: FormState,
  ir: FormIR,
  context: RuntimeContext,
  options: ExecuteFormIROptions = {},
): FormRuntimeResult {
  void context; // reserved: audits/annotations only — runtime logic must not read it
  const alloc = createIdAllocator();
  const rules = options.rules ?? [];

  const decisions: RuntimeDecision[] = [];
  const directTransitions: StateTransition[] = [];
  const events = [];
  let currentState = normalizeInitialState(schema, state);

  ir.actions.forEach((action, index) => {
    const normalized: FormAction = {
      ...action,
      actionId: action.actionId ?? `a-${index + 1}`,
    };
    const actionId = normalized.actionId ?? `a-${index + 1}`;
    const validation = validateAction(schema, currentState, normalized);
    const outcome = decide(validation);
    const decision: RuntimeDecision = { actionId, ...outcome };
    decisions.push(decision);

    if (decision.type === "REJECT") {
      events.push(rejectionEvent(alloc, actionId, decision.fieldId, decision.reasonCode));
      return;
    }
    if (decision.type === "NO_OP") {
      return;
    }
    if (!validation.ok) return; // unreachable: non-REJECT implies valid

    const transition = buildDirectTransition(decision.type, normalized, validation, actionId, alloc);
    if (!transition) return;
    directTransitions.push(transition);
    currentState = reduceTransition(currentState, transition);
    events.push(eventForTransition(alloc, transition));
  });

  const ruleRun = runRuleSet(rules, schema, currentState, () => alloc.nextTransitionId());
  const derivedTransitions = ruleRun.derived;
  for (const transition of derivedTransitions) {
    events.push(eventForTransition(alloc, transition));
  }

  return {
    decisions,
    directTransitions,
    derivedTransitions,
    transitions: [...directTransitions, ...derivedTransitions],
    events,
    nextState: ruleRun.state,
    ruleCycleDetected: ruleRun.cycleDetected,
  };
}

function buildDirectTransition(
  decisionType: RuntimeDecision["type"],
  action: FormAction,
  validation: ValidAction,
  actionId: string,
  alloc: ReturnType<typeof createIdAllocator>,
): StateTransition | null {
  const base = {
    transitionId: alloc.nextTransitionId(),
    origin: "DIRECT" as const,
    fieldId: action.fieldId ?? validation.field.fieldId,
    causedByActionId: actionId,
    source: action.source,
  };
  switch (decisionType) {
    case "APPLY":
      switch (action.type) {
        case "SET_FIELD":
          return { ...base, type: "SET", value: validation.resolvedValue };
        case "CLEAR_FIELD":
          return { ...base, type: "CLEAR" };
        case "APPEND_ITEM":
          return { ...base, type: "APPEND", value: action.value };
        case "REMOVE_ITEM":
          return { ...base, type: "REMOVE", index: action.index };
        default:
          return null;
      }
    case "CONFIRM":
      return {
        ...base,
        type: "STATUS_CHANGE",
        status: "CONFIRM_REQUIRED",
        value: action.value,
        rawValue: action.rawValue,
      };
    case "CLARIFY":
      return {
        ...base,
        type: "STATUS_CHANGE",
        status: "CLARIFY_REQUIRED",
        rawValue: action.rawValue,
        reasonCode: action.reason,
      };
    case "FETCH":
      return {
        ...base,
        type: "STATUS_CHANGE",
        status: "RESOLVING",
        rawValue: action.rawValue,
        resolver: action.resolver,
      };
    default:
      return null;
  }
}
