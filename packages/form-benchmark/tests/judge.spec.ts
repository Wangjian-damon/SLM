import { describe, expect, it } from "vitest";
import { judgeMessages, extractJudgeVerdict } from "../src/judge";

describe("judge prompt and verdict parsing", () => {
  it("builds system + user messages with payload", () => {
    const messages = judgeMessages(
      "我叫张三。",
      { name: { status: "EMPTY" } },
      { name: { value: "张三", status: "FILLED" } },
      { name: { value: "张三", status: "FILLED" } },
    );
    expect(messages.map((m) => m.role)).toEqual(["system", "user"]);
    expect(messages[1]?.content).toContain("我叫张三");
    expect(messages[1]?.content).toContain("predictedFinalState");
  });

  it("parses plain JSON verdicts", () => {
    expect(extractJudgeVerdict('{"correct": true, "reason": "语义一致"}')).toEqual({
      correct: true,
      reason: "语义一致",
    });
    expect(extractJudgeVerdict('{"correct": false, "reason": "漏了"}')).toEqual({
      correct: false,
      reason: "漏了",
    });
  });

  it("parses fenced JSON verdicts", () => {
    const verdict = extractJudgeVerdict('```json\n{"correct": true, "reason": "ok"}\n```');
    expect(verdict?.correct).toBe(true);
  });

  it("returns null for unparseable output", () => {
    expect(extractJudgeVerdict("我无法判断")).toBeNull();
    expect(extractJudgeVerdict('{"correct": "yes"}')).toBeNull();
  });
});
