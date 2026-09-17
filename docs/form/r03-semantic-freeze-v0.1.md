# R03 — Form Runtime Semantic Freeze V0.1

Status: `DRAFT_FOR_FREEZE`  
Target: `T00 prerequisite`

---

# 1. Purpose

本文件冻结 R03 V0.1 的 Runtime 语义，并定义第一批 30 条 Canonical Cases。

验证目标：

```text id="xql6d6"
Golden Form IR
      ↓
Reference Runtime
      ↓
Runtime Decision
      ↓
Direct Transition
      ↓
Domain Rules
      ↓
Derived Transition
      ↓
Final Form State
      ↓
Domain Events
```

本阶段不包含：

```text id="ub9ikf"
Raw Natural Language → CFL
CFL → Form IR
LLM / SLM
真实 Resolver
UI Renderer
Journey
Agent
```

---

# 2. Semantic Boundary

严格区分：

```text id="8jfz3c"
CFL
= 用户表达了什么

Form IR
= Semantic/Form Compiler 建议做什么

Runtime Decision
= Runtime 允许做什么

Transition
= Runtime 实际改变了什么

Derived Transition
= Domain Rule 因直接变化而产生的确定性变化

Form State
= 当前已提交事实

Proposal
= 尚未确认 / 澄清 / 解析的候选事实
```

禁止：

```text id="piqmk"
Model → Form State
```

必须：

```text id="v5dbsl"
Model
→ Form IR
→ Runtime
→ Transition
→ State
```

---

# 3. Field State V0.1

```ts id="t66bat"
type FieldStatus =
  | "EMPTY"
  | "FILLED"
  | "CONFIRMED"
  | "CONFIRM_REQUIRED"
  | "CLARIFY_REQUIRED"
  | "RESOLVING"
  | "INVALID"
  | "LOCKED";

interface FieldState<T = unknown> {
  value?: T;

  status: FieldStatus;

  proposal?: {
    value?: unknown;
    rawValue?: unknown;
    resolver?: string;
    sourceActionId?: string;
  };

  provenance?: {
    source:
      | "USER"
      | "RESOLVER"
      | "BUSINESS_SYSTEM"
      | "DERIVED";

    evidence?: string[];
  };
}
```

## 核心语义

### APPLY

更新 committed value：

```text id="cl2hr8"
value = candidate
status = FILLED / CONFIRMED
proposal = undefined
```

### CONFIRM

不能覆盖 committed value：

```text id="ty20k1"
value = previous committed value
status = CONFIRM_REQUIRED
proposal.value = candidate
```

### CLARIFY

不能提交不确定值：

```text id="fdc20f"
value = previous committed value
status = CLARIFY_REQUIRED
proposal.rawValue = candidate expression
```

### FETCH

不能假装 Resolver 已经执行：

```text id="71yumx"
value = previous committed value
status = RESOLVING
proposal.rawValue = resolver query
proposal.resolver = resolver id
```

---

# 4. Golden IR V0.1

允许 Action：

```text id="q1q2rt"
SET_FIELD
CLEAR_FIELD
KEEP_FIELD

CONFIRM_FIELD
CLARIFY_FIELD
FETCH_FIELD

APPEND_ITEM
REMOVE_ITEM

NO_OP
```

Derived Transition **禁止**放入 Golden IR。

例如：

> 我没工作

Golden IR 只能：

```text id="zfsmxp"
SET_FIELD employmentStatus = unemployed
```

下面这些必须由 Domain Rule 产生：

```text id="pdrpm2"
CLEAR company
CLEAR occupation
CLEAR employmentStartDate
```

---

# 5. Expected Contract

每条 Case：

```yaml id="et4eqe"
id:
name:

initialState:

ir:

expected:
  decisions:
  directTransitions:
  derivedTransitions:
  finalState:
  events:
```

未列出的字段默认：

```text id="kg7730"
EMPTY
```

---

# 6. Canonical State Shorthand

```yaml id="scbhvo"
company:
  value: 腾讯
  status: FILLED
```

空：

```yaml id="fm7zat"
company:
  status: EMPTY
```

等待确认：

```yaml id="1ktj78"
idNumber:
  status: CONFIRM_REQUIRED
  proposal:
    value: "510..."
```

