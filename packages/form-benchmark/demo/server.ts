/**
 * Simple chat-page server for the form-intelligence pipeline.
 * Single in-memory session; turns are serialized so state stays consistent.
 *
 * Usage: FORM_BENCH_MODEL=qwen3-4b-4bit npx tsx demo/server.ts  (default port 8788)
 * Open http://127.0.0.1:8788
 */
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { CREDIT_FORM_V1 } from "../../form-runtime/schemas/credit-form-v1.ts";
import { CREDIT_FORM_RULES } from "../../form-runtime/src/rules/credit-form-v1.rules.ts";
import { createLlmClient, loadLlmConfigFromEnv } from "../src/llm.ts";
import { runUtterance, parseCfl } from "../src/pipeline.ts";
import { executeFormIR } from "../../form-runtime/src/runtime/execute-form-ir.ts";
import {
  normalizeInitialState,
  reduceTransition,
} from "../../form-runtime/src/state/reducer.ts";
import type { FormState } from "../../form-runtime/src/state/types.ts";
import { buildCflMessages } from "../src/prompts.ts";
import { compileCflToIr } from "../src/compiler.ts";

const PORT = Number(process.env.FORM_CHAT_PORT ?? 8788);
const config = loadLlmConfigFromEnv();
const llm = createLlmClient(config);
// Per-browser sessions: each client (keyed by cookie) has its own form state,
// so automated tests or other visitors never leak data into a user's form.
const sessions = new Map<string, FormState>();
let queue: Promise<void> = Promise.resolve();

function readCookie(req: import("node:http").IncomingMessage): string | undefined {
  const header = req.headers.cookie ?? "";
  const match = /form_sess=([^;]+)/.exec(header);
  return match?.[1];
}

function sessionFor(req: import("node:http").IncomingMessage): { id: string; state: FormState } {
  let id = readCookie(req);
  if (!id) {
    id = randomUUID();
    sessions.set(id, normalizeInitialState(CREDIT_FORM_V1, {}));
  } else if (!sessions.has(id)) {
    // Accept a client-provided id (browser cookie or test harness) and
    // initialize its session lazily.
    sessions.set(id, normalizeInitialState(CREDIT_FORM_V1, {}));
  }
  return { id, state: sessions.get(id) as FormState };
}

function cookieHeader(id: string): string {
  return `form_sess=${id}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400`;
}

const html = readFileSync(fileURLToPath(new URL("./chat.html", import.meta.url)), "utf-8");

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

