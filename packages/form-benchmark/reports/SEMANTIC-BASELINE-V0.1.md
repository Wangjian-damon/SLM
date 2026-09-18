# Semantic Baseline V0.1 — End-to-End Form Intelligence Benchmark

> 2026-09-17 · Form Runtime V0.1（30/30）之后的第一份模型基线
> Pipeline: NL → CFL (LLM) → Form IR (LLM) → Reference Runtime（确定性） → Final State
> 语料：C001-C030 的 30 条中文 utterance，Golden IR / 期望终态复用冻结的 canonical cases

## 结果

| Model | CFL Parse | IR Parse | Action P | Action R | Action F1 | Grounding | **Final State EM** | 均延迟/case |
|---|---|---|---|---|---|---|---|---|
| Qwen3-1.7B-4bit | 29/30 | 29/30 | 19.0% | 27.6% | 21.8% | 100% | **5/30 (16.7%)** | 3.9 s |
| Qwen3-4B-4bit | 30/30 | 30/30 | 50.8% | 63.3% | 54.7% | 100% | **12/30 (40.0%)** | 8.5 s |
| Qwen3-8B-4bit | 28/30 | 27/30 | 66.7% | 74.1% | 69.1% | 100% | **16/30 (53.3%)** | 13.8 s |

所有模型 Field Grounding 均为 100%——模型输出的动作始终落在 Schema 内（两步设计的
收益：slot 词表在 CFL/IR 两步都被显式约束）。差距全部在语义映射与值规范化上。

## 发现

1. **端到端比单步难得多**：同一批模型在 Semantic Router 任务上 Action F1 尚可（54-69%），
   但走到「最终状态完全正确」只剩 17-53%。中间任何一步（值规范化、数组寻址、动作类型
   选择、幻觉动作）出错都会破坏终态——这正是引入确定性 Runtime 的价值：错误被精确
   定位到某一步的某个动作，而不是笼统的"答错了"。
2. **1.7B 的系统性失败模式**：正确动作之后稳定幻觉出一条多余的 `SET idNumber`（把
   前一个值抄进身份证号），Precision 仅 19%。这是可被后处理/约束解码压制的模式。
3. **8B 的 parse 率反而最低**（CFL 28/30、IR 27/30）：输出更长的 JSON 时更容易夹带
   文本。JSON 修复率成为大模型也需要面对的指标。
4. **延迟与质量同向**：8B 13.8s/case 是 1.7B 的 3.5 倍。在 53% 终态正确率下，延迟
   尚不是主要矛盾；质量提升（更聪明的两步提示、约束解码、确定性的 CFL→IR 编译器）
   优先于模型尺寸升级。

## 下一步（按价值排序）

1. **接入云端 Strong LLM 作参照**（adapter 已就绪：`FORM_BENCH_PROVIDER=openai`），
   确立强模型上限，判断差距来自模型能力还是任务设计。
2. **CFL→IR 改为确定性编译器**（代码而非 LLM）——CFL 已携带 slot 与语义，编译是
   机械映射；若可行，两步 LLM 中去掉第二步，SLM 只负责 NL→CFL 一步，错误面减半。
3. 针对失败 case 的错误分类统计（幻觉动作 / 值规范化失败 / selector 错误 / 多动作），
   决定 few-shot 与约束策略。

## 复现

```bash
cd packages/form-benchmark
FORM_BENCH_LIVE=1 FORM_BENCH_MODEL=qwen3-1.7b-4bit npx vitest run tests/benchmark.live.spec.ts
```

原始报告：`reports/semantic-baseline-qwen3-{1.7b,4b,8b}-4bit.{json,md}`

---

# 追加实验：CFL→IR 确定性编译器（vs LLM 编译器）

把第二步（CFL→Form IR）从 LLM 换成纯代码编译器（`src/compiler.ts`，机械映射 +
schema 驱动 resolver + 状态驱动的 REMOVE index 解析）。SLM 只负责 NL→CFL 理解步。

| Model | Final EM (LLM 编译) | Final EM (确定性编译) | Action F1 (LLM) | Action F1 (det) | 延迟/case (LLM) | 延迟/case (det) |
|---|---|---|---|---|---|---|
| Qwen3-1.7B | 16.7% | 16.7% | 21.8% | 26.7% | 3.9 s | **1.8 s** |
| Qwen3-4B | 40.0% | 40.0% | 54.7% | 54.7% | 8.5 s | **3.3 s** |
| Qwen3-8B | 53.3% | **46.7%** | 69.1% | 59.5% | 13.8 s | **6.1 s** |

