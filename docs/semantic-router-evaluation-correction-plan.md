# Semantic Router 评测修正与重新基线计划

> 版本：v0.1  
> 状态：计划草案，待执行  
> 日期：2026-09-16  
> 适用项目：SLM Lab / Enterprise Navigator Semantic Router  
> 上游报告：[demo-report.md](./demo-report.md)  
> 架构基线：[architecture.md](./architecture.md)

## 1. 计划结论

现有 SLM Lab M0/M1 工程平台继续保留并作为后续实验基础，不重新建设实验平台。

当前最优先工作不是增加数据量、开始 LoRA 或接入 Form Intelligence，而是修正 Semantic Router 的评测语义：

> 将“结构合规评测”与“业务语义正确性评测”分开，并基于 Golden Answer 重新判定 Minimum Capable Model。

在完成本计划之前：

- 不再把现有 `Accuracy` 解释为 Semantic Routing Accuracy；
- 不把 Qwen3-4B-4bit 作为已经确认的 Minimum Capable Model；
- 不基于当前结果启动 Fine-tuning；
- 不继续扩充大量同类 Synthetic Cases；
- 不启动依赖 `form-schema` 的 Form Intelligence 实现。

## 2. 背景与问题

现有 `StructuredOutputEvaluator` 检查：

- JSON 是否有效；
- Required Fields 是否存在；
- 字段类型是否正确；
- 枚举值是否合法。

它没有将模型输出与 `DatasetCase.expected` 逐字段比较。因此现有报告中的 `Accuracy` 实际是严格结构检查通过率，而不是 intent、domain、stage、entities 和 candidate tools 的语义准确率。

这不会否定 SLM Lab 的平台价值，但会影响：

- 模型能力排序；
- Prompt A/B 结论；
- 错误分类；
- Minimum Capable Model 判定；
- 是否进入 Fine-tuning 的决策。

另一个复现风险是：当 Experiment 未固定 `dataset_version` 时，重新运行可能加载该 Dataset 的最新版本，而不是原始版本。

## 3. 目标

### 3.1 主要目标

1. 建立 Semantic Router 专用、确定性的语义 Evaluator；
2. 区分 Schema Pass Rate 与 Semantic Accuracy；
3. 审核并冻结 Semantic Router 的标注规则与 Golden Dataset；
4. 固定 Dataset、Prompt、Model、Evaluator 和代码版本；
5. 重新运行 1.7B / 4B / 8B 基线；
6. 依据预先冻结的业务门槛重新选择 Minimum Capable Model；
7. 为未来 `form-schema` 驱动的 Form Intelligence Benchmark 保留可复用接口。

### 3.2 非目标

- 不在本阶段训练或微调模型；
- 不引入 LLM Judge 作为主要真值来源；
- 不扩建分布式推理或训练基础设施；
- 不重写现有 Core / Adapter 架构；
- 不把 Semantic Router 的领域枚举直接复用于 Form Intelligence；
- 不在 `form-schema` 完成前冻结表单字段和 Form Runtime。

## 4. 评测模型

### 4.1 两层 Gate

```text
模型输出
   │
   ▼
Structural Gate
JSON / Required / Type / Enum
   │
   ├── Fail → 结构失败，语义指标按失败计入分母
   │
   ▼
Semantic Evaluation
Intent / Domain / Stage / Entities / Tools
```

结构正确是语义评测的前置条件，但不能替代语义正确性。

### 4.2 指标命名

现有指标：

```text
JSON Valid Rate
Schema Compliance Rate
```

继续保留。

现有通用 `Accuracy` 不再用于表示结构检查通过率。建议：

- UI 与报告将其改名为 `Strict Evaluator Pass Rate`；或
- 对 Semantic Router 报告，将 `Accuracy` 明确定义为 `Strict Semantic Accuracy`。

任何报告都不得同时用同一个 `Accuracy` 名称表示两种含义。

### 4.3 Semantic Router 指标

#### Core Classification

```text
Intent Accuracy
Domain Accuracy
Stage Accuracy
Core Exact Match
```

其中：

```text
Core Exact Match = intent、domain、stage 三者同时正确的 Case 比例
```

#### Entity Extraction

首版将 `entities` 展平为 `(key, normalized_value)` 集合：

```text
Entity Precision
Entity Recall
Entity F1
Entity Exact Match
```