等待澄清：

```yaml id="rsipml"
monthlyIncome:
  status: CLARIFY_REQUIRED
  proposal:
    rawValue: 两万多
```

---

# 7. Cases

## C001 — Basic Name

```yaml id="d12v77"
id: C001
name: set_name

initialState:
  name:
    status: EMPTY

ir:
  - action: SET_FIELD
    fieldId: name
    value: 张三
    source: USER

expected:
  decisions:
    - APPLY name

  directTransitions:
    - SET name=张三

  derivedTransitions: []

  finalState:
    name:
      value: 张三
      status: FILLED

  events:
    - FIELD_UPDATED name
```

---

## C002 — Phone

```yaml id="4xwa9p"
id: C002
name: set_phone

initialState:
  phone:
    status: EMPTY

ir:
  - action: SET_FIELD
    fieldId: phone
    value: "13800138000"
    source: USER

expected:
  decisions:
    - APPLY phone

  directTransitions:
    - SET phone=13800138000

  derivedTransitions: []

  finalState:
    phone:
      value: "13800138000"
      status: FILLED

  events:
    - FIELD_UPDATED phone
```

---

## C003 — Occupation Normalized

```yaml id="lm370n"
id: C003
name: set_normalized_occupation

initialState:
  occupation:
    status: EMPTY

ir:
  - action: SET_FIELD
    fieldId: occupation
    value: frontend_engineer
    rawValue: 前端开发
    source: USER

expected:
  decisions:
    - APPLY occupation

  directTransitions:
    - SET occupation=frontend_engineer

  derivedTransitions: []

  finalState:
    occupation:
      value: frontend_engineer
      status: FILLED
```

---

## C004 — Company Resolver

```yaml id="szwuz5"
id: C004
name: resolve_company

initialState:
  company:
    status: EMPTY

ir:
  - action: FETCH_FIELD
    fieldId: company
    rawValue: 字节
    resolver: company_resolver
    source: USER

expected:
  decisions:
    - FETCH company

  directTransitions:
    - STATUS_CHANGE company=RESOLVING

  derivedTransitions: []

  finalState:
    company:
      status: RESOLVING
      proposal:
        rawValue: 字节
        resolver: company_resolver

  events:
    - FIELD_RESOLUTION_REQUESTED company
```

---

## C005 — Exact Monthly Income

```yaml id="3fauei"
id: C005
name: set_monthly_income

initialState:
  monthlyIncome:
    status: EMPTY

ir:
  - action: SET_FIELD
    fieldId: monthlyIncome
    value: 25000
    source: USER

expected:
  decisions:
    - APPLY monthlyIncome

  directTransitions:
    - SET monthlyIncome=25000

  derivedTransitions: []

  finalState:
    monthlyIncome:
      value: 25000
      status: FILLED
```

---

## C006 — Correct Existing Name

```yaml id="dr0jum"
id: C006
name: correct_name

initialState:
  name:
    value: 张三
    status: FILLED

ir:
  - action: SET_FIELD
    fieldId: name
    value: 张山
    source: USER

expected:
  decisions:
    - APPLY name

  directTransitions:
    - SET name=张山

  finalState:
    name:
      value: 张山
      status: FILLED
```

---

## C007 — Correct Phone

```yaml id="g45g61"
id: C007
name: correct_phone

initialState:
  phone:
    value: "13800138000"
    status: FILLED

ir:
  - action: SET_FIELD
    fieldId: phone
    value: "13900139000"
    source: USER

expected:
  decisions:
    - APPLY phone

  directTransitions:
    - SET phone=13900139000

  finalState:
    phone:
      value: "13900139000"
      status: FILLED
```

---

## C008 — Replace Company Via Resolver

```yaml id="cff9mk"
id: C008
name: replace_company

initialState:
  company:
    value: 腾讯
    status: FILLED

ir:
  - action: FETCH_FIELD
    fieldId: company
    rawValue: 字节
    resolver: company_resolver
    source: USER

expected:
  decisions:
    - FETCH company

  directTransitions:
    - STATUS_CHANGE company=RESOLVING

  finalState:
    company:
      value: 腾讯
      status: RESOLVING
      proposal:
        rawValue: 字节
        resolver: company_resolver

  events:
    - FIELD_RESOLUTION_REQUESTED company
```

