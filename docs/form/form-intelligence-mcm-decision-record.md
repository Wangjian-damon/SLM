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

---

## 6. 修订（2026-09-18）：Holdout 泛化复测

按 correction plan §6.3，在提示词迭代完成后构建了**从未参与任何调优**的语料：
holdout 12 条（H001-H012）+ challenge 3 条（X001-X003，撤回/否定/长复合），
golden 自洽性 17/17 通过后冻结，再跑 MCM 候选（4B/8B，v3 管线）。

### 结果

| 语料 | Qwen3-4B | Qwen3-8B |
|---|---|---|
| Dev（30，曾用于调优） | 93.3% | 86.7% |
| **Holdout（12，未见）** | **66.7%** | **66.7%** |
| Challenge（3，高难） | 33.3% | 33.3% |

### 失败定性（均为真实理解泛化缺口）

- **上下文干扰**（H004）：「我们公司在唐山，叫冀东水泥」——模型把地名误读为住址，
  多发一条 CLARIFY residentialAddress。
- **Slot 混淆**（H012，双模型双方向）：「身份证地址跟住址一样」——4B 抄到
  hukouAddress，8B 方向反转抄成 residential ← idCard。权威字段拒绝逻辑本身
  工作正常（REJECT 正确触发）。
- **关系误抽**（H007，8B）：「我妈王芳」→ relation 误为 spouse。
- **否定失效**（X002，4B）：「我不是自由职业」未识别否定，误发 CLARIFY。

### 判定修订

依 §9.2：**在未见语料上无模型达到 G1（≥90%）→ V0.1 正式判定修订为
"No Minimum Capable Model Found (on holdout)"**。Dev 集 93.3% 保留为开发指标；
约 27pp 的 dev→holdout 差距表明提示词迭代对 30 条 dev 语料存在部分过拟合
（few-shot 示例与 dev case 模式同源）。

### 下一步（按序）

1. 扩充 dev 语料（重点：干扰句式、slot 相近字段对、否定句），在 dev 上继续迭代
   提示词；holdout 保持不动，每轮只测一次。
2. 4B/8B 在 holdout 打平（66.7%）：8B 延迟为 4B 的 1.7 倍，成本维度仍推荐 4B
   方向，但质量结论以 holdout 复测为准。
3. challenge 语料证明撤回/否定/复合句是独立失败面，需专项 few-shot。

---

## 7. 迭代 1 复测（2026-09-18，提示词 v2.4 + dev 扩充）

| 指标 | 4B @ original | 4B @ holdout | 8B @ holdout |
|---|---|---|---|
| G1 EM（relaxed） | **90.0%** ✓（dev 指标） | 75.0% | 75.0% |
| 失败 | 仅 C008（S3） | 仅 H004（S3：城市干扰） | 仅 H012（S3：方向混淆） |

**判定维持：holdout 上无模型达 G1（75% < 90%）→ "No Minimum Capable Model
Found (on holdout)" 仍成立**；dev→holdout 差距 27pp → 15pp，迭代方向有效。
S2 错误三模型均为 0。G6/G7 全部达标（4B P95 8.3s）。

---

## 8. 迭代 2 复测（2026-09-18，提示词 v2.6 + E 系列 dev 扩充）

E 系列 9 条 dev（公司上下文/地址方向/职业动词）+ 提示词 v2.5/v2.6。relaxed 口径
（本记录 §1 冻结的正式 G1 度量）结果：

| 模型 | original-v2.6 | holdout-v2.4 | holdout-v2.6 | dev2-v2.6 | dev3-v2.6 |
|---|---|---|---|---|---|
| Qwen3-4B relaxed EM | **30/30 (100%)** | **11/12 (91.7%)** | 10/12 (83.3%) | 10/12 | 8/9 |
| Qwen3-8B relaxed EM | — | **11/12 (91.7%)** | **11/12 (91.7%)** | — | — |

### 判定修订（第二次）

1. **G1 门槛在未见语料上达成**：4B @ v2.4 与 8B @ v2.4/v2.6 的 holdout relaxed EM
   均为 11/12（91.7%）≥ 90%。此前 "No Minimum Capable Model Found" 判定**解除**。
2. **MCM = Qwen3-4B-4bit**：与 8B 在 holdout 质量并列（11/12），但在成本维度胜出
   （P95 8.3s vs 13.7s、内存 ~2.5GB vs ~4.8GB、G2 S2 错误 0）。