首版只允许确定性 Normalizer，例如：

- Unicode 与空白规范化；
- 明确配置的数字与金额格式归一化；
- 明确配置的时间表达标准化。

不使用模糊字符串相似度自动判对。

#### Tool Routing

`candidate_tools` 按集合评估，忽略数组顺序：

```text
Tool Precision
Tool Recall
Tool F1
Tool Set Exact Match
```

#### Overall

```text
Strict Semantic Accuracy
```

只有满足以下条件才算整条通过：

- Schema Gate 通过；
- intent/domain/stage 全部正确；
- entities Exact Match；
- candidate tools Set Exact Match。

同时保留各子指标，避免 Strict Accuracy 掩盖模型可用的局部能力。

### 4.4 失败 Case 计数规则

- Invalid JSON：所有 Semantic Exact Match 记 0；
- 缺失字段：对应指标记 0，不从分母中剔除；
- 非法枚举：对应分类指标记 0；
- 多余 Entity：降低 Precision；
- 缺失 Entity：降低 Recall；
- 多余 Tool：降低 Tool Precision；
- 缺失 Tool：降低 Tool Recall；
- Runtime Error / Timeout：整条失败并保留独立错误类型。

## 5. Evaluator 实现范围

新增：

```text
slm_lab/evaluators/semantic_router/evaluator.py
```

建议配置：

```yaml
evaluator_id: semantic_router
config:
  required_fields:
    - intent
    - domain
    - stage
    - entities
    - candidate_tools
  enums:
    intent: [...]
    domain: [...]
    stage: [...]
  entity_normalizers:
    - whitespace
    - unicode
  tools_order_sensitive: false
```

Evaluator 应组合现有 Structural Checks，而不是复制出第二套不一致的 Schema 校验逻辑。

### 5.1 输出指标

每个 Case 的 `EvaluationResult.metrics` 至少包含：

```text
json_valid
schema_compliance
intent_accuracy
domain_accuracy
stage_accuracy
core_exact_match
entity_precision
entity_recall
entity_f1
entity_exact_match
tool_precision
tool_recall
tool_f1
tool_set_exact_match
strict_semantic_accuracy
```

`extra` 至少保存：

```text
expected
predicted
missing_entities
extra_entities
missing_tools
extra_tools
field_mismatches
```

### 5.2 Error Taxonomy

扩展或复用以下分类：

```text
INVALID_JSON
SCHEMA_ERROR
CLASSIFICATION_ERROR
ENTITY_ERROR
TOOL_SELECTION_ERROR
TIMEOUT
MODEL_ERROR
```

一个 Case 可以保存多个 mismatch，但必须指定主要失败类型，便于聚合。

## 6. Dataset 审核计划

### 6.1 先建立 Annotation Guide

新增：

```text
docs/semantic-router-annotation-guide.md
```

必须定义：

- 每个 intent 的正例、反例和边界；
- domain 的归属规则；
- stage 的时间/生命周期语义；
- entity key 的允许集合与抽取规则；
- 一个请求需要多个 Tool 的条件；
- 歧义 Case 的处理；
- 可接受的 Alternative Labels。

特别审查当前容易混淆的标签：

- `active`、`renewal`、`offboarding`；
- `sales`、`finance`、`customer_service`；
- `data_query`、`calculation`、`risk_assessment`；
- `process_guidance`、`compliance_check`、`account_management`。

### 6.2 Golden Review

对 v2 的 123 条 Case 全量复核：

1. 第一位 Reviewer 按 Annotation Guide 复核；
2. 第二位 Reviewer 复核所有分歧和高难 Case；
3. 无法唯一标注的 Case：
   - 增加 `acceptable_alternatives`；或
   - 标记为 `ambiguous`，不进入严格排行榜；或
   - 重写输入以消除歧义。

不得用模型多数票决定 Golden Answer。

### 6.3 数据切分

建立：

```text
development
holdout
challenge
```

- Prompt 和 Evaluator 开发只能使用 development；
- Minimum Capable Model 判定使用冻结 holdout；
- Challenge Set 存放歧义、干扰、复合意图和长输入；
- 同一模板家族或近义改写不能跨 split；
- 观察 holdout 后再次调整 Prompt，必须建立新 holdout 或声明污染。

### 6.4 Tool Routing 去耦