function readBody(req: import("node:http").IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    let body = "";
    req.on("data", (chunk: Buffer) => {
      body += chunk.toString("utf-8");
    });
    req.on("end", () => resolve(body));
  });
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);

  if (req.method === "GET" && url.pathname === "/") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(html);
    return;
  }
  if (req.method === "GET" && url.pathname === "/api/state") {
    const session = sessionFor(req);
    res.writeHead(200, {
      "Content-Type": "application/json",
      "Set-Cookie": cookieHeader(session.id),
    });
    res.end(JSON.stringify({ model: config.model, fields: stateSnapshot(session.state) }));
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/reset") {
    const session = sessionFor(req);
    sessions.set(session.id, normalizeInitialState(CREDIT_FORM_V1, {}));
    res.writeHead(200, {
      "Content-Type": "application/json",
      "Set-Cookie": cookieHeader(session.id),
    });
    res.end(JSON.stringify({ ok: true }));
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/turn") {
    const body = JSON.parse((await readBody(req)) || "{}") as { utterance?: string };
    const utterance = (body.utterance ?? "").trim();
    if (!utterance) {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "empty utterance" }));
      return;
    }
    const session = sessionFor(req);
    // Serialize turns; respond only after this turn completes.
    const turnPromise = queue.then(async () => {
      const result = await runUtterance(CREDIT_FORM_V1, session.state, utterance, llm, {
        rules: CREDIT_FORM_RULES,
      });
      if (!result.error && result.nextState) sessions.set(session.id, result.nextState);
      return result;
    });
    queue = turnPromise.then(() => undefined, () => undefined);
    const result = await turnPromise;
    const current = sessions.get(session.id) as FormState;
    res.writeHead(200, {
      "Content-Type": "application/json",
      "Set-Cookie": cookieHeader(session.id),
    });
    res.end(
      JSON.stringify({
        model: config.model,
        error: result.error,
        applied: result.decisions
          .filter((d) => d.type !== "REJECT" && d.type !== "NO_OP")
          .map((d) => d.fieldId),
        rejected: result.events
          .filter((e) => e.type === "ACTION_REJECTED")
          .map((e) => ({ fieldId: e.fieldId, reasonCode: e.reasonCode })),
        latencyMs: Math.round(result.latencyMs),
        fields: stateSnapshot(current),
      }),
    );
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/confirm") {
    const body = JSON.parse((await readBody(req)) || "{}") as { fieldId?: string };
    const session = sessionFor(req);
    const fieldId = body.fieldId ?? "";
    const field = session.state[fieldId];
    const proposal = field?.proposal;
    const value = proposal?.value ?? proposal?.rawValue;
    if (!fieldId || value === undefined) {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "nothing to confirm for " + fieldId }));
      return;
    }
    queue = queue.then(() => {
      let next = reduceTransition(session.state, { type: "SET", fieldId, value, source: "USER" });
      next = reduceTransition(next, { type: "STATUS_CHANGE", fieldId, status: "CONFIRMED" });
      sessions.set(session.id, next);
    });
    await queue;
    res.writeHead(200, {
      "Content-Type": "application/json",
      "Set-Cookie": cookieHeader(session.id),
    });
    res.end(JSON.stringify({ ok: true, fields: stateSnapshot(sessions.get(session.id) as FormState) }));
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/reject") {
    const body = JSON.parse((await readBody(req)) || "{}") as { fieldId?: string };
    const session = sessionFor(req);
    const fieldId = body.fieldId ?? "";
    if (!fieldId || !session.state[fieldId] || session.state[fieldId]?.status === "EMPTY") {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "nothing to reject for " + fieldId }));
      return;
    }
    queue = queue.then(() => {
      sessions.set(session.id, reduceTransition(session.state, { type: "CLEAR", fieldId }));
    });
    await queue;
    res.writeHead(200, {
      "Content-Type": "application/json",
      "Set-Cookie": cookieHeader(session.id),
    });
    res.end(JSON.stringify({ ok: true, fields: stateSnapshot(sessions.get(session.id) as FormState) }));
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/turn-stream") {
    const body = JSON.parse((await readBody(req)) || "{}") as { utterance?: string };
    const utterance = (body.utterance ?? "").trim();
    if (!utterance) {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "empty utterance" }));
      return;
    }
    const session = sessionFor(req);
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
      "Set-Cookie": cookieHeader(session.id),
    });
    const streamPromise = queue.then(async () => {
      const normalized = normalizeInitialState(CREDIT_FORM_V1, session.state);
      const messages = buildCflMessages(utterance, "2026-09-18", normalized);
      const sseRes = await fetch(
        `${config.labBaseUrl}/api/models/${config.model}/generate-stream`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ messages, max_tokens: 700, temperature: 0 }),
        },
      );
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
          const data = JSON.parse(payload) as { text?: string; done?: boolean; error?: string };
          if (data.error) throw new Error(data.error);
          if (data.text !== undefined) {
            cflText += data.text;
            res.write(`data: ${JSON.stringify({ type: "text", text: data.text, streamed: true })}\n\n`);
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
      const run = executeFormIR(CREDIT_FORM_V1, session.state, { actions: compiled.actions }, {
        actor: "demo",
        correlationId: "demo-stream",
      }, { rules: CREDIT_FORM_RULES });
      sessions.set(session.id, run.nextState);
      res.write(
        `data: ${JSON.stringify({
          type: "result",
          applied: run.decisions.filter((d) => d.type !== "REJECT" && d.type !== "NO_OP").map((d) => d.fieldId),
          rejected: run.events
            .filter((e) => e.type === "ACTION_REJECTED")
            .map((e) => ({ fieldId: e.fieldId, reasonCode: e.reasonCode })),
          decisions: run.decisions.map((d) => ({ type: d.type, fieldId: d.fieldId, reasonCode: d.reasonCode })),
          events: run.events.map((e) => ({ type: e.type, fieldId: e.fieldId, reasonCode: e.reasonCode })),
          cfl: cfl.commands,
          fields: stateSnapshot(sessions.get(session.id) as FormState),
        })}\n\n`,
      );
    });
    queue = streamPromise.then(() => undefined, () => undefined);
    await streamPromise.catch((error) => {
      res.write(`data: ${JSON.stringify({ type: "result", error: String(error?.message ?? error) })}\n\n`);
    });
    res.end();
    return;
  }
  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: "not found" }));
});

server.listen(PORT, () => {
  console.log(`Form chat demo: http://127.0.0.1:${PORT}  (model: ${config.model})`);
});
