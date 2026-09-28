import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import type { FormAction } from "../../form-runtime/src/ir/types";
import type { FormState } from "../../form-runtime/src/state/types";
import type { RuntimeContext } from "../../form-runtime/src/runtime/types";
import { CANONICAL_CASES } from "../../form-runtime/cases";
import { executeFormIR } from "../../form-runtime/src/runtime/execute-form-ir";
import { runCanonicalCase } from "../../form-runtime/src/runtime/run-canonical-case";
import { normalizeInitialState } from "../../form-runtime/src/state/reducer";
import { deepEqual } from "../../form-runtime/src/state/deep-equal";
import { UTTERANCES } from "./corpus";
import { FALLBACK_REFERENCE_DATE } from "./pipeline";

/**
 * LLM-as-arbiter layer (V0.1): GLM-5.3-flash on the Volcano Ark coding plan,
 * Anthropic Messages protocol. The arbiter judges semantic correctness of a
 * predicted final state against the golden final state. It runs ALONGSIDE the
 * deterministic relaxed gate — the gate stays the acceptance layer; the
 * arbiter marks the gray zone where exact rules cannot decide.
 */

export interface ArkJudgeConfig {
  readonly apiKey: string;
  readonly baseUrl: string;
  readonly model: string;
  readonly delayMs?: number;
}

interface JudgeVerdict {
  readonly correct: boolean;
  readonly reason: string;
}

export interface JudgeCaseRow {
  readonly caseId: string;
  readonly gateVerdict: boolean;
  readonly judgeVerdict: boolean;
  readonly agree: boolean;
  readonly reason: string;
}

export interface JudgeExperimentReport {
  readonly model: string;
  readonly sourceReport: string;
  readonly generatedAt: string;
  readonly totalCases: number;
  readonly gatePassed: number;
  readonly judgePassed: number;
  readonly agreement: number;
  readonly rows: readonly JudgeCaseRow[];
  readonly disagreements: readonly JudgeCaseRow[];
}

const JUDGE_SYSTEM = `You are an impartial arbiter for a form-filling benchmark.
An automated pipeline turned a user utterance into a final form state. You are shown:
1. the user's utterance,
2. the initial state,
3. the predicted final state (pipeline output),
4. the expected (golden) final state.

Decide whether the predicted final state CORRECTLY captures what the user asked.

Rules:
- Verbatim wording differences are irrelevant: judge semantic facts
  (e.g. 字节, 字节跳动, 字节跳动科技有限公司 are the same company fact).
- Fields the user did not mention but which the runtime's domain rules filled
  (e.g. clearing employment fields when the user became unemployed) are correct.
- Missing a fact the user expressed = incorrect.
- Adding a fact the user never expressed = incorrect.
- If the states differ only in provenance details (verbatim text, raw values)
  while the committed semantic facts are equal, the prediction is correct.

Reply with ONLY JSON: {"correct": true|false, "reason": "<2-3 sentences in Chinese>"}`;

export function judgeMessages(
  utterance: string,
  initialState: FormState,
  predicted: FormState,
  golden: FormState,
): Array<{ role: string; content: string }> {
  const payload = {
    utterance,
    initialState,
    predictedFinalState: predicted,
    goldenFinalState: golden,
  };
  return [
    { role: "system", content: JUDGE_SYSTEM },
    { role: "user", content: JSON.stringify(payload, null, 1) },
  ];
}

export function extractJudgeVerdict(text: string): JudgeVerdict | null {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text);
  const candidates = [text.trim(), ...(fenced ? [fenced[1]?.trim() ?? ""] : [])];
  for (const candidate of candidates) {
    const start = candidate.search(/\{/);
    if (start === -1) continue;
    try {
      const parsed = JSON.parse(candidate.slice(start)) as {
        correct?: unknown;
        reason?: unknown;
      };
      if (typeof parsed.correct === "boolean") {
        return {
          correct: parsed.correct,
          reason: typeof parsed.reason === "string" ? parsed.reason : "",
        };
      }
    } catch {
      // Fall through to the lenient pass below.
    }
  }
  // Lenient pass: models sometimes embed unescaped ASCII quotes inside the
  // Chinese reason, breaking strict JSON. The "correct" value is still
  // machine-readable.
  const verdictMatch = /"correct"\s*:\s*(true|false)/.exec(text);
  if (verdictMatch) {
    const reasonMatch = /"reason"\s*:\s*"([\s\S]*?)"\s*}/.exec(text);
    return {
      correct: verdictMatch[1] === "true",
      reason: reasonMatch?.[1] ?? "",
    };
  }
  return null;
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

