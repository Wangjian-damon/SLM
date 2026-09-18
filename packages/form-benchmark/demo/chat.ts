/**
 * Interactive form-chat demo: type natural language, watch the credit form
 * state update through the real pipeline (SLM -> CFL -> deterministic
 * compiler -> reference runtime). State persists across turns.
 *
 * Usage: FORM_BENCH_MODEL=qwen3-4b-4bit npx tsx demo/chat.ts
 * Commands: /state /reset /model <id> /exit /help
 */
import { createInterface } from "node:readline";
import { CREDIT_FORM_V1 } from "../../form-runtime/schemas/credit-form-v1.ts";
import { CREDIT_FORM_RULES } from "../../form-runtime/src/rules/credit-form-v1.rules.ts";
import { createLlmClient, loadLlmConfigFromEnv } from "../src/llm.ts";
import { runUtterance } from "../src/pipeline.ts";
import { normalizeInitialState } from "../../form-runtime/src/state/reducer.ts";
import type { FieldState, FormState } from "../../form-runtime/src/state/types.ts";

function fieldLabel(field: FieldState): string {
  const parts: string[] = [];
  if (field.value !== undefined) parts.push(`value=${JSON.stringify(field.value)}`);
  if (field.proposal) {
    const proposalParts: string[] = [];
    if (field.proposal.value !== undefined) proposalParts.push(`待确认=${JSON.stringify(field.proposal.value)}`);
    if (field.proposal.rawValue !== undefined && field.proposal.value !== field.proposal.rawValue) {
      proposalParts.push(`原文=${JSON.stringify(field.proposal.rawValue)}`);
    }
    if (field.proposal.resolver) proposalParts.push(`解析:${field.proposal.resolver}`);
    if (proposalParts.length) parts.push(proposalParts.join(" "));
  }
  return parts.length ? parts.join(" | ") : "(empty)";
}

function renderState(state: FormState): string {
  const filled: string[] = [];
  const pendingFields: string[] = [];
  for (const [fieldId, field] of Object.entries(state)) {
    if (field.status === "EMPTY") continue;
    const label = fieldLabel(field);
    if (field.status === "FILLED" || field.status === "CONFIRMED") {
      filled.push(`${fieldId}: ${label}`);
    } else {
      pendingFields.push(`${fieldId} [${field.status}]: ${label}`);
    }
  }
  const lines: string[] = [];
  if (filled.length) lines.push("  已提交: " + filled.join("; "));
  if (pendingFields.length) lines.push("  待处理: " + pendingFields.join("; "));
  if (!lines.length) lines.push("  (表单为空)");
  return lines.join("\n");
}

const isTty = Boolean(process.stdin.isTTY);

async function main(): Promise<void> {
  const config = loadLlmConfigFromEnv();
  const llm = createLlmClient(config);
  let state: FormState = normalizeInitialState(CREDIT_FORM_V1, {});

  if (isTty) {
    console.log(
      [
        "SLM Lab — 信贷表单对话 Demo (Qwen3 via MLX)",
        `模型: ${config.model} | 输入自然语言更新表单，/help 查看命令`,
        "示例: 我叫王强 / 我月薪两万五 / 我失业了",
        "",
      ].join("\n"),
    );
  }

  const rl = createInterface({ input: process.stdin, output: process.stdout });
  let pending = 0;
  let closing = false;
  const maybeExit = () => {
    if (closing && pending === 0) process.exit(0);
  };

  const processLine = async (line: string): Promise<void> => {
    if (line.startsWith("/")) {
      const [command] = line.split(/\s+/);
      switch (command) {
        case "/state":
          console.log(renderState(state));
          break;
        case "/reset":
          state = normalizeInitialState(CREDIT_FORM_V1, {});
          console.log("表单已重置");
          break;
        case "/help":
          console.log("/state 查看表单  /reset 重置  /exit 退出");
          break;
        case "/exit":
        case "/quit":
          rl.close();
          return;
        default:
          console.log(`未知命令: ${command}（/help）`);
      }
      return;
    }

    try {
      const result = await runUtterance(CREDIT_FORM_V1, state, line, llm, {
        rules: CREDIT_FORM_RULES,
      });
      if (result.error) {
        console.log(`✗ ${result.error}`);
        return;
      }
      if (!result.nextState) return;
      state = result.nextState;
      const rejected = result.events.filter((e) => e.type === "ACTION_REJECTED");
      const applied = result.decisions.filter(
        (d) => d.type !== "REJECT" && d.type !== "NO_OP",
      );
      const summary = applied.map((d) => d.fieldId).join(", ") || "（无动作）";
      console.log(`→ ${summary}  [${(result.latencyMs / 1000).toFixed(1)}s]`);
      for (const event of rejected) {
        console.log(`  ✗ 已拒绝 ${event.fieldId ?? ""}: ${event.reasonCode ?? ""}`);
      }
      console.log(renderState(state));
    } catch (error) {
      console.log(`✗ ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  let queue: Promise<void> = Promise.resolve();
  rl.on("line", (raw) => {
    const line = raw.trim();
    if (!line) {
      if (isTty) rl.prompt();
      return;
    }
    pending += 1;
    // Serialize: a chat is turn-based; concurrent LLM calls also contend on
    // the single-resident model and produce out-of-order state updates.
    queue = queue
      .then(() => processLine(line))
      .finally(() => {
        pending -= 1;
        if (isTty) rl.prompt();
        maybeExit();
      });
  });

  rl.on("close", () => {
    closing = true;
    maybeExit();
  });

  if (isTty) rl.prompt();
}

void main();