当前多数 intent 与 Tool 近似一一映射，容易让 Tool Accuracy 退化成 Intent Accuracy 的副本。

需要增加：

- 同一 intent 对应不同工具组合；
- 不同 intent 共享同一工具；
- 不需要工具的请求；
- 两个以上工具但顺序不重要的请求；
- 只需检索、不应执行写操作的负例；
- 干扰性工具描述和相似工具名。

## 7. 可复现性修正

### 7.1 Experiment 创建时必须固定

```text
dataset_id + dataset_version + dataset_checksum
prompt_id + prompt_version + prompt_checksum/snapshot
model_id + repository revision + local artifact checksum
evaluator_id + evaluator_version + config checksum
generation parameters
code git commit
runtime/library versions
hardware summary
```

### 7.2 Dataset Version

- 正式 Experiment 禁止 `dataset_version=null`；
- `null → latest` 只允许 Playground，不允许 Formal Benchmark；
- 历史未固定版本的 Experiment 标记为 `NON_REPRODUCIBLE`；
- UI 创建正式实验时必须要求选择明确版本。

### 7.3 Prompt

- Prompt 文件声明的 `version` 必须进入 Run Manifest；
- 保存 Prompt 内容 hash；
- Trace 继续保留实际渲染后的 messages；
- 修改已有 Prompt 内容必须产生新 ID 或新不可变版本。

### 7.4 Model

- 不能只保存展示用的 `version: 1.0`；
- 记录 Model repository revision、量化来源和权重 checksum；
- 本地路径与远程 repo 必须能映射到同一 Artifact Identity。

### 7.5 Run Manifest

每个正式 Run 生成不可变 Manifest。Report 必须链接 Manifest，而不是只引用 Experiment ID。

## 8. 报告修正

### 8.1 现有 Demo Report

在重新评测前，更新 [demo-report.md](./demo-report.md)：

- 将当前 `Accuracy` 标记为 `Strict Schema Pass Rate`；
- 将 Minimum Capable Model 结论标记为“待语义评测重算”；
- 保留已有延迟、吞吐和 Schema 数据；
- 加入当前评估缺口说明；
- 不删除原始实验 ID 和历史结果。

### 8.2 新报告

新报告必须同时展示：

```text
Structural Quality
Semantic Quality
Runtime Performance
Dataset / Annotation Limitations
```

模型对比表不再只显示一个 `Accuracy`。

## 9. Minimum Capable Model 判定

### 9.1 先冻结业务门槛

在重新运行前，由 Human Owner 冻结：

```text
Intent Accuracy ≥ [TBD]
Domain Accuracy ≥ [TBD]
Stage Accuracy ≥ [TBD]
Tool F1 ≥ [TBD]
Core Exact Match ≥ [TBD]
Critical Routing Error Rate ≤ [TBD]
P95 Latency ≤ [TBD]
Memory ≤ [TBD]
```

门槛必须来自 Semantic Router 的使用方式和错误成本，不能根据跑出的模型分数倒推。

### 9.2 选择规则

选择满足全部冻结门槛的最小模型，而不是：

- Strict Accuracy 最高的模型；
- 参数最小但需要大量修复的模型；
- 单次运行恰好满分的模型。

如果没有模型达到门槛，允许结论为：

```text
No Minimum Capable Model Found
```

然后依据错误分析决定：

- 改善 Schema / Ontology；
- Prompt/Few-shot；
- 确定性后处理；
- 拆分任务；
- Fine-tuning；
- 升级模型尺寸。

## 10. 执行阶段

### Phase 0 — 结论降级与契约冻结

| ID | 任务 | 交付 | Gate |
|---|---|---|---|
| SER-001 | 修正 Demo Report 指标含义 | 历史报告补充说明 | 不再把 Schema Pass 当语义 Accuracy |
| SER-002 | 编写 Metric Contract | 指标定义文档 | 每个指标分母和失败处理明确 |
| SER-003 | 冻结 Evaluator 输入输出 | Evaluator Spec | DatasetCase.expected 的使用方式明确 |

### Phase 1 — Semantic Evaluator

| ID | 任务 | 交付 | Gate |
|---|---|---|---|
| SER-101 | 实现 `SemanticRouterEvaluator` | Evaluator + Registry | 读取并比较 `case.expected` |
| SER-102 | 实现 Entity/Tool 指标 | Deterministic metrics | 顺序、缺失、多余规则明确 |
| SER-103 | 实现聚合指标 | Report model/export/API/UI | 不再混淆 Schema 与 Semantic |
| SER-104 | 单元与回归测试 | Tests | 手工可验证 fixture 全通过 |