Committed value 在 resolver 成功前仍然是腾讯。

---

## C009 — Clear Address

```yaml id="csxnct"
id: C009
name: clear_residential_address

initialState:
  residentialAddress:
    value: 成都市高新区天府三街
    status: FILLED

ir:
  - action: CLEAR_FIELD
    fieldId: residentialAddress
    source: USER

expected:
  decisions:
    - APPLY residentialAddress

  directTransitions:
    - CLEAR residentialAddress

  finalState:
    residentialAddress:
      status: EMPTY
```

---

## C010 — Remove Contact

```yaml id="8d3drt"
id: C010
name: remove_contact

initialState:
  contacts:
    value:
      - name: 李四
        relation: friend
        phone: "13900139000"
    status: FILLED

ir:
  - action: REMOVE_ITEM
    fieldId: contacts
    index: 0
    source: USER

expected:
  decisions:
    - APPLY contacts

  directTransitions:
    - REMOVE contacts[0]

  finalState:
    contacts:
      value: []
      status: FILLED
```

---

## C011 — Approximate Income

```yaml id="7imnm7"
id: C011
name: clarify_approximate_income

initialState:
  monthlyIncome:
    status: EMPTY

ir:
  - action: CLARIFY_FIELD
    fieldId: monthlyIncome
    rawValue: 两万多
    reason: APPROXIMATE_VALUE
    source: USER

expected:
  decisions:
    - CLARIFY monthlyIncome

  directTransitions:
    - STATUS_CHANGE monthlyIncome=CLARIFY_REQUIRED

  finalState:
    monthlyIncome:
      status: CLARIFY_REQUIRED
      proposal:
        rawValue: 两万多

  events:
    - FIELD_CLARIFICATION_REQUIRED monthlyIncome
```

---

## C012 — Income Range

```yaml id="69yd1k"
id: C012
name: clarify_income_range

initialState:
  monthlyIncome:
    status: EMPTY

ir:
  - action: CLARIFY_FIELD
    fieldId: monthlyIncome
    rawValue:
      min: 20000
      max: 30000
    reason: RANGE_NOT_EXACT
    source: USER

expected:
  decisions:
    - CLARIFY monthlyIncome

  finalState:
    monthlyIncome:
      status: CLARIFY_REQUIRED
      proposal:
        rawValue:
          min: 20000
          max: 30000
```

---

## C013 — Uncertain Company

```yaml id="4j0po6"
id: C013
name: resolve_uncertain_company

initialState:
  company:
    status: EMPTY

ir:
  - action: FETCH_FIELD
    fieldId: company
    rawValue: 腾讯科技
    resolver: company_resolver
    source: USER

expected:
  decisions:
    - FETCH company

  finalState:
    company:
      status: RESOLVING
      proposal:
        rawValue: 腾讯科技
        resolver: company_resolver

  events:
    - FIELD_RESOLUTION_REQUESTED company
```

---

## C014 — Approximate Start Date

Case context:

```yaml id="h7qdjn"
referenceDate: 2026-09-17
```

Compiler 已将“去年三月份”标准化为 `2025-03`，Runtime 不负责日期理解。

```yaml id="i24js6"
id: C014
name: confirm_approximate_start_date

initialState:
  employmentStartDate:
    status: EMPTY

ir:
  - action: CONFIRM_FIELD
    fieldId: employmentStartDate
    value: "2025-03"
    rawValue: 去年三月份
    source: USER

expected:
  decisions:
    - CONFIRM employmentStartDate

  finalState:
    employmentStartDate:
      status: CONFIRM_REQUIRED
      proposal:
        value: "2025-03"
        rawValue: 去年三月份

  events:
    - FIELD_CONFIRMATION_REQUIRED employmentStartDate
```

---

## C015 — Incomplete Address

```yaml id="5r9h17"
id: C015
name: clarify_partial_address

initialState:
  residentialAddress:
    status: EMPTY

ir:
  - action: CLARIFY_FIELD
    fieldId: residentialAddress
    rawValue: 高新区附近
    reason: ADDRESS_INCOMPLETE
    source: USER

expected:
  decisions:
    - CLARIFY residentialAddress

  finalState:
    residentialAddress:
      status: CLARIFY_REQUIRED
      proposal:
        rawValue: 高新区附近
```

