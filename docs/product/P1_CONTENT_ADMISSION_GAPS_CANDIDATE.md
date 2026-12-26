# P1 内容补齐准入核查：桃花、紫微、八宅/玄空（2026-12-26）

公开代码核查基线：第五批独立预备 `7b73ecf23932874e2ab6b3471ead87e62541eefc`（前三/四批盘面查阅、.96/.97及.98），不把待验候选写成生产。目的：找一项**已经正式准入却未接用户真实计算**的实质知识；结论：三组目标目前没有确认满足双条件的新增能力。既有客观内容已接线，剩余目标有明确权限或来源阻塞。没有扩大原文、加入未审规则或改动UI/API、私库、台账、原机；未读取密封原本。

## 已核证的三处阻塞（非重复产品矩阵）

1. **红鸾／天喜及天姚**（桃花，既有 TJ-022.2/3 等）。`config/product_requirements.json:bazi-romance` 直接登记为缺口。`scenario_engine.py` 的 romance production_limited 明确依赖 `bazi.phase2.xianchi_lookup`，结果 `release_scope=xianchi_structure_only`；已审年支/日支双查、原局及流年咸池、日支传统配偶宫、显式传统口径财/官杀候选位置、已审六合/害/冲等已接，.97候选真实逐位置展示而非新规则。`romance_presentation.py:_BANNED_SUBSTRINGS` 明含红鸾、天喜，范围条件拒绝其他release_scope；`LIMITATIONS` 说明未组合紫微，不能推断婚期。不能把紫微的安星资料、别体系年支规则、咸池或现代星曜表混成八字的第三种桃花。本轮没有发现公开正式红鸾/天喜计算rule注册或真正响应字段。`tests/test_tj0427_romance_presentation.py` 保留禁止预测、错误scope及匹配偏移拒绝；其中封闭真实演算按现门禁运行，不能由合成mock代替。

2. **紫微星曜／盘内要素**（TJ-030.2、TJ-031.15、.74、.91）。`operations/ziwei_chart.py:compute/chart` 已接六个正式Phase2阶段：命身、五行局、十二宫、十四主星、10辅星、四化（D约定）。现已返回命宫干支、局、星落支、派别、输入边界；.91候选已展示全部真实星宫，不能把重新分组当新知识。`docs/PHASE1_ZIWEI_SOURCES.md` 证明六吉/六煞已有历史术语和原文定位，但明确古籍贪狼水/水木、天同水/水金异述；天魁钺歌「丙丁猪狗」与实现「猪鸡」未决，`operations/ziwei.py:KUIYUE_DISPUTE` 为D/unresolved/partial，且正式aux不含魁钺。壬年「壬梁紫府武」候选未核刊本，软件四化化科左辅的D表不动。火铃/其它未排辅曜没有本次确认的正式Phase2位置规则；不能把12名称术语视为12个已审可执行安星公式。`ZIWEI_GAPS` 大限/流年 candidate_pending_collation、长生方向/庙旺 gap；`operations/ziwei_periods.py` 研究级、有明确非裁决标志，不能直接公开；三方四正也仍缺公开规则。`config/knowledge_sources.json` 的 `ziwei.source.quanshu-phase2` 明示与phase1同底本、C级、不是独立版；`tests/test_tj0426_lane5_ziwei.py` 锁定魁钺/壬年异文无 determination、时序未裁，密封anchor检查仍保留。不可补猜星性、落宫、庙旺或强弱，也不从旧工具读取未审字段。

3. **八宅／玄空**（TJ-030专业风水、.89）。`operations/fengshui_chart.py` 生产已返回山、五行、`trigram/trigram_element`、对山、`period=None`；`fengshui_public.py` 的24山角界已有通过原机的正式查阅，首页/详情已经真实展示卦和五行；`house_trigram()` 只是同一坐山方位→卦的C结构复用，`operations/fengshui_reading.py` 明确 `research_only=True/public=False/ai=False/determination=None`，`FENGSHUI_GAPS.house_fate` 为D/gap，绝不把其作为已审命宅配对或八宅游年。`flying_star_sequence` 顺逆仅D候选算术、需调用方明确给star、`candidate_pending_source`，无玄空宅盘/山向飞星选择规则。`config/knowledge_sources.json:fengshui.source.zhaifa-phase2`（朱旭轮《宅法举隅》清道光）C引文审定每元60、每运20，**只证明长度**；`config/phase2_rule_promotions.json` 明文阻塞 r008 绝对纪元/交运年界，`relative_period` D `production_eligible=False`。不能用1864软件例表认定当前九运，也不能把获审相对长度升级为绝对宅运。`docs/PHASE1_FENGSHUI_SOURCES.md` 还明确蒋大鸿对三合/八宅批评不能解释为被批流派自身定论；仅用现有《地理辨正》C引文「二十四山阴阳不一，吉凶无定」无法推出玄空或八宅吉凶。旧 `test_tj0426_lane5_fengshui.py` 证明研究输出标志与未核历史epoch拒绝，24山真算数据测试原门禁不变。