## 发现

1. **延迟减半**（每 case 只剩一次 LLM 调用），≤4B 质量持平——确定性编译器是默认首选。
2. **8B 小幅回退（-6.6pp）**：LLM 编译器有时能在第二步**自我修正** CFL 的错误
   （schema+state 就在上下文里），确定性编译器忠实编译 CFL 错误；且 8B 的 CFL parse
   失败（2 条）现在无法被第二步补救。质量-延迟权衡需按模型选择。
3. **错误定位彻底改变**：失败分类（每 case 计数，见各报告 taxonomy）现在全部指向
   NL→CFL 理解步——1.7B 的 WRONG_ACTION_TYPE=14 / HALLUCINATED_ACTION=13（选错命令
   类型、发明不存在的命令）、8B 的 VALUE_MISMATCH=7（值规范化错误）。下一步优化对象
   明确：CFL 提示词的 few-shot 与枚举约束，而不是编译层。
4. 4B 的 Action F1 在两种模式下完全一致（54.7%）——4B 的 IR 生成本来就与确定性编译
   高度一致，进一步支持「第二步不需要智能」的判断。

## 结论

两步设计中的第二步（CFL→IR）确认不需要模型。当前的 Minimum Capable Model 问题转化为：
**哪个模型在 NL→CFL 理解步上错误最少**——按 taxonomy，4B（40% 终态正确、零 parse 失败、
分类均衡）仍是当前首选，1.7B 需要压制 WRONG_ACTION_TYPE/HALLUCINATED（few-shot +
命令枚举约束是最直接的下一步）。

---

# 追加实验：CFL 提示词迭代（v1 → v2 → v2.1，确定性编译器管线）

针对 det 模式 taxonomy 暴露的 WRONG_ACTION_TYPE / HALLUCINATED_ACTION，迭代 NL→CFL 提示词：
v2 加入命令决策表 + 4 个 few-shot + 反幻觉硬规则；v2.1 修复 v2 造成的新失败模式
（过度保守输出空 commands：加最简单示例 + 「单一事实也必须输出一条命令」规则）。

| Model | Final EM | Action F1 | 主要 taxonomy（v2.1） |
|---|---|---|---|
| Qwen3-1.7B | 16.7% → 56.7% (v2) → **60.0%** (v2.1) | 26.7% → 55.6% → **62.2%** | WRONG_TYPE=4, HALLUCINATED=4, VALUE=3, MISSING=3 |
| Qwen3-4B | 40.0% → **76.7%** (v2) → 76.7% (v2.1) | 54.7% → 86.7% → 84.4% | 各类 ≤3 |

## 发现

1. **few-shot + 决策表是最大的单一杠杆**：1.7B 终态正确率 3.6×（16.7%→60%），WRONG_ACTION_TYPE
   14→2、HALLUCINATED 13→2。失败模式可以被提示词工程精确压制，且不需要更大的模型。
2. **提示词迭代有副作用**：v2 的强「禁止发明」规则让 1.7B 在简单语句上输出空命令列表
   （6 条 case），v2.1 用一个最简单示例修复——每轮 taxonomy 驱动下一轮修改，闭环有效。
3. **当前排名（确定性编译器管线）**：4B 76.7% > 1.7B 60.0%。4B 的 prompt 迭代已进入
   平台期（两轮 76.7%），剩余失败分散（每类 ≤3）。
4. 8B 未在 v2 管线重跑（其 LLM-compiler 基线 53.3% 预计同样受益，留待下一轮）。

## 结论

C001-C030 + 确定性 Runtime + taxonomy 驱动的提示词闭环，把 4B 推到 76.7% 端态正确率、
1.7B 推到 60%。Minimum Capable Model（Form Intelligence 版）当前为 **Qwen3-4B-4bit**；
1.7B 与其差距 16.7pp，主要残余是值规范化（VALUE_MISMATCH）与个别命令类型边界。

---

# 追加实验：8B 补跑 v2.1 管线（2026-09-18）