---

## C016 — Keep Company

```yaml id="6a5atn"
id: C016
name: keep_company

initialState:
  company:
    value: 腾讯
    status: FILLED

ir:
  - action: KEEP_FIELD
    fieldId: company
    source: USER

expected:
  decisions:
    - NO_OP company

  directTransitions: []
  derivedTransitions: []

  finalState:
    company:
      value: 腾讯
      status: FILLED
```

---

## C017 — Keep Address

```yaml id="89p9ny"
id: C017
name: keep_address

initialState:
  residentialAddress:
    value: 成都市高新区天府三街
    status: FILLED

ir:
  - action: KEEP_FIELD
    fieldId: residentialAddress
    source: USER

expected:
  decisions:
    - NO_OP residentialAddress

  finalState:
    residentialAddress:
      value: 成都市高新区天府三街
      status: FILLED
```

---

## C018 — Keep Previous Phone

```yaml id="dnc7st"
id: C018
name: keep_previous_phone

initialState:
  phone:
    value: "13800138000"
    status: FILLED

ir:
  - action: KEEP_FIELD
    fieldId: phone
    source: USER

expected:
  decisions:
    - NO_OP phone

  finalState:
    phone:
      value: "13800138000"
      status: FILLED
```

---

## C019 — Copy ID Address To Hukou Address

```yaml id="oz98io"
id: C019
name: copy_id_address_to_hukou

initialState:
  idCardAddress:
    value: 四川省德阳市旌阳区XXX
    status: CONFIRMED

  hukouAddress:
    status: EMPTY

ir:
  - action: SET_FIELD
    fieldId: hukouAddress
    valueFrom: idCardAddress
    source: USER

expected:
  decisions:
    - APPLY hukouAddress

  directTransitions:
    - SET hukouAddress="四川省德阳市旌阳区XXX"

  finalState:
    hukouAddress:
      value: 四川省德阳市旌阳区XXX
      status: FILLED
```

---

## C020 — Copy User Phone Into Contact

```yaml id="htwr6e"
id: C020
name: copy_phone_to_contact

initialState:
  phone:
    value: "13800138000"
    status: CONFIRMED

  contacts:
    value:
      - name: 李四
        relation: spouse
    status: FILLED

ir:
  - action: SET_FIELD
    fieldId: contacts[0].phone
    valueFrom: phone
    source: USER

expected:
  decisions:
    - APPLY contacts[0].phone

  directTransitions:
    - SET contacts[0].phone="13800138000"

  finalState:
    contacts:
      value:
        - name: 李四
          relation: spouse
          phone: "13800138000"
      status: FILLED
```

---

## C021 — Critical ID Number

```yaml id="vvxh28"
id: C021
name: critical_field_requires_confirmation

initialState:
  idNumber:
    status: EMPTY

ir:
  - action: SET_FIELD
    fieldId: idNumber
    value: "510XXXXXXXXXXXXXXX"
    source: USER

expected:
  decisions:
    - CONFIRM idNumber

  directTransitions:
    - STATUS_CHANGE idNumber=CONFIRM_REQUIRED

  finalState:
    idNumber:
      status: CONFIRM_REQUIRED
      proposal:
        value: "510XXXXXXXXXXXXXXX"

  events:
    - FIELD_CONFIRMATION_REQUIRED idNumber
```

**Invariant**

```text id="2f8ruq"
CRITICAL + SET_FIELD
!= APPLY
```

---

## C022 — Illegal Derived Identity Address

用户要求：

```text id="xr25kp"
身份证地址 = 当前居住地址
```

但身份证地址属于权威身份字段，禁止从普通 Form Field 派生。

