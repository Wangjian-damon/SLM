# 工程化交付记录 · 2026-10-14

## 结论与范围

当前版本已整理为可独立安装、检查、测试和运行的三字段本地应用，适合继续迭代表单场景并纳入 GitHub 版本管理。它不是任意表单引擎，也不是已完成公网部署的生产服务。

正式目录：`apps/form-fill/`。保留用户已认可的 Qwen3.5-4B、提示词、推理参数、网页和“预览 → 确认录入”交互。旧实验仅保留在本机。

## 本轮变化

- 将原实验中的页面、提取器、字段校验和会话状态整理为正式应用；运行时源文件随包提供，消除对被忽略的 `dist` 目录和旧实验文件的依赖。
- 增加 `package.json`、lockfile、Node 22 基线和统一命令；没有新增 npm 运行依赖。
- 增加 Node 22 的 Linux/macOS/Windows GitHub Actions 检查。CI 只运行离线语法检查和测试，不下载模型、不调用云端 API。
- 保留历史 24 条核心 fixture 和提示词 digest，提供显式的真实模型评测命令，结果留在忽略目录。
- 增加用户使用说明、开发说明、安装诊断，以及取消、超时、重试和静态资源验证。
- 根 README 增加应用入口；忽略本地旧实验和应用推理报告。

## 已执行验证

| 检查 | 实际结果 |
|---|---|
| `npm run verify`，本机 Node 26.5.0 | 14 个模块语法检查、JSON/提示词 digest 校验、30 项测试通过 |
| Node 22.23.3 运行 `scripts/check.mjs` 和 `scripts/test.mjs` | 同一组检查与 30 项测试通过 |
| 仅复制应用文件至独立临时目录，`npm ci` + `npm run verify` | 通过，不含旧实验目录或根 Python 环境 |
| `npm run doctor` | Node 合格、本机 Ollama 可用、目标模型已安装 |
| 正式包 `npm run evaluate` | 24/24；P50 1.40 秒，P95 1.85 秒；M1 Pro / 32 GiB |
| 正式 HTTP 服务＋真实模型＋会话确认 | 提取三个字段；预览阶段草稿为空；确认后一次合并成功 |
| 新入口浏览器加载 | 页面正常、本地模型可用；既有用户页面未刷新 |
| 页面、样式、浏览器脚本与原认可版本逐字节比较 | 全部一致 |
| 根工程 `.venv/bin/python -m pytest` | 173 通过、8 跳过；MLX 集成测试未启用；2 条现有依赖弃用告警 |
| 候选文件常见密钥模式检查、忽略规则检查 | 未发现匹配；权重、`.env`、旧实验和原始报告均不在候选中 |

首次 GitHub Actions 运行中，macOS/Linux 检查通过，Windows 因 Git 将提示词转为 CRLF 导致摘要不一致而失败。本机以 `core.autocrlf=true` 的独立 Git 检出复现了相同失败；新增应用内 `.gitattributes` 固定提示词 LF 后，同一检出方式的语法检查、摘要校验和 30 项测试通过，不改变提示词或放宽基线校验。修复版本的远程状态见[GitHub Actions 执行记录](https://github.com/Wangjian-damon/SLM/actions/workflows/form-fill.yml)。24 条模型评测是小样本回归，不是所有输入都可靠的保证。

## GitHub 候选范围

本次新改动仅包含：

- `apps/form-fill/**`（不含 `reports/`）；
- `.github/workflows/form-fill.yml`；
- 根 `README.md` 和 `.gitignore`。

整个仓库已有的 SLM 平台源代码和历史 Git 提交继续保留。用户原有 `.zcodeignore` 和 `scripts/probe_capabilities.py` 不混入本次提交候选；旧实验目录没有删除或覆盖。

## 审阅与外部动作

已完成 Standards（代码与工程约定）自查以及会话需求逐项核对，未发现阻止本地运行和纳入版本管理的问题；没有正式 Spec，不能声称通过了正式 Spec 验收。

独立自动审阅未完成：Codex 审阅进程受额度限制，Cursor 未登录，ZCode 本地配置不可用，Claude 只读审阅在 180 秒内没有返回结论。这些尝试均不计为审阅通过。当前建议为 **ready with follow-ups**：可进入私有仓库版本管理，独立审阅仍应补做；不将本轮声明为生产发布验收。

已额外检查当前 `main` 的 46 个提交、505 个独立文件对象中的常见密钥模式，未发现匹配。该检查不能替代全面隐私或安全审计。当前源文件快照约 3 MB；`main` 历史仍含一个约 21.7 MiB 的旧 `packages/form-benchmark/demo/chat.html`，本轮没有修改历史。其他本地引用不在计划推送范围内；只推送确认的 `main`，不使用 `--mirror` 或 `--all`。

用户已单独确认创建仓库、提交并推送。[私有仓库 Wangjian-damon/SLM](https://github.com/Wangjian-damon/SLM) 已创建，工程化提交 `7b2b564` 与原有历史已推送 `main`，远程 SHA 已核对一致；没有创建 PR。本轮继续修复首次 CI 暴露的 Windows 换行问题。仓库尚无开源许可证，推送不代表自动授权公开开源。

## 后续扩展

先选择真实的第二个表单场景，定义字段和常见输入，再增加版本化数据和评测。当前没有为未来任意场景预先重写模型接口、网页或表单引擎。
