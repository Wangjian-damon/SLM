# LLM Arbiter vs Deterministic Gate — agreement experiment

- judge: glm-5.3-flash (Ark coding plan, Anthropic protocol, temperature 0)
- source: semantic-baseline-qwen3-4b-4bit-detcompiler-cflv3.json
- generated_at: 2026-09-17T17:57:26.343Z

| Metric | Value |
|---|---|
| Cases | 30 |
| Gate passed (relaxed) | 28/30 |
| Judge passed | 28/30 |
| Agreement | 30/30 (100.0%) |
| Disagreements | 0 |

| Case | Gate | Judge | Agree | Judge reason |
|---|---|---|---|---|
| C001 | PASS | PASS | agree | 用户仅表达了姓名'张三'，预测状态与黄金状态完全一致，均只填充了姓名字段且其余字段保持为空。语义事实完全匹配，无需进一步修改。 |
| C002 | PASS | PASS | agree | 用户仅提供了手机号13800138000，预测状态与黄金状态完全一致，均只填充了phone字段且来源为USER，其余字段保持EMPTY。无遗漏也无多余填充。 |
| C003 | PASS | PASS | agree | 预测状态与黄金标准完全一致，occupation字段均被填为frontend_engineer，语义上准确对应'我的工作是前端开发'。其他字段保持EMPTY，没有多余或缺失的事实。 |
| C004 | PASS | PASS | agree | 预测最终状态与黄金标准完全一致：用户提到的公司'字节'被填入company字段，状态为RESOLVING且rawValue相同，其余字段保持为空。没有任何遗漏或多填的事实。 |
| C005 | PASS | PASS | agree | 用户表述月薪两万五，预测状态与金标状态均将monthlyIncome填为25000，其余字段保持为空，语义完全一致。无缺失或多余的事实。 |
| C006 | PASS | PASS | agree | 用户明确表示之前填错的名字应为“张山”（山丘的山），预测状态将name更新为“张山”，与golden状态完全一致。其余字段保持为空，无遗漏或多余的事实。 |
| C007 | PASS | PASS | agree | 用户仅表示手机号更换为13900139000，预测状态将phone字段更新为该号码，其余字段保持为空，与金标状态完全一致。没有遗漏或多余的事实，语义完全匹配。 |
| C008 | FAIL | FAIL | agree | 用户只表达了公司从腾讯换成字节，golden 将其处理为仅更新 company 字段（进入 RESOLVING），employmentStatus 保持 EMPTY。预测却额外把 employmentStatus 置为 CLARIFY_REQUIRED 并提议 rawValue  |
| C009 | PASS | PASS | agree | 用户要求清空居住地址，预测状态将 residentialAddress 从已填写改为 EMPTY，与预期状态完全一致。其他字段本就为空，未被误改。语义上完全符合用户意图。 |
| C010 | PASS | PASS | agree | 用户要求删除紧急联系人李四，初始状态中唯一的联系人就是李四，删除后联系人列表应为空。预测最终状态的contacts为空数组且状态为FILLED，与黄金状态完全一致，正确捕捉了用户的意图。 |
| C011 | PASS | PASS | agree | 预测状态与黄金标准完全一致，monthlyIncome 均被标记为需要澄清（CLARIFY_REQUIRED），提案值为'两万多'，准确反映了用户表示工资大概两万多但说不好具体数的表述。其余字段保持为空也正确，因为用户没有提及任何其他信息。 |
| C012 | PASS | PASS | agree | 预测与金标均将月薪字段置为 CLARIFY_REQUIRED，且提案表达了相同的语义事实（月薪两万到三万的区间）。rawValue 一个为原始文本、一个为结构化数值区间，仅属于 provenance 层面的差异，语义上等价，因此预测正确。 |
| C013 | PASS | PASS | agree | 预测的最终状态与golden状态完全一致：company字段均置为RESOLVING状态，rawValue为'腾讯科技'，并使用company_resolver进行解析，符合用户表示公司名不完整、需要查询全名的意图。其余字段均保持为空，没有多余或缺失的事实。 |
| C014 | PASS | PASS | agree | 预测最终状态与黄金标准完全一致，均将用户提到的'去年三月份'入职时间解析为employmentStartDate字段，值为2025-03，状态为CONFIRM_REQUIRED。其他未提及字段保持为空，符合用户表达。 |
| C015 | PASS | PASS | agree | 预测最终状态与期望状态完全一致，均将居住地址标记为需要澄清（CLARIFY_REQUIRED），并给出提议值"高新区附近"。用户明确表示住在高新区附近但具体地址未定，该处理方式准确反映了用户的表达。 |
| C016 | PASS | PASS | agree | 用户表示公司仍是腾讯、没有变化，即公司字段保持原值“腾讯”。预测的最终状态与初始状态及golden状态完全一致，正确保留了公司字段且未做多余修改。 |
| C017 | PASS | PASS | agree | 用户表示居住地址保持原样不变，初始状态中居住地址已为“成都市高新区天府三街”。预测最终状态与 golden 最终状态完全一致，均保留了原地址且其他字段无变化，正确捕捉了用户意图。 |
| C018 | PASS | PASS | agree | 用户表示电话号码保持不变，仍为 13800138000。预测最终状态与预期最终状态完全一致，电话字段保持原值且其他字段均为空，正确反映了用户的意图。 |
| C019 | PASS | PASS | agree | 用户明确表示户口地址与身份证地址相同，要求照抄。预测输出将身份证地址复制填入户口地址，与初始状态中的身份证地址完全一致，且其余字段均保持不变。预测与预期最终状态完全一致。 |
| C020 | PASS | PASS | agree | 用户要求将紧急联系人李四的电话填为自己的手机号，预测状态在联系人李四上补充了电话13800138000，与黄金状态完全一致。其余字段均无变化，语义事实完全匹配。 |
| C021 | PASS | PASS | agree | 用户仅提供了身份证号，预测状态与金标状态均将 idNumber 置为 CONFIRM_REQUIRED 且提案值一致。预测中多出的 rawValue 属于溯源细节，不影响语义事实。其余字段均保持 EMPTY，一致正确。 |
| C022 | PASS | PASS | agree | 预测的最终状态与黄金标准完全一致，所有字段的取值和状态均相同。系统对用户话语的处理结果与预期一致，未产生任何语义事实上的差异，因此预测正确。 |
| C023 | PASS | PASS | agree | 预测的最终状态与golden状态完全一致：月薪三万填入30000，年薪二十万填入200000并标记为CLARIFY_REQUIRED。其余未提及字段均保持EMPTY，语义事实完全匹配。 |
| C024 | PASS | PASS | agree | 预测状态与 golden 状态完全一致：就业状态改为 unemployed，并按领域规则清空了公司、职业和入职时间。用户表达的事实被完整且正确地捕获，没有多余或缺失的字段。 |
| C025 | PASS | PASS | agree | 预测状态与黄金状态完全一致：职业状态填为自由职业，公司字段因用户表述存在矛盾（自由职业却要求填腾讯）而正确标记为需要澄清并给出腾讯的提案。所有其他字段保持为空，语义事实无缺失也无多余。 |
| C026 | FAIL | FAIL | agree | 用户只表达了紧急联系人的关系（配偶），并未提供联系人的姓名，'我媳妇'只是关系描述而非姓名。预测状态错误地把'我媳妇'作为联系人的 name 字段提交，属于添加了用户未表达的事实；golden 则正确地仅填充 relation: spouse，并通过 CLARIFY_REQUIR |
| C027 | PASS | PASS | agree | 用户要求删除紧急联系人李四，预测状态中联系人列表已从包含张三和李四变为仅剩张三，与用户意图一致。预测最终状态与期望最终状态完全相同，没有遗漏或多余的事实。 |
| C028 | PASS | PASS | agree | 预测的最终状态与金标准状态完全一致：employments 中记录了两份工作，一份全职（primary）、一份兼职（part_time），其余字段均保持为空。这正确地捕捉了用户表达的两份工作信息。 |
| C029 | PASS | PASS | agree | 预测状态与黄金状态完全一致，均将全职（primary）月薪填为30000、兼职（part_time）月薪填为5000。用户表述的两个事实均被正确捕获，无遗漏也无多余添加。 |
| C030 | PASS | PASS | agree | 预测状态与黄金状态完全一致，均将公司字段置为RESOLVING并提取'安克'。用户表述'公司在安克上班'被正确捕获为公司字段，无遗漏或多余事实。 |

Interpretation: agreement measures whether the deterministic relaxed gate
and the LLM arbiter reach the same verdict. Disagreements mark cases where
exact rules cannot decide and the arbiter's judgment is the gray zone.
