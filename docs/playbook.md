# 业务落地手册（Playbook）：语义路由 → 智能业务助手 / 智能表单填写

> 本文是自足的操作手册：不需要上下文，照着做就能把"语义路由 + 直读取出的"
> 方法套到新的业务任务上。所有命令和工具都在本仓库内。
> 方法论依据见 README「直接选项读出」各节；本文只讲"怎么做"。

---

## 0. 先判断：你的任务适不适合这套方法

一个字段能用**直读取出**（快、带概率分布、无格式错误）的条件：

- ✅ 输出是**封闭枚举**（选项清单事先确定，模型只能选不能造）；
- ✅ 选项之间**语义可分**（能用一句业务规则说清两个选项的边界）；
- ❌ 开放值（姓名、地址、自由描述）→ 该字段走**生成**（guided extraction）；
- ❌ 无固定输出结构 → 先做协议设计，再谈落地。

**混合原则**（本项目实测结论）：枚举字段直读 + 开放字段生成，一个服务里
按 stage 组合（见 `slm_lab/core/routing/hybrid.py`）。

---

## 1. 蓝图 A：智能业务助手（业务识别 + 功能导航）

即"用户一句话 → 该走哪条业务线、调哪个功能"。与仓库内已验证的
enterprise navigator 路由同构，换词表即可。

### 步骤

1. **定义封闭词表**（唯一的硬输入，半天）：
   - `intent`：业务意图清单（如：额度查询 / 还款 / 提额 / 展期 / 投诉…）；
   - `domain`：业务域（信贷 / 储蓄 / 理财…）；
   - `stage`：客户阶段（进件 / 审批中 / 还款期 / 逾期…）；
   - `candidate_tools`：功能清单（导航目标，8~20 个为宜）。
   - ⚠️ 每对易混选项写一句**边界规则**（如"提前还款 vs 部分还款：是否
     指定具体笔次"）。定义不清 = 高置信错误（本项目实测教训 #1）。

2. **写 prompt 模板**（复制品在 `prompts/choice_intent_v1.yaml`，
   照抄结构替换词表）：system 含字段定义 + 边界规则 + 1 个防泄漏示例；
   user 含 `{input}` 与 `{options}`。模板改名即版本化（改一个字 = 新文件）。

3. **标数据**：100~200 条真实用户问题 + 人工标注 expected。
   采集用 `config/router.yaml` 的 `log_requests: true` + 
   `scripts/annotation_worksheet.py export`；从零开始也可以直接手写 JSONL。

4. **建数据集**：
   ```bash
   uv run python scripts/annotation_worksheet.py build \
       --worksheet 'your/*.jsonl' --version v1 --dataset-id your-domain-router
   ```

5. **校准**（一条命令，产出生产配置）：
   ```bash
   uv run python scripts/calibrate_workload.py \
       --dataset your-domain-router --version v1 --model qwen3-4b-4bit
   ```
   产出的 `choice_temperature` 填进你的 `config/router.yaml`。
   ⚠️ 温度不跨数据集迁移，换词表/换模型必须重跑（实测教训 #2）。

6. **验收 + 上线**：
   ```bash
   uv run python scripts/run_choice_ab.py --hybrid \
       --dataset your-domain-router --version v1   # hybrid vs 生成式对比
   ```
   通过标准参考：intent ≥90%，tolerant strict 见契约 v1.1；
   之后换 `config/router.yaml` 即服务于 Web 页与 API。

7. **迭代闭环**（上线后常开 `log_requests: true`）：
   采集 → `annotation_worksheet.py export` → 人工标注 → build 出 v2 →
   重校准。每个错误 case 都是下一版的数据。

---

## 2. 蓝图 B：智能表单填写

三个子能力，按序做：

### B1. 表单识别（这句话属于哪张表单？）

- 表单清单是封闭枚举 → **单选直读**，与 intent 同款，是最强形态
  （本项目 94.5%）。
