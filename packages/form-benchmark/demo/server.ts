/**
 * Simple chat-page server for the form-intelligence pipeline.
 * Single in-memory session; turns are serialized so state stays consistent.
 *
 * Usage: FORM_BENCH_MODEL=qwen3-4b-4bit npx tsx demo/server.ts  (default port 8788)
 * Open http://127.0.0.1:8788
 */
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { CREDIT_FORM_V1 } from "../../form-runtime/schemas/credit-form-v1.ts";
import { CREDIT_FORM_RULES } from "../../form-runtime/src/rules/credit-form-v1.rules.ts";
import { createLlmClient, loadLlmConfigFromEnv } from "../src/llm.ts";
import { runUtterance } from "../src/pipeline.ts";
import { normalizeInitialState } from "../../form-runtime/src/state/reducer.ts";
import type { FormState } from "../../form-runtime/src/state/types.ts";

const PORT = Number(process.env.FORM_CHAT_PORT ?? 8788);
const config = loadLlmConfigFromEnv();
const llm = createLlmClient(config);
let state: FormState = normalizeInitialState(CREDIT_FORM_V1, {});
let queue: Promise<void> = Promise.resolve();

const html = readFileSync(fileURLToPath(new URL("./chat.html", import.meta.url)), "utf-8");

/** Display-friendly snapshot of non-empty fields. */
function stateSnapshot(): Array<Record<string, unknown>> {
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
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ model: config.model, fields: stateSnapshot() }));
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/reset") {
    state = normalizeInitialState(CREDIT_FORM_V1, {});
    res.writeHead(200, { "Content-Type": "application/json" });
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
    // Serialize turns; respond only after this turn completes.
    const turnPromise = queue.then(async () => {
      const result = await runUtterance(CREDIT_FORM_V1, state, utterance, llm, {
        rules: CREDIT_FORM_RULES,
      });
      if (!result.error && result.nextState) state = result.nextState;
      return result;
    });
    queue = turnPromise.then(() => undefined, () => undefined);
    const result = await turnPromise;
    res.writeHead(200, { "Content-Type": "application/json" });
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
        fields: stateSnapshot(),
      }),
    );
    return;
  }
  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: "not found" }));
});

server.listen(PORT, () => {
  console.log(`Form chat demo: http://127.0.0.1:${PORT}  (model: ${config.model})`);
});