**实际本地公开测试**：`tests.test_tj0426_lane5_ziwei tests.test_tj0426_lane5_fengshui tests.test_tj0427_romance_presentation tests.test_b014_tools_public tests.test_fengshui_public_facts` 共51/51执行，46通过、5既有明确密封缺失跳过、0失败。只验证公开注册/候选标志/投影与合成模型；不声称新增业务推演已成功。

## 下一批最小独立审源候选（目前只核馆藏元数据和文本定位，未查看全部原图）

**优先：红鸾/天喜两名目的年支对应，限定原著体系。** 已定位万民英《星学大成》卷一“星曜吉凶图例”内《论红鸾天喜》电子索引（[章节定位](https://www.shidianguji.com/zh/book/SK1609/chapter/1m1qptylcjho2)，[四库卷一转录定位](https://zh.wikisource.org/zh/星學大成_(四庫全書本)/卷01)；转录未审，非准入）。[CADAL06066022 四库本卷一~二公共领域书影](https://commons.wikimedia.org/wiki/File:CADAL06066022_星學大成·卷一~卷二.djvu) 为首轮原图校勘候选；第二部[上海图书馆GJ2300963《造命宗镜集》明崇祯三年刻本十二卷](https://commons.wikimedia.org/wiki/File:Shanghai_造命宗鏡集十二卷.pdf)（Commons PD-scan）卷十二是择日系统的待核旁证，按独立体系区分，不能因为相同字面就引入当前八字/紫微。要求两处原图卷页、版次、原图hash、同一术语年支/年界/逆顺明确，审查是否有相反名义或使用条件；12年支×两标签共24项独立核对，拒绝非合法干支及混年界，**仅申请历史查阅**；不把电子索引的“喜事”或星学择日语义变成用户婚缘预测。尚未下载/阅读这些原图、尚未校勘两版、没有正式准入。

紫微次优先魁钺：在现有C登记精确“安天魁钺歌”固定 d725dd16…，应找两份真实同体系早刊版书影核丙丁关键字及全十干。此次只查到[日本国会图书馆1982纸本《紫微斗数全书》](https://ndlsearch.ndl.go.jp/books/R100000002-I025581126)（年代不符合本项目公版原刊要求）、[台湾国图馆藏道藏影印本1923–26《紫微斗数》](https://rbook.ncl.edu.tw/NCLSearch/Search/SearchDetail?HasImage=&SourceID=1&item=1b36e75d6cb348bcafa51089508d41ccfDI3ODUxNA2.T5_fvtPg0BL_gp0oecUpf3kBMYmGj_Zu9aAWwhejGlk_&page=3538)（既有Phase1判为异体系），[韩国国立中央图书馆不详年代/作者手写《紫微斗数方书》](https://commons.wikimedia.org/wiki/File:CNTS-00047996572_紫微斗數方書.pdf)（目录候选，先核年代及是否同一传统才可用）。不能拿这些资料冒充《全书》两个公版刊本；目前**尚无合条件双版定位**。可另查同体系火铃逐项生年/生时/方向条件，但未有来源验收前不立算法。

八宅/玄空：先选最窄体系内部名目与八卦/坐向的文本证据，不采吉凶解释。[天津图书馆清上海扫叶山房刻八册《乾隆法窍》合收《八宅明镜》二卷：第6册公共PD-scan](https://commons.wikimedia.org/wiki/File:NLC892-GBZX0301012368-287542_乾隆法竅_三卷_第6冊.pdf)、[第7册](https://commons.wikimedia.org/wiki/File:NLC892-GBZX0301012368-287543_乾隆法竅_三卷_第7冊.pdf)，需先查清目标卷实际册页，不能只凭合集名报已读。玄空可对照现有蒋氏C引文的[清道光善成堂刻《地理辨正》第一册书影馆藏](https://commons.wikimedia.org/wiki/File:NLC892-GBZX0301013976-266794_地理辨正_五卷_第1冊.pdf)；先查验同条原文和独立刊本，而非用不同书名凑双版。一律不由新素材推出完整飞星宅运、绝对纪元、替卦、兼向、命宅吉凶。先确认是否能得到客观8卦/术语或源条文，再申请准入。尚未核阅原图，不计知识完成。

建议下一批准入复审优先完成已在独立分支保存的纳音、旬空、梦境及天将实核候选；上述三领域没有合法可直接接入的旧缺口时，不新增未经审定的命理字段、不重复做展示。
