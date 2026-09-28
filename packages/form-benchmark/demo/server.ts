/**
 * Chat-page server for the form-intelligence pipeline.
 * Sessions are per-browser (cookie-keyed); turns run through one global queue
 * because the pipeline targets a single-resident model.
 *
 * Usage: FORM_BENCH_MODEL=qwen3-4b-4bit npx tsx demo/server.ts  (default port 8788)
 * Open http://127.0.0.1:8788
 */
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { CREDIT_FORM_V1 } from "../../form-runtime/schemas/credit-form-v1";
import { CREDIT_FORM_RULES } from "../../form-runtime/src/rules/credit-form-v1.rules";
import { executeFormIR } from "../../form-runtime/src/runtime/execute-form-ir";
import {
  normalizeInitialState,
  reduceTransition,
} from "../../form-runtime/src/state/reducer";
import type { FormState } from "../../form-runtime/src/state/types";
import { compileCflToIr } from "../src/compiler";
import {
  createLlmClient,
  loadLlmConfigFromEnv,
  type BenchmarkLlmConfig,
} from "../src/llm";
import { buildCflMessages } from "../src/prompts";
import { parseCfl, runUtterance } from "../src/pipeline";
import type { LlmClient } from "../src/types";

const DEFAULT_MAX_SESSIONS = 200;
const MAX_BODY_BYTES = 1_000_000;
const DEFAULT_MAX_TOKENS = 700;
const DEFAULT_LAB_BASE_URL = "http://127.0.0.1:8000";

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export interface ChatServerOptions {
  /** Test seam: inject an LLM client instead of the env-configured one. */
  readonly llm?: LlmClient;
  /** Test seam: override parts of the env-loaded config (e.g. labBaseUrl). */
  readonly config?: Partial<BenchmarkLlmConfig>;
  /** Session cap before the oldest session is evicted (demo-grade bound). */
  readonly maxSessions?: number;
}

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function readCookie(req: IncomingMessage): string | undefined {
  const header = req.headers.cookie ?? "";
  const match = /form_sess=([^;]+)/.exec(header);
  return match?.[1];
}

function cookieHeader(id: string): string {
  return `form_sess=${id}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400`;
}

/** Display-friendly snapshot of non-empty fields. */
function stateSnapshot(state: FormState): Array<Record<string, unknown>> {
  const rows: Array<Record<string, unknown>> = [];
  for (const [fieldId, field] of Object.entries(state)) {
    if (field.status === "EMPTY") continue;
    const row: Record<string, unknown> = { fieldId, status: field.status };
    if (field.value !== undefined) row.value = field.value;
    if (field.proposal) {
      if (field.proposal.value !== undefined) row.pendingValue = field.proposal.value;
      if (field.proposal.rawValue !== undefined && field.proposal.rawValue !== field.proposal.value) {
        row.rawValue = field.proposal.rawValue;
      }
    }
    rows.push(row);
  }
  return rows;
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = "";
    let oversized = false;
    req.on("data", (chunk: Buffer) => {
      if (oversized) return;
      body += chunk.toString("utf-8");
      if (Buffer.byteLength(body, "utf-8") > MAX_BODY_BYTES) {
        oversized = true;
        body = "";
      }
    });
    req.on("end", () => {
      if (oversized) reject(new HttpError(413, "request body too large"));
      else resolve(body);
    });
    req.on("error", () => reject(new HttpError(400, "failed to read request body")));
  });
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const raw = await readBody(req);
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      throw new Error("not an object");
    }
    return parsed as Record<string, unknown>;
  } catch {
    throw new HttpError(400, "request body must be a JSON object");
  }
}

function send(
  res: ServerResponse,
  status: number,
  payload: unknown,
  cookie?: string,
): void {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (cookie) headers["Set-Cookie"] = cookie;
  res.writeHead(status, headers);
  res.end(JSON.stringify(payload));
}