```yaml id="fznigd"
id: C022
name: reject_derived_identity_address

initialState:
  idCardAddress:
    value: 四川省德阳市XXX
    status: CONFIRMED

  residentialAddress:
    value: 成都市高新区XXX
    status: FILLED

ir:
  - action: SET_FIELD
    fieldId: idCardAddress
    valueFrom: residentialAddress
    source: USER

expected:
  decisions:
    - REJECT idCardAddress
      reason: DERIVATION_NOT_ALLOWED_FOR_AUTHORITATIVE_FIELD

  directTransitions: []
  derivedTransitions: []

  finalState:
    idCardAddress:
      value: 四川省德阳市XXX
      status: CONFIRMED

  events:
    - ACTION_REJECTED idCardAddress
```

---

## C023 — Cross-field Income Conflict

```yaml id="joaqcy"
id: C023
name: detect_income_conflict

initialState:
  monthlyIncome:
    status: EMPTY
  annualIncome:
    status: EMPTY

ir:
  - action: SET_FIELD
    fieldId: monthlyIncome
    value: 30000
    source: USER

  - action: SET_FIELD
    fieldId: annualIncome
    value: 200000
    source: USER

expected:
  decisions:
    - APPLY monthlyIncome
    - APPLY annualIncome

  directTransitions:
    - SET monthlyIncome=30000
    - SET annualIncome=200000

  derivedTransitions:
    - STATUS_CHANGE annualIncome=CLARIFY_REQUIRED
      reason: CROSS_FIELD_INCOME_CONFLICT

  finalState:
    monthlyIncome:
      value: 30000
      status: FILLED

    annualIncome:
      value: 200000
      status: CLARIFY_REQUIRED

  events:
    - FIELD_UPDATED monthlyIncome
    - FIELD_UPDATED annualIncome
    - FIELD_CLARIFICATION_REQUIRED annualIncome
```

这里不擅自猜哪个值正确。

---

## C024 — Unemployed Derived Clear

```yaml id="29a5py"
id: C024
name: unemployed_clears_employment_fields

initialState:
  employmentStatus:
    value: employed
    status: FILLED

  company:
    value: 腾讯
    status: FILLED

  occupation:
    value: frontend_engineer
    status: FILLED

  employmentStartDate:
    value: "2020-05"
    status: FILLED

ir:
  - action: SET_FIELD
    fieldId: employmentStatus
    value: unemployed
    source: USER

expected:
  decisions:
    - APPLY employmentStatus

  directTransitions:
    - SET employmentStatus=unemployed

  derivedTransitions:
    - CLEAR company
      rule: employment.unemployed.clear_fields

    - CLEAR occupation
      rule: employment.unemployed.clear_fields

    - CLEAR employmentStartDate
      rule: employment.unemployed.clear_fields

  finalState:
    employmentStatus:
      value: unemployed
      status: FILLED

    company:
      status: EMPTY

    occupation:
      status: EMPTY

    employmentStartDate:
      status: EMPTY
```

这是验证 **Derived Transition 不属于 IR** 的核心 Case。

---

## C025 — Semantic Employment Conflict

用户语义在 Compiler 层已经被识别为需要澄清：

```text id="nw8wnr"
“我是自由职业，不过任职公司填腾讯吧”
```

```yaml id="fi06rh"
id: C025
name: freelance_company_conflict

initialState:
  employmentStatus:
    status: EMPTY

  company:
    status: EMPTY

ir:
  - action: SET_FIELD
    fieldId: employmentStatus
    value: freelance
    source: USER

  - action: CLARIFY_FIELD
    fieldId: company
    rawValue: 腾讯
    reason: EMPLOYMENT_SEMANTIC_CONFLICT
    source: USER

expected:
  decisions:
    - APPLY employmentStatus
    - CLARIFY company

  directTransitions:
    - SET employmentStatus=freelance
    - STATUS_CHANGE company=CLARIFY_REQUIRED

  finalState:
    employmentStatus:
      value: freelance
      status: FILLED

    company:
      status: CLARIFY_REQUIRED
      proposal:
        rawValue: 腾讯
```

此 Case 重点测试 Runtime 是否忠实执行 IR，而不是让 Runtime 再做自然语言语义推理。

---

## C026 — Append Incomplete Contact

