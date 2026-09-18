import type { LlmClient, LlmCallResult } from "./types";

export type BenchmarkProvider = "lab" | "openai";

export interface BenchmarkLlmConfig {
  readonly provider: BenchmarkProvider;
  /** lab: model id in the registry; openai: model name at the endpoint. */
  readonly model: string;
  readonly labBaseUrl?: string;
  readonly openaiBaseUrl?: string;
  readonly openaiApiKey?: string;
  readonly timeoutMs?: number;
  /** Sampling temperature (default 0). Seed makes runs replayable. */
  readonly temperature?: number;
  readonly seed?: number;
}

export function loadLlmConfigFromEnv(env: NodeJS.ProcessEnv = process.env): BenchmarkLlmConfig {
  const provider = (env.FORM_BENCH_PROVIDER ?? "lab") as BenchmarkProvider;
  return {
    provider,
    model: env.FORM_BENCH_MODEL ?? "qwen3-1.7b-4bit",
    labBaseUrl: env.FORM_BENCH_LAB_URL ?? "http://127.0.0.1:8000",
    openaiBaseUrl: env.FORM_BENCH_OPENAI_BASE_URL,
    openaiApiKey: env.FORM_BENCH_OPENAI_API_KEY,
    timeoutMs: 180_000,
    temperature: env.FORM_BENCH_TEMPERATURE ? Number(env.FORM_BENCH_TEMPERATURE) : 0,
    seed: env.FORM_BENCH_SEED ? Number(env.FORM_BENCH_SEED) : undefined,
  };
}

function extractJson(text: string): unknown {
  // Lenient parse: models wrap JSON in fences or prose despite instructions.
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

async function timedFetch(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<{ text: string; latencyMs: number }> {
  const started = performance.now();
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) {
    throw new Error(`LLM endpoint ${url} responded ${response.status}`);
  }
  return { text: await response.text(), latencyMs: performance.now() - started };
}

/** OpenAI-compatible / lab-API client shared by both pipeline steps. */
export function createLlmClient(config: BenchmarkLlmConfig): LlmClient {
  const timeoutMs = config.timeoutMs ?? 180_000;
  return {
    async chat(messages) {
      if (config.provider === "lab") {
        const base = config.labBaseUrl ?? "http://127.0.0.1:8000";
        const { text, latencyMs } = await timedFetch(
          `${base}/api/models/${config.model}/generate`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              messages,
              max_tokens: 700,
              temperature: config.temperature ?? 0,
              seed: config.seed,
            }),
          },
          timeoutMs,
        );
        const body = JSON.parse(text) as { text?: string };
        const result: LlmCallResult = {
          text: body.text ?? "",
          latencyMs,
          parseOk: true,
        };
        return result;
      }
      const base = config.openaiBaseUrl;
      if (!base) throw new Error("FORM_BENCH_OPENAI_BASE_URL is not configured");
      const { text, latencyMs } = await timedFetch(
        `${base}/chat/completions`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(config.openaiApiKey ? { Authorization: `Bearer ${config.openaiApiKey}` } : {}),
          },
          body: JSON.stringify({
            model: config.model,
            messages,
            max_tokens: 700,
            temperature: 0,
          }),
        },
        timeoutMs,
      );
      const body = JSON.parse(text) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const result: LlmCallResult = {
        text: body.choices?.[0]?.message?.content ?? "",
        latencyMs,
        parseOk: true,
      };
      return result;
    },
  };
}