### Phase 2 — Dataset Governance

| ID | 任务 | 交付 | Gate |
|---|---|---|---|
| SER-201 | Annotation Guide | 文档 | 边界标签有明确规则 |
| SER-202 | v2 全量复核 | reviewed dataset | 123 条均有 Review 状态 |
| SER-203 | Split 与模板家族分组 | dev/holdout/challenge | 无已知模板泄漏 |
| SER-204 | Tool Routing 去耦 Case | challenge cases | Tool 指标不再只是 intent 映射 |

### Phase 3 — Reproducibility

| ID | 任务 | 交付 | Gate |
|---|---|---|---|
| SER-301 | 强制 Formal Benchmark 固定 Dataset Version | validation + UI | 不允许 latest |
| SER-302 | Prompt/Model/Evaluator hash | Run metadata | Artifact 可唯一识别 |
| SER-303 | Run Manifest | JSON artifact | 可还原实验输入和环境 |
| SER-304 | 历史实验标记 | migration/report note | 不可复现实验不伪装可复现 |

### Phase 4 — 重新基线

| ID | 任务 | 交付 | Gate |
|---|---|---|---|
| SER-401 | 冻结业务阈值 | Acceptance Profile | 阈值先于模型结果 |
| SER-402 | 运行 1.7B / 4B / 8B | Formal Runs | 使用同一冻结 holdout |
| SER-403 | 运行错误分析 | Error Taxonomy Report | 高风险错误逐条复核 |
| SER-404 | 重新判定 Minimum Capable Model | Decision Record | 结论可由指标复算 |

### Phase 5 — 优化决策

只有 Phase 4 完成后选择：

```text
保持 Base Model
Prompt / Schema 修正
确定性后处理
任务拆分
LoRA / SFT
更大模型或 Hybrid Routing
```

不默认进入 Fine-tuning。

## 11. 验证要求

每个实现阶段至少执行：

```bash
uv run pytest
uv run ruff check .
uv run mypy slm_lab apps
cd apps/web && npm run build
```

涉及 MLX Provider 时执行：

```bash
SLM_LAB_INTEGRATION=1 uv run pytest tests/integration
```

正式 Benchmark 必须保存实际运行结果；不得仅通过单元测试模拟报告。

## 12. 完成定义

本计划完成时，应满足：

- Structural 与 Semantic 指标完全分离；
- Semantic Evaluator 实际比较 Golden Answer；
- 123 条 Dataset 完成规则化 Review；
- Formal Experiment 不允许浮动 Dataset 版本；
- Run Manifest 能唯一识别输入资产和环境；
- 1.7B / 4B / 8B 在冻结 holdout 上完成重新评测；
- Minimum Capable Model 结论由预设门槛产生；
- Demo Report 已更新，不再保留误导性结论；
- 独立 Reviewer 能从 Trace 和 Manifest 复算主要指标。

## 13. 与 `form-schema` 项目的关系

本计划中的平台修正可以立即推进，因为它与具体表单 Schema 无关。

Form Intelligence 仍保持暂停，等待 `form-schema` 完成。之后新增独立工作流：

```text
form-schema
   ↓
Schema Adapter / Intelligence Profile
   ↓
Form Intelligence Dataset
   ↓
SLM Lab Evaluator
   ↓
Model Baseline / Minimum Capable Model
```

可复用本计划产出的：

- Artifact Versioning；
- Experiment Runner；
- Structural Gate；
- Deterministic Semantic Evaluator 模式；
- Trace、Report 与 Run Manifest；
- Dataset Review 和 holdout 规则。

不可直接复用 Semantic Router 的 intent/domain/stage 枚举和标注规则。

## 14. 第一执行批次

建议第一个批次只完成：

1. SER-001：修正报告语义；
2. SER-002：冻结指标定义；
3. SER-101：实现最小 Semantic Router Evaluator；
4. SER-104：以少量人工 fixture 验证指标；
5. 使用现有 Trace 离线重评估，不重新调用模型；
6. 形成第一份真实 Semantic Baseline。

完成这一批后，再决定 Dataset Review、复现实验和完整重新运行的具体范围。
