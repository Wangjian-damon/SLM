import { mkdirSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { runJudgeExperiment, renderArbiterReport, type ArkJudgeConfig } from "../src/judge";

const live = process.env.FORM_BENCH_JUDGE === "1";
const sourceReport =
  process.env.FORM_BENCH_JUDGE_REPORT ??
  "reports/semantic-baseline-qwen3-4b-4bit-detcompiler-cflv3.json";

describe.skipIf(!live)("live LLM arbiter experiment (GLM-5.3-flash @ Ark coding plan)", () => {
  it("runs the arbiter over the stored report and writes the report", { timeout: 1_800_000 }, async () => {
    const config: ArkJudgeConfig = {
      apiKey: process.env.FORM_BENCH_OPENAI_API_KEY ?? "",
      baseUrl:
        process.env.FORM_BENCH_OPENAI_BASE_URL ??
        "https://ark.cn-beijing.volces.com/api/coding",
      model: process.env.FORM_BENCH_ARK_MODEL ?? "glm-5.3-flash",
      delayMs: 1200,
    };
    if (!config.apiKey) throw new Error("FORM_BENCH_OPENAI_API_KEY not set");

    const result = await runJudgeExperiment(config, sourceReport);
    expect(result.totalCases).toBe(30);

    const dir = new URL("../reports/", import.meta.url).pathname;
    mkdirSync(dir, { recursive: true });
    const safeModel = config.model.replace(/[^a-zA-Z0-9._-]/g, "_");
    writeFileSync(`${dir}arbiter-${safeModel}.json`, JSON.stringify(result, null, 2), "utf-8");
    writeFileSync(`${dir}arbiter-${safeModel}.md`, renderArbiterReport(result), "utf-8");
  });
});
