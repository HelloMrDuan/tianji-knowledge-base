# 婚恋及人生总览已审规则公开编号绑定验收说明

基线：公开仓 #648 正式 `df6d87093d6c2f17138ecac58f34634bb834e528`，tree `3b65e5a72d1f1d6ef5ad59c409b82ef9f4eea405`。本轮仅修公共投影与公共边界诊断，未改场景引擎、命盘算法、已审口径、角色、大运、婚恋拒判或 AI 状态，不开新命理规则。

## 可核实缺陷和范围

- `scenario_engine.py` 当前婚恋年度四柱地支、配偶宫与显式角色配偶星三块产出 `reviewed_rule_ids`。人生总览按自己的既有合同包含无角色婚恋副本，不因人生大运角色自动推断配偶星。
- 旧 `public_projection.py` 的 R 列表注册遗漏该字段，导致事实的 `rule_id` 已映射为响应内 R 编号，但同一事实的规则清单仍是原始 registry 字符串。旧 `scan_public_envelope` 也无法发现此字段。
- `api.py` 的公开场景/领域接口实际调用 `project_execution` 但不调用诊断扫描，所以必须在投影本身处理：合规列表使用同一首次到达 R 注册，不做第二套编号；合法空列表保留；非列表、任一非字符串或仅空白的列表整体剥离而非伪造空清单。其余事实与引用不改。仅此字段在诊断中严格匹配 R、拒绝 E/原值/非法形状/尾部换行，固定错误描述不回显非法值。
- 已审 strength/xiyong registry `phase2_step_id` / `consumed_rule_ids` 等原有例外保留；其他通用规则字段的既有诊断合同不变。原始场景计算及内部审计输出不改。响应内 R 编号没有跨请求固定含义。

## 公开实测

使用公开合成投影夹具及现有 E0359/E0360 Golden 所述事实形状（不是新出生资料计算，不是私有知识、真实 AI 或密封验收），独立验证事实和规则清单采用同一 R 注册及 E 证据引用。精确基线源文件 blob 核验后，只读执行器内存编译候选源，未写仓。新增五个 `tests/test_public_execution_projection_api.py::ReviewedRuleProjectionTests` 方法：

1. `test_romance_reviewed_rule_lists_bind_hit_and_no_hit`：无角色、日支命中/未命中、同一规则绑定和无配偶星块。
2. `test_explicit_role_pairing_reviewed_rules_keep_identity_and_empty_cases`：male 身份同一项 rule_id=None 及关系命中，female 关系命中、无候选、无配对命中；事实和引用深比较、输入不变、重复执行一致。
3. `test_life_roleless_romance_uses_same_registry_as_preceding_yearly`：人生总览前序流年和其无角色婚恋副本共同注册，仍保留命中/空命中及拒判。
4. `test_malformed_reviewed_rule_field_is_withheld_without_fact_loss`：非列表、混合非字符串/空/空白列表，输出严格等于原字段删除时的公共投影，合法空列表保留。
5. `test_reviewed_rule_list_diagnostics_are_strict_and_scoped`：原始值、E、换行、非列表、非字符串、空白等负例；固定诊断不回显原值，合法 R 列表/空列表与已审 registry 例外保持。

旧基线加载新增五方法实际产生 27 个子断言失败、0 错误；候选五方法 5/5。候选另复跑 #648 的公开核心精确 121 项（88 通过、33 既有密封设计跳过、0 失败/错误）；相邻投影 133/133；包含新增五方法、公开边界及婚恋本地呈现 60/60，均零失败/错误，实际候选复跑退出 0。三批存在重叠，不合计唯一测试数。原机未执行；真实后端、全量密封、主干合并和生产部署均未验收。

复验须用候选精确源码与既有独立 pin/锁、受保护离线真实后端及应用/浏览器守卫；用已有审定 Golden 对应男/女/无角色及命中/空命中，另核人生总览同请求来源和证据一致。不得用生产现有版本的响应冒充新候选，也不得复制任何密封材料到未获授权环境。
