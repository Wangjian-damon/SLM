# SLM Lab 架构决策

> M0 (Model Playground) + M1 (Benchmark Engine) 的实施记录。目标问题：**针对一个确定业务任务，满足质量要求的最小模型是什么？**

## 1. 总体结构

```
apps/api (FastAPI 薄层)  ──►  slm_lab.core (ports)  ◄──  slm_lab.adapters / slm_lab.evaluators
apps/web (React+Vite)    ──►  apps/api (HTTP /api)
```

- **core** 零外部运行时依赖：不 import mlx / sqlite / ollama / httpx，也不含任何业务词汇。
- **adapters / evaluators** 实现 core 的端口（Protocol / ABC）。
- **apps/api** 只做组装（依赖注入到 `app.state`）与路由，测试可整体替换任意组件。

依赖方向单一，反向依赖视为架构破坏。

## 2. 端口与适配器

| 端口 (core/ports) | 职责 | 实现 (adapters) |
|---|---|---|
| `ModelProvider` | 统一推理接口 chat/generate/structured_output/health/load/unload | `adapters/mlx`（完整）、`adapters/openai`（最小可用，兼容 vLLM/SGLang）、`adapters/ollama`（stub 预留） |
| `ModelRegistryPort` | 模型注册表读取 | `storage/registry_file`（config/models.yaml） |
| `DatasetRepository` | Dataset 读写与版本管理 | `storage/dataset_file`（JSON 文件 + Pydantic 全量校验） |
| `ExperimentRepository` / `RunRepository` / `TraceRepository` | 实验元数据与结果 | `storage/sqlite`（唯一 source of truth，WAL，迁移脚本版本化） |
| `PromptRenderer` | 模板渲染 | `storage/prompt_file`（prompts/*.yaml，文件名即版本） |
| `ProviderPool` | Provider 生命周期与内存驻留策略 | `factory.ProviderManager` |
| `EvaluatorRegistry` / `Evaluator` | 评估器注册与构造 | `evaluators/structured_output`、`evaluators/classification`；entity / tool_routing 占位未注册 |

关键决策：

1. **模型是配置不是代码**。repo id、量化、context length、chat template 参数全部在 `config/models.yaml`；core 永远不硬编码模型名。
2. **本地模型目录优先**。`MLXModelProvider` 解析顺序：显式本地路径 → `data/models/<model_id>` → HF repo id（需网络）。`scripts/download_models.py` 从 ModelScope 镜像下载（huggingface.co 在当前网络不可直连，ModelScope 全速 15MB/s+）。
3. **单一驻留模型**。32GB 统一内存下，同一时刻只允许一个模型持有权重；`ProviderManager.get_loaded()` 切换模型前自动 `unload()` 前一个。这决定了 Experiment 内多模型必须串行。
4. **SQLite 是唯一 source of truth**；`data/reports/` 只放导出物，`data/models/` 是可再生的下载产物（均 gitignore）。Dataset 是版本化 JSON 文件资产，可 diff 可 review。

## 3. 执行模型（Experiment Runner）

```
Experiment (1 dataset × N models)
  └─ 对每个模型: Run (status: PENDING→RUNNING→COMPLETED/FAILED)
       └─ 对每个 case:
            render prompt → provider.structured_output()
              ├─ 异常 → Trace{error_category, error_message}（TIMEOUT/MODEL_ERROR/…，不中断 Run）
              └─ 成功 → lenient JSON parse（失败归 INVALID_JSON）
                         → Evaluator.evaluate(case, output) → EvaluationResult
            Trace 自包含: case_input/case_expected 快照 + request + response +
            parsed_output + performance + evaluation + error
```

- **Case 级失败不传染**：单 case 异常只影响该 case 的 Trace；只有模型加载失败才将整个 Run 置为 FAILED。
- **可复现**：Run 持久化 config 快照（含生成参数、prompt 模板 id、evaluator 配置）；重复运行产生新 Run，从不覆盖。
- **Trace 自包含**：case 输入/期望随 Trace 落库，Dataset 后续演进不影响历史结果复盘。

## 4. 评估设计

- `StructuredOutputEvaluator`：JSON valid / schema compliance / required fields / 字段类型 / enum accuracy，逐项检查透明记分；失败必带 `ErrorCategory` 与明细。
- `ClassificationEvaluator`：label 抽取（裸字符串或对象字段）+ 可选 classes 白名单；`extra` 记录 predicted/expected 供聚合层计算 precision/recall/F1。
- **Score ≠ 全部**：每个 EvaluationResult 都携带 failure reason；Benchmark 的 accuracy 定义为严格通过率（所有检查项通过），partial credit 在 case 级可见。

## 5. 指标与诚实原则

`PerformanceMetrics` 全字段 Optional：MLX 流式可提供 TTFT / tokens-per-sec / prompt tokens / peak memory；OpenAI-compatible（非流式）TTFT 恒为 N/A。Benchmark 报告中算不出的指标显示 **N/A**，禁止估算（mlx-lm 的 peak memory 单位是 GB，入库前换算为 MB）。

## 6. 已知限制（M1 边界内，接受）

- 实验串行执行（API 层全局锁），无并发跑多个实验 —— 单机内存策略使然。
- Structured output 靠 prompt 约束 + lenient parse，未用 grammar 约束解码；未来可作为 runtime 能力扩展。
- Ollama provider 为 stub；vLLM/SGLang 走 OpenAI-compatible 通道即可接入。
- Classification 的 precision/recall/F1 聚合在 report 层预留（`extra.predicted/expected` 已落库），M1 报告以 strict accuracy 为准。