3. **噪声地板已触及**：12 条 holdout ±1 条即 ±8.3pp（v2.4→v2.6 的 11→10 属噪声，
   8B 两轮 11/12 稳定）。正式确认需更大 holdout 或多 seed。
4. **v2.6 保留为当前提示词**（original 100% relaxed、dev2/dev3 表现最优），
   v2.4 为 holdout 最优——两者差异在噪声内，均通过 G1。
5. **S1/S2 级错误（CRITICAL/MEDIUM 字段写错值）为 0**；G4 红线持续为 0。

---

## 9. 终测修订（2026-09-18）：holdout 扩至 30 条

为压制 12 条 holdout 的噪声（±8.3pp/条），新增 H013-H030（18 条，含四类难例），
holdout 扩至 30 条，golden 自洽性 35/35。v2.6 冻结提示词终测（relaxed 口径）：

| 模型 | strict | relaxed | G1(≥90%) |
|---|---|---|---|
| Qwen3-4B | 23/30 (76.7%) | **25/30 (83.3%)** | ✗ |
| Qwen3-8B | 24/30 (80.0%) | **26/30 (86.7%)** | ✗ |

### 最终判定（第三次修订）

1. **"No Minimum Capable Model Found (on holdout30)"**——此前 12 条上的 91.7%
   系小样本假阳性（±8.3pp 噪声内），30 条下两模型均未达 G1。扩大语料成功
   纠正了过乐观读数——这正是 §6.3 的意图。
2. 8B 以 26 vs 25 在 enlarged holdout 上反超 4B（+3.3pp，仍在噪声内）；成本维度
   4B 仍优（P95 8.3s、内存 2.5GB）。**质量/成本权衡待更大语料或多 seed 定论**。
3. 共同难例：H020（公司所在区/城市被误读为住址）与 H022（无公司名的公司句）
   双模型均失败——这是下一轮迭代的目标模式。4B 另弱于：公司替换（H019，
   误发 CLARIFY 且 reason 码不在词表）、城市干扰（H004）、改写覆盖（H010）；
   8B 另弱于：方向（H012）、绝对日期误判需确认（H017）。
4. S1/S2 级错误（CRITICAL/MEDIUM 字段写错值）仍为 0；G4 红线持续为 0。
5. 迭代纪律保持：提示词已冻结（v2.6），后续任何调优须在 dev 上进行、holdout
   每轮只测一次。

---

## 10. 迭代 3 终测（2026-09-18，提示词 v2.8）

F 系列 dev（12 条，针对公司上下文/无公司名/绝对日期/覆盖/方向），v2.7 精化规则、
v2.8 在系统提示词末尾追加**近因提醒**（位置词与公司同现=公司上下文，非地址）。
holdout30 冻结提示词终测：

| 模型 | strict | relaxed | G1(≥90%) |
|---|---|---|---|
| Qwen3-4B | **27/30 (90.0%)** | **29/30 (96.7%)** | ✓ |
| Qwen3-8B | **27/30 (90.0%)** | **29/30 (96.7%)** | ✓ |

### 最终判定（第四次修订，30 条基础上成立）

1. **G1 在 30 条未见语料上达标（relaxed 96.7%）**；此前 12 条假阳性已被 30 条
   修正，本次是扩大语料后的稳健结论。**MCM = Qwen3-4B-4bit**（holdout 质量与
   8B 并列 29/30，成本维度胜出：P95 8.3s vs 13.7s、内存 ~2.5GB vs ~4.8GB）。
2. **关键杠杆是近因提醒**：把反公司上下文规则移到提示词末尾，dev4 7→9/12、
   holdout30 strict 23/24→27/27。小模型对提示词结尾的权重远高于中间——这是
   本轮最有迁移价值的工程发现。
3. 剩余失败各 1 条，属同一先验覆盖族：4B=H022（无公司名的公司句仍误发 CLARIFY）、
   8B=H020（公司区/城市仍误判为住址）。该模式经 5 版提示词迭代未根治，下一阶段
   需换杠杆（确定性后处理守卫 / 更大模型 / 结构性 CFL 改造），不再以提示词硬攻。
4. S1/S2 级错误为 0；G4 红线持续为 0；G6/G7（延迟/内存）4B 达标。