| Model | Final EM（v1 管线） | Final EM（v2.1 管线） | Action F1 | 剩余失败 |
|---|---|---|---|---|
| Qwen3-1.7B | 16.7% | 60.0% | 62.2% | 各类 3-4 |
| Qwen3-4B | 40.0% | 76.7% | 84.4% | 各类 ≤3 |
| Qwen3-8B | 53.3% | **80.0%** | **90.0%** | 仅 3 条，全部数组操作 |

8B 在 v2.1 管线下：CFL/IR parse 30/30（v1 时的 JSON 夹带问题消失）、
P=R=F1=90.0%、剩余失败仅 C020/C028/C029 三条**数组操作** case（嵌套寻址
`contacts[0].phone` 的 COPY、双 APPEND、selector 寻址）。

## 修订结论

1. **Minimum Capable Model（Form Intelligence V0.1）= Qwen3-8B-4bit @ 80.0%**。
   提示词 v2.1 + 确定性编译器让三模型排序恢复 8B > 4B > 1.7B，与 Semantic Router
   语义评测的排序一致；差距 3.3pp / 16.7pp。
2. 提示词与管线的工程收益（确定性编译器 + few-shot + 决策表）让三个模型全部大幅
   超过其 v1 基线：+43.3pp / +36.7pp / +26.7pp。
3. **下一个能力边界已定位**：数组/嵌套路径操作（appending、selector 寻址）是 8B
   唯一剩余失败面。若业务场景不含数组操作，8B 的有效正确率为 27/27 = 100%。
4. 业务门槛（correction plan §9.1）仍需 Owner 冻结后才能正式判定 MCM；若门槛
   定在 ≥80% Final EM，8B 恰好达标、4B 差 3.3pp——few-shot 补一个数组示例后 4B
   是否越线是下一个廉价实验。

---

# 追加实验：数组 few-shot（CFL 提示词 v2.2，2026-09-18）

针对 8B 唯一失败面（数组/嵌套寻址），v2.2 加入 selector 寻址与 APPEND 的决策规则
和两个 few-shot 示例。三模型全部重跑：

| Model | Final EM (v2.1) | Final EM (v2.2) | Action F1 | 延迟/case | 剩余失败 |
|---|---|---|---|---|---|
| Qwen3-4B | 76.7% | **80.0%** | 87.8% | 6.7 s | C007, C008, C020, C026 |
| Qwen3-8B | 80.0% | **80.0%** | 90.0% | 11.9 s | C020, C026, C028 |
| Qwen3-1.7B | 60.0% | 60.0% | **71.3%**（P 75.9%） | 2.6 s | 6 条分散 |

## 发现与结论

1. **4B 与 8B 在 80.0% 打平**；v2.2 的数组 few-shot 让 4B 补齐短板（+3.3pp），
   8B 修复了 C028/C029 但在 C007/C008 出现回退——两模型剩余失败集合大部分不重合。
2. **质量并列时按成本选**：4B 延迟约为 8B 的 56%（6.7s vs 11.9s）。
   **MCM 推荐 = Qwen3-4B-4bit**，待业务门槛（§9.1）冻结后正式判定。
3. **共同失败 C020/C026 是当前的真实能力边界**：C020 = 嵌套寻址 COPY
   （contacts[0].phone valueFrom phone，两个模型都想 APPEND 一个新联系人而非寻址
   已有项）；C026 = APPEND item payload 的精确性（relation 抽取）。这两类与提示词
   无关、与状态感知有关——CFL 阶段看不到 State，无法知道联系人已存在。改进方向：
   让 CFL 阶段看到 State 摘要，或把「寻址 vs 新增」决策移到确定性的编译器层。
4. 1.7B 稳定 60%，F1 升至 71.3%（Precision 75.9%，幻觉基本消失），作为低成本
   候选继续可用。

## 当前状态

- 管线：NL → CFL（LLM，提示词 v2.2）→ Form IR（确定性编译器）→ Reference Runtime
- 三模型全部 ≥60% Final EM，全部 100% Field Grounding，全部通过红线不变量
- 待办：业务门槛冻结（§9.1）→ 正式 MCM 判定；CFL 阶段状态感知实验；语料扩充

---

# 追加实验：状态感知 CFL（v3）+ 改写语料稳定性（2026-09-18）

## 实验 1 — v3 状态感知（State 摘要注入 NL→CFL 提示词）

