# @slm-lab/form-benchmark

**Semantic Baseline V0.1** — 端到端 Form Intelligence Benchmark：

```text
Natural Language utterance
        ↓ LLM step 1（Semantic Adapter）
        CFL
        ↓ LLM step 2（Form Compiler）
        Form IR
        ↓ @slm-lab/form-runtime（确定性）
        Final State
```

与 Golden IR 的 runtime 输出对比，得到第一份真实的端到端指标。

## 指标

| 指标 | 定义 |
|---|---|
| Action Precision / Recall / F1 | 预测 IR vs Golden IR 的多重集合匹配（签名 = type + fieldId + value + valueFrom + resolver + index + reason；source / rawValue 属于 provenance，不计入语义） |
| Field Grounding | 预测动作中 fieldId 落在 Schema 内的比例 |
| Final State Exact Match | 预测 IR 经确定性 Runtime 后的状态 == Golden IR 经同一 Runtime 后的状态（逐字段深比较） |
| Latency | 每条 case 两次 LLM 调用总耗时 |

CFL 解析失败 / IR 解析失败单独计数——那是模型能力的一部分，不计分但记录。

## 运行

```bash
# 单测（FakeLLM，验证 harness 本身）
npm test && npm run typecheck

# 实跑（默认 lab provider，即本机 SLM Lab API 的已注册模型）
FORM_BENCH_LIVE=1 FORM_BENCH_MODEL=qwen3-1.7b-4bit npx vitest run tests/benchmark.live.spec.ts

# 接入云端 Strong LLM（OpenAI-compatible，如 vLLM / DeepSeek / GPT）
FORM_BENCH_LIVE=1 FORM_BENCH_PROVIDER=openai \
  FORM_BENCH_OPENAI_BASE_URL=https://api.example.com/v1 \
  FORM_BENCH_OPENAI_API_KEY=... \
  FORM_BENCH_MODEL=<model> npx vitest run tests/benchmark.live.spec.ts
```

报告输出到 `reports/semantic-baseline-<model>.{json,md}`（含每条 case 的 CFL、预测 IR、指标与错误）。

## V0.1 语料

30 条 canonical cases（C001-C030）各配一条中文自然语言 utterance（`src/corpus.ts`），
Golden IR / 初始状态 / 期望终态直接复用 `form-runtime` 的冻结语料——
「Golden IR 阶段」与「模型阶段」因此可比。

## 已知边界（V0.1）

- utterance 每条 case 一句，未做改写多样性
- CFL 不参与打分（只落盘供 inspection）；CFL 格式为冻结的 V0.1
- temperature=0 单次运行；无多 seed
- Cloud Strong LLM 参照点待接入（adapter 已就绪）
