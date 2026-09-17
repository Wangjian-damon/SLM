import type { FieldSource } from "../schema/types";

export type FormActionType =
  | "SET_FIELD"
  | "CLEAR_FIELD"
  | "KEEP_FIELD"
  | "CONFIRM_FIELD"
  | "CLARIFY_FIELD"
  | "FETCH_FIELD"
  | "APPEND_ITEM"
  | "REMOVE_ITEM"
  | "NO_OP";

/** Reasons a Form Compiler may mark a value as needing clarification. */
export type ClarifyReason =
  | "APPROXIMATE_VALUE"
  | "RANGE_NOT_EXACT"
  | "ADDRESS_INCOMPLETE"
  | "EMPLOYMENT_SEMANTIC_CONFLICT"
  | "CONTACT_INCOMPLETE"
  | "CROSS_FIELD_INCOME_CONFLICT";

/**
 * Golden IR action. Derived transitions must NEVER appear here (R03 §4):
 * the IR proposes only direct user intent.
 */
export interface FormAction {
  readonly actionId?: string;
  readonly type: FormActionType;
  readonly fieldId?: string;
  readonly value?: unknown;
  readonly rawValue?: unknown;
  /** Reference path, e.g. "idCardAddress" or "contacts[0].phone". */
  readonly valueFrom?: string;
  readonly resolver?: string;
  readonly reason?: ClarifyReason;
  readonly index?: number;
  readonly source: FieldSource;
}

export interface FormIR {
  readonly actions: readonly FormAction[];
}
