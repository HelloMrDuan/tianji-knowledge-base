# 事业财运：已公开跨层结构行的可核查内容缺口（独立审计，不是新规则）

审计基线：d8e0c7fcb1503114c2a39467ac57f1a0afeda6cc；所有下列代码、测试文件与本地 checkout 完全一致。未访问密封知识、生产、AI，未修改产品或任务台账。

## 实证

- TJ-031.25 R7、E0433（`docs/product/DETAILED_DELIVERY_BACKLOG_V1.md:203`、`TASK_HISTORY.md:571`）已明确批准**场景级结构事实/条件结论**的后端投影，不批准组合引擎整体公开或跨层效力。E0441 B3-1 A 档是已有综合事实叙述（四 scope 数量、至多三条件结论）；本意见不重复计数叙述、#667 五组原典或 .99 主题事实展开。
- `src/tianji_kb/career_presentation.py:766-921` 的 `natal_luck_linkage` section assembled 时直接添加 `content.scopes`，只三种 scope：流年×原局、大运×流年、大运×流年×原局；每种 `{total,carried,rows}`，上限12，`relation_summary` 另外含大运×原局汇总。未组装为 not_assembled，scopes 缺省而非零；年度喜用等独立事实仍允许出现。
- `scenario_public_wiring.py:310-416,600-623` 清理行：rule_ids/evidence_ids 不在公开行，effect.verdict 恒 null；已审条件标注不等于效力；伪造结论拒绝。允许双边对象，也允许真实三合/方位会组的 null sides + detail.member_sides。只选明确已公开结构事实、已返回双方/成员和期位；不补刑、不推合化、不推实际效力。
- `career_presentation.py:1043-1226` 校验器与 `public_projection.py:391-435,648-651` 精确限域释放 career_presentation。前端 `CareerWealthStructurePage.tsx:1542-1610` 读年度事实、至多12条条件结论，:909-923 已显示每运藏干/原局关系计数；没有读取 scopes。全公开 TSX/TS 源中唯一 relation_summary 读取是 presentation.ts:754 的紧凑统计；无读 scopes。报告已审结构行事实上不可逐项查阅。
- 人生总览 `life_presentation.py:559-571` 将同一事业构造器结果嵌于 themes.career；`LifeOverviewPage.tsx:633-695` 只消费 lines/facts（career sections 实为 content），且此主题不在展开白名单中。已有 .99 八字/桃花主题增强不等于这一结构缺口。优先专业事业页完成，人生总览只在同样有效的 life public envelope 下保留简明入口/摘要，避免把所有原始行堆到总览；其完整公开投影另做相等性测试，不声称已实际密封验证。
- 已有 `test_tj0425_quality_wiring` 公共 `CombinationProjectionTests` + `ConditionalVerdictProjectionTests` + `CareerPresentationWiringTests` 本地 **12/12** 通过。直接执行 `CareerPresentationWiringTests()._linked()`，再实际 `project_execution({'scenario_id':'career','result':{'career_presentation':p},'rule_matches':[],'evidence':{},'trace':[]})`，合成真实构造器结果保留60个总关系统计（大运/原局44）；三范围4/4、10/10、2/2，共16个可核查结构行。例如流年丙午（伤官）与年柱甲辰（劫财），天干五行方向木生火，effect.verdict=null；不是升迁判断。三层两组属于 C5（2026-11-25）只保留结构组、不产生条件结论。空 scope probe：清理器对结构行空列表返回 0/0/[]；无组合 builder 返回 not_assembled 且不存在 scopes。原本真实 fixture 的 sealed tests 未执行。
- 负例：将 assembled content.overall_effect 置伪造非空，公开 projector 丢弃整个呈现（成功拒绝）；将 flow_x_natal.carried 置999，公开 projector 仍保留呈现（nested shape 检查不足，不能直接渲染任意输入）。已有负例伪造 favorable verdict、无 marker 的条件标签拒绝。不能把 malformed 伪装为0，也不能因总计大于截取数而告诉用户全部查到。新 UI 应严格检查状态/允许的三 scope、整数非负、carried===rows.length<=12、total>=carried、row.scope 一致、效力 null、已知 kind、合法层/期位、配对或组成员形状；缺失、畸形时明示未提供可核验行，不渲染任意未绑定文本。

## 最小整改和验收建议

在事业财运「指定流年/原局与大运流年关联」内增加三范围折叠查阅，只展开返回的事实：流年及原局柱名、运序与干支、已审关系类型、跨三层组成员；十神不重新计算，勿将不同运序候选误标同一当期运。数量明确“返回 x/y 条（最多12）”；未装配、返回空组、缺字段、无条件结论及效力未裁定分别表示。不能当作四 scope 完整明细：大运×原局已有每运计数而非同一三范围列表。原典不逐关系发明，因公开 row 丢弃了 rule_refs/evidence_refs，仅保留原公开场景证据的共同入口与结构范围，不给虚假逐行来源。

独立真实浏览器回归：合成正例 4/10/2 行逐项文本等值、组成员 null sides 正向、total>12 仅显示12及剩余数；未组装、0/0/[]、畸形 carried/rows、未知 scope、非null effect 负例；原五组 C 引文/8运/年度边界/移动与桌面/不触发真实AI不回归。原机另以同一请求真实 career assembled/unassembled 两例验证公开 HTTP 值与逐项 UI 一致、守卫无外联，不凭模拟说正式可用。明确：这是现有审定投影的内容补齐候选，不是公开研究原块、不产生个人事业财运判断。
