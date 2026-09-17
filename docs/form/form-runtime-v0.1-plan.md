# AI-Native Form Runtime V0.1 — Implementation Plan（Frozen）

> 状态：FROZEN_V0.1（语义冻结见 [r03-semantic-freeze-v0.1.md](./r03-semantic-freeze-v0.1.md)，冻结决议 D1-D8 见其 §13）
> 本文件为原实施计划的冻结版：整合了 D1/D8 两处修正，执行序以 R03 §11 + T15 为准。

## 1. 本阶段目标

实现完全确定性的 Reference Form Runtime：

```text
Form Schema + Current Form State + Golden Form IR
        ↓ Reference Runtime
Runtime Decision → Direct Transition → Derived Transition
        → Final Form State → Domain Events
```

本阶段不接入 LLM / SLM。

完成标准：

```text
C001-C030 Runtime Tests = 30 / 30
Deterministic Replay = PASS
Unknown Field Mutation = 0
Unsupported Action Execution = 0
CRITICAL Field Auto Apply = 0
External Side Effect Inside Runtime = 0
Rule Cycle = 0
```

## 2. 工程原则

1. **Runtime 必须确定性**：相同 {Schema, State, IR, Context} ⇒ 相同 {Decision, Transitions, Events, NextState}。禁止 `Date.now()` / `Math.random()` / HTTP / DB / LLM / 隐式全局状态；运行信息经 `RuntimeContext` 显式传入。
2. **模型永远不能直接修改状态**：`Model → Form IR → Runtime → State`。
3. **Runtime 内部无副作用**：FETCH 只产生 `FIELD_RESOLUTION_REQUESTED`，外部 Effect Handler 负责真正调用 Resolver。
4. **所有状态变化必须经过 Reducer**：`nextState = reduceTransition(state, transition)`，纯函数。

## 3. 项目结构

> 注：当前 repo 不是 JS monorepo（apps/web 为独立 npm 项目），故
> `packages/form-runtime` 为自包含 package（自带 package.json + vitest），
> 不建 root workspaces，避免影响现有 web 构建。

```text
packages/form-runtime/
├── src/
│   ├── schema/      types.ts registry.ts
│   ├── ir/          types.ts
│   ├── action/      validator.ts
│   ├── policy/      types.ts engine.ts
│   ├── state/       types.ts reducer.ts selectors.ts
│   ├── rules/       types.ts engine.ts credit-form-v1.rules.ts
│   ├── events/      types.ts factory.ts
│   ├── runtime/     types.ts execute-form-ir.ts
│   └── harness/     report.ts
├── schemas/credit-form-v1.ts
├── cases/           canonical/{c001-c010,c011-c020,c021-c030}.ts index.ts
├── tests/           canonical.spec policy.spec rules.spec reducer.spec validator.spec registry.spec replay.spec harness.spec
└── README.md
```

## 4. 执行序（T00-T15，每步 implement → unit test → type check → regression → commit）

```text
T00  Package scaffold + vitest + 文档冻结      （本文 + R03 FROZEN）
T01  Domain Types（枚举收口，无 any）
T02  credit-form-v1 Schema
T03  Schema Registry（含 array/nested path 解析）
T04  State Reducer（SET/CLEAR/APPEND/REMOVE/STATUS_CHANGE，纯函数）
T05  Action Validator（错误码 + 恶意输入全拒）
T06  Policy Engine（risk/source/overwrite/confirmation）
T07  Direct Transition Builder
T08  Rule Engine（声明序 + 签名去重 + MAX_RULE_PASSES=10 + cycle）
T09  Credit Domain Rules V0.1 = R001/R002/R005（D2）
T10  Domain Events（确定性 ID，D6）
T11  executeFormIR()
T12  Canonical Case Runner
T13  C001-C030 编码 + 30/30
T14  Replay Test（Initial State + Transition Log = Final State，D1）
T15  Runtime Benchmark Harness（D8）
```

## 5. V0.1 Definition of Done

```text
[ ] Core Domain Types 完成            [ ] Credit Form V1 Schema 完成
[ ] Schema Registry 完成              [ ] State Reducer 完成
[ ] Action Validator 完成             [ ] Risk/Source/Overwrite/Confirmation Policy 完成
[ ] Rule Engine 完成                  [ ] Credit Domain Rules（R001/R002/R005）完成
[ ] Event Log 完成                    [ ] Resolver Contract 完成（协议 + FakeCompanyResolver）
[ ] executeFormIR() 完成              [ ] Canonical Case Runner 完成
[ ] C001-C030 全部实现                [ ] 30 / 30 Tests Pass
[ ] Replay Tests Pass                 [ ] CRITICAL Auto Apply = 0
[ ] Unknown Field Mutation = 0        [ ] Rule Cycle = 0
[ ] Runtime Report 生成
```

## 6. 本阶段刻意不做（Backlog）

Raw NL→CFL、LLM/SLM、LoRA、Prompt、Company/Address Search MCP、Voice、UI Renderer、Journey Runtime、Agent、真实信贷后端、R003/R004 及其 cases（D2）。

Reference Runtime 没有 30/30 之前不进入这些工作。
