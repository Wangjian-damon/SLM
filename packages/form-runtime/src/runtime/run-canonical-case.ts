import type { DomainRule } from "../rules/types";
import type { FormSchema } from "../schema/types";
import type { FieldState, FieldStatus, FormState } from "../state/types";
import type { RuntimeContext, RuntimeDecision, StateTransition, TransitionType } from "./types";
import type { FormDomainEvent, FormEventType } from "../events/types";
import { executeFormIR } from "./execute-form-ir";
import { deepEqual, partialMatches } from "../state/deep-equal";

export interface DecisionExpectation {
  readonly type: RuntimeDecision["type"];
  readonly fieldId?: string;
  readonly reasonCode?: string;
}

export interface TransitionExpectation {
  readonly type: TransitionType;
  readonly fieldId: string;
  readonly value?: unknown;
  readonly rawValue?: unknown;
  readonly index?: number;
  readonly status?: FieldStatus;
  readonly reasonCode?: string;
  readonly ruleId?: string;
  readonly resolver?: string;
}

export interface EventExpectation {
  readonly type: FormEventType;
  readonly fieldId?: string;
  readonly reasonCode?: string;
}

export interface CanonicalCaseExpectation {
  /** Omitted sections are NOT asserted (R03 §5 / D7). */
  readonly decisions?: readonly DecisionExpectation[];
  readonly directTransitions?: readonly TransitionExpectation[];
  readonly derivedTransitions?: readonly TransitionExpectation[];
  /** Listed fields are asserted (value only when present); unlisted default EMPTY. */
  readonly finalState?: Readonly<Record<string, Partial<FieldState>>>;
  readonly events?: readonly EventExpectation[];
}

export interface CanonicalCase {
  readonly id: string;
  readonly name: string;
  readonly schema: FormSchema;
  readonly initialState: FormState;
  readonly formIR: import("../ir/types").FormIR;
  readonly rules?: readonly DomainRule[];
  readonly context?: Partial<RuntimeContext>;
  readonly expected: CanonicalCaseExpectation;
}

export interface CanonicalCaseResult {
  readonly caseId: string;
  readonly pass: boolean;
  readonly failures: readonly string[];
  readonly result: import("./types").FormRuntimeResult;
  readonly latencyMs: number;
}

const DEFAULT_CONTEXT: RuntimeContext = {
  actor: "golden-ir",
  correlationId: "canonical",
};

export function runCanonicalCase(c: CanonicalCase): CanonicalCaseResult {
  const failures: string[] = [];
  const context: RuntimeContext = { ...DEFAULT_CONTEXT, ...c.context };
  const started = performance.now();
  const result = executeFormIR(c.schema, c.initialState, c.formIR, context, {
    rules: c.rules ?? [],
  });
  const latencyMs = performance.now() - started;

  const expected = c.expected;

  if (expected.decisions) {
    if (result.decisions.length !== expected.decisions.length) {
      failures.push(
        `decisions length ${result.decisions.length} != ${expected.decisions.length}: ${JSON.stringify(result.decisions)}`,
      );
    } else {
      expected.decisions.forEach((want, i) => {
        const got = result.decisions[i];
        if (!got) return;
        const actual = { type: got.type, fieldId: got.fieldId, reasonCode: got.reasonCode };
        if (!partialMatches(stripUndefined(actual), stripUndefined({ ...want }))) {
          failures.push(`decisions[${i}]: ${JSON.stringify(actual)} != ${JSON.stringify(want)}`);
        }
      });
    }
  }

  assertTransitions(failures, "directTransitions", expected.directTransitions, result.directTransitions);
  assertTransitions(failures, "derivedTransitions", expected.derivedTransitions, result.derivedTransitions);

  if (expected.finalState) {
    for (const fieldId of Object.keys(c.schema.fields)) {
      const want = expected.finalState[fieldId];
      // R03 §5 amended: unlisted fields keep their initial state; fields absent
      // from initialState default EMPTY. (Cases C020/C022 require this.)
      const baseline = c.initialState[fieldId] ?? { status: "EMPTY" as FieldStatus };
      const expectedStatus: FieldStatus = want?.status ?? baseline.status;
      const got = result.nextState[fieldId] ?? { status: "EMPTY" as FieldStatus };
      if (got.status !== expectedStatus) {
        failures.push(`finalState.${fieldId}.status: ${got.status} != ${expectedStatus}`);
      }
      if (want) {
        // Explicitly listed: assert exactly what the expectation states.
        if ("value" in want && !deepEqual(got.value, want.value)) {
          failures.push(
            `finalState.${fieldId}.value: ${JSON.stringify(got.value)} != ${JSON.stringify(want.value)}`,
          );
        }
      } else if ("value" in baseline && baseline.value !== undefined) {
        // Unlisted: field must be unchanged from its initial state.
        if (!deepEqual(got.value, baseline.value)) {
          failures.push(
            `finalState.${fieldId}.value: ${JSON.stringify(got.value)} != initial ${JSON.stringify(baseline.value)}`,
          );
        }
      }
      if (want?.proposal) {
        const proposal = got.proposal ?? {};
        if (!partialMatches(proposal as Record<string, unknown>, want.proposal as Record<string, unknown>)) {
          failures.push(
            `finalState.${fieldId}.proposal: ${JSON.stringify(proposal)} !~ ${JSON.stringify(want.proposal)}`,
          );
        }
      }
    }
  }

  if (expected.events) {
    if (result.events.length !== expected.events.length) {
      failures.push(
        `events length ${result.events.length} != ${expected.events.length}: ${JSON.stringify(result.events)}`,
      );
    } else {
      expected.events.forEach((want, i) => {
        const got = result.events[i];
        if (!got) return;
        const actual = { type: got.type, fieldId: got.fieldId, reasonCode: got.reasonCode };
        if (!partialMatches(stripUndefined(actual), stripUndefined({ ...want }))) {
          failures.push(`events[${i}]: ${JSON.stringify(actual)} != ${JSON.stringify(want)}`);
        }
      });
    }
  }

  return { caseId: c.id, pass: failures.length === 0, failures, result, latencyMs };
}

function assertTransitions(
  failures: string[],
  label: string,
  wants: readonly TransitionExpectation[] | undefined,
  actuals: readonly StateTransition[],
): void {
  if (!wants) return;
  if (actuals.length !== wants.length) {
    failures.push(
      `${label} length ${actuals.length} != ${wants.length}: ${JSON.stringify(actuals)}`,
    );
    return;
  }
  wants.forEach((want, i) => {
    const got = actuals[i];
    if (!got) return;
    // Generic partial match: every key the expectation specifies must match.
    const relevant: Record<string, unknown> = {};
    for (const key of Object.keys(want)) {
      relevant[key] = (got as unknown as Record<string, unknown>)[key];
    }
    if (!partialMatches(relevant, want as unknown as Record<string, unknown>)) {
      failures.push(`${label}[${i}]: ${JSON.stringify(relevant)} != ${JSON.stringify(want)}`);
    }
  });
}

function stripUndefined(record: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (value !== undefined) out[key] = value;
  }
  return out;
}
