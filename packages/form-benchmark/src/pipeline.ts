import type { CanonicalCase } from "../../form-runtime/src/runtime/run-canonical-case";
import { executeFormIR } from "../../form-runtime/src/runtime/execute-form-ir";
import { runCanonicalCase } from "../../form-runtime/src/runtime/run-canonical-case";
import { normalizeInitialState } from "../../form-runtime/src/state/reducer";
import { deepEqual } from "../../form-runtime/src/state/deep-equal";
import type { FormAction } from "../../form-runtime/src/ir/types";
import type { RuntimeContext } from "../../form-runtime/src/runtime/types";
import type { Cfl, LlmClient, SemanticCaseRun } from "./types";
import { buildCflMessages, buildIrMessages } from "./prompts";
import { actionPrf, classifyActionMismatches, fieldGrounding } from "./metrics";
import { compileCflToIr } from "./compiler";

export const FALLBACK_REFERENCE_DATE = "2026-09-17";

export type CompilerMode = "llm" | "deterministic";

export interface PipelineOptions {
  /** deterministic: step 2 is pure code (only NL -> CFL uses the LLM). */
  readonly compilerMode?: CompilerMode;
}

function extractJson(text: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text);
  const candidates = [text.trim(), ...(fenced ? [fenced[1]?.trim() ?? ""] : [])];
  for (const candidate of candidates) {
    const start = candidate.search(/[[{]/);
    if (start === -1) continue;
    const end = Math.max(candidate.lastIndexOf("}"), candidate.lastIndexOf("]"));
    if (end <= start) continue;
    try {
      return JSON.parse(candidate.slice(start, end + 1));
    } catch {
      continue;
    }
  }
  return null;
}

function parseCfl(text: string): Cfl | null {
  const value = extractJson(text);
  if (typeof value !== "object" || value === null) return null;
  const commands = (value as { commands?: unknown }).commands;
  if (!Array.isArray(commands)) return null;
  return {
    commands: commands.filter(
      (command): command is Cfl["commands"][number] =>
        typeof command === "object" &&
        command !== null &&
        typeof (command as { cmd?: unknown }).cmd === "string",
    ),
  };
}

function parseActions(text: string): FormAction[] | null {
  const value = extractJson(text);
  if (typeof value !== "object" || value === null) return null;
  const actions = (value as { actions?: unknown }).actions;
  if (!Array.isArray(actions)) return null;
  return actions
    .filter((action): action is Record<string, unknown> => typeof action === "object" && action !== null)
    .map((action) => {
      // Models emit null for absent optional fields; strip nulls so optional
      // semantics (undefined) apply. Deterministic post-processing.
      const cleaned: Record<string, unknown> = { source: "USER" };
      for (const [key, entry] of Object.entries(action)) {
        if (entry !== null) cleaned[key] = entry;
      }
      return cleaned as unknown as FormAction;
    });
}

export async function runSemanticCase(
  c: CanonicalCase,
  utterance: string,
  llm: LlmClient,
  options: PipelineOptions = {},
): Promise<SemanticCaseRun> {
  const compilerMode: CompilerMode = options.compilerMode ?? "deterministic";
  const referenceDate = c.context?.referenceDate ?? FALLBACK_REFERENCE_DATE;
  let parseOkCfl = false;
  let parseOkIr = false;
  let cfl: Cfl | null = null;
  let predictedActions: FormAction[] | null = null;
  let totalLatencyMs = 0;

  try {
    const cflCall = await llm.chat(
      buildCflMessages(utterance, referenceDate, normalizeInitialState(c.schema, c.initialState)),
    );
    totalLatencyMs += cflCall.latencyMs;
    cfl = parseCfl(cflCall.text);
    parseOkCfl = cfl !== null;
    if (!cfl) {
      return fail(c, utterance, parseOkCfl, parseOkIr, cfl, null, [], totalLatencyMs, "CFL step did not return valid JSON");
    }

    if (compilerMode === "deterministic") {
      const compiled = compileCflToIr(cfl, c.schema, normalizeInitialState(c.schema, c.initialState));
      predictedActions = compiled.actions;
      parseOkIr = true; // compilation is code; nothing to parse
    } else {
      const irCall = await llm.chat(
        buildIrMessages(cfl, c.schema, normalizeInitialState(c.schema, c.initialState)),
      );
      totalLatencyMs += irCall.latencyMs;
      predictedActions = parseActions(irCall.text);
      parseOkIr = predictedActions !== null;
      if (!predictedActions) {
        return fail(c, utterance, parseOkCfl, parseOkIr, cfl, null, [], totalLatencyMs, "IR step did not return valid JSON");
      }
    }

    const context: RuntimeContext = {
      actor: "semantic-baseline",
      correlationId: c.id,
      referenceDate,
    };
    const predictedRun = executeFormIR(c.schema, c.initialState, { actions: predictedActions }, context, {
      rules: c.rules ?? [],
    });
    const goldenRun = runCanonicalCase(c).result;
    const prf = actionPrf(predictedActions, [...c.formIR.actions]);
    const metrics = {
      actionPrecision: prf.precision,
      actionRecall: prf.recall,
      actionF1: prf.f1,
      fieldGrounding: fieldGrounding(predictedActions, c.schema),
      finalStateExactMatch: deepEqual(predictedRun.nextState, goldenRun.nextState),
    };
    const failureCategories = metrics.finalStateExactMatch
      ? []
      : classifyActionMismatches(predictedActions, [...c.formIR.actions]);
    return {
      caseId: c.id,
      utterance,
      parseOkCfl,
      parseOkIr,
      cfl,
      predictedActions,
      metrics,
      failureCategories,
      error: null,
      totalLatencyMs,
    };
  } catch (error) {
    return fail(
      c,
      utterance,
      parseOkCfl,
      parseOkIr,
      cfl,
      predictedActions,
      [],
      totalLatencyMs,
      error instanceof Error ? error.message : String(error),
    );
  }
}

function fail(
  c: CanonicalCase,
  utterance: string,
  parseOkCfl: boolean,
  parseOkIr: boolean,
  cfl: Cfl | null,
  predictedActions: FormAction[] | null,
  failureCategories: readonly string[],
  totalLatencyMs: number,
  error: string,
): SemanticCaseRun {
  return {
    caseId: c.id,
    utterance,
    parseOkCfl,
    parseOkIr,
    cfl,
    predictedActions,
    metrics: {
      actionPrecision: null,
      actionRecall: null,
      actionF1: null,
      fieldGrounding: null,
      finalStateExactMatch: false,
    },
    failureCategories: parseOkCfl ? failureCategories : ["PARSE_ERROR"],
    error,
    totalLatencyMs,
  };
}