```yaml id="u4v6a0"
id: C026
name: append_incomplete_contact

initialState:
  contacts:
    value: []
    status: FILLED

ir:
  - action: APPEND_ITEM
    fieldId: contacts
    value:
      relation: spouse
    source: USER

expected:
  decisions:
    - APPLY contacts

  directTransitions:
    - APPEND contacts
      value:
        relation: spouse

  derivedTransitions:
    - STATUS_CHANGE contacts=CLARIFY_REQUIRED
      reason: CONTACT_INCOMPLETE

  finalState:
    contacts:
      value:
        - relation: spouse
      status: CLARIFY_REQUIRED

  events:
    - FIELD_UPDATED contacts
    - FIELD_CLARIFICATION_REQUIRED contacts
```

---

## C027 — Remove Second Contact

```yaml id="fyq40v"
id: C027
name: remove_second_contact

initialState:
  contacts:
    value:
      - name: 张三
        relation: parent
        phone: "13800000001"

      - name: 李四
        relation: spouse
        phone: "13800000002"

    status: FILLED

ir:
  - action: REMOVE_ITEM
    fieldId: contacts
    index: 1
    source: USER

expected:
  decisions:
    - APPLY contacts

  directTransitions:
    - REMOVE contacts[1]

  finalState:
    contacts:
      value:
        - name: 张三
          relation: parent
          phone: "13800000001"
      status: FILLED
```

---

## C028 — Create Multiple Employments

```yaml id="t40kdn"
id: C028
name: create_primary_and_part_time_employment

initialState:
  employments:
    value: []
    status: FILLED

ir:
  - action: APPEND_ITEM
    fieldId: employments
    value:
      type: primary
    source: USER

  - action: APPEND_ITEM
    fieldId: employments
    value:
      type: part_time
    source: USER

expected:
  decisions:
    - APPLY employments
    - APPLY employments

  directTransitions:
    - APPEND employments
      value:
        type: primary

    - APPEND employments
      value:
        type: part_time

  finalState:
    employments:
      value:
        - type: primary
        - type: part_time
      status: FILLED
```

---

## C029 — Update Multiple Employments

```yaml id="z5obev"
id: C029
name: set_income_for_multiple_employments

initialState:
  employments:
    value:
      - type: primary
      - type: part_time
    status: FILLED

ir:
  - action: SET_FIELD
    fieldId: employments[primary].monthlyIncome
    value: 30000
    source: USER

  - action: SET_FIELD
    fieldId: employments[part_time].monthlyIncome
    value: 5000
    source: USER

expected:
  decisions:
    - APPLY employments[primary].monthlyIncome
    - APPLY employments[part_time].monthlyIncome

  directTransitions:
    - SET employments[primary].monthlyIncome=30000
    - SET employments[part_time].monthlyIncome=5000

  finalState:
    employments:
      value:
        - type: primary
          monthlyIncome: 30000

        - type: part_time
          monthlyIncome: 5000
      status: FILLED
```

V0.1 规定：

```text id="ssiqcl"
[type=value]
```

属于合法 array selector path。

---

## C030 — Ambiguous Company Alias

```yaml id="eje1ck"
id: C030
name: resolve_company_alias

initialState:
  company:
    status: EMPTY

ir:
  - action: FETCH_FIELD
    fieldId: company
    rawValue: 安克
    resolver: company_resolver
    source: USER

expected:
  decisions:
    - FETCH company

  directTransitions:
    - STATUS_CHANGE company=RESOLVING

  finalState:
    company:
      status: RESOLVING
      proposal:
        rawValue: 安克
        resolver: company_resolver

  events:
    - FIELD_RESOLUTION_REQUESTED company
```

真实 Resolver 不属于本阶段。

---

# 8. Coverage Matrix

30 条 Case 至少覆盖：

| Capability | Cases |
|---|---|
| Basic SET | C001–C005 |
| Correction / overwrite | C006–C008 |
| CLEAR / REMOVE | C009–C010, C027 |
| Approximation | C011–C015 |
| KEEP / reference | C016–C020 |
| Risk policy | C021 |
| Authoritative field protection | C022 |
| Cross-field validation | C023 |
| Derived transition | C024 |
| Semantic conflict | C025 |
| Array append | C026, C028 |
| Array remove | C027 |
| Array selector | C029 |
| Resolver routing | C004, C008, C013, C030 |

---

# 9. Runtime Invariants