- **表单 ≤20 张**：一个 choice stage 搞定；
- **几十上百张**：两级路由——先识别业务域，再域内选表单，每级都是小而准
  的单选；两级 stage 直接加进 hybrid 的 stages 列表即可。

### B2. 字段级导航（当前在填哪个字段？）

同为封闭单选（表单字段清单），比 B1 还容易。适用于"用户这句话在回答哪个
字段"的场景。

### B3. 字段值整理（自由文本 → 表单字段值）

键封闭、值开放 → **生成**（复用 `prompts/entities_v2.yaml` 的约定结构）：

- prompt 必须写明的三条约定：
  1. 只填**原文明确陈述**的（值逐字摘录，不改写）；
  2. 不确定就**留空**（精度优先——多填比漏填危害大）；
  3. 被询问的指标不是字段值（本项目实测最大错误来源：多抽，教训 #3）。
- 枚举型字段值（城市/产品/是否有房）：可逐字段直读，不必生成。
- 已知边界：8-way/多选项分布饱和（置信恒 ≈1.0），工具/字段置信度参考
  binary stage；KV 前缀复用有 16-bit 数值翻转可能（个案级）。

### 数据与校准

与蓝图 A 完全同一套：真实问法标注 → build → calibrate_workload →
router.yaml。表单场景建议 `log_requests` 常开——真实填法迭代快。

---

## 3. 通用检查清单（每条都是本项目实测教训）

1. 字段定义要写成**业务边界规则**，不是同义词罗列——定义含糊 = 高置信
   分错；
2. **逐 workload 校准**：换数据集/换模型/改词表，必须重跑
   `calibrate_workload.py`；
3. 开放抽取的首要错误是**多抽**：prompt 里"不确定就留空"必须显式写；
4. 二元 yes/no 读出有 **yes 偏置**：要么 argmax+阈值规则，要么改单选
   形态（单选判别显著更强）；
5. 高置信 ≠ 高准确：先看归一化后的 ECE，再决定置信度能不能当阈值；
6. 标注约定（实体键词表、逐字规则）**写进数据集 description**——标注
   质量对指标的影响大于模型路径选择；
7. 服务批量调用走 `/route/batch`（服务内部 stage-major，同族 prompt
   相邻才有前缀复用）；单条 ~2-6s、批量 ~1.7s/条是 4B 单机预期；
8. 每次改 prompt = 新模板文件（版本化），旧实验的可复现性靠这个保证。

---

## 4. 工具索引

| 工具 | 用途 |
|---|---|
| `scripts/calibrate_workload.py` | 一次跑完校准 pass + 温度/阈值拟合 + 产出生产配置 |
| `scripts/run_choice_ab.py` | 任意数据集上 hybrid vs 生成式全指标对比 |
| `scripts/annotation_worksheet.py` | 流量导出为待标注工作表 / 标注后构建数据集 |
| `scripts/fit_choice_temperature.py` | 单独拟合某次 run 的 softmax 温度 |
| `POST /api/router/route(/batch)` | 服务端点（配置来自 `config/router.yaml`） |
| `GET /api/router/requests` | 查看采集的流量 |
| Web `Router` 页 | 交互式试用 + 近期流量查看 |

## 5. 关键文件地图

```
config/router.yaml            # 生效的路由配置（模型绑定 + 各 stage 拟合温度）
prompts/choice_*.yaml         # 各字段直读模板（版本化，改字 = 新文件）
prompts/entities_v2.yaml      # 开放字段抽取模板（含三条约定）
slm_lab/core/routing/hybrid.py # stage 执行 / 决策规则 / 合并（三方共用）
slm_lab/evaluators/           # 评测口径（contract v1.1 见 docs/）
docs/semantic-router-metric-contract.md
docs/router-api.md            # 给调用方的接口说明
data/annotations/             # 标注工作表与产物
```
