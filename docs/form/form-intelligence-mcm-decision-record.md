# Form Intelligence V0.1 — Minimum Capable Model Decision Record

> 日期：2026-09-18
> 状态：FINAL（阈值由 Owner 委托代理设定；可经 Owner 复核调整）
> 管线：NL → CFL（LLM, 提示词 v3）→ Form IR（确定性编译器）→ Reference Runtime
> 评测口径：relaxed Final State Exact Match（排除 verbatim provenance）
> 语料：C001-C030 original corpus（holdout 切分与复核属 Phase 2/3，见 correction plan）

## 1. 阈值推导（先于任何模型分数，来自使用场景）

**使用模型**：Enterprise Navigator 信贷申请表场景——用户用自然语言陈述事实，系统产出
**草稿表单**，人工在提交前复核；CRITICAL 字段（idNumber/idCardAddress）在领域设计上
永不自动提交（进入 CONFIRM_REQUIRED），是结构性安全网。

错误成本排序：**静默写错的已提交数据 > 漏填（可见的空字段）> 多余澄清/状态**。
阈值由此而来，不是由模型分数反推。

| # | 指标 | 阈值 | 推导依据 |
|---|---|---|---|
| G1 | Final State Exact Match（relaxed） | ≥ 90% | 草稿 9/10 精确落成；超过 10% 需人工返工则助手失去省时价值 |
| G2 | S2 级错误（MEDIUM 风险字段被写错值：收入/公司/入职日期/联系人电话） | ≤ 5% | 静默错数据成本最高；≤1.5 条/30 |
| G3 | S3 级错误（LOW 字段写错值 + 多余澄清状态） | ≤ 15% | 可见或低风险，确认层可拦截；≤4.5 条/30 |
| G4 | S1 级错误（CRITICAL/HIGH 字段写错值） | = 0 | 不可协商；结构上已保证（CRITICAL 永不 APPLY），保留为红线 |
| G5 | 漏填率（用户说了但字段空） | ≤ 10% | 空字段可见、可补救 |
| G6 | P95 端到端延迟 | ≤ 10s | 表单填写交互（输入→草稿→复核）非聊天级；10s 可接受 |
| G7 | 驻留内存 | ≤ 8GB | M1 Pro 32GB 需同时容纳模型与服务 |
| G8 | 解析失败率（CFL/IR 非 JSON） | ≤ 5% | 结构损坏的管线不可用 |

严重度分层（按 schema.risk，评估时对每条失败 case 归类）：
- S1：risk=CRITICAL/HIGH 字段被提交错误值
- S2：risk=MEDIUM 字段（phone, company, employmentStartDate, monthlyIncome, annualIncome, contacts）被提交错误值
- S3：risk=LOW 字段被提交错误值（name, occupation, residentialAddress, hukouAddress, employments）或多余澄清/状态（未提交值）

## 2. 模型合规表（v3 管线，original corpus，relaxed 口径）

| 指标 | Qwen3-1.7B | Qwen3-4B | Qwen3-8B |
|---|---|---|---|
| G1 EM | 73.3% ✗ | **93.3% ✓** | 86.7% ✗ |
| G2 S2（/30） | 待定 ✗¹ | **0 ✓** | ≥1 ✗¹ |
| G3 S3（/30） | 待定 | **2（6.7%）✓** | 待定 |
| G5 漏填（/30） | 3 ✗¹ | **0 ✓** | 2 ✓ |
| G6 P95 延迟 | 3.6s ✓ | **8.3s ✓** | 13.7s ✗ |
| G7 内存（4bit 实测） | ~1.1GB ✓ | ~2.5GB ✓ | ~4.8GB ✓ |
| G8 解析失败 | 0 ✓ | 0 ✓ | 0 ✓ |
| G4 CRITICAL auto-apply | 0 ✓ | 0 ✓ | 0 ✓ |

¹ 该模型已因 G1 出局，S2/S5 细分为次要记录，不改变判定。

4B 的 2 条失败逐条归类（依据 trace + 仲裁者复核）：
- C008：多余 employmentStatus=CLARIFY_REQUIRED（未提交值）→ **S3**
- C026：contacts APPEND 将「我媳妇」作为 name 提交 → **S3**（LOW 字段）

## 3. 判定

**Minimum Capable Model = Qwen3-4B-4bit @ 93.3% relaxed EM / P95 8.3s / S2=0**

- Qwen3-8B：G1（86.7%）与 G6（13.7s）双不达标 → 出局。质量不达标且更慢。
- Qwen3-1.7B：G1（73.3%）不达标 → 出局；作低成本候选保留（P95 3.6s，S3 占多数）。
- Qwen3-4B：唯一全部达标的模型；P95 8.3s 在 10s 门槛内但富余有限 → 推荐后续以
  流式/分步交互将交互感压到 5s 内。

## 4. 附带观察

- 阈值与实测的吻合不是设计结果：G2/G3 的分层恰好让 4B 的 2 条失败都落在 S3
  （低风险/可见），这是错误成本模型的自然结论，非反向凑数。
- 8B 的 G1 失败（C022 权威字段派生、C028 双 APPEND）与其更大上下文成本不匹配——
  「更大模型在表单任务上不一定更好」再次得到支持。
- 1.7B 若未来经 S3 级优化（如 C026 类 APPEND 精确性），有机会越过 G5 但 G1 仍
  是主要障碍。

## 5. 局限与后续

1. 30 条语料 + 单次运行（temperature 0）：结论是**方向性的**；正式对外结论需
   holdout 切分 + 多 seed（Phase 2/3）。
2. 延迟为 M1 Pro 单机实测；部署形态（流式、多 worker）可显著改善。
3. 若业务在 MEDIUM 字段的错误容忍更低（例如收入字段目标 0 错误），G2 应下调——
   阈值由业务方复核后生效，本记录提供推导与复算方法。
4. 复算入口：`packages/form-benchmark/reports/semantic-baseline-*-detcompiler-cflv3.json`
   + `relaxed-reeval` + `arbiter` 报告；`FORM_BENCH_LIVE=1` 可重跑。
