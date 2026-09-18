import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CANONICAL_CASES } from "../../form-runtime/cases";
import { HOLDOUT_CASES, HOLDOUT_CASES_2 } from "../src/holdout";
import { CHALLENGE_CASES } from "../src/challenge";
import { DEV2_CASES } from "../src/dev-expansion";
import { DEV3_CASES } from "../src/dev3-expansion";
import { DEV4_CASES } from "../src/dev4-expansion";
import { executeFormIR } from "../../form-runtime/src/runtime/execute-form-ir";
import { runCanonicalCase } from "../../form-runtime/src/runtime/run-canonical-case";
import { normalizeInitialState } from "../../form-runtime/src/state/reducer";
import { deepEqual } from "../../form-runtime/src/state/deep-equal";
import type { FormState } from "../../form-runtime/src/state/types";
import type { FormAction } from "../../form-runtime/src/ir/types";
import type { RuntimeContext } from "../../form-runtime/src/runtime/types";

/**
 * Offline re-evaluation of stored benchmark reports with the RELAXED final
 * state comparison: proposal.rawValue (utterance-verbatim provenance) is
 * excluded from deep equality, because paraphrased utterances cannot
 * reproduce the original corpus' verbatim text. No LLM calls.
 */

const FALLBACK_REFERENCE_DATE = "2026-09-17";

function stripRawValue(state: FormState): FormState {
  const out: Record<string, FormState[string]> = {};
  for (const [fieldId, field] of Object.entries(state)) {
    out[fieldId] =
      field.proposal?.rawValue !== undefined
        ? { ...field, proposal: { ...field.proposal, rawValue: undefined } }
        : field;
  }
  return out;
}

function stateEqualsRelaxed(a: FormState, b: FormState): boolean {
  return deepEqual(stripRawValue(a), stripRawValue(b));
}

function evaluateReportFile(path: string): { total: number; passedStrict: number; passedRelaxed: number; detail: Array<{ caseId: string; strict: boolean; relaxed: boolean; categories: string[] }> } {
  const report = JSON.parse(readFileSync(path, "utf-8")) as {
    cases: Array<{ caseId: string; predictedActions: FormAction[] | null; metrics: { finalStateExactMatch: boolean }; failureCategories?: string[] }>;
  };
  const allCases = [...CANONICAL_CASES, ...HOLDOUT_CASES, ...HOLDOUT_CASES_2, ...CHALLENGE_CASES, ...DEV2_CASES, ...DEV3_CASES, ...DEV4_CASES];
  const caseById = new Map(allCases.map((c) => [c.id, c]));
  const detail = report.cases.map((row) => {
    const c = caseById.get(row.caseId);
    if (!c || !row.predictedActions) {
      return { caseId: row.caseId, strict: false, relaxed: false, categories: row.failureCategories ?? ["PARSE_ERROR"] };
    }
    const context: RuntimeContext = {
      actor: "offline-reeval",
      correlationId: c.id,
      referenceDate: c.context?.referenceDate ?? FALLBACK_REFERENCE_DATE,
    };
    const predictedRun = executeFormIR(
      c.schema,
      c.initialState,
      { actions: row.predictedActions },
      context,
      { rules: c.rules ?? [] },
    );
    const goldenRun = runCanonicalCase(c).result;
    const strict = deepEqual(predictedRun.nextState, goldenRun.nextState);
    const relaxed = stateEqualsRelaxed(predictedRun.nextState, goldenRun.nextState);
    return { caseId: row.caseId, strict, relaxed, categories: row.failureCategories ?? [] };
  });
  return {
    total: detail.length,
    passedStrict: detail.filter((d) => d.strict).length,
    passedRelaxed: detail.filter((d) => d.relaxed).length,
    detail,
  };
}

describe("offline relaxed re-evaluation of stored reports", () => {
  it("recomputes original + variants corpora for all three models", () => {
    const models = ["qwen3-4b-4bit", "qwen3-8b-4bit"];
    const variants: Array<{ model: string; corpus: string; tag: string }> = [];
    for (const model of models) {
      variants.push({ model, corpus: "holdout-v2.4", tag: "-detcompiler-cflv2.4-holdout" });
      variants.push({ model, corpus: "holdout-v2.6", tag: "-detcompiler-cflv2.6-holdout" });
      variants.push({ model, corpus: "holdout-v2.8", tag: "-detcompiler-cflv2.8-holdout" });
      variants.push({ model, corpus: "dev2-v2.6", tag: "-detcompiler-cflv2.6-dev2" });
    }
    variants.push({ model: "qwen3-4b-4bit", corpus: "original-v2.6", tag: "-detcompiler-cflv2.6" });
    const rows: Array<{ model: string; corpus: string; total: number; strict: number; relaxed: number }> = [];
    for (const v of variants) {
      const path = new URL(`../reports/semantic-baseline-${v.model}${v.tag}.json`, import.meta.url).pathname;
      let result;
      try {
        result = evaluateReportFile(path);
      } catch {
        continue; // report not present
      }
      rows.push({ model: v.model, corpus: v.corpus, total: result.total, strict: result.passedStrict, relaxed: result.passedRelaxed });
      expect(result.passedRelaxed, `${v.model} ${v.corpus}`).toBeGreaterThanOrEqual(result.passedStrict);
    }
    expect(rows.length).toBeGreaterThan(0);

    const lines = [
      "# Relaxed (verbatim-excluded) re-evaluation — v2.4 / v2.6 runs",
      "",
      "| Model | Corpus | Strict EM | Relaxed EM |",
      "|---|---|---|---|",
      ...rows.map((r) => `| ${r.model} | ${r.corpus} | ${r.strict}/${r.total} | ${r.relaxed}/${r.total} |`),
      "",
      "Relaxed comparison excludes proposal.rawValue (utterance-verbatim",
      "provenance) from final-state equality: paraphrased utterances cannot",
      "reproduce the original corpus' verbatim text, so pinning rawValue would",
      "score semantically-correct CLARIFY/CONFIRM/FETCH outcomes as failures.",
    ];
    const reportDir = new URL("../reports/", import.meta.url).pathname;
    mkdirSync(reportDir, { recursive: true });
    writeFileSync(`${reportDir}relaxed-reeval-v2x.md`, lines.join("\n") + "\n", "utf-8");
  });
});
