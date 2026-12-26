# 生活报告已审内容缺口：合盘双方各自原局四组关系

**只审查，未修改产品。** exact31ea2962a655aed4636a5384499ef01bc6c38cd3；实际运行时 checkout 4df86a91ddc332957520316e5627fb1592334964，相关 engine、兼容呈现、projection、页面、presentation helpers、指定测试相对31ea无diff（源码读自 git show 31ea）。仅用公开合成包与公开代码，未读取密封、未改裁定/生产/费用/AI。

## 范围和非重复

- 事业财运返回结构五组各自明藏数、柱位、年度干十神视角、年度支四柱对照、有限旺衰/格局/喜用、首运/8运显式入口、年度区间。CareerWealthStructurePage.tsx 1137–1145,1433–1494,1531–1593,1699–1728 已消费 annual_reading/structure_groups 和五组依据（#667范畴），不重复。事业/财运指数、收入、职业推断及跨层效力仍未审；不能以暗示句填补。
- 合盘已有双方四柱/藏干、日主双向十神、配偶宫、各自三合、显式传统角色的配偶星、咸池双向查表、跨盘4×4、有限各人格局喜用/首运、公开引用；已有4×4不改。合盘大运仅首运，第2–8运未经该页裁定，跨盘三合未定义，婚姻成败/时间/适配度未审。
- **本轮唯一提案**：双方各自原局内四类关系可读查阅（不是两人之间跨柱）。真实已审同一合盘响应中每人有天干五合、地支六合、六害、六冲四表，每条带本人的两个柱位、两干/支，五合/六合可带传统配属元素；当前专业模式只有扁平文本，普通层隐藏，空组被消去，与完整性状态不明确，已有实际知识未有效交付读者。

## 精确链路、来源和权限

1. scenario_engine.py _compatibility() 先两次 include_relations=True，再把 chart_a/b.reviewed_relations 原样交给 build_compatibility_presentation（约3799–3813）；compatibility_presentation.py 153–177 _NATAL_RELATION_KEYS/_natal_relations_block、289–372 _relations_facts；实际 JSON 路径 result.compatibility_presentation.sections[id=relations].facts.natal_relations.person_a/person_b。四键 stem_five_combinations/branch_six_harmonies/branch_six_harms/branch_six_clashes 均为列表；未提供人块则 status=not_provided 和 reason。
2. public_projection.py 397–400、421–438、656–661 验证 scoped compatibility presentation 并重新附着，要求嵌入跨盘矩阵与外部一致；不另算原局。compatibility_presentation.py 898–909 确认人块和四列表存在/类型，并可明确 not_provided。该 gate 未校验列表内部的逐行值（下面负例实证），故新读者不得把畸形行当已核对无命中。
3. 原审定证据：docs/product/KNOWLEDGE_CAPABILITY_MAP.md 1881–1894，bazi.phase2.stem_five_combinations/branch_six_harmonies/branch_six_harms/branch_six_clashes，ziping-structural-v1，C级 bazi.source.xieji-relations《钦定协纪辨方书》卷一·五合、六合、月害条、月建冲相关条，Golden bazi.relations-core / bazi.relations-expanded、tests/test_phase2_bazi.py。这里仅引用已经公开的登记定位，不读原库或引入新古籍。五合/六合传统配属不能叫作已发生合化。
4. _compatibility 3480–3557 关系规则注册及取 evidence，3558–3580 矩阵中 cross-pillar-relation-matrix 声明四现有规则，evidence_ids 为共同来源引用集合；没有仅供单人每条新行的独立 evidence_ids。UI只能显示本次四类共用依据（从该矩阵的已返回合法公开引用实际解析），明确是共用结构规则、非每一原局行的独立引文；缺失则不显示假引用，标为本次未返回可核验短引。禁止用跨盘命中个数替代单人组数/引用空组。
5. CompatibilityStructurePage.tsx 660–727 专门列各自三合及配偶星，但无四组原局表；861–869 PresentationSectionList ids=[relations] factsInProOnly。PresentationBlocks.tsx 293–356 包裹 TechnicalOnly 与 FactsText；presentation.ts 451–473 stringifyFacts 对空数组返回""继而丢行，部分未知 key 原样输出；默认层只可见处置、限制而非各人四组。已有测试 tj-quality-presentation.spec.ts 680–724 专门断言原局关系在 pro 扁平文本能找到，并无普通层定向呈现。

