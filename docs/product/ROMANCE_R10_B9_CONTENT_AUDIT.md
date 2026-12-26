# 桃花姻缘 R10/B9 已审内容展示断链审计（非新规则）
审计基线 d8e0c7fcb1503114c2a39467ac57f1a0afeda6cc。独立只读检查、公共 fixture/projector 与真实 Chromium，未触密封、生产、AI、私有数据。不是任务台账，未改产品。避免重做 .96 八字首屏、.97 配偶星位置配对或 .99 人生主题展开。

## 发现1：R10 原局与流年全四柱结构实际返回，却在桃花专业页面被遗漏
- `scenario_engine.py:1789-1847,1913-1919` 正式 `annual_branch_relations` 明确保留四柱各1行，包括未命中 none；`natal_relations` 为已审五合/六合/害/冲/三合及夫妻宫；`target_year.flow_stem_ten_god` 是同一十神事实。独立的 `spouse_palace_year_relations` 仍仅日支一对。 `romance_presentation.py:562-660,715-845` 已组装关系摘要。R10 TJ-031.25/E0433 是既有已审事实投影，规则 `bazi.phase2.{stem_five_combinations,branch_six_harmonies,branch_six_harms,branch_six_clashes,branch_triple_harmonies}` 及 `bazi.scenario.annual_branch_relations` 见 `docs/product/KNOWLEDGE_CAPABILITY_MAP.md:1631-1646`（C来源《钦定协纪辨方书》，Golden bazi.relations-core / expanded）；非新增红鸾、刑、合化效力。
- 原实际返回的四 `romance_presentation` section ID（`romance_presentation.py:134-138`）：peach_blossom_spouse_star_palace、natal_marriage_structure、dayun_liunian_linkage、fact_linkage。前端 `RomanceStructurePage.tsx:332-334` 选 **xianchi, spouse_palace, target_year_activation**，完全不相交；`PresentationBlocks.tsx:309-313` 无匹配返回null。ConclusionCard只读summary/basis不读事实行（`presentation.ts:313-336`）。320余行后的专用板块仅读年/日双咸池、日支一对、已修位置级配偶星、原局四柱藏干十神和现有年度摘要；没有读取全四柱 `annual_branch_relations` 或 `natal_relations`。不要仅改旧 section IDs 后倾倒重复事实或原文中“合化”误导。
- 实跑 `test_tj0425_quality_wiring.RomancePresentationWiringTests`、`test_tj0427_romance_presentation.RomancePresentationLocalTests`、`test_tj0444_b8b9_fact_layer.B9FactLinkageTests`，**27通过+1预期密封跳过**。未运行密封/实际生产。
- 复现 fixture：从 `RomancePresentationWiringTests()._envelope(), _natal_relations(), _annual_branch_relations()` 取原公共合成数据；补真实形状的显式无命中年柱卯/时柱午两行。原局己卯、丁丑、甲子、庚午，2026丙午，格式经实际 `build_romance_presentation` 和 `project_execution`（envelope 添加空 evidence/rule_matches/trace/warnings，非密封实际预测）。公开结果确实保留 4个原局事实（五合1、六合1、害1、冲1、三合0），流年四行 `[none,harm,clash,none]`，流年天干食神，2026 与月支丑六害、与日支子六冲。现专用UI只展示后者日支。
- 实际 Chromium 使用上述**公开 projector 结果**替换 loopback 场景响应，以完全等同于d8e0c7fc的桃花源码（checkout aec66399 相较 d8e0c7fc，上述相关7文件差异零，.106仅改事业页；未改桃花）。在390×844传统入口填示例提交、公开和专业详解分别读DOM：两种模式均有年/日咸池、日支六冲；**服务端展示区count=0，年干/日干五合、月支/时支六害、流年核对4对、流年天干十神四项均不出现**。这是真实浏览器的公共合成数据可见性反例，不冒充真实密封排盘。
- 边界负例：同原局2028戊申（偏财），两咸池均未命中、夫妻宫空，四柱四行均none；真实公共builder+projector保留四个none并显示“共核对 4 对；未命中已审成对规则”。缺失annual block则没有该条事实，不能视为四个none。pairs_checked=3由builder拒绝，但直接伪造已构造完成的 raw annual block（3对、未知分支、fortune关系）仍能经过公共 projector，故新增展示必须独立验证返回形状/身份：四柱唯一、顺序/位置、与本次 natal branch/flow branch 一致、类型白名单none/harmony/harm/clash（以实际引擎名为准）、none无rule/evidence/配属、已审关系行有对应引用或明示证据未返回、不从无数据推零。原局各类只按已返回组、逐列验证与自身四柱核对，不重新查表，不把传统配属解释为合化成功。raw malformed拒绝全部或对应组，不 silently filter。

## 发现2：同一缺失展示区还掩盖 B9 presence-only 真实状态（关联修复范围）
`scenario_engine.py:1670-1728,1934` 同请求原有装配，仅报告 strength/pattern/xiyong computed 或 not_computed，以及 dayun assembled/not_assembled（不含实际推理/盘）；`romance_presentation.py:847-921` 已有完整4项状态事实及并列边界。公开 `project_execution` 合成正例明示“大运事实：已计算（8 运序列）；……本页只报在场与否”。旧页 :285/491/503 固定称“本场景不计算大运/不在计算范围”，即使后端返回assembled；ConclusionCard总数不能辨具体项。最小改法是转述本次已返回的4项状态及说明（严格验证、缺席未计、computed非命理裁定）；若不装配明确该次未计算，无权补全。固定语句改为“本页不展开大运时间轴/不作大运-婚姻联动”，区别后端presence已算和结果未展示。不增加八字档案、真实大运请求或口径。

## 八字基础档案（此次未发现同优先级缺口）
已实核 `BaziProfilePage.tsx:1230-1254` 原局完整四柱天干十神及地支藏干十神；:687-760 独立两口径/8运、同原局支复用藏干否则诚实不提供；`DayunTimeline.tsx:228-247` 现有原典与专业 `DayunEvidence` 角色、口径、合成链、规则、校验；`BaziProfilePage.tsx:1538-1545,1623-1660` 五个正式服务端节、专业证据。故不堆新改动（未声称每种研究格局已开放）。职业/人生/合盘也各有另批专项，不能借此添加纳音、十二长生、胎元、红鸾等未审内容。

## 建议原任务后续验收（本次不实施）
只补桃花页两组结构查阅与对应B9状态，复用已有 .105/现有公共C级引文依据；不要改现有 .97 配偶星位置/配对组件、双咸池或日支专用区。前端两模式、360/390/1280、双主题、已审五类原局至少阳性与全空、流年四对逐柱真实值、2026两命中/两none与2028全none、缺字段/畸形/未知关系拒，B9 assembled、不装配、缺失对照；无新增业务计算/AI请求。现有 `romance_reviewed_rule_real.py` 旧样例保持；原可信机至少两真实POST有命中/未命中、实际每柱与公共响应等值及证据，正常与专业可读，旧配偶星测试回归，禁产生婚期/吉凶/效力判断。当前只审计证据，不将候选计为正式能力。
