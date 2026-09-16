# Demo Report — Enterprise Navigator Semantic Router Benchmark v1

> 2026-09-16 · SLM Lab M1 验收实验 · 平台首套正式 Benchmark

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

## Minimum Capable Model（初步结论）

**Qwen3-4B-4bit 是本任务当前的 Minimum Capable Model：**

- 1.7B 在 30 条中失败 1 条（sr-029，见下），未达到 100% 通过；
- 4B 与 8B 全部通过，但 4B 平均延迟 1987ms、吞吐 57.9 tok/s，对比 8B（3241ms / 34.4 tok/s）**快约 1.7 倍**，质量无差异；
- 1.7B 延迟最优（905ms）且 29/30 通过，如果业务能容忍 ~3% 错误率或加入输出修复/重试，它值得关注。

## Failure Case 分析（1.7B，sr-029）

- 输入：`给流失风险高的客户名单做一次分类整理，标注各自的风险等级。`
- 期望 intent=`risk_assessment`；实际输出 `"intent": "classification"`，且 `"domain": "risk_assessment"`（值串位）。
- 归类：`SCHEMA_ERROR`（枚举违规 ×2），评估器保留了完整原因；这是真实的模型能力缺陷（枚举遵循弱），不是平台错误。
- 同一 case 在正式运行与 pilot 运行中一致复现（temperature=0，可复现性符合预期）。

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