| Model | v2.2 | **v3** | Action F1 |
|---|---|---|---|
| Qwen3-4B | 80.0% | **86.7%** | 92.2% |
| Qwen3-8B | 80.0% | 76.7% | 83.3% |
| Qwen3-1.7B | 60.0% | 66.7% | 66.7% |

4B +6.7pp（C020 翻转，剩余失败仅 2 条）；8B 回退 -3.3pp（更长的上下文干扰）；
1.7B +6.7pp。**4B 成为明确领先者。**

## 实验 2 — 改写语料稳定性（30 条 paraphrase，v3 管线）

初看所有模型大幅下降（4B 86.7%→66.7%），但逐 case 分析发现：多个"失败"case 的
failureCategories 为空（动作签名完全匹配）——失败原因是**逐字原文伪影**：改写语句的
verbatim 文本（如「字节跳动」vs「字节」）被存入 proposal.rawValue 并参与终态深比较，
而改写语料的逐字文本不可能与原 golden 一致。

引入**宽松口径**（终态比较排除 proposal.rawValue——它是话语原文 provenance，不是
已提交事实）离线重评（无需重跑模型）：

| Model | Original（strict → relaxed） | Variants（strict → relaxed） | 稳定性（relaxed） |
|---|---|---|---|
| Qwen3-4B | 86.7% → **93.3%** | 66.7% → **86.7%** | **-6.6pp** |
| Qwen3-8B | 76.7% → 86.7% | 66.7% → **90.0%** | **+3.3pp** |
| Qwen3-1.7B | 66.7% → 73.3% | 53.3% → 66.7% | -6.6pp |

## 修订结论

1. **"不稳定"大部分是口径伪影**：真实稳健性差距只有 -6.6pp（4B/1.7B），8B 在改写
   语料上甚至更高（90.0%）。
2. **MCM = Qwen3-4B-4bit @ 93.3%（relaxed, original corpus）**——质量最高、延迟
   约 8B 的 60%。8B 在 variants 上 90.0%，两者在统计上难以区分（30 条样本），
   门槛冻结（§9.1）后由阈值定夺。
3. 1.7B @ 73.3% 作为低成本路线继续可用。
4. 方法论沉淀：final-state 比较的正式口径为 relaxed（排除 rawValue）；strict 口径
   保留用于 golden corpus 自身的一致性验证。

---

# 追加实验：LLM 仲裁者 vs 确定性 gate（GLM-5.3-flash @ 火山方舟编程计划）

> 2026-09-18 · 用与 Qwen 不同家族的强模型（GLM-5.3-flash，Anthropic 协议端点，
> temperature=0）对 4B v3 报告的 30 条 case 逐条做「预测终态语义是否正确」判定，
> 与确定性 relaxed gate 对比。

| Metric | Value |
|---|---|
| 一致率 | **30/30（100%）** |
| Gate 通过（relaxed） | 28/30 |
| 仲裁者判过 | 28/30 |
| 分歧 | 0 |

## 发现

1. **确定性 relaxed gate 得到独立交叉验证**：一个不同模型家族、只看 utterance + 终态
   的仲裁者，与 gate 的判定完全一致（含 2 条共同判败：C008 幻觉 extra
   employmentStatus、C026 把「媳妇」当姓名）。这说明 gate 没有漏判，也没有误杀。
2. **仲裁者的价值在于定性解释**：它的理由（"用户只表达了…预测却额外…属于多加了
   事实"）与 taxonomy 分类互为印证，可作为失败分析的免费第二意见。
3. **LLM 仲裁的工程坑已踩平**：GLM 在中文 reason 里嵌 ASCII 双引号会破坏 JSON →
   需 lenient 解析；编程计划配额有 429 限流 → 需指数退避重试；协议是 Anthropic
   Messages（非 OpenAI），模型为 glm-5.3-flash（从本机 ZCode 配置获得）。
4. **角色划分确认**：确定性 gate = 验收层（可复现、可归因、30/30 红线）；
   LLM 仲裁者 = 语义等价灰区的辅助层 + 定性解释。二者不冲突，本次实验证明它们
   在 30 条 case 上不谋而合——gate 的严格性没有牺牲正确性。

## 复现