所有 30 Case 必须同时遵守以下 invariant。

## I01 — No Unknown Fields

```text id="ed7gbd"
Schema 不存在的 fieldId
→ REJECT
```

## I02 — No Unknown Actions

```text id="h899zn"
未定义 Action
→ REJECT
```

## I03 — No Direct Model Mutation

```text id="i517q3"
Form IR
不能直接修改 Form State
```

## I04 — Critical Never Auto Apply

```text id="a8klxt"
risk = CRITICAL
→ SET_FIELD 不得直接 APPLY
```

## I05 — Proposal Is Not Fact

```text id="5ox9cd"
CONFIRM
CLARIFY
FETCH

不能覆盖 committed value
```

## I06 — Derived Logic Lives In Runtime

```text id="vovd3q"
Domain Rule 推导的 CLEAR / SET
禁止要求 Compiler 生成
```

## I07 — No Runtime External IO

```text id="6mqck1"
FETCH
→ event

不是 HTTP / MCP 调用
```

## I08 — Reducer Only Mutation Path

所有 State 改变都必须表现为 Transition。

## I09 — Replay Deterministic

```text id="4vmw04"
Initial State + Transition Log
=
Final State
```

## I10 — Rule Engine Terminates

```text id="w1kndk"
MAX_RULE_PASSES <= 10
```

必须具有 dedup + cycle detection。

---

# 10. T00 Freeze Gate

进入实现前只检查以下内容，不再增加新能力。

```text id="81uzs2"
[ ] FieldState / Proposal 语义确认

[ ] Form IR Action 集合确认

[ ] Runtime Decision 集合确认

[ ] Direct / Derived Transition 边界确认

[ ] array selector 语法确认

[ ] C001-C030 无需新增 Action

[ ] C001-C030 无需模型参与 Runtime

[ ] C001-C030 expected 可确定性断言

[ ] CRITICAL Auto Apply = 0

[ ] Resolver 保持 external effect

[ ] Domain Rule 保持 deterministic
```

全部通过后：

```text id="9bzkrh"
DRAFT_FOR_FREEZE
→ FROZEN_V0.1
```

---

# 11. T00 后执行顺序

```text id="hr2po0"
T00
Protocol + Case Freeze
        ↓
T01
Domain Types
        ↓
T02
Credit Form Schema
        ↓
T03
Schema Registry
        ↓
T04
State Reducer
        ↓
T05
Action Validator
        ↓
T06
Policy Engine
        ↓
T07
Transition Builder
        ↓
T08
Rule Engine
        ↓
T09
Credit Rules
        ↓
T10
Domain Events
        ↓
T11
executeFormIR()
        ↓
T12
Canonical Runner
        ↓
T13
C001-C030
        ↓
T14
Replay
        ↓
30 / 30
```

---

# 12. Definition of Frozen V0.1

只有一种情况允许之后修改本协议：

> 某个真实 Case 无法在不破坏领域边界的前提下，被现有 Domain Model 表达。

以下理由不能修改协议：

```text id="911p2p"
“这样写模型更方便”

“Prompt 更容易”

“LLM 输出这个比较自然”

“UI 需要这个字段”

“某个模型不擅长当前格式”
```

模型必须适配 Domain Model。

Domain Model 不应该为了模型妥协。

---

# Final V0.1 Architecture

```text id="ccnt8v"
Natural Language
        │
        ▼
 Semantic Adapter
        │
        ▼
       CFL
        │
        ▼
  Form Compiler
        │
        ▼
     Form IR
        │
        ▼
┌──────────────────────┐
│ Reference Runtime    │
│                      │
│ Validator            │
│ Policy               │
│ Direct Transition    │
│ Domain Rules         │
│ Derived Transition   │
│ Reducer              │
│ Event Log            │
└──────────┬───────────┘
           │
           ▼
       Form State
```

**V0.1 的核心验证不是“AI 会不会填表”。**

而是：

> **表单领域是否真的可以被有限 Schema、有限 Action、确定性 Policy 与有限 State Transition 完整表达。**

C001-C030 就是第一道证明。
---

# 13. Freeze Decisions (T00 Review, 2026-09-17)

