import type { FormAction } from "../../form-runtime/src/ir/types";

/**
 * CFL (Canonical Form Language) V0.1 — what the user EXPRESSED, normalized to
 * schema slots. Understanding happens here; schema mapping happens in step 2.
 */
export type CflCommandKind =
  | "SET"
  | "CLEAR"
  | "KEEP"
  | "COPY"
  | "LOOKUP"
  | "CONFIRM"
  | "CLARIFY"
  | "APPEND"
  | "REMOVE";

export interface CflCommand {
  readonly cmd: CflCommandKind;
  /** Schema slot (fieldId). */
  readonly field: string;
  /** Normalized value when the user gave an exact usable value. */
  readonly value?: unknown;
  /** Verbatim / approximate expression. */
  readonly raw_value?: unknown;
  /** COPY source slot. */
  readonly from_field?: string;
  /** LOOKUP verbatim (company alias etc.). */
  readonly lookup_value?: string;
  /** APPEND item payload. */
  readonly item?: Record<string, unknown>;
  /** REMOVE item identity hint, e.g. {"name": "李四"}. */
  readonly match?: Record<string, unknown>;
  readonly reason?: string;
  /** REMOVE: explicit index when already known. */
  readonly index?: number;
  /** True when value is exact and directly usable. */
  readonly exact?: boolean;
}

export interface Cfl {
  readonly commands: readonly CflCommand[];
}

/** Compiled Form IR (step-2 output before runtime). */
export type PredictedActions = readonly FormAction[];

export interface LlmCallResult {
  readonly text: string;
  readonly latencyMs: number;
  readonly parseOk: boolean;
}

export interface LlmClient {
  chat(messages: readonly { role: string; content: string }[]): Promise<LlmCallResult>;
}

export interface CaseMetrics {
  actionPrecision: number | null;
  actionRecall: number | null;
  actionF1: number | null;
  fieldGrounding: number | null;
  finalStateExactMatch: boolean;
}

export interface SemanticCaseRun {
  readonly caseId: string;
  readonly utterance: string;
  readonly parseOkCfl: boolean;
  readonly parseOkIr: boolean;
  readonly cfl: Cfl | null;
  readonly predictedActions: PredictedActions | null;
  readonly metrics: CaseMetrics;
  readonly failureCategories: readonly string[];
  readonly error: string | null;
  readonly totalLatencyMs: number;
}
