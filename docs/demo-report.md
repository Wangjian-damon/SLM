# Demo Report — Enterprise Navigator Semantic Router Benchmark v1

> 2026-09-16 · SLM Lab M1 验收实验 · 平台首套正式 Benchmark

> **⚠️ 指标语义修正声明（SER-001，见 semantic-router-evaluation-correction-plan.md）**
>
> 本报告中的 `Accuracy` 实际是 **Strict Evaluator Pass Rate（严格结构检查通过率）**：
> 当时的 `StructuredOutputEvaluator` 只验证 JSON 有效性、必填字段、类型与枚举合法性，
> **从未将输出与 Golden Answer（`case.expected`）逐字段比对**。枚举合法但语义错误的
> case 会被计为通过。因此：
>
> - 本报告所有 `Accuracy` 数字应读作「结构通过率」，不是 Semantic Routing Accuracy；
> - 「Minimum Capable Model = Qwen3-4B-4bit」结论**已由语义重评推翻**，见文末「语义重评估基线」：当前 No Minimum Capable Model Found，且语义口径下 8B > 4B；
> - 延迟、吞吐、JSON Valid、Schema Compliance 指标不受影响，继续有效；
> - 原始实验 ID 与历史结果保留不改。

## 实验设置

| 项 | 值 |
|---|---|
| Dataset | `enterprise-navigator-semantic-router-v1` @ v1，**synthetic: true**，30 cases |
| 任务 | Semantic Routing：自然语言业务问题 → {intent, domain, stage, entities, candidate_tools} |
| Prompt | `semantic_router_v1`（约束只输出 JSON，枚举封闭） |
| Evaluator | `structured_output`（JSON valid / schema compliance / required fields / 类型 / enum accuracy） |
| 生成参数 | max_tokens=256, temperature=0, enable_thinking=false |
| Runtime | MLX-LM 0.31.3，Apple M1 Pro / 32GB，Qwen3 4bit 量化 |
| Experiment ID | `6e27478f95e14276a7224c208c9d07be` |

## 结果

| Model | Cases | Success | Failure | JSON Valid | Schema Compliance | Accuracy | P50 | P95 | Avg | Tok/s |
|---|---|---|---|---|---|---|---|---|---|---|
| qwen3-1.7b-4bit | 30 | 29 | 1 | 100.0% | 96.7% | 96.7% | 890 ms | 1020 ms | 905 ms | 118.7 |
| qwen3-4b-4bit | 30 | 30 | 0 | 100.0% | 100.0% | 100.0% | 2012 ms | 2236 ms | 1987 ms | 57.9 |
| qwen3-8b-4bit | 30 | 30 | 0 | 100.0% | 100.0% | 100.0% | 3198 ms | 3690 ms | 3241 ms | 34.4 |

全部指标由 Trace 聚合得出，无估算值。三个模型的 JSON Valid Rate 均为 100%（lenient parse 下没有任何 case 出现 INVALID_JSON）。

## Minimum Capable Model（初步结论，⚠️ 待语义重算）

> 本节结论基于结构通过率，不构成 Semantic Accuracy 判定；最终判定见文末语义重评估。

**Qwen3-4B-4bit 是本任务当前的 Minimum Capable Model：**

- 1.7B 在 30 条中失败 1 条（sr-029，见下），未达到 100% 通过；
- 4B 与 8B 全部通过，但 4B 平均延迟 1987ms、吞吐 57.9 tok/s，对比 8B（3241ms / 34.4 tok/s）**快约 1.7 倍**，质量无差异；
- 1.7B 延迟最优（905ms）且 29/30 通过，如果业务能容忍 ~3% 错误率或加入输出修复/重试，它值得关注。

## Failure Case 分析（1.7B，sr-029）

