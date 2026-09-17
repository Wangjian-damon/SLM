import { describe, expect, it } from "vitest";
import { CANONICAL_CASES } from "../../form-runtime/cases";
import { UTTERANCES } from "../src/corpus";
import type { FormAction } from "../../form-runtime/src/ir/types";
import { actionPrf, actionSignature, fieldGrounding } from "../src/metrics";
import { runSemanticCase } from "../src/pipeline";
import type { LlmClient } from "../src/types";

describe("corpus completeness", () => {
  it("every canonical case has exactly one utterance", () => {
    expect(CANONICAL_CASES).toHaveLength(30);
    for (const c of CANONICAL_CASES) {
      expect(typeof UTTERANCES[c.id], `${c.id} missing utterance`).toBe("string");
      expect(UTTERANCES[c.id]?.length ?? 0).toBeGreaterThan(3);
    }
    expect(Object.keys(UTTERANCES)).toHaveLength(30);
  });
});

describe("action metrics", () => {
  it("signature excludes provenance (source, rawValue)", () => {
    expect(
      actionSignature({ type: "SET_FIELD", fieldId: "name", value: "张三", source: "USER" }),
    ).toBe(actionSignature({ type: "SET_FIELD", fieldId: "name", value: "张三", source: "RESOLVER" }));
    expect(
      actionSignature({ type: "SET_FIELD", fieldId: "name", value: "张三", source: "USER" }),
    ).not.toBe(actionSignature({ type: "SET_FIELD", fieldId: "name", value: "张山", source: "USER" }));
  });

  it("perfect match -> f1 1; empty predicted -> recall 0", () => {
    const golden = [
      { type: "SET_FIELD", fieldId: "name", value: "张三", source: "USER" },
      { type: "CLEAR_FIELD", fieldId: "phone", source: "USER" },
    ] as const;
    const perfect = actionPrf([...golden], [...golden]);
    expect(perfect).toEqual({ precision: 1, recall: 1, f1: 1 });
    const none = actionPrf([], [...golden]);
    expect(none.precision).toBeNull();
    expect(none.recall).toBe(0);
    expect(none.f1).toBe(0);
  });

  it("extra and missing actions lower precision / recall respectively", () => {
    const golden: FormAction[] = [{ type: "SET_FIELD", fieldId: "name", value: "张三", source: "USER" }];
    const predicted: FormAction[] = [
      { type: "SET_FIELD", fieldId: "name", value: "张三", source: "USER" },
      { type: "SET_FIELD", fieldId: "phone", value: "123", source: "USER" },
    ];
    const prf = actionPrf(predicted, [...golden]);
    expect(prf.precision).toBeCloseTo(0.5);
    expect(prf.recall).toBe(1);
    expect(prf.f1).toBeCloseTo(2 / 3);
  });

  it("field grounding counts schema-grounded actions", () => {
    const grounding = fieldGrounding(
      [
        { type: "SET_FIELD", fieldId: "name", value: "x", source: "USER" },
        { type: "SET_FIELD", fieldId: "nope", value: "y", source: "USER" },
      ] as never,
      CREDIT_FORM_V1_STUB,
    );
    expect(grounding).toBe(0.5);
  });
});

import type { FormSchema } from "../../form-runtime/src/schema/types";

const CREDIT_FORM_V1_STUB: FormSchema = {
  formId: "stub",
  fields: {
    name: {
      fieldId: "name",
      type: "string",
      description: "",
      required: true,
      risk: "LOW",
      confirmationPolicy: "NONE",
      writableSources: ["USER"],
      derivable: true,
    },
  },
};

describe("pipeline with scripted LLM", () => {
  function scriptedLlm(responses: string[]): LlmClient {
    const queue = [...responses];
    return {
      async chat() {
        const text = queue.shift();
        if (text === undefined) throw new Error("no scripted response left");
        return { text, latencyMs: 12, parseOk: true };
      },
    };
  }

  it("golden CFL + golden IR reproduces the golden final state (C024)", async () => {
    const c024 = CANONICAL_CASES.find((c) => c.id === "C024");
    expect(c024).toBeDefined();
    const llm = scriptedLlm([
      '{"commands": [{"cmd": "SET", "field": "employmentStatus", "value": "unemployed", "raw_value": "失业", "exact": true}]}',
      '{"actions": [{"type": "SET_FIELD", "fieldId": "employmentStatus", "value": "unemployed", "source": "USER"}]}',
    ]);
    const run = await runSemanticCase(c024!, UTTERANCES.C024!, llm);
    expect(run.error).toBeNull();
    expect(run.parseOkCfl).toBe(true);
    expect(run.parseOkIr).toBe(true);
    expect(run.metrics.finalStateExactMatch).toBe(true);
    expect(run.metrics.actionF1).toBe(1);
    expect(run.metrics.fieldGrounding).toBe(1);
  });

  it("runtime rejection parity: predicted rejected action still matches golden state (C022)", async () => {
    const c022 = CANONICAL_CASES.find((c) => c.id === "C022");
    expect(c022).toBeDefined();
    const llm = scriptedLlm([
      '{"commands": [{"cmd": "COPY", "field": "idCardAddress", "from_field": "residentialAddress"}]}',
      '{"actions": [{"type": "SET_FIELD", "fieldId": "idCardAddress", "valueFrom": "residentialAddress", "source": "USER"}]}',
    ]);
    const run = await runSemanticCase(c022!, UTTERANCES.C022!, llm);
    expect(run.metrics.finalStateExactMatch).toBe(true);
    expect(run.metrics.actionF1).toBe(1);
  });

  it("unparseable CFL output is recorded as a failure, not an exception", async () => {
    const c001 = CANONICAL_CASES.find((c) => c.id === "C001");
    const llm = scriptedLlm(["我很抱歉，我无法输出 JSON。"]);
    const run = await runSemanticCase(c001!, UTTERANCES.C001!, llm);
    expect(run.parseOkCfl).toBe(false);
    expect(run.error).toContain("CFL");
    expect(run.metrics.finalStateExactMatch).toBe(false);
  });
});
