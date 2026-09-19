import type { FormDomainEvent } from "../events/types";
import type { FieldState, FieldStatus, FormState } from "../state/types";

export type DecisionType =
  | "APPLY"
  | "REJECT"
  | "CONFIRM"
  | "CLARIFY"
  | "FETCH"
  | "NO_OP";

export type RejectionReason =
  | "UNKNOWN_FIELD"
  | "UNSUPPORTED_ACTION"
  | "MISSING_VALUE"
  | "INVALID_VALUE_TYPE"
  | "INVALID_REFERENCE"
  | "MISSING_RESOLVER"
  | "SOURCE_NOT_ALLOWED"
  | "DERIVATION_NOT_ALLOWED_FOR_AUTHORITATIVE_FIELD"
  | "INVALID_ENUM_VALUE";

export interface RuntimeDecision {
  readonly actionId: string;
  readonly type: DecisionType;
  readonly fieldId?: string;
  readonly reasonCode?: string;
}

export type TransitionType =
  | "SET"
  | "CLEAR"
  | "APPEND"
  | "REMOVE"
  | "STATUS_CHANGE";

export type TransitionOrigin = "DIRECT" | "DERIVED";

export interface StateTransition {
  readonly transitionId: string;
  readonly origin: TransitionOrigin;
  readonly type: TransitionType;
  readonly fieldId: string;
  readonly value?: unknown;
  readonly rawValue?: unknown;
  readonly index?: number;
  readonly status?: FieldStatus;
  readonly resolver?: string;
  readonly reasonCode?: string;
  readonly ruleId?: string;
  readonly causedByActionId?: string;
  /** Writer provenance (USER / RESOLVER / DERIVED / BUSINESS_SYSTEM). */
  readonly source?: "USER" | "RESOLVER" | "BUSINESS_SYSTEM" | "DERIVED";
}

export interface RuntimeContext {
  readonly actor: string;
  readonly correlationId: string;
  readonly referenceDate?: string;
}

export interface FormRuntimeResult {
  readonly decisions: readonly RuntimeDecision[];
  readonly directTransitions: readonly StateTransition[];
  readonly derivedTransitions: readonly StateTransition[];
  /** directTransitions ++ derivedTransitions, in emission order. */
  readonly transitions: readonly StateTransition[];
  readonly events: readonly FormDomainEvent[];
  readonly nextState: FormState;
  readonly ruleCycleDetected: boolean;
}
