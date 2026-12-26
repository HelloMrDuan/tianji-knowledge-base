# 大六壬深度报告：九宗门本次取传事实与专属证据候选

基线 `2b3da11b6904aece7838b071ac0dc3442ebedc7d`（#675 合并后）。本项仅复用已审、已公开计算结果；不是增加九宗门规则、天将、类神、解释或命断，不调整来源准入、生产、AI、原机、台账。

## 一、为什么不是重复做原天地盘图

此前已整改的六壬 `LiurenPlateExplorer` 让用户能点击实际四课三传、定位十二支天地盘。页面仅以方法名称标识本次取传、C级短引混合列出，无法回答“本次选择的候选有哪些、比用/涉害/返吟实际走哪种分支、哪段短引支持本次选法”。对照正式源码：

- `src/tianji_kb/operations/liuren_chart.py:select` 每次返回 `selection.control_candidates`、`lower_controls_upper`、`distinct_uppers`；贼克/比用/涉害以及有贼克候选的返吟带 `selection_method`；比用带 `polarity_candidates`；涉害带 `depths`、`earth_positions`；遥克带 `remote_candidates`。均是实际已算数据而非研究 compiler。不同特殊方法不填其他方法的可选字段。
- `chart` 的最后一步选法规则在 `resolver.ExecutionTrace.match_steps` 构建 `executed_calculation` 和 `algorithm_selection` 两条共同引用；`public_projection.project_execution` 已保留 selection 的计算事实、两条匹配类型/状态、response-local规则编号及短引编号，且公开 evidence 的 title/text/截取布尔值。既有公开投影不含内部规则事实或原始路径，前端不得索取。
- 九宗门9条在 TJ-031.15 原机已逐条核验、720组合及11既有Golden均运行过。TJ-031.75 的研究返吟修复不是本组件数据源，仍不开放研究模式。紫微与奇门已经整改命宫/十二宫和九宫定位、现有方法口径明确，不增加未审时序/置闰。本项优先补实际已算却尚未展示的六壬候选分支事实；不是再次做已验收九宫/十二宫图。

## 二、实际接线

新增相邻独立组件 `LiurenSelectionEvidence.tsx`，原有天地盘组件只增加一个 import 和 sibling（两条既有入口共用，首页及完整详情），没有重算/重新请求。显示方法、不同上神数量、实际下克上布尔、克候选（明确空列表与资料未返的区别）。有涉害原值时逐支比较“上神-落地盘-深度”，保留0等原值；比用、遥克额外字段逐项按后端原序。返吟有克候选时以本次报告的子方法单独标识；无克候选时不擅补驿马或把它说成普通递推。特殊三传仍由既有盘面展示后端原值。

只接受正式 production deterministic 固定 variant、AI关闭，基本字段类型/完整性、一致性和已知方法可选结构不匹配时整批取传条件拒显。核对已有四课不同上神数量属于结构一致性检查，不重新计算克制、同性、涉害深浅或选择初传；深度只核数据类型与对应实际天地盘定位，绝不代补。匹配证据只读本次 `algorithm_selection` 与对应 `executed_calculation` 同一 response-local alias 和同序引用，校验完整非重复、不悬空、标了C级才显示公开标题/短引，标明截取字段与编号仅本报告有效。缺证据链不隐藏已核条件，也不拿其他步骤或D级短引补充本法。无天将、类神、应期、吉凶或跨规则统一裁定。

## 三、实测：本地公开模拟与正式原机严格分开

- 旧基线使用同一实际 Chromium 与新正向回归，1/1预期失败：已返回合成结果但“九宗门取传依据”及 data-method 实际不存在。还原候选后新正向回归成功。
- 新生产构建 TypeScript+Vite 164模块通过。原盘面专项2项、新专项4项，真实Chromium最后6/6（26.5秒、零重试）。覆盖9种正式取传方式和返吟有/无克两分支共10种结构，15种不完整/不匹配条件反例，10种证据链悬空、重复、未匹配、D级或缺截取标志反例；双主题真实切换、360/390/768/1280无溢出、全部文字实际对比≥4.5，首页及详情原响应2次请求、内容相等，不因查阅重新调用。
- 新 `tests/test_liuren_public_selection_projection.py` 实际 FastAPI TestClient 公共接口，人工构造的合成 engine response 通过真实公开投影，selection逐值相同、别名关联、悬空引用丢弃、120字截取标识正确、内部ID/路径不出接口、AI关闭。1/1通过。既有研究编译专项9 PASS、3既有密封跳过（未读取/上传任何密封库）。
- 本地实际生产 dist、真实 FastAPI HTTP公共投影、合成引擎（全部证据文字和中间结构为测试，不是古籍/真实计算）复跑新原机 guard：332检查、12真实浏览器HTTP200、9法、48基础事实、9可选条件、4涉害行（每行落地盘与深度均核）、24合成C短引逐字等值（title/textContent原串）、2截图；拦截/外联/页面错误/WebSocket/重定向0，AI前后false。合成 guard summary SHA-256 `a338a7e7ec9a11089c63a338b8d7ecb875a99da46c0e79365b97f528af457637`；合成截图涉害 `485e6e47baf75694c90b339ca190637c0991d6befdae2135eb387d7e14b79bf0`、返吟无克 `ee9f7101de72ede239e3a7e7a9a76e0b03de1439018cd4bac3d232799dfff99d`。只保存校验值，不公开本地中间回执或图片；不将合成推理冒充真实引擎。
- 正式验收脚本 `scripts/trusted_daily/liuren_selection_evidence_real.mjs` 已固定11个公开 `evals/explanations/cases-v1.json` 原金标准的方法及三传，与项目固定 lunar-python 1.4.8 实际日历匹配，覆盖9法、两种返吟和两个比用例；涉害首页→完整详情额外复验，共12真实HTTP200预期。逐项DOM对照当次实际公开响应而非重新计算，检查规则编号和绑定短引的原标题/文本/截取标志、排除未绑定证据、不出新命断。共享独立守卫要求 loopback、生产静态资源逐字节一致、固定输入 POST 允许、无外部请求/WS、AI前后关闭、2截图、新鲜独立输出目录；沿用既有脚本环境变量，从前端目录运行。只由可信原机执行方在正式候选上真正运行，**本候选未运行真实密封引擎，不能宣称原机验收通过**。
