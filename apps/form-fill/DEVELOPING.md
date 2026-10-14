# 开发说明

## 当前架构

```text
public/index.html + style.css + app.mjs
  → HTTP POST /api/extract { text }
  → src/extractor.mjs → 本机 Ollama /api/chat
  → src/core/contract.mjs 校验
  → src/core/session.mjs 暂存预览
  → 用户确认 → 原子合并至 src/core/engine.mjs 的表单状态
```

模型只负责字段提取。字段校验、预览是否失效、确认和状态变化由确定性代码负责。请求不携带旧草稿，未提及字段必须省略。所有字符串通过 `textContent` 或表单 `value` 显示。

`src/core/engine.mjs` 是从原实验运行时提取的完整源文件快照；本应用只使用独立可编辑的三字段配置，不启用机构规则、插件搜索或收入门槛。保留原运行时的 16 条行为验证，防止工程整理引入变化。历史实验已不作为生产代码来源；后续维护本应用目录。

## 固定基线

- 模型：`qwen3.5:4b-q4_K_M`，无自动回退。
- 提示词：`src/prompts/basic-v1.txt`，SHA256 存在 `fixtures/baseline-v1.json`。
- 推理：`format=json`，关闭思考、温度 0、上下文 4096、输出上限 256 token、15 秒超时。
- 字段：employment 枚举、company 非空字符串（最多 120 字）、income 非负有限数字。
- 测试数据：`fixtures/core-v1.json`，24 条示例输入，共 48 个期望字段。

普通 JSON 输出后进行严格本地校验，不做字符串转数字、删除非法字段或枚举修补。之前 Schema 输出模式曾引入多字段遗漏；本应用不改变已验证的输出方式。

## 如何增加一个表单场景

当前阶段先把**新场景和现有场景区分**，不要直接扩大基线的含义：

1. 明确表单字段、字段类型、允许值、默认口径，以及常见输入例子。
2. 新建一份版本化 fixture，给出期望字段。核心样本优先覆盖单字段、多字段、数字表达和未提及字段保持原值。
3. 为新场景定义提示词版本、字段校验、页面字段和确认行为；检查四处定义的一致性。
4. 先跑离线测试，再做本机串行真实模型评测，最后验证页面预览、确认和手动编辑。
5. 当第二个场景的真实需求明确后，再把重复定义提取成共享表单配置。当前没有预先建设任意表单引擎。

涉及婚姻状态等新字段时，必须明确字段枚举和输入归一化；不要让模型自行增加字段或从无关表述推断。

## 测试与 CI

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run verify
```

离线测试包含预览不写入、部分合并、旧请求失效、手动输入、非法模型结果、服务同源边界、取消、超时及重试；不连接真实模型。`.github/workflows/form-fill.yml` 在 Node 22 的 Linux/macOS/Windows 运行相同检查，实际执行记录见 GitHub Actions。应用内 `.gitattributes` 固定提示词使用 LF 换行，避免 Windows 的 Git 换行转换改变提示词字节和基线摘要。

`npm run evaluate` 是显式的本机模型评测；结果保存在 `reports/`，不能与离线测试或历史成绩混为一谈。不得为了让成绩通过而修改已有样本期望或静默修补输出。

## API 与运行配置

- `GET /api/health`：模型是否安装可用，不保证权重已加载。
- `POST /api/extract`：仅允许 `{ "text": "..." }`；1–2000 字，总请求体上限 10000 字节。
- 400：请求无效；403：非本机同源；415：媒体类型不符；429：正在推理；502：模型或输出错误；504：模型超时。
- 仅 `SIMPLE_FILL_PORT` 可配置监听端口，默认 8788；不能通过请求选择模型或远程推理地址。
- 单进程同一时刻只处理一次推理；取消会向上游传播。没有持久队列、数据库、认证或公网部署支持。

## GitHub 提交范围

当前应用、测试、合成 fixture、npm lockfile、CI 和说明进入 Git。模型权重、`.env`、`reports/`、本机原始推理记录、临时打包文件及 `m3-local-validation/` 不进入 Git。

根目录原有 SLM 平台继续保留，其 Python/MLX 安装和测试使用根 README；运行本应用不依赖它。当前仓库未选择开源许可证，不应将“推送到 GitHub”解释为已经授权公开开源。
