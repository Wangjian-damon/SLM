# Semantic Router Metric Contract

> 版本：v1.0（冻结于 SER-002/003）
> 上游计划：[semantic-router-evaluation-correction-plan.md](./semantic-router-evaluation-correction-plan.md)
> 实现位置：`slm_lab/evaluators/semantic_router/evaluator.py`，注册 ID `semantic_router`

本文件是 Semantic Router 评测指标的**唯一权威定义**。Evaluator 实现与报告展示必须与本契约一致；修改任何定义必须产生新版本号并记录变更。

## 1. 两层评测模型

```text
模型输出 → Structural Gate（JSON / Required / Type / Enum）
              ├─ Fail → 语义指标按 §4 失败规则计 0，仍进入分母
              ▼
        Semantic Evaluation（与 case.expected 逐字段比对）
```

结构 Gate 由 `StructuredOutputEvaluator`（配置同 §3）承担，`SemanticRouterEvaluator` 组合它，不复制第二套 schema 校验。

## 2. 输入契约

- `DatasetCase.expected` 是 Golden Answer，**必须包含全部五个字段**：
  `intent`、`domain`、`stage`（枚举字符串）、`entities`（object）、`candidate_tools`（string array）。
  expected 缺字段时对应语义指标记 `None`（N/A），并在 detail 中说明——这是数据缺陷信号，不是模型失败。
- 模型输出经 lenient JSON parse 后必须是 object；`raw_text`/`parsed` 来自 provider 阶段，Evaluator 可独立重解析（防御性）。

## 3. Evaluator 配置（冻结）

```yaml
evaluator_id: semantic_router
config:
  required_fields: [intent, domain, stage, entities, candidate_tools]
  field_types: {entities: object, candidate_tools: array}
  enums: {intent: [...8], domain: [...7], stage: [...5]}
  entity_normalizers: [unicode, whitespace]
  tools_order_sensitive: false   # 固定为 false：candidate_tools 按集合评估
```

## 4. 指标定义与分母

分母恒为 **该 Run 的全部 Case 数**。失败 Case 不剔除，对应指标记 0。

### 4.1 结构指标（继承自 Structural Gate）

| 指标 | 定义 |
|---|---|
| `json_valid` | lenient parse 得到 JSON object 记 1，否则 0 |
| `schema_compliance` | required fields、类型、枚举全部满足记 1，否则 0 |

### 4.2 Core Classification（与 expected 严格相等，比较前双侧做 §5 归一化）

| 指标 | 定义 |
|---|---|
| `intent_accuracy` | predicted intent == expected intent 记 1，否则 0 |
| `domain_accuracy` | 同上，domain |
| `stage_accuracy` | 同上，stage |
| `core_exact_match` | 三者同时正确记 1，否则 0 |

### 4.3 Entity Extraction

`entities` 展平为 `(key, normalized_value)` 集合（value 为 list 时逐元素展开）。

| 指标 | 定义 |
|---|---|
| `entity_precision` | \|pred ∩ exp\| / \|pred\|；\|pred\|=0 时：expected 也空 → 1.0，否则 → 0.0 |
| `entity_recall` | \|pred ∩ exp\| / \|exp\|；\|exp\|=0 时：predicted 也空 → 1.0，否则 → 0.0 |
| `entity_f1` | P、R 的调和平均；P+R=0 记 0 |
| `entity_exact_match` | 集合相等记 1，否则 0 |

约定：空对空 = 满分；单侧空 = 0（严格口径，EM 承担判分，P/R 供诊断）。多余 entity 压 precision，缺失 entity 压 recall。

### 4.4 Tool Routing

`candidate_tools` 按集合评估，**顺序无关**：

| 指标 | 定义 |
|---|---|
| `tool_precision` / `tool_recall` / `tool_f1` | 同 §4.3 集合公式 |
| `tool_set_exact_match` | 集合相等记 1，否则 0 |

### 4.5 Overall

| 指标 | 定义 |
|---|---|
| `strict_semantic_accuracy` | 结构 Gate 通过 **且** core_exact_match=1 **且** entity_exact_match=1 **且** tool_set_exact_match=1 记 1，否则 0 |