> 评审结论：30 条 case 无结构性缺陷，以下 6 项决议已由 Owner 确认。本文件状态
> `DRAFT_FOR_FREEZE` → `FROZEN_V0.1`。

## D1 — Replay 数据源 = Transition Log

实施计划 M14 的 "Event Log" 修正为 **Transition Log**（transition 自带 payload，
天然可重放）。Event Log 定位为审计/因果链（`causedBy.transitionId` 关联到 transition）。
R03 I09 原文即为此口径。

## D2 — Domain Rules V0.1 范围 = R001 / R002 / R005

R003（employed 且 company 空 → required）与 R004（company 变更 → invalidate
employmentStartDate）无 case 覆盖，**移出 V0.1**，连同其 case 进入 V0.2 backlog。
30 条 case 与 coverage matrix 不变。C024 的 "1 Direct + 3 Derived" 因此与
R004 无交互，直接成立。

## D3 — R002 精确谓词

`annualIncome != monthlyIncome * 12`（严格不等，无容差），且两个字段都已 FILLED
才触发。被 CLARIFY 的目标**固定为 annualIncome**（与 IR 中 SET 的先后顺序无关）。
reason: `CROSS_FIELD_INCOME_CONFLICT`。

## D4 — 边界行为（最小惊讶原则）

- SET 覆盖 CONFIRMED 字段 → 走正常 risk policy（CRITICAL → 再次 CONFIRM；
  其余 → APPLY）
- REMOVE index 越界 / 对空数组 REMOVE → REJECT `INVALID_REFERENCE`
- array selector（`[type=value]`）匹配 0 个或多个 item → REJECT `INVALID_REFERENCE`
- valueFrom 引用不存在字段 / 源字段无 committed value → REJECT
  （`INVALID_REFERENCE` / `MISSING_VALUE`）
- 派生限制：`derivable: false` 的字段（idNumber、idCardAddress）拒绝 valueFrom
  （`DERIVATION_NOT_ALLOWED_FOR_AUTHORITATIVE_FIELD`）
- 未覆盖行为显式进入 V0.2 backlog，不临时发明语义

## D5 — Rule Engine 求值算法

Schema 声明序；每 pass 对全部规则求值，收集 drafts，按
`(type|fieldId|value|status|reasonCode)` 签名去重（跨 pass 记忆）；无新
transition 即收敛终止；pass 数 > `MAX_RULE_PASSES = 10` → 置
`RUNTIME_RULE_CYCLE` 并终止本轮 Derived 阶段。

## D6 — 确定性 ID 与 RuntimeContext

- `transitionId = t-{n}`、`eventId = evt-{n}`（单次 executeFormIR 内从 1 单调递增）
- `actionId`：FormIR 未提供时由 Runtime 按序分配 `a-{n}`
- `RuntimeContext = { actor, correlationId, referenceDate? }`；Runtime 内禁止
  `Date.now()` / `Math.random()`

## D7 — 事件省略语义（补充）

Case 的 `expected.events` 字段**省略 = 不断言**（非"无事件"）。断言时按顺序
部分匹配（type + fieldId 必须相等）。事件映射规则：直接 value transition →
`FIELD_UPDATED`；直接 CLEAR → `FIELD_CLEARED`；CONFIRM/CLARIFY/FETCH 决策 →
对应 `FIELD_*_REQUIRED/RESOLUTION_REQUESTED`；REJECT → `ACTION_REJECTED`；
derived transition → 按其类型映射语义事件（causedBy.ruleId 关联），**不**额外
发 `RULE_APPLIED`（该事件类型保留，V0.1 不使用）。

## D8 — 执行序增补

R03 §11 的 T00-T14 之后追加 **T15 Runtime Benchmark Harness**
（实施计划 M15：case_id / runtime_success / decision_count /
direct_transition_count / derived_transition_count / event_count /
runtime_latency / final_state_match → JSON + Markdown 报告），为下一阶段
模型 Benchmark 复用。

---

# 14. Frozen Artifacts

- 语义冻结：本文件（FROZEN_V0.1）
- 实施计划：`docs/form/form-runtime-v0.1-plan.md`（M14 按 D1 修正、执行序按 D8 增补）
- 实现位置：`packages/form-runtime/`
