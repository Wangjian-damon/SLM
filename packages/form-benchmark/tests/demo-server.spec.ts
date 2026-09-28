import { createServer as createHttpServer, type Server as HttpServer } from "node:http";
import { describe, expect, it } from "vitest";
import { createChatServer, type ChatServerOptions } from "../demo/server";
import type { LlmClient } from "../src/types";

const SET_NAME_CFL = JSON.stringify({
  commands: [{ cmd: "SET", field: "name", value: "王强", exact: true }],
});
const SET_PHONE_CFL = JSON.stringify({
  commands: [{ cmd: "SET", field: "phone", value: "13800138000", exact: true }],
});
const CLARIFY_PHONE_CFL = JSON.stringify({
  commands: [{ cmd: "CLARIFY", field: "phone", raw_value: "13800138000" }],
});

function scriptedLlm(replies: readonly string[], delayMs = 20): LlmClient {
  let index = 0;
  return {
    async chat() {
      const text = replies[index] ?? replies[replies.length - 1] ?? "";
      index += 1;
      if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
      return { text, latencyMs: 1, parseOk: true };
    },
  };
}

function listen(server: HttpServer): Promise<string> {
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (typeof address !== "object" || address === null) throw new Error("no listen address");
      resolve(`http://127.0.0.1:${address.port}`);
    });
  });
}

function close(server: HttpServer): Promise<void> {
  return new Promise((resolve) => {
    // Kill keep-alive sockets first so close() does not wait for idle pools.
    server.closeAllConnections();
    server.close(() => resolve());
  });
}

async function withServer(
  options: ChatServerOptions,
  run: (base: string) => Promise<void>,
): Promise<void> {
  const server = createChatServer(options);
  const base = await listen(server);
  try {
    await run(base);
  } finally {
    await close(server);
  }
}

function cookieOf(response: Response): string {
  return response.headers.get("set-cookie")?.split(";")[0] ?? "";
}