`EvaluationResult.passed` 与 `score` 均等于 `strict_semantic_accuracy`。报告层 `Accuracy` 字段（Run 通过率）在 `semantic_router` 评估器下即 Strict Semantic Accuracy；对其他评估器仍是各自口径，两种含义不得混用同一标签。

### 4.6 失败计数规则（汇总）

| 情形 | 规则 |
|---|---|
| Invalid JSON / 输出非 object | 全部语义指标记 0 |
| 缺失字段（required） | 结构 Gate 记失败；对应语义指标按空输出处理记 0 |
| 枚举值非法 | 结构 Gate 记失败（SCHEMA_ERROR）；语义上该字段 ≠ expected → 记 0 |
| 多余 / 缺失 entity | 压 entity_precision / entity_recall |
| 多余 / 缺失 tool | 压 tool_precision / tool_recall |
| Runtime Error / Timeout | 整条失败，无 Evaluation，独立错误类型，计入全部分母 |

## 5. 归一化规则（仅允许确定性 Normalizer）

- `unicode`：NFKC
- `whitespace`：连续空白折叠为单空格 + 首尾 strip
- 枚举与 entity/tool 值比较均先做上述归一化；**禁止模糊字符串相似度自动判对**
- 数字/金额/时间归一化留待后续版本，当前版本不做

## 6. 主错误类别（Primary Error Category）

Trace 只存单一 category，按以下优先级取第一个命中：

```text
INVALID_JSON > SCHEMA_ERROR > CLASSIFICATION_ERROR > ENTITY_ERROR > TOOL_SELECTION_ERROR
```

完整 mismatch 明细保存在 `EvaluationResult.extra`，不丢失。

## 7. 输出契约

`EvaluationResult.metrics` 必含：

```text
json_valid, schema_compliance, required_fields_ratio, enum_accuracy,
intent_accuracy, domain_accuracy, stage_accuracy, core_exact_match,
entity_precision, entity_recall, entity_f1, entity_exact_match,
tool_precision, tool_recall, tool_f1, tool_set_exact_match,
strict_semantic_accuracy, strict_semantic_core, strict_semantic_tolerant
```

`EvaluationResult.extra` 必含：

```text
expected, predicted, missing_entities, extra_entities,
missing_tools, extra_tools, field_mismatches
```

## 8. 报告聚合规则

- Run 级指标 = Case 级指标的算术平均（None 值剔除后平均；全 None → N/A）
- `Accuracy`（通过率）= passed case 数 / 总 case 数
- 报告必须同时呈现结构质量（JSON Valid / Schema Compliance）、语义质量（Core EM、Entity F1、Tool F1、Strict Semantic Accuracy）与运行性能（P50/P95/吞吐），禁止用单一 Accuracy 概括

## 9. v1.1 增量：分级 Strict（2026-09-29）

背景：v2/v3 trace 归因显示实体错误的构成是「多抽常见（27–53% 的 case 含
多余实体）、漏抽罕见（≤3%）、值错误少见且几乎不可归一化修复」。EM strict
把「多一个无害实体」与「漏掉关键实体」同权重一票否决，导致 strict 被抽取
噪声主导，决策管线的差异被淹没。

新增两个**加法**指标（v1.0 全部指标不变，分母不变）：

| 指标 | 定义 | 用途 |
|---|---|---|
| `strict_semantic_core` | 结构门通过 ∧ intent/domain/stage 全对 ∧ tool 集合精确匹配。**不含实体**。core 不可判（golden 缺字段）时记 None | 隔离决策管线质量 |
| `strict_semantic_tolerant` | `strict_semantic_core == 1` ∧ `entity_recall == 1.0`（golden 实体全部命中：不缺、值不错）。**多余实体容忍** | 贴近业务容错的生产行级指标 |

实测对照（2026-09-29，4B）：

| | strict EM | strict core | strict tolerant |
|---|---:|---:|---:|
| v2 generative | 8.1% | 42.3% | 21.1% |
| v2 hybrid | 10.6% | 41.5% | **28.5%** |
| v3 generative | 17.0% | 46.1% | **30.3%** |
| v3 hybrid | 10.9% | 40.0% | 29.7% |

结论：EM strict 下 v3 两路径差 6 分；tolerant 口径下基本打平（30.3% vs
29.7%，在 165-case 噪声内）。对外汇报 strict 时必须注明口径。
