import type { CanonicalCase } from "../../form-runtime/src/runtime/run-canonical-case";
import type { LlmClient } from "./types";
import type { SemanticCaseRun } from "./types";
import { runSemanticCase } from "./pipeline";
import { UTTERANCES } from "./corpus";
import { CFL_PROMPT_VERSION } from "./prompts";

export interface BenchmarkModelReport {
  readonly model: string;
  readonly provider: string;
  readonly compilerMode: string;
  readonly promptVersion: string;
  readonly generatedAt: string;
  readonly totalCases: number;
  readonly parseOkCfl: number;
  readonly parseOkIr: number;
  readonly finalStateExactMatches: number;
  readonly meanActionF1: number | null;
  readonly meanActionPrecision: number | null;
  readonly meanActionRecall: number | null;
  readonly meanFieldGrounding: number | null;
  readonly meanLatencyMs: number | null;
  readonly taxonomy: Readonly<Record<string, number>>;
  readonly cases: readonly SemanticCaseRun[];
}

export interface BenchmarkOptions {
  readonly compilerMode?: string;
  /** Alternate utterance corpus (e.g. paraphrase variants). */
  readonly utterances?: Readonly<Record<string, string>>;
  /** Alternate case set (e.g. holdout / challenge). Defaults to C001-C030. */
  readonly cases?: readonly CanonicalCase[];
}

export async function runBenchmark(
  model: string,
  provider: string,
  cases: readonly CanonicalCase[],
  llm: LlmClient,
  options: BenchmarkOptions = {},
): Promise<BenchmarkModelReport> {
  const promptVersion = CFL_PROMPT_VERSION;
  const utterances = options.utterances ?? UTTERANCES;
  const caseSet = options.cases ?? cases;
  const runs: SemanticCaseRun[] = [];
  for (const c of caseSet) {
    const utterance = utterances[c.id];
    if (!utterance) {
      throw new Error(`no utterance for case ${c.id}`);
    }
    runs.push(
      await runSemanticCase(c, utterance, llm, {
        compilerMode: options.compilerMode === "llm" ? "llm" : "deterministic",
      }),
    );
  }
  return summarize(model, provider, runs, options.compilerMode === "llm" ? "llm" : "deterministic", promptVersion);
}

export function summarize(
  model: string,
  provider: string,
  runs: readonly SemanticCaseRun[],
  compilerMode: string = "deterministic",
  promptVersion: string = "v1",
): BenchmarkModelReport {
  const taxonomy: Record<string, number> = {};
  for (const run of runs) {
    for (const category of run.failureCategories) {
      taxonomy[category] = (taxonomy[category] ?? 0) + 1;
    }
  }
  const mean = (values: Array<number | null>): number | null => {
    const usable = values.filter((value): value is number => value !== null);
    return usable.length === 0
      ? null
      : usable.reduce((sum, value) => sum + value, 0) / usable.length;
  };
  return {
    model,
    provider,
    compilerMode,
    promptVersion,
    taxonomy,
    generatedAt: new Date().toISOString(),
    totalCases: runs.length,
    parseOkCfl: runs.filter((r) => r.parseOkCfl).length,
    parseOkIr: runs.filter((r) => r.parseOkIr).length,
    finalStateExactMatches: runs.filter((r) => r.metrics.finalStateExactMatch).length,
    meanActionF1: mean(runs.map((r) => r.metrics.actionF1)),
    meanActionPrecision: mean(runs.map((r) => r.metrics.actionPrecision)),
    meanActionRecall: mean(runs.map((r) => r.metrics.actionRecall)),
    meanFieldGrounding: mean(runs.map((r) => r.metrics.fieldGrounding)),
    meanLatencyMs: mean(runs.map((r) => r.totalLatencyMs)),
    cases: runs,
  };
}

export function renderBenchmarkMarkdown(report: BenchmarkModelReport): string {
  const pct = (value: number | null): string =>
    value === null ? "N/A" : `${(value * 100).toFixed(1)}%`;
  const lines: string[] = [
    `# Semantic Baseline — ${report.model} (${report.provider}, compiler: ${report.compilerMode}, CFL prompt ${report.promptVersion})`,
    "",
    `- generated_at: ${report.generatedAt}`,
    `- pipeline: NL -> CFL (LLM) -> Form IR (${report.compilerMode === "deterministic" ? "deterministic compiler" : "LLM"}) -> runtime -> final state`,
    "",
    "| Metric | Value |",
    "|---|---|",
    `| Cases | ${report.totalCases} |`,
    `| CFL parse ok | ${report.parseOkCfl} |`,
    `| IR parse ok | ${report.parseOkIr} |`,
    `| Final State Exact Match | ${report.finalStateExactMatches} (${pct(report.totalCases === 0 ? null : report.finalStateExactMatches / report.totalCases)}) |`,
    `| Action Precision (mean) | ${pct(report.meanActionPrecision)} |`,
    `| Action Recall (mean) | ${pct(report.meanActionRecall)} |`,
    `| Action F1 (mean) | ${pct(report.meanActionF1)} |`,
    `| Field Grounding (mean) | ${pct(report.meanFieldGrounding)} |`,
    `| Mean LLM latency per case | ${report.meanLatencyMs === null ? "N/A" : `${Math.round(report.meanLatencyMs)} ms`} |`,
    "",
    `| Failure taxonomy (case-count) | ${Object.entries(report.taxonomy).map(([k, v]) => `${k}=${v}`).join(", ") || "none"} |`,
    "",
    "| Case | Parse CFL/IR | Act P | Act R | Act F1 | Grounding | Final EM | LLM ms | Error |",
    "|---|---|---|---|---|---|---|---|---|",
  ];
  for (const run of report.cases) {
    lines.push(
      `| ${run.caseId} | ${run.parseOkCfl ? "ok" : "NO"}/${run.parseOkIr ? "ok" : "NO"} ` +
        `| ${pct(run.metrics.actionPrecision)} | ${pct(run.metrics.actionRecall)} ` +
        `| ${pct(run.metrics.actionF1)} | ${pct(run.metrics.fieldGrounding)} ` +
        `| ${run.metrics.finalStateExactMatch ? "MATCH" : "MISS"} | ` +
        `${Math.round(run.totalLatencyMs)} | ${run.error ?? ""} |`,
    );
  }
  lines.push(
    "",
    "Notes: Action P/R/F1 compare predicted vs golden Form IR by multiset of",
    "semantic signatures (type, fieldId, value, valueFrom, resolver, index, reason);",
    "source and rawValue are provenance, not semantics. Final State Exact Match",
    "compares the runtime output state against the golden-IR runtime output.",
  );
  return lines.join("\n") + "\n";
}
