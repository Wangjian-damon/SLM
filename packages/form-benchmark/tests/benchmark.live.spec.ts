import { mkdirSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CANONICAL_CASES } from "../../form-runtime/cases";
import { HOLDOUT_CASES_ALL, HOLDOUT_UTTERANCES_ALL } from "../src/holdout";
import { DEV2_CASES, DEV2_UTTERANCES } from "../src/dev-expansion";
import { DEV3_CASES, DEV3_UTTERANCES } from "../src/dev3-expansion";
import { DEV4_CASES, DEV4_UTTERANCES } from "../src/dev4-expansion";
import { CHALLENGE_CASES, CHALLENGE_UTTERANCES } from "../src/challenge";
import { createLlmClient, loadLlmConfigFromEnv } from "../src/llm";
import { renderBenchmarkMarkdown, runBenchmark } from "../src/runner";
import { UTTERANCE_VARIANTS } from "../src/corpus-variants";

/**
 * Live benchmark (Semantic Baseline V0.1). Gated:
 *   FORM_BENCH_LIVE=1 FORM_BENCH_MODEL=qwen3-1.7b-4bit npx vitest run tests/benchmark.live.spec.ts
 * Provider: lab (default) or openai via FORM_BENCH_PROVIDER / FORM_BENCH_OPENAI_*.
 * Writes reports/semantic-baseline-<model>.{json,md}.
 */
const live = process.env.FORM_BENCH_LIVE === "1";

describe.skipIf(!live)("live semantic baseline", () => {
  it("runs the end-to-end benchmark and writes the report", { timeout: 3_600_000 }, async () => {
    const config = loadLlmConfigFromEnv();
    const compilerMode = (process.env.FORM_BENCH_COMPILER ?? "deterministic") === "llm" ? "llm" : "deterministic";
    const corpus = (process.env.FORM_BENCH_CORPUS ?? "original") as
      | "original"
      | "variants"
      | "dev2"
      | "dev3"
      | "dev4"
      | "holdout"
      | "challenge";
    const corpusConfig = {
      original: { cases: CANONICAL_CASES, utterances: undefined as Readonly<Record<string, string>> | undefined },
      variants: { cases: CANONICAL_CASES, utterances: UTTERANCE_VARIANTS },
      dev2: { cases: DEV2_CASES, utterances: DEV2_UTTERANCES },
      dev3: { cases: DEV3_CASES, utterances: DEV3_UTTERANCES },
      dev4: { cases: DEV4_CASES, utterances: DEV4_UTTERANCES },
      holdout: { cases: HOLDOUT_CASES_ALL, utterances: HOLDOUT_UTTERANCES_ALL },
      challenge: { cases: CHALLENGE_CASES, utterances: CHALLENGE_UTTERANCES },
    }[corpus];
    const llm = createLlmClient(config);
    const report = await runBenchmark(
      config.model,
      config.provider,
      corpusConfig.cases,
      llm,
      { compilerMode, utterances: corpusConfig.utterances, cases: corpusConfig.cases },
    );

    expect(report.totalCases).toBe(corpusConfig.cases.length);

    const reportDir = new URL("../reports/", import.meta.url).pathname;
    mkdirSync(reportDir, { recursive: true });
    const sampling =
      (process.env.FORM_BENCH_TEMPERATURE ? `-t${process.env.FORM_BENCH_TEMPERATURE}` : "") +
      (process.env.FORM_BENCH_SEED ? `-s${process.env.FORM_BENCH_SEED}` : "");
    const safeModel =
      config.model.replace(/[^a-zA-Z0-9._-]/g, "_") +
      (compilerMode === "deterministic" ? "-detcompiler" : "") +
      `-cfl${report.promptVersion}` +
      (corpus !== "original" ? `-${corpus}` : "") +
      sampling;
    writeFileSync(
      `${reportDir}semantic-baseline-${safeModel}.json`,
      JSON.stringify(report, null, 2),
      "utf-8",
    );
    writeFileSync(
      `${reportDir}semantic-baseline-${safeModel}.md`,
      renderBenchmarkMarkdown(report),
      "utf-8",
    );
  });
});
