# SLM Lab

面向 Small Language Model / Domain-specific Model 的本地评测、实验、数据积累与优化平台。

核心问题：**针对一个确定的业务任务，满足质量要求的最小模型是什么？**（Minimum Capable Model）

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
  evaluators/    structured_output / classification / semantic_router
  adapters/      mlx / ollama(stub) / openai-compatible / storage(SQLite+文件)
apps/
  api/           FastAPI（薄层，只做组装与路由）
  web/           React + TypeScript(strict) + Vite
packages/
  form-runtime/  确定性 Reference Form Runtime（V0.1，30/30 canonical cases）
scripts/         下载模型 / 跑 benchmark / 语义重评 / 失败分析
docs/            架构决策、Benchmark 结论、Form Runtime 语义冻结
```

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