## 本轮实际公开测试证据

- 使用项目钉定 lunar-python==1.4.8 隔离依赖；首次缺依赖导入失败后正常安装，随后执行 PYTHONPATH=src:tests:隔离依赖 python -m unittest test_tj0427_compatibility_presentation.CompatibilityPublicAliasBindingTests test_tj0427_compatibility_presentation.CompatibilityPresentationPlumbingTests -q：20/20 PASS；未调用 sealed integration。已有 tests/test_tj0427_compatibility_presentation.py 526–555 明确 pass-through、empty、absent和malformed，736–761 既有真实密封等值验证（本轮未运行）。
- 调用真实 public_projector project_execution，输入已有公开 _public_alias_envelope + build_compatibility_presentation 的合成包装：A四数组长度[1,1,0,1]及行完全保留；B全空四数组完整保留，不是 not_provided；B absent 单独返回 status=not_provided。两场景现有4个合成 evidence refs均解析、4个rule别名，证明可连接但合成引文绝非真实古籍短引。把四表之一改字符串或删除字段，整个 lifted presentation 被正常剥离。
- 另用同一公开夹具实际四柱 A=甲辰/丙寅/乙巳/甲申、B=乙亥/壬午/丁丑/甲辰 构造与返回柱位一致的测试形状（不是密封计算）；A [0,1,1,1]：日时巳申六合、水配属，月日寅巳六害，月时寅申六冲；B [1,0,1,0]：月日壬丁五合、木配属，月日午丑六害。通过实际 builder/projector，四表逐字等值、两人全部5行与各自返回的柱位及字一致。手工构造仅用于契约检查，不是个人预测。
- 负例补测：数组内 [{"garbage":true}]、未知pillar bogus、无效地支“无”、合法字符但与本人的返回柱干支不符，均仍可通过当前 public projection（list类型门并不验证内部）。所以新阅读组件独立做形状/同一人柱位事实校验，拒绝畸形或不一致，勿静默过滤为0。无需修改算法/公开投影；可参考跨柱既有完整性 guard 的做法而非直接复用跨人匹配。
- Node直接执行 exact31ea presentation.ts 的实际 stringifyFacts（node:module stripTypeScriptTypes，内存加载，零写文件）：有命中时返回英文内部键 natal_relations/stem_five_combinations/pillars/branch_six_clashes 等；B四空组输出""；缺失人块输出"状态：未提供；理由：本次调用未传入该人的公开呈现。"；畸形字符串也输出""。实际证明泛化展示遗漏0组/坏组区别，不是猜测。未声称真实Chromium新功能已完成。

## 建议最小实现与验收（独立下一步）

在合盘同一个报告内增加“双方各自原局关系”阅读区，甲/乙分别四组，组内逐列两柱位置及对应干支，已返回传统配属元素附带明确标签；从返回值转录，**不计算/推断**合化或关系质量。组若被合法提供且完整空[]，“未命中本组已审结构”；人块 status=not_provided 或字段缺/错误则“本次未提供/无法核对”，不说未命中。检查字段类型、标准柱名、不同柱位、同一人返回柱位的干支逐字对应、元素白名单及行的完整性；不从表重算构造新命中，不把未审刑/跨盘三合追加。缺全部 lift如实显示未提供，仍保留正常原报告。现有专业 generic “双方结构关系”可避免重复显示这已具名的四组，但不能删其他事实；现有跨柱证据与两人角色输入不动。

建议独立验收真实Chromium使用上述5行、双人反向、全空、人与组缺、四字段有/无、错误内部行、跨盘命中汙染、源ID缺失/无短引、重复请求/更新；移动桌面正常、无英文内部键、现有4×4与专业层测试保持验证。原可信机再用真实合盘响应与同本人公开排盘逐字相等，仅在现有授权范围内执行，AI关闭且守卫0。未获得批准前止于此审计。
