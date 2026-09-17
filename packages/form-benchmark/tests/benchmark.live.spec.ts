import { mkdirSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CANONICAL_CASES } from "../../form-runtime/cases";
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
    const corpus = (process.env.FORM_BENCH_CORPUS ?? "original") === "variants" ? "variants" : "original";
    const llm = createLlmClient(config);
    const report = await runBenchmark(
      config.model,
      config.provider,
      CANONICAL_CASES,
      llm,
      { compilerMode, utterances: corpus === "variants" ? UTTERANCE_VARIANTS : undefined },
    );

    expect(report.totalCases).toBe(30);

    const reportDir = new URL("../reports/", import.meta.url).pathname;
    mkdirSync(reportDir, { recursive: true });
    const safeModel =
      config.model.replace(/[^a-zA-Z0-9._-]/g, "_") +
      (compilerMode === "deterministic" ? "-detcompiler" : "") +
      `-cfl${report.promptVersion}` +
      (corpus === "variants" ? "-variants" : "");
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
