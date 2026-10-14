# SLM Lab

面向 Small Language Model / Domain-specific Model 的本地评测、实验、数据积累与优化平台。

核心问题：**针对一个确定的业务任务，满足质量要求的最小模型是什么？**（Minimum Capable Model）

## 自然语言填写体验

已验证的“输入一句话 → 预览字段 → 确认录入”应用位于 [`apps/form-fill`](apps/form-fill/README.md)。
使用本机 Ollama 的 Qwen3.5-4B，页面、提示词和离线测试均可独立运行：

```sh
cd apps/form-fill
npm ci
npm run verify
npm start
```

打开 `http://127.0.0.1:8788/`。首次使用先按应用说明安装 Ollama 和模型。
日常开发、CI 和离线测试不需要下载模型；真实模型评测由 `npm run evaluate` 单独执行。
本地旧实验、原始推理记录和权重不进入应用代码包。

---

- Core 层业务无关、Runtime 无关：不绑定 MLX / SQLite / 任何业务词汇
- 所有指标允许 N/A，禁止伪造数据
- 每个执行留下完整 Trace，失败必须带分类和原因

## 环境要求

- Apple Silicon (M 系列) + macOS，16GB+ 统一内存（8B-4bit 建议大于等于32GB）
- [uv](https://docs.astral.sh/uv/)（Python 包管理）
- Node.js >= 20（前端）

## 从零启动

```bash
# 1. 安装 Python 依赖（自动创建 .venv，Python 3.12）
uv sync

# 2. 下载模型（从 ModelScope 镜像下载三个 Qwen3-4bit 到 data/models/，约 7.5GB）
uv run python scripts/download_models.py
# 也可以只下载一个：uv run python scripts/download_models.py --model qwen3-1.7b-4bit

# 3. 启动后端 API（:8000）
uv run uvicorn apps.api.main:app --reload

# 4. 启动前端（新终端，:5173，/api 自动代理到 :8000）
cd apps/web && npm install && npm run dev
```

打开 http://localhost:5173 → Models 页签即可对已注册模型做推理测试。

> 如果你的网络可以直连 HuggingFace，也可以把 `config/models.yaml` 里的
> `model_path` 保持为 HF repo id，删除 `data/models/` 目录，由 mlx-lm 自动下载。

## 运行测试

```bash
uv run pytest                                   # 单元 + API 测试（不依赖模型）
SLM_LAB_INTEGRATION=1 uv run pytest tests/integration   # 真实 MLX 推理集成测试
uv run ruff check . && uv run mypy slm_lab apps         # 静态检查
```

## 运行 Benchmark

```bash
# 创建并运行：1 dataset × N models，报告导出到 data/reports/ 并打印对比表
uv run python scripts/run_benchmark.py --create \
    --name "EN Semantic Router v1 x Qwen3" \
    --models qwen3-1.7b-4bit,qwen3-4b-4bit,qwen3-8b-4bit \
    --dataset enterprise-navigator-semantic-router-v1 \
    --prompt semantic_router_v1 \
    --evaluator structured_output \
    --evaluator-config '{"required_fields": ["intent", "domain", "stage"]}'

# 重新运行已有 experiment
uv run python scripts/run_benchmark.py --experiment-id <id>
```

UI 上等价操作：Experiments 页创建 → Run → Compare 页查看对比、逐 case 排查失败。

### 直接选项读出（direct choice，SemIf 式）

> 2026-09-28 第二轮：新增 KV 前缀复用（models.yaml `extra.choice_prefix_cache`，
> opt-in）、domain/stage 字段模板与 report 层 ECE 校准指标，见下文实测。

对封闭选项集的判定类任务（分类 / 路由的枚举字段），除生成式路径外还支持
**直接 logits 读出**：一次前向传播从答案位置的 logits 读出各选项概率，
零生成 token、无 JSON 解析失败模式，并输出完整概率分布（可做校准分析）。
参考 [SemIf-OpenJev](https://github.com/TheoLeeCJ/SemIf-OpenJev) 的方法。

```bash
# 同一数据集上对比 生成式 JSON vs 直接读出 的准确率与延迟
uv run python scripts/run_choice_ab.py --models qwen3-4b-4bit --field intent

# intent 专用调优模板（字段定义 + one-shot，见 prompts/choice_intent_v1.yaml）
uv run python scripts/run_choice_ab.py --models qwen3-4b-4bit --field intent \
    --direct-prompt choice_intent_v1 --skip-generative

# 单独创建 direct_choice 实验：evaluator 需要 options + expected_field
uv run python scripts/run_benchmark.py --create \
    --name "Intent via logits x Qwen3-4B" \
    --models qwen3-4b-4bit \
    --dataset enterprise-navigator-semantic-router-v1 --dataset-version v2 \
    --prompt choice_v1 \
    --evaluator direct_choice \
    --evaluator-config '{"options": ["data_query", "document_generation", "process_guidance", "compliance_check", "calculation", "account_management", "risk_assessment", "appointment_scheduling"], "expected_field": "intent"}'
```

约束：选项必须能与首 token 区分（实现会校验，碰撞直接报错）；
openai-compatible runtime 暂不支持（调用即返回 `NotImplementedError`，
逐 case 记为 MODEL_ERROR）。

实测（v2 数据集 123 cases，qwen3-4b-4bit，2026-09-28，traces 在库可复查；
直读均为 choice_*_v1 定义模板 + KV 前缀复用开启）：

| field | generative acc | direct acc | Δ | gen p50 | direct p50 | speedup |
|---|---:|---:|---:|---:|---:|---:|
| intent (8) | 91.1% | **95.9%** | +4.8 | 2066 ms | 316 ms | 6.5x |
| domain (7) | 65.0% | **69.1%** | +4.1 | 2140 ms | 228 ms | 9.4x |
| stage (5) | 74.0% | **74.8%** | +0.8 | 2134 ms | 227 ms | 9.4x |

模型阶梯（intent 直读，123 cases；8B 该轮未开前缀复用故延迟不可比）：
1.7B 86.2% @ 156 ms / 4B 95.9% @ 316 ms / 8B 96.7% @ 2320 ms——4B 是性价比
拐点（8B +0.8 分换 ~6x 延迟）。温度拟合（70/30 + 留出集）：T* 随模型能力
递减——1.7B 7.65、4B 5.54、8B 5.86，越弱的模型越过自信（1.7B 留出集
NLL 4.76→0.76）。

要点：

- **三个枚举字段全部同时赢生成式**：准确率更高、延迟低一个量级、输出 token
  为 0、无 JSON 失败模式。瓶颈在 prompt 语义定义而非读出方法（裸直读
  choice_v1 intent 只有 82.9%，补定义+one-shot 后到 95.9%）。
- **KV 前缀复用**（models.yaml `extra.choice_prefix_cache`，opt-in）：system
  + 定义段（~334 tokens）跨 case 复用，prefill 降 ~4x（intent 1270→316 ms）。
  复用会以 16-bit 舍入翻转个别 argmax（本轮 4 次 run 中 ±1-2/123 case，
  intent/domain 不变、stage -1 例、1.7B intent +1 例），开启前应实测。
- **校准（ECE-10）**：模型普遍过自信——intent 0.040 尚可，domain 0.296、
  stage 0.239 严重（平均置信 98%+ 但准确率仅 ~70%）。温度缩放已落地：
  trace 存原始 option logprobs，`scripts/fit_choice_temperature.py` 按 70/30
  切分拟合 T（argmax 不变量），fitted T 经 evaluator_config 的
  `choice_temperature` 在线生效。实测（4B）：domain ECE 0.293→0.056、
  intent 0.040→0.008，准确率逐例不变；domain 留出集 NLL 6.40→1.08。
  注意拟合按 workload×模型进行，换数据集或模型需重拟合。
- 剩余错误集中在真实边界 case（calculation↔data_query、process_guidance↔
  compliance），4B 每字段 ≤5 例；1.7B 另有 calculation↔data_query 混淆。
- **工具选择（candidate_tools，集合型判定）**：`direct_multi_choice` evaluator
  把"哪些工具适用"分解为每工具一次 yes/no 读出（8 次 score_choices，共享
  前缀）。注意集合型判定的坑：默认阈值 0.5 下 yes-bias 严重（EM 0.407 vs
  生成式 0.797，召回 0.976 但精确率 0.684）——二元框架对"相关"的工具也心软。
  温度校准（T*=8.20，984 判定）+ 判定规则调整后反超：主工具取 8 选项
  argmax、次工具要求 P(yes)≥0.95，留出集 EM 0.811 / F1 0.914（生成式
  0.797/0.892）。延迟仅 1.2x（1764ms vs 2134ms）：每调用固定开销 + 每 case
  一次全量 prefill，是后续优化点（批处理或减少调用数）。
- **置信度门控的混合路由**（scripts/eval_hybrid_routing.py，离线从 traces
  评估）：tempered 置信度 < tau 的 case 回退生成式复核。domain 上混合同时
  胜两条纯路径——tau=0.60 时准确率 72.4%（直读 69.1%、生成式 65.0%），
  延迟 724ms（生成式 2151ms）；intent 直读已近上限，tau=0.95 仍可 +0.8 分
  （96.7% @ 865ms，29% 回退）。置信度阈值是可用的路由信号。

## 目录结构

```
config/          模型注册表 (models.yaml) 与环境配置 (settings.yaml)
prompts/         版本化 Prompt 模板
data/
  datasets/      版本化 Dataset 资产（JSON 文件，Pydantic 校验）
  models/        本地模型权重（下载脚本产物，gitignored）
  db/            SQLite (experiments / runs / traces 的唯一 source of truth)
  reports/       Benchmark 报告导出（gitignored）
slm_lab/
  core/          领域模型 + 端口 (ports) + 评估引擎 + Experiment Runner
  evaluators/    structured_output / classification / semantic_router / direct_choice
  adapters/      mlx / ollama(stub) / openai-compatible / storage(SQLite+文件)
apps/
  api/           FastAPI（薄层，只做组装与路由）
  web/           React + TypeScript(strict) + Vite
packages/
  form-runtime/  确定性 Reference Form Runtime（V0.1，30/30 canonical cases）
scripts/         下载模型 / 跑 benchmark / 语义重评 / 失败分析
docs/            架构决策、Benchmark 结论、Form Runtime 语义冻结
```

### 完整路由的端到端混合形态（hybrid_semantic_router）

`hybrid_semantic_router` evaluator + runner 的 `output_kind="hybrid"`：按
声明式 stages 组合路由输出——intent/domain/stage 各一次直读（带各自拟合
温度）、candidate_tools 走 8 次 yes/no 读出（argmax 主工具 + P(yes)≥0.95）、
entities 走聚焦短生成（`entities_v2`）——合并后按**原 semantic_router 契约**
逐项评估，与生成式路径 1:1 可比。

实测（4B，v2 数据集 123 cases，2026-09-29）：

| metric | generative 全 JSON | hybrid 分级 | Δ |
|---|---:|---:|---:|
| intent acc | 91.1% | **95.9%** | +4.8 |
| domain acc | 65.0% | **69.1%** | +4.1 |
| stage acc | 74.0% | **75.6%** | +1.6 |
| entity EM | 22.8% | **26.0%** | +3.2 |
| tool EM | 79.7% | **80.5%** | +0.8 |
| tool F1 | 89.2% | **93.5%** | +4.3 |
| **STRICT（全项精确匹配）** | 8.1% | **10.6%** | +2.5 |
| avg latency | 2091 ms | 5304 ms | **2.5x 慢** |

结论：混合形态在**每个组件指标和 strict 总分上全面反超**生成式全 JSON
（生成式真正的 strict 只有 8.1%——91.1% 只是 intent 单项；entity EM 22.8%
是它的最大短板）。但**延迟明确落后 2.5×**：12 次串行前向各有固定开销
（~200ms），entities 生成约占 2.7s。延迟优化是下一阶段的核心工程项：
批处理工具后缀（一次前向出 8 个判定）、统一枚举模板共享前缀、压缩实体
生成。另：strict 被两个路径的 entity EM 共同压低，数据集 v3 需要更清晰的
实体标注约定。

```bash
# 端到端混合路由对比
uv run python scripts/run_choice_ab.py --models qwen3-4b-4bit --hybrid
```

### 数据集 v3：v2 调优的留出泛化检验

`v3.json`（165 cases）是 v2 全部调优成果的留出验证集：公司名与措辞全新
（零重叠）、边界 case 加重（calculation↔data_query、process_guidance↔
compliance_check、account_management 边界）、24% 多工具、实体标注约定成文
（实体=问题涉及的具体业务对象，绝不含被查询的指标；值逐字；不确定不标）。
v2 拟合的温度与工具阈值**原封不动**用于 v3——这是生产参数泛化性的直接检验。

| metric | v2 生成式 | v2 hybrid | v3 生成式 | v3 hybrid（v2 参数） |
|---|---:|---:|---:|---:|
| intent acc | 91.1% | 95.9% | 86.1% | **94.5%** |
| domain acc | 65.0% | 69.1% | **68.5%** | 67.9% |
| stage acc | 74.0% | 75.6% | **85.5%** | 81.2% |
| entity EM | 22.8% | 26.0% | **34.5%** | 27.3% |
| tool EM | 79.7% | 80.5% | **80.6%** | 74.5% |
| STRICT | 8.1% | 10.6% | **17.0%** | 10.9% |
| avg ms | 2091 | 5304 | 2064 | 5087 |

泛化检验的结论（负结果为主，但都有信息量）：

1. **单选直读的优势泛化**：intent 在 v3 上仍 +8.4 分（94.5% vs 86.1%），
   读出方法的判别优势是真实的。
2. **strict 优势不泛化**：v2 参数下 hybrid 在 v3 上反而落后（10.9% vs
   17.0%）。两个原因：(a) **标注约定质量是一阶因素**——v3 更干净的实体
   约定让生成式的 entity EM 从 22.8% 跳到 34.5%（hybrid 只到 27.3%），
   标注质量的收益大于路径选择的差异；(b) **温度/阈值不跨数据集迁移**，
   工具判定在 v3 上重拟合（T×τ 离线扫描）也只能到 EM 0.758，v3 的多工具
   混合形态下生成式仍领先。
3. **生产化必须逐 workload 重拟合 + 用留出集验证**——这条从推测变成了
   实证结论。
4. hybrid 的不可替代项：intent 直读优势 + 全链路校准置信度（生成式路径
   没有概率输出）。

```bash
# v3 泛化检验复现
uv run python scripts/run_choice_ab.py --models qwen3-4b-4bit --hybrid \
    --dataset enterprise-navigator-semantic-router-v1 --version v3 \
    --intent-temperature 5.5367 --domain-temperature 8.9303 \
    --stage-temperature 10.5307 --tool-temperature 8.1951 --tool-threshold 0.95
```

### 延迟优化：stage-major 调度 + 单次主工具读出（2026-09-29）

hybrid 首测 5.3s 后的归因（逐 stage 计时 + cProfile）：**固定开销不存在，
~130ms/次是真实 GPU 算力**（4B × 后缀 token 的前向，lm_head 截尾只省 10ms）；
真正的根因有二：(1) 本机 MLX prefill 实测仅 ~300 tok/s（3.4ms/token），
(2) 逐 case 交错执行使每个 stage 都是不同 prompt 家族，前缀缓存跨 stage
零命中——每个 case 重复付 ~2000 token 全量 prefill。

两个修复（不改模型、不改精度口径）：

1. **stage-major 调度**（runner `output_kind="hybrid"` 默认）：先跑完所有
   case 的同一 stage 再进入下一个，同族 prompt 的 system+定义段跨 case
   复用，每族只剩一次冷 prefill + 每 case ~100 token 后缀；
2. **工具阶段 8 次二元 → 1 次 8 选 1**（`choice_tools8_v1`）：8-way 的
   {argmax} 集合 EM 0.764 / F1 0.889，与 8 次二元（0.745/0.887）打平且
   EM 略胜——binary 找回的第二工具恰好被其误报抵消；第二工具不被该阶段
   恢复（尾部分布无信息），需要第二工具的 workload 用
   `--tools-stage binary`。

v3 实测（165 cases，4B）：

| | 逐 case + 8-binary | 逐 case + 8-way | **stage-major + 8-way** | 生成式 |
|---|---:|---:|---:|---:|
| avg latency | 5087 ms | 6914 ms* | **2545 ms** | 2064 ms |
| tool EM / F1 | 74.5 / 91.1 | 75.8 / 91.1 | **75.8 / 91.1** | 80.6 / 89.1 |
| strict EM | 10.9% | 12.1% | 11.5% | 17.0% |

*该轮读数受同日机器波动影响，仅作趋势参考。精度不受调度影响（domain
因 KV 复用 16-bit 数值效应翻转 2 例，已知行为）。hybrid 与生成式的延迟
差距从 2.5x 缩到 1.2x，且 hybrid 保有校准置信度与 intent 优势。

**第三步：entities 阶段接入共享前缀生成**（provider 新增
`structured_output_shared`——stream_generate 透传 prompt_cache，调用方
自行 LCP+rewind；core 的 generation stage 已切换）：entities 中位延迟
1435ms → 513ms。v3 最终实测（165 cases）：

| | hybrid（stage-major + 8-way + 共享生成） | 生成式全 JSON |
|---|---:|---:|
| avg latency | **1742 ms** | 2064 ms |
| intent acc | **94.5%** | 86.1% |
| tool EM / F1 | **75.8 / 91.1** | 80.6 / 89.1 |
| entity EM | 27.9% | **34.5%** |
| strict tolerant 口径 | 29.7%* | 30.3%* |

*v2 轮次的 tolerant 数字，v3 未重算。**hybrid 首次同时快于生成式
（1742 vs 2064ms），并保有 intent +8.4、tool F1 +2.0 与全链路校准置信度**；
生成式在 entity EM 上仍领先。混合延迟优化全程：5087 → 2545 → 1742 ms
（2.9×），全部无精度损失。

### 逐 workload 校准工作流（2026-09-29）

温度与阈值不跨数据集迁移（v3 泛化检验的实证结论），因此参数上生产前的
最后一步是逐 workload 重拟合。`scripts/calibrate_workload.py` 把它串成
一条命令：

```bash
uv run python scripts/calibrate_workload.py \
    --dataset enterprise-navigator-semantic-router-v1 --version v3
# 已有校准 run 时可跳过 GPU 阶段：
uv run python scripts/calibrate_workload.py --run-id <run_id> ...
```

流程：① 校准 pass——hybrid + binary 工具 stage + 原始 softmax 跑一遍
（logprobs 全量入库，拟合不需要再跑模型）；② 拟合——三个枚举字段温度
（NLL 最小化，70/30 切分 + 留出集 NLL/ECE）+ 工具温度与判定规则/τ
（fit split 上 F1 最优，留出集汇报）；③ 产出可直接粘贴的生产
evaluator_config（primary 工具 stage）与 binary 变体。

验证：在 v2 上端到端重跑，四个拟合值与此前手工拟合**逐位一致**
（intent 5.5367 / domain 8.9303 / stage 10.5307 / tools 8.1951——推理
确定性使同数据同配置的拟合可精确复现）。注意校准 pass 用 binary 工具
阶段（较慢），生产运行用 primary 阶段。

### 路由服务（serving，2026-09-29）

`POST /api/router/route`：问题进、决策出——hybrid 全 stage 执行 + 逐字段
校准置信度。配置来自 `config/router.yaml`（由
`scripts/calibrate_workload.py` 拟合产出，含生效的模型/数据集绑定与拟合
温度；换数据集或模型必须重跑工作流）。serving 无状态：不写 trace、不建
experiment。架构上，stage 执行 / merge / 决策规则下沉到
`slm_lab/core/routing/`（core 只依赖 ports），evaluator、runner、serving
三方共用同一份实现——行为一致性由构造保证而非测试保证。

```bash
uv run uvicorn apps.api.main:app --reload
curl -s localhost:8000/api/router/route -H 'content-type: application/json' \
    -d '{"input": "帮我看一下 Acme 公司本季度的回款金额是多少。"}'
# => {"decision": {"intent": "data_query", "domain": "finance", ...},
#     "confidence": {"intent": {...8 项概率...}, ...}, "latency_ms": ...}
```

已知限制（README 挂账）：8-way 主工具分布饱和（置信恒 ≈1.0），工具字段
需要有意义置信度时用 binary stage；entities 走 chat 不吃前缀缓存；单
question 串行执行，批量调用方应按 stage-major 自行排序（同族 prompt 相邻）。

Web UI：Router 页（`localhost:5173` 顶部导航）——输入问题、查看决策卡片与
逐字段校准置信度条形图。

**流量采集 → 重校准闭环**：router.yaml `log_requests: true`（当前开启）
时，每次 /route 把 问题→决策→置信度 写入 lab 库的 `router_requests` 表
（仅内容，无用户标识；`GET /api/router/requests?limit=N` 或 Router 页底部
查看）。`scripts/annotation_worksheet.py` 补全闭环：

```bash
# 流量 -> 待标注工作表（serving 决策作为 suggested，人工填 expected）
uv run python scripts/annotation_worksheet.py export --limit 500
# 人工标注后 -> 校验并产出数据集新版本（逐字/去重/字段完备检查）
uv run python scripts/annotation_worksheet.py build \
    --worksheet 'data/annotations/worksheet-*.jsonl' --version v4
# v4 上重跑 calibrate_workload -> 更新 config/router.yaml
```

`log_requests: false` 即完全无持久化。校准工作流还提供批量端点
`POST /api/router/route/batch`（≤100 questions，服务内部 stage-major，
大批量吞吐约为逐条调用的数倍）。

## 业务落地

要把这套方法套到新业务（智能业务助手 / 智能表单填写 / 任何封闭枚举识别
任务），照 **[docs/playbook.md](docs/playbook.md)** 执行：适用性判断、
逐步蓝图（词表 → 模板 → 标注 → 校准 → 上线 → 迭代闭环）、实测教训清单、
工具索引。

## 架构约束

1. **依赖方向**：`apps/api → slm_lab.core (ports) ← adapters/evaluators`。Core 不 import 任何 adapter。
2. **Model Registry**：模型（repo/量化/上下文长度/capabilities）全部来自 `config/models.yaml`，代码零写死。
3. **单一驻留模型**：同一时刻最多一个模型持有权重内存，切换模型自动卸载前一个。
4. **指标可缺失**：`PerformanceMetrics` 全字段 Optional，Runtime 不支持即 N/A。
5. **可复现**：Run 持久化 experiment 配置快照、prompt 模板版本与生成参数。
6. **失败可归因**：Error Taxonomy（MODEL_ERROR / TIMEOUT / INVALID_JSON / SCHEMA_ERROR / …）+ 明细。

## 当前里程碑

- [x] M0 — Model Playground（模型注册、MLX Provider、推理 API、基础 Metrics）
- [x] M1 — Benchmark Engine（Dataset、Experiment Runner 1×N、评估器、Trace、对比报告）
  - 首套 Benchmark 已完成：见 `docs/demo-report.md`
- [ ] 未来 — Fine-tuning / LoRA、Entity / ToolRouting / LLMJudge 评估器、Ollama / vLLM Runtime

详见 `docs/architecture.md` 与 `docs/demo-report.md`。