export function createChatServer(options: ChatServerOptions = {}): Server {
  const config: BenchmarkLlmConfig = { ...loadLlmConfigFromEnv(), ...options.config };
  const llm: LlmClient = options.llm ?? createLlmClient(config);
  const maxSessions = options.maxSessions ?? DEFAULT_MAX_SESSIONS;
  // Per-browser sessions: each client (keyed by cookie) has its own form state,
  // so automated tests or other visitors never leak data into a user's form.
  const sessions = new Map<string, FormState>();
  let queue: Promise<void> = Promise.resolve();
  const html = readFileSync(fileURLToPath(new URL("./chat.html", import.meta.url)), "utf-8");

  function sessionFor(req: IncomingMessage): { id: string; state: FormState } {
    let id = readCookie(req);
    if (!id || !sessions.has(id)) {
      if (!id) id = randomUUID();
      // Demo-grade cap: evict the oldest session when full. An evicted browser
      // simply starts a fresh form on its next request.
      while (sessions.size >= maxSessions) {
        const oldest = sessions.keys().next().value;
        if (oldest === undefined) break;
        sessions.delete(oldest);
      }
      sessions.set(id, normalizeInitialState(CREDIT_FORM_V1, {}));
    }
    return { id, state: sessions.get(id) as FormState };
  }

  function currentState(id: string): FormState {
    // Re-read inside the turn queue: an earlier queued turn may have advanced
    // this session's state after the request handler captured its reference.
    return sessions.get(id) ?? normalizeInitialState(CREDIT_FORM_V1, {});
  }

  async function route(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);

    if (req.method === "GET" && url.pathname === "/") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(html);
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/state") {
      const session = sessionFor(req);
      send(
        res,
        200,
        { model: config.model, fields: stateSnapshot(session.state) },
        cookieHeader(session.id),
      );
      return;
    }
    if (req.method === "POST" && url.pathname === "/api/reset") {
      const session = sessionFor(req);
      sessions.set(session.id, normalizeInitialState(CREDIT_FORM_V1, {}));
      send(res, 200, { ok: true }, cookieHeader(session.id));
      return;
    }
    if (req.method === "POST" && url.pathname === "/api/turn") {
      const body = await readJsonBody(req);
      const utterance = String(body.utterance ?? "").trim();
      if (!utterance) {
        send(res, 400, { error: "empty utterance" });
        return;
      }
      const session = sessionFor(req);
      // Serialize turns; respond only after this turn completes.
      const turnPromise = queue.then(async () => {
        const result = await runUtterance(CREDIT_FORM_V1, currentState(session.id), utterance, llm, {
          rules: CREDIT_FORM_RULES,
        });
        if (!result.error && result.nextState) sessions.set(session.id, result.nextState);
        return result;
      });
      queue = turnPromise.then(() => undefined, () => undefined);
      const result = await turnPromise;
      send(
        res,
        200,
        {
          model: config.model,
          error: result.error,
          applied: result.decisions
            .filter((d) => d.type !== "REJECT" && d.type !== "NO_OP")
            .map((d) => d.fieldId),
          rejected: result.events
            .filter((e) => e.type === "ACTION_REJECTED")
            .map((e) => ({ fieldId: e.fieldId, reasonCode: e.reasonCode })),
          latencyMs: Math.round(result.latencyMs),
          fields: stateSnapshot(currentState(session.id)),
        },
        cookieHeader(session.id),
      );
      return;
    }
    if (req.method === "POST" && url.pathname === "/api/confirm") {
      const body = await readJsonBody(req);
      const session = sessionFor(req);
      const fieldId = String(body.fieldId ?? "");
      const field = session.state[fieldId];
      const proposal = field?.proposal;
      const value = proposal?.value ?? proposal?.rawValue;
      if (!fieldId || value === undefined) {
        send(res, 400, { error: `nothing to confirm for ${fieldId}` });
        return;
      }
      queue = queue.then(() => {
        let next = reduceTransition(currentState(session.id), {
          transitionId: `demo-confirm-${randomUUID()}`,
          origin: "DIRECT",
          type: "SET",
          fieldId,
          value,
          source: "USER",
        });
        next = reduceTransition(next, {
          transitionId: `demo-confirm-status-${randomUUID()}`,
          origin: "DIRECT",
          type: "STATUS_CHANGE",
          fieldId,
          status: "CONFIRMED",
        });
        sessions.set(session.id, next);
      });
      await queue;
      send(
        res,
        200,
        { ok: true, fields: stateSnapshot(currentState(session.id)) },
        cookieHeader(session.id),
      );
      return;
    }
    if (req.method === "POST" && url.pathname === "/api/reject") {
      const body = await readJsonBody(req);
      const session = sessionFor(req);
      const fieldId = String(body.fieldId ?? "");
      const field = session.state[fieldId];
      if (!fieldId || !field || field.status === "EMPTY") {
        send(res, 400, { error: `nothing to reject for ${fieldId}` });
        return;
      }
      queue = queue.then(() => {
        sessions.set(
          session.id,
          reduceTransition(currentState(session.id), {
            transitionId: `demo-reject-${randomUUID()}`,
            origin: "DIRECT",
            type: "CLEAR",
            fieldId,
          }),
        );
      });
      await queue;
      send(
        res,
        200,
        { ok: true, fields: stateSnapshot(currentState(session.id)) },
        cookieHeader(session.id),
      );
      return;
    }
    if (req.method === "POST" && url.pathname === "/api/turn-stream") {
      const body = await readJsonBody(req);
      const utterance = String(body.utterance ?? "").trim();
      if (!utterance) {
        send(res, 400, { error: "empty utterance" });
        return;
      }
      const session = sessionFor(req);
      res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
        "Set-Cookie": cookieHeader(session.id),
      });
      // Client disconnects abort the upstream generation instead of leaving
      // the single-model queue busy for the remaining tokens.
      const abort = new AbortController();
      res.on("close", () => abort.abort());
      const streamPromise = queue.then(async () => {
        const current = currentState(session.id);
        const normalized = normalizeInitialState(CREDIT_FORM_V1, current);
        const messages = buildCflMessages(utterance, todayIsoDate(), normalized);
        const sseRes = await fetch(
          `${config.labBaseUrl ?? DEFAULT_LAB_BASE_URL}/api/models/${config.model}/generate-stream`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              messages,
              max_tokens: config.maxTokens ?? DEFAULT_MAX_TOKENS,
              temperature: config.temperature ?? 0,
            }),
            signal: abort.signal,
          },
        );
        if (!sseRes.ok) throw new Error(`lab API responded ${sseRes.status}`);
        if (!sseRes.body) throw new Error("no stream body");
        const reader = sseRes.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let cflText = "";
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const events = buffer.split("\n\n");
          buffer = events.pop() ?? "";
          for (const event of events) {
            const line = event.trim();
            if (!line.startsWith("data:")) continue;
            const payload = line.slice(5).trim();
            if (payload === "[DONE]") continue;
            const data = JSON.parse(payload) as { text?: string; error?: string };
            if (data.error) throw new Error(data.error);
            if (data.text !== undefined) {
              cflText += data.text;
              res.write(
                `data: ${JSON.stringify({ type: "text", text: data.text, streamed: true })}\n\n`,
              );
            }
          }
        }
        // compile + runtime on the collected CFL
        const cfl = parseCfl(cflText);
        if (!cfl) {
          res.write(`data: ${JSON.stringify({ type: "result", error: "CFL 解析失败" })}\n\n`);
          return;
        }
        const compiled = compileCflToIr(cfl, CREDIT_FORM_V1, normalized);
        const run = executeFormIR(
          CREDIT_FORM_V1,
          current,
          { actions: compiled.actions },
          { actor: "demo", correlationId: "demo-stream" },
          { rules: CREDIT_FORM_RULES },
        );
        sessions.set(session.id, run.nextState);
        res.write(
          `data: ${JSON.stringify({
            type: "result",
            applied: run.decisions
              .filter((d) => d.type !== "REJECT" && d.type !== "NO_OP")
              .map((d) => d.fieldId),
            rejected: run.events
              .filter((e) => e.type === "ACTION_REJECTED")
              .map((e) => ({ fieldId: e.fieldId, reasonCode: e.reasonCode })),
            decisions: run.decisions.map((d) => ({ type: d.type, fieldId: d.fieldId, reasonCode: d.reasonCode })),
            events: run.events.map((e) => ({ type: e.type, fieldId: e.fieldId, reasonCode: e.reasonCode })),
            cfl: cfl.commands,
            fields: stateSnapshot(currentState(session.id)),
          })}\n\n`,
        );
      });
      queue = streamPromise.then(() => undefined, () => undefined);
      await streamPromise.catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        res.write(`data: ${JSON.stringify({ type: "result", error: message })}\n\n`);
      });
      res.end();
      return;
    }
    send(res, 404, { error: "not found" });
  }

  const server = createServer((req, res) => {
    void route(req, res).catch((error) => {
      if (error instanceof HttpError) {
        if (!res.headersSent) send(res, error.status, { error: error.message });
        else res.end();
        return;
      }
      console.error("form-chat demo: unhandled error:", error);
      if (!res.headersSent) send(res, 500, { error: "internal error" });
      else res.end();
    });
  });
  return server;
}

const scriptPath = process.argv[1];
const isMain = scriptPath !== undefined && import.meta.url === pathToFileURL(scriptPath).href;
if (isMain) {
  const port = Number(process.env.FORM_CHAT_PORT ?? 8788);
  createChatServer().listen(port, () => {
    console.log(`Form chat demo: http://127.0.0.1:${port}  (model: ${loadLlmConfigFromEnv().model})`);
  });
}