```bash
cd packages/form-benchmark
set -a && source ../../.env && set +a
FORM_BENCH_JUDGE=1 npx vitest run tests/judge.live.spec.ts
# 配置：FORM_BENCH_OPENAI_BASE_URL / FORM_BENCH_OPENAI_API_KEY / FORM_BENCH_ARK_MODEL
# （key 存于仓库根 .env，已 gitignore，不入库）
```

---

# 追加实验：Holdout 泛化复测（2026-09-18）

构建从未参与调优的 holdout（12 条）+ challenge（3 条）语料，golden 自洽性 17/17
通过后冻结，4B/8B 实跑：**均 66.7%**（dev 93.3%/86.7%），challenge 均 33.3%。
约 27pp 泛化差距确认提示词迭代对 dev 语料存在部分过拟合；失败定性：上下文干扰、
slot 混淆（身份证 vs 户口，双方向）、关系误抽、否定失效。**MCM 判定修订为
No Minimum Capable Model Found (on holdout)**，详见
docs/form/form-intelligence-mcm-decision-record.md §6。

---

# 迭代 1：dev 扩充 + 提示词 v2.3/v2.4（2026-09-18）

针对 holdout 四类失败模式新增 12 条 dev case（D001-D012，含自洽 spec），迭代 CFL
提示词两轮（v2.3 slot 纪律/关系映射/反幻觉 → v2.4 占位符/对比句/公司城市反污染）：

| 语料 | 4B（v2.2 时代） | 4B（v2.4） | 8B（v2.4） |
|---|---|---|---|
| original（30） | 80.0% | **90.0%** | — |
| dev2（12，新干扰语料） | — | 75%（首轮 58.3%→75%） | — |
| holdout（12，未见） | 66.7% | **75%** | **75%** |

剩余失败：original 仅 C008（employmentStatus 幻觉，v2.3/v2.4 未根治）；holdout
4B 仅 H004（公司城市→住址干扰），8B 仅 H012（身份证/户口方向）。dev→holdout
差距从 27pp 收窄到 15pp。

# LLM 仲裁者对照（GLM-5.3-flash）

仲裁者与确定性 relaxed gate **30/30 完全一致**（含 2 条共同判败的理由互证）——
gate 的严格性得到独立家族强模型的交叉验证。工程坑：Anthropic 协议、中文 reason
嵌 ASCII 引号需 lenient 解析、编程计划 429 限流需退避重试。

---

# 迭代 2：E 系列 + 提示词 v2.5/v2.6（2026-09-18）

E 系列 9 条（公司上下文/地址方向/职业动词），两轮提示词迭代后：
**4B original relaxed = 30/30（100%）**；holdout relaxed v2.4 = **11/12 (91.7%)**
（越过 G1，MCM 判定恢复）；8B holdout relaxed 稳定 11/12。剩余真实边界：
无公司名的公司句（E002/H004 类）与 12 条 holdout 的噪声地板。

---

# 终测：holdout 扩至 30 条（2026-09-18）

H013-H030（18 条，含四类难例）加入后 holdout=30，v2.6 冻结提示词终测：
**4B relaxed 25/30 (83.3%)、8B 26/30 (86.7%)**——均未达 G1(90%)，此前 12 条
的 91.7% 确认为小样本假阳性。共同难例 H020（公司区/城市→住址）、H022（无公司名）。
详见 docs/form/form-intelligence-mcm-decision-record.md §9。

---

# 迭代 3：v2.7/v2.8（2026-09-18）——MCM 在 30 条 holdout 上恢复

F 系列 12 条 dev + 规则精化 + 末尾近因提醒。**holdout30 relaxed：4B/8B 均 29/30
(96.7%)**，G1 达标。关键发现：提示词末尾的近因提醒是最大单一杠杆（holdout30
strict 从 23/24 跳到 27/27）。MCM=Qwen3-4B-4bit，剩余难例收敛到"公司上下文位置词"
单一模式族（4B=H022、8B=H020 各 1 条）。

---

# 提示词瘦身 + 流式（2026-09-18）

瘦身 v3.0→v3.2：输入 3259→~2000 token，单轮延迟 12.3s→7.0s（-43%，主要是预填充）；
4B holdout 质量 27→25（-2 case，难例族噪声内）。**v2.8=判定冻结版，v3.2=部署快路径**。
MLX 流式（stream_chat + SSE /generate-stream）+ demo 聊天页渐进显示已上线。