- 输入：`给流失风险高的客户名单做一次分类整理，标注各自的风险等级。`
- 期望 intent=`risk_assessment`；实际输出 `"intent": "classification"`，且 `"domain": "risk_assessment"`（值串位）。
- 归类：`SCHEMA_ERROR`（枚举违规 ×2），评估器保留了完整原因；这是真实的模型能力缺陷（枚举遵循弱），不是平台错误。
- 同一 case 在正式运行与 pilot 运行中一致复现（temperature=0，可复现性符合预期）。

## 追加实验：Prompt v2 A/B（负结果）

假设：1.7B 的唯一失败是枚举遵循问题，优化 prompt（few-shot 示例 + 枚举值紧邻输出指令）也许能让它到 100%，从而把 Minimum Capable Model 降到 1.7B。

| Model | v1 Accuracy | v2 Accuracy | v1 P50 | v2 P50 | v1 Tok/s | v2 Tok/s |
|---|---|---|---|---|---|---|
| qwen3-1.7b-4bit | 96.7%（1 fail） | **93.3%（2 fail）** | 890 ms | 1289 ms | 118.7 | 87.7 |
| qwen3-4b-4bit | 100% | 100% | 2012 ms | 2855 ms | 57.9 | 41.7 |
| qwen3-8b-4bit | 100% | 100% | 3198 ms | 4603 ms | 34.4 | 26.7 |

**结论：v2 假设被证伪，v1 保留为当前最优 prompt。**

> ⚠️ 语义重评后此结论已部分反转：v2 对**语义准确率**是大幅正收益（8B strict 6.7%→16.7%，Core EM 40%→60%），「更差」仅在结构通过率与延迟口径成立。详见文末「语义重评估基线」。

- v2 没有修复 1.7B，反而多失败一个（sr-018：intent 填了 `"offboarding"`——一个 stage 枚举词）。两次失败都是**枚举串位**（跨枚举抄词 / 编造词），属于 1.7B 指令遵循的能力边界，不是 prompt 表述问题。
- v2 更长的 system prompt 使 input tokens 从 319.6 涨到 415.6，**三个模型延迟全部上涨约 40%**，质量收益为零。
- Experiment `2daab3458c204ffa98a7b5b250015d48`，报告 `data/reports/2daab3458c204ffa98a7b5b250015d48-*.md`。

这次 A/B 同时验证了平台的实验机制：一次想当然的"优化"在 10 分钟内被数据否决。**Minimum Capable Model 维持 Qwen3-4B-4bit，且结论因排除了 prompt 因素而更强。**

## Dataset v2 扩量验证（123 cases）

数据集扩到 123 条（每 intent ≥15、16 条双工具混合任务、补齐 offboarding 等薄弱 stage），Prompt v1，其余设置不变。Experiment `53ae215cb2d546d29c717aceccf514a4`。

| Model | Pass/Fail | JSON Valid | Schema | Accuracy | P50 | Tok/s |
|---|---|---|---|---|---|---|
| qwen3-1.7b-4bit | 116/7 | 98.4% | 94.3% | 94.3% | 1023 ms | 101.2 |
| **qwen3-4b-4bit** | **123/0** | 100% | 100% | **100%** | 1992 ms | 54.8 |
| qwen3-8b-4bit | 121/2 | 100% | 98.4% | 98.4% | 3586 ms | 29.5 |

三个发现：

1. **4B 在 4 倍数据量上保持满分**——Minimum Capable Model = Qwen3-4B-4bit 的结论得到强化。
2. **8B 反而掉了 2 条**（sr2-024、sr2-043），且是同一系统性偏置：domain 输出成枚举外的 `"compliance"`（正确为 `legal`）。更大 ≠ 更好，小模型的枚举约束问题在大模型上同样存在，只是形态不同。
3. **1.7B 降至 94.3%**，7 个失败 = 枚举串位 5（SCHEMA_ERROR）+ 无效 JSON 2（首次出现）。按 intent 弱项：appointment_scheduling 81%、risk_assessment 81%（多为例行漏掉 `candidate_tools` 字段）；其余 6 个 intent 全部 ≥93%。这是第一个有统计意义的 intent 级画像。

