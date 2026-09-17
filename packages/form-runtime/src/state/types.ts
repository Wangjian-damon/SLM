import type { FieldSource } from "../schema/types";

export type FieldStatus =
  | "EMPTY"
  | "FILLED"
  | "CONFIRMED"
  | "CONFIRM_REQUIRED"
  | "CLARIFY_REQUIRED"
  | "RESOLVING"
  | "INVALID"
  | "LOCKED";

export interface FieldProposal {
  value?: unknown;
  rawValue?: unknown;
  resolver?: string;
  sourceActionId?: string;
}

export interface FieldProvenance {
  source: FieldSource;
  evidence?: readonly string[];
}

export interface FieldState {
  value?: unknown;
  status: FieldStatus;
  proposal?: FieldProposal;
  provenance?: FieldProvenance;
}

export type FormState = Readonly<Record<string, FieldState>>;

export const EMPTY_FIELD: Readonly<FieldState> = { status: "EMPTY" };
