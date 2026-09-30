# Router API 使用说明（试用版）

语义路由服务：输入一句业务问题，返回结构化的路由决策（业务类型 / 业务域 /
客户阶段 / 主功能 / 实体字段）以及**逐字段校准置信度**。供团队内部试用。

- 服务地址（局域网）：`http://192.168.101.163:8000`
- 交互式文档：**`http://192.168.101.163:8000/docs`**（打开就能直接试，推荐）
- 当前模型：qwen3-4b-4bit（本机 MLX 推理，4B 量化）

## 接口

### 单条路由

`POST /api/router/route`

```json
{ "input": "帮我看一下 Acme 公司本季度的回款金额是多少。" }
```

响应（节选）：

```json
{
  "decision": {
    "intent": "data_query",
    "domain": "finance",
    "stage": "active",
    "candidate_tools": ["query_business_data"],
    "entities": { "company": "Acme", "period": "本季度" }
  },
  "confidence": {
    "intent": { "data_query": 0.998, "...": "8 个选项各一个概率" },
    "domain": { "finance": 0.787, "...": "7 个选项各一个概率" }
  },
  "stage_errors": [],
  "latency_ms": 1742.1
}
```

### 批量路由（推荐）

`POST /api/router/route/batch`，一次最多 100 条，**单条平均耗时约为单条
接口的 1/3**：

```json
{ "inputs": ["问题一", "问题二", "问题三"] }
```

响应为 `{"results": [<同单条结构>], "total_latency_ms": ...}`，`results`
顺序与输入一致。

## 调用示例

curl:

```bash
curl -s http://192.168.101.163:8000/api/router/route \
  -H 'content-type: application/json' \
  -d '{"input": "你的问题"}'
```

Python:

```python
import requests

def route(question: str) -> dict:
    r = requests.post(
        "http://192.168.101.163:8000/api/router/route",
        json={"input": question},
        timeout=30,
    )
    r.raise_for_status()
    return r.json()["decision"]
```

JavaScript:

```js
const route = async (question) => {
  const r = await fetch("http://192.168.101.163:8000/api/router/route", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ input: question }),
  });
  return (await r.json()).decision;
};
```

## 使用须知（重要）

1. **延迟预期**：单条约 2-6s（首次调用模型预热另计 ~12s）；批量请用
   `/route/batch`。这是试用服务，跑在一台 Mac 上，无并发扩容——大批量
   请分批（每批 ≤100 条）错峰调用。
2. **置信度怎么读**：intent / domain / stage 的概率已经过温度校准，
   top1 ≥ 0.9 时基本可信；top1 与 top2 接近说明模型在犹豫，建议人工复核。
   `candidate_tools` 的置信度当前恒 ≈1.0（饱和），**不具备参考价值**。
3. **当前能力边界**（v3 数据集实测）：intent 准确率 ~94%（强）；domain
   ~67%、stage ~81%（一般，请重点人工核对）；实体抽取可能有"多抽"（把
   操作内容误当业务对象）。
4. **当前词表覆盖**：企业导航语义路由（8 类业务意图 / 7 个业务域 / 5 个
   客户阶段 / 8 个功能）。金融信贷专用词表版本在规划中—— 你的真实问法
   现在就可以发过来使用，会被自动采集用于训练下一版。
5. **服务性质**：局域网试用、无鉴权，请勿接入对外流量；服务重启后首次
   请求有 ~12s 模型加载等待。所有请求内容会被记录（仅问题与决策，无个人
   标识）用于效果改进。

## 反馈

发现路由错误的 case 请整条保存（输入 + 期望的业务类型/功能），发给服务
维护人——每一条错误样本都会进入下一版训练数据。