## 语义重评估基线（SER 第一批产出，2026-09-16）

> 基于修正计划第一批：`SemanticRouterEvaluator`（契约见 semantic-router-metric-contract.md）
> 对全部 489 条既有 trace 离线重评（与 Golden Answer 逐字段比对，未重跑模型，原始 trace 未修改）。

### 123 cases 数据集（实验 53ae215c）

| Model | 结构通过率 | **Strict Semantic** | Intent | Domain | Stage | Core EM | Entity F1 | Tool F1 |
|---|---|---|---|---|---|---|---|---|
| Qwen3-1.7B | 94.3% | **0.0%** | 79.7% | 48.0% | 21.1% | 7.3% | 21.5% | 68.2% |
| Qwen3-4B | 100% | **4.1%** | 91.9% | 58.5% | 66.7% | 38.2% | 32.6% | 89.3% |
| Qwen3-8B | 98.4% | **10.6%** | 91.9% | 67.5% | 74.8% | 47.2% | 41.5% | 90.2% |

（30 cases 数据集上的同型结果见 `data/reports/*-20260916T075653.md`，方向一致。）

### 修正后的结论

1. **当前没有 Minimum Capable Model**：三个模型在 123 cases 上 Strict Semantic Accuracy 均 < 11%。这是计划 §9.2 允许的合法结论。
2. **模型排序被修正**：结构评测下 4B(100%) ≥ 8B(98.4%) 曾支持「4B 与 8B 质量相同」；语义评测下 **8B 全面优于 4B**（strict 10.6% vs 4.1%，Core EM 47.2% vs 38.2%）。旧结论是结构评估器的产物。
3. **能力短板定位**：stage 分类（1.7B 仅 21.1%，接近 5 类随机水平）与 entity 抽取（F1 最高 41.5%，模型普遍出现键值倒置如 `{"Acme": "company"}`、多余/缺失值）是主要失败面；tool routing（集合口径）反而是最强项（68-90%）。
4. **Prompt v2 A/B 结论需要修正**：v2 在语义口径下其实是**大幅正收益**——8B strict 6.7% → 16.7%、Core EM 40% → 60%；当时「v2 更差」的判断只对结构通过率成立。few-shot 对小模型语义对齐的价值被结构评测掩盖了。
5. 下一步杠杆排序（依计划 §9.2，未进入 Fine-tuning）：Prompt/few-shot 迭代（v2 方向已验证）→ 确定性后处理 → Schema 简化；门槛冻结（§9.1）需先于任何正式重跑。

### 方法说明

- 重评使用与原实验相同的冻结配置（枚举、必填字段、归一化器），比较逻辑为确定性集合/字符串比对。
- 三个 30-case 实验未固定 `dataset_version`，已按 SER-304 标记 `NON_REPRODUCIBLE`；语义分数仍有效（trace 自带 case_expected 快照）。
- 抽样人工复核了 expected vs predicted 原文（sr-001/002/003），确认重评逻辑正确、差异真实存在。

## 局限性（必须声明）

1. **Synthetic dataset**：30 条人工构造 case，覆盖 8 intent × 7 domain × 5 stage，但样本量太小、分布过于规整，**不能作为正式生产结论**，只证明平台链路与给出方向性排序。
2. 单次运行、temperature=0；未做方差/多 seed 实验。
3. 未覆盖多轮对话、长输入、中文以外语言。
4. 下一步建议：扩充 dataset（每 intent ≥50 条，含边界/干扰样本）、引入 LLMJudge 与 Entity/ToolRouting 评估器后再形成可对外引用的结论。

## 复现方式

```bash
uv run python scripts/run_benchmark.py --experiment-id 6e27478f95e14276a7224c208c9d07be
# 或带 --create 参数重新创建（见 scripts/run_benchmark.py 文档）
```

原始报告：`data/reports/6e27478f95e14276a7224c208c9d07be-20260916T035914.{json,md}`
（gitignored；重新运行即可再生成）