function postJson(
  base: string,
  path: string,
  body: unknown,
  cookie?: string,
): Promise<Response> {
  return fetch(`${base}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

interface StateField {
  readonly fieldId: string;
  readonly status: string;
  readonly value?: unknown;
  readonly rawValue?: unknown;
}

async function stateFields(base: string, cookie: string): Promise<StateField[]> {
  const res = await fetch(`${base}/api/state`, { headers: { Cookie: cookie } });
  const body = (await res.json()) as { fields: StateField[] };
  return body.fields;
}

describe("demo chat server", () => {
  it("serves the chat page", async () => {
    await withServer({ llm: scriptedLlm([]) }, async (base) => {
      const res = await fetch(`${base}/`);
      expect(res.status).toBe(200);
      expect(await res.text()).toContain("信贷表单");
    });
  });

  it("rejects malformed JSON bodies with 400 instead of crashing", async () => {
    await withServer({ llm: scriptedLlm([SET_NAME_CFL]) }, async (base) => {
      const bad = await postJson(base, "/api/turn", "this is not json");
      expect(bad.status).toBe(400);
      // The server must still serve subsequent requests.
      const ok = await postJson(base, "/api/turn", { utterance: "我叫王强" });
      expect(ok.status).toBe(200);
      expect(cookieOf(ok)).toMatch(/^form_sess=/);
    });
  });

  it("rejects oversized bodies with 413", async () => {
    await withServer({ llm: scriptedLlm([]) }, async (base) => {
      const huge = "x".repeat(1_100_000);
      const res = await postJson(base, "/api/turn", { utterance: huge });
      expect(res.status).toBe(413);
    });
  });

  it("applies a turn to the cookie session and isolates sessions", async () => {
    await withServer({ llm: scriptedLlm([SET_NAME_CFL]) }, async (base) => {
      const turn = await postJson(base, "/api/turn", { utterance: "我叫王强" });
      expect(turn.status).toBe(200);
      const cookie = cookieOf(turn);
      const body = (await turn.json()) as { applied: string[] };
      expect(body.applied).toContain("name");
      expect(await stateFields(base, cookie)).toContainEqual(
        expect.objectContaining({ fieldId: "name", status: "FILLED" }),
      );

      // A different browser (no cookie) sees an empty form.
      const other = await fetch(`${base}/api/state`);
      const otherBody = (await other.json()) as { fields: StateField[] };
      expect(otherBody.fields).toEqual([]);
    });
  });

  it("queued turns from one session build on each other", async () => {
    // The LLM delay keeps turn 1 in flight while turn 2 is accepted, so turn
    // 2 must re-read the session state inside the queue (not the snapshot it
    // captured at request time) or turn 1's effect is lost.
    await withServer({ llm: scriptedLlm([SET_NAME_CFL, SET_PHONE_CFL], 75) }, async (base) => {
      const cookie = "form_sess=race-test-session";
      await fetch(`${base}/api/state`, { headers: { Cookie: cookie } });
      const firstPromise = postJson(base, "/api/turn", { utterance: "我叫王强" }, cookie);
      await new Promise((resolve) => setTimeout(resolve, 10));
      const secondPromise = postJson(base, "/api/turn", { utterance: "手机号 13800138000" }, cookie);
      const [first, second] = await Promise.all([firstPromise, secondPromise]);
      expect(first.status).toBe(200);
      expect(second.status).toBe(200);

      const fields = await stateFields(base, cookie);
      const fieldIds = fields.map((f) => f.fieldId);
      expect(fieldIds).toContain("name");
      expect(fieldIds).toContain("phone");
    });
  });

  it("confirm settles a clarify proposal", async () => {
    await withServer({ llm: scriptedLlm([CLARIFY_PHONE_CFL]) }, async (base) => {
      const turn = await postJson(base, "/api/turn", { utterance: "手机号好像是 13800138000" });
      expect(turn.status).toBe(200);
      const cookie = cookieOf(turn);
      const pending = await stateFields(base, cookie);
      expect(pending).toContainEqual(
        expect.objectContaining({ fieldId: "phone", status: "CLARIFY_REQUIRED" }),
      );

      const confirm = await postJson(base, "/api/confirm", { fieldId: "phone" }, cookie);
      expect(confirm.status).toBe(200);
      expect(await stateFields(base, cookie)).toContainEqual(
        expect.objectContaining({
          fieldId: "phone",
          status: "CONFIRMED",
          value: "13800138000",
        }),
      );
    });
  });

  it("reject clears a filled field", async () => {
    await withServer({ llm: scriptedLlm([SET_NAME_CFL]) }, async (base) => {
      const turn = await postJson(base, "/api/turn", { utterance: "我叫王强" });
      const cookie = cookieOf(turn);
      const reject = await postJson(base, "/api/reject", { fieldId: "name" }, cookie);
      expect(reject.status).toBe(200);
      const fields = await stateFields(base, cookie);
      expect(fields.map((f) => f.fieldId)).not.toContain("name");
    });
  });

  it("turn-stream compiles a streamed CFL into state", async () => {
    // Stub the lab API's SSE endpoint; the demo must parse the stream, compile
    // the CFL and commit the resulting state to the session.
    const lab = createHttpServer((_req, res) => {
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      res.write(`data: ${JSON.stringify({ text: SET_NAME_CFL, ttft_ms: 1 })}\n\n`);
      res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
      res.write("data: [DONE]\n\n");
      res.end();
    });
    const labBase = await listen(lab);
    try {
      await withServer(
        { config: { provider: "lab", model: "stub-model", labBaseUrl: labBase } },
        async (base) => {
          const res = await postJson(base, "/api/turn-stream", { utterance: "我叫王强" });
          expect(res.status).toBe(200);
          const result = await readSseResult(res);
          expect(result.error).toBeUndefined();
          expect(result.applied).toContain("name");
          const cookie = cookieOf(res);
          expect(await stateFields(base, cookie)).toContainEqual(
            expect.objectContaining({ fieldId: "name", status: "FILLED" }),
          );
        },
      );
    } finally {
      await close(lab);
    }
  });
});

async function readSseResult(res: Response): Promise<{ error?: string; applied?: string[] }> {
  if (!res.body) throw new Error("no stream body");
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const events = buffer.split("\n\n");
    buffer = events.pop() ?? "";
    for (const event of events) {
      const line = event.trim();
      if (!line.startsWith("data:")) continue;
      const data = JSON.parse(line.slice(5).trim()) as {
        type?: string;
        error?: string;
        applied?: string[];
      };
      if (data.type === "result") return data;
    }
  }
  throw new Error("stream ended without a result event");
}
