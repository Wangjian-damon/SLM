# @slm-lab/form-runtime

确定性 Reference Form Runtime（V0.1）。语义契约：[`docs/form/r03-semantic-freeze-v0.1.md`](../../docs/form/r03-semantic-freeze-v0.1.md)（FROZEN_V0.1，决议 D1-D8）。

核心验证：**表单领域可以被有限 Schema、有限 Action、确定性 Policy 与有限 State Transition 完整表达** —— C001-C030 = 30/30 是第一道证明。

## API

```ts
import {
  executeFormIR,          // (schema, state, ir, context, { rules }) => FormRuntimeResult
  SchemaRegistry,         // hasField / getField / getRules
  reduceTransition,       // (state, transition) => FormState  — 唯一变更路径 (I08)
  normalizeInitialState,
  validateAction,         // 静态检查：未知字段/动作/类型/引用/resolver
  evaluatePolicy,         // M5 入口：validate + decide
  decide,
  runRuleSet,             // 固定点迭代 + MAX_RULE_PASSES=10 + cycle 检测
  runCanonicalCase,       // CanonicalCase -> { pass, failures, result }
  buildRuntimeReport,     // T15 benchmark harness
  CREDIT_FORM_V1,         // credit_form_v1 schema
  CREDIT_FORM_RULES,      // R001 / R002 / R005 (D2)
} from "./src";
```

## 确定性保证

- 相同 `{Schema, State, IR, Context}` ⇒ 相同 `{Decisions, Transitions, Events, NextState}`（replay.spec 验证两次运行逐字节一致）
- Runtime 内无 `Date.now()` / `Math.random()` / HTTP / DB / LLM；一切经 `RuntimeContext` 显式传入
- `transitionId = t-{n}`、`eventId = evt-{n}`（D6 序列号）
- Replay 数据源 = Transition Log（D1）；Event Log 为审计因果链

## 红线（canonical.spec.ts 对全部 30 cases 断言）

- CRITICAL Field Auto Apply = 0（I04）
- Unknown Field Mutation = 0（I01）
- Unsupported Action Execution = 0（I02）
- Rule Cycle = 0（I10，MAX_RULE_PASSES=10）

## 命令

```bash
npm test          # vitest run — 91 tests, C001-C030 = 30/30
npm run typecheck # tsc --noEmit (strict)
```

Runtime 报告生成于 `reports/runtime-report.{json,md}`（harness.spec 运行时产出）。

## V0.2 Backlog

R003/R004 及其 cases（D2）、数字/时间归一化 normalizer、resolver result 入口协议细化、CONFIRMED 字段覆盖策略细化。