async function callArk(
  config: ArkJudgeConfig,
  messages: Array<{ role: string; content: string }>,
): Promise<{ text: string; latencyMs: number }> {
  const system = messages.find((m) => m.role === "system")?.content;
  const userContent = messages
    .filter((m) => m.role === "user")
    .map((m) => m.content)
    .join("\n");
  const body: Record<string, unknown> = {
    model: config.model,
    max_tokens: 1024,
    temperature: 0,
    messages: [{ role: "user", content: userContent }],
  };
  if (system) body.system = system;
  const started = performance.now();
  const response = await fetch(`${config.baseUrl}/v1/messages`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": config.apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(120_000),
  });
  if (response.status === 429) {
    // Coding-plan quota: back off and retry (attempts 1..5 -> wait 20s..100s).
    for (let attempt = 1; attempt <= 5; attempt++) {
      const waitMs = attempt * 20_000;
      await sleep(waitMs);
      const retry = await fetch(`${config.baseUrl}/v1/messages`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": config.apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(120_000),
      });
      if (retry.status !== 429) {
        return parseArkResponse(retry, started);
      }
    }
    throw new Error("Ark judge rate limit exhausted after retries");
  }
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Ark judge ${response.status}: ${errorText.slice(0, 200)}`);
  }
  return parseArkResponse(response, started);
}

async function parseArkResponse(
  response: Response,
  startedAt: number,
): Promise<{ text: string; latencyMs: number }> {
  const parsed = (await response.json()) as {
    content?: Array<{ type?: string; text?: string }>;
  };
  const text = (parsed.content ?? [])
    .filter((block) => block.type === "text" && block.text)
    .map((block) => block.text ?? "")
    .join("");
  return { text, latencyMs: performance.now() - startedAt };
}

function relaxedEqual(a: FormState, b: FormState): boolean {
  const strip = (state: FormState): FormState => {
    const out: Record<string, FormState[string]> = {};
    for (const [fieldId, field] of Object.entries(state)) {
      out[fieldId] =
        field.proposal?.rawValue !== undefined
          ? { ...field, proposal: { ...field.proposal, rawValue: undefined } }
          : field;
    }
    return out;
  };
  return deepEqual(strip(a), strip(b));
}

export async function runJudgeExperiment(
  config: ArkJudgeConfig,
  sourceReportPath: string,
): Promise<JudgeExperimentReport> {
  const report = JSON.parse(readFileSync(sourceReportPath, "utf-8")) as {
    cases: Array<{
      caseId: string;
      predictedActions: FormAction[] | null;
      metrics: { finalStateExactMatch: boolean };
    }>;
  };
  const caseById = new Map(CANONICAL_CASES.map((c) => [c.id, c]));
  const delayMs = config.delayMs ?? 1200;
  const rows: JudgeCaseRow[] = [];

  for (const row of report.cases) {
    const c = caseById.get(row.caseId);
    if (!c || !row.predictedActions) {
      rows.push({
        caseId: row.caseId,
        gateVerdict: false,
        judgeVerdict: false,
        agree: true,
        reason: "no predicted actions stored (parse failure)",
      });
      continue;
    }
    const context: RuntimeContext = {
      actor: "arbiter-experiment",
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
    const gateVerdict = relaxedEqual(predictedRun.nextState, goldenRun.nextState);

    const messages = judgeMessages(
      UTTERANCES[c.id] ?? "",
      normalizeInitialState(c.schema, c.initialState),
      predictedRun.nextState,
      goldenRun.nextState,
    );
    const { text } = await callArk(config, messages);
    const verdict = extractJudgeVerdict(text);
    const judgeVerdict = verdict?.correct ?? false;

    rows.push({
      caseId: c.id,
      gateVerdict,
      judgeVerdict,
      agree: gateVerdict === judgeVerdict,
      reason: verdict?.reason ?? `unparseable judge output: ${text.slice(0, 120)}`,
    });

    if (delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }

  const agreements = rows.filter((r) => r.agree).length;
  const disagreements = rows.filter((r) => !r.agree);
  return {
    model: config.model,
    sourceReport: sourceReportPath.split("/").pop() ?? sourceReportPath,
    generatedAt: new Date().toISOString(),
    totalCases: rows.length,
    gatePassed: rows.filter((r) => r.gateVerdict).length,
    judgePassed: rows.filter((r) => r.judgeVerdict).length,
    agreement: agreements,
    rows,
    disagreements,
  };
}

export function renderArbiterReport(report: JudgeExperimentReport): string {
  const lines: string[] = [
    "# LLM Arbiter vs Deterministic Gate — agreement experiment",
    "",
    `- judge: ${report.model} (Ark coding plan, Anthropic protocol, temperature 0)`,
    `- source: ${report.sourceReport}`,
    `- generated_at: ${report.generatedAt}`,
    "",
    "| Metric | Value |",
    "|---|---|",
    `| Cases | ${report.totalCases} |`,
    `| Gate passed (relaxed) | ${report.gatePassed}/${report.totalCases} |`,
    `| Judge passed | ${report.judgePassed}/${report.totalCases} |`,
    `| Agreement | ${report.agreement}/${report.totalCases} (${((report.agreement / report.totalCases) * 100).toFixed(1)}%) |`,
    `| Disagreements | ${report.disagreements.length} |`,
    "",
    "| Case | Gate | Judge | Agree | Judge reason |",
    "|---|---|---|---|---|",
  ];
  for (const row of report.rows) {
    lines.push(
      `| ${row.caseId} | ${row.gateVerdict ? "PASS" : "FAIL"} | ` +
        `${row.judgeVerdict ? "PASS" : "FAIL"} | ${row.agree ? "agree" : "**DISAGREE**"} | ${row.reason.slice(0, 140)} |`,
    );
  }
  lines.push(
    "",
    "Interpretation: agreement measures whether the deterministic relaxed gate",
    "and the LLM arbiter reach the same verdict. Disagreements mark cases where",
    "exact rules cannot decide and the arbiter's judgment is the gray zone.",
  );
  return lines.join("\n") + "\n";
}
