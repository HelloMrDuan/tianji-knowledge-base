# TJ-031.92 九宫实盘查阅候选

基线 b7f900d3958317b1ac8a9c7de8acc8aaa2c5f19a（#665尚未正式合并时构建独立候选，仅本领域差异）。现有用户页面已经可以得到真实起局结果，但首页“完整盘面”没有地盘、天盘字段；详情分别列出多个映射，不能直接查看单一宫位各盘。旧基线真实 Chromium（控制已有公开fixture，不连密封引擎）验证：实际 result 已显示、九宫可查阅区数量0、地盘及天盘 dt 均0，并采集390/1280截图。不是规则缺失。

## 已有正式事实

- `operations/qimen.py:earth_plate, chart_from_calendar`：地干、天盘干均 9 宫，五宫天干依原实现等于地干；五宫星门神不布。此处没有任何新安盘公式。
- `operations/qimen_chart.py:chart/named_stars`：已有 qimen.phase2.earth / chiefs / plates，天禽随天芮同宫，9个星曜共8外宫，8门、8神，值符和值使原响应给出宫位。
- `tests/test_phase2_qimen.py` 24节气×60日及 named stars / doors / gods 断言，`tests/test_b014_tools_public.py` 验证公开结构投影。所有引擎/源/准入文件保持不变。
- 基础盘固定 qfdk 精确节气转盘口径不扩充到超神接气、置闰、暗干、格局占断、方向吉凶。只显示本次公共响应中实际已投影的C级短引；没有则明确缺失，不填新来源。

## 实际产品整改

首页与详情共用九宫组件，南上北下（与原示意一致），逐宫展示本次返回的地干、天干、星、门、神、值符星与值使门标记；点击九宫切换查阅而不提交新请求。每一盘层验证完整已知键和落宫合法性；未完整则不声称空宫，中心空星门神仅在已返回完整映射时表示“本口径中宫未布”。九宫响应不得重算或自行补缺；D/C来源区分与原提示保持。源详情不读取内部目录或密封信息。

## 验收

- 旧基线受控 Chromium 1/1：真实结果页已可渲染、三项查阅与地/天盘首页呈现缺失确认；非推理验证。
- 本地新候选受控 Chromium 15/15（13既有+新2），追加CSS对比复跑新2/2。验证九宫真实互动、全部地/天干、星/门/神、值符和值使、中央宫及禽芮同宫、来源C过滤、异常映射拒造空、首页/详情两次HTTP及360/390/1280不溢出。TS/Vite build。现有公共投影改动为0。
- 原机 guard `scripts/trusted_daily/qimen_palace_explorer_real.mjs` 计划两实例（2000-01-07 12:00冬季阳、2026-10-03 09:30秋季阴）×首页/详情共4真HTTP，36宫+36地干+36天干+36星+32门+32神、值符值使和C短引逐项吻合，点击无重算、AI禁用、守卫/外联/WS均0。原机未执行不可宣称验收完成。
- 合成截图独立保存，以下仅记录 SHA256，图片不含私人输入及密封原文，不将整套中间截图加入仓库：

| 真实Chromium渲染合成fixture | SHA256 |
|---|---|
| qimen-before-1280.png | c1c2d9589c98322a8811375ffef5fa4f8898d94ac60fc2c1f252aa8d773f9068 |
| qimen-before-390.png | e1a8f2d917006254e01a99c445bca9e5eeb90b9261336d4da2705b12c26a1638 |
| qimen-after-home-1280.png | 7f2b60ad37eb69a44c52336f5ac89b9ffd37dd916962fb48cf8b3d0af20fd9bd |
| qimen-after-home-390.png | 2ecb57e3f0c0de2d294fda66187ffeb665a2f33757e7e06481f7f7c88609b469 |
| qimen-after-detail-1280.png | fcea239144448ef1f69479e0122fa81ba21d26661a67addd8a16ea029395f35b |
| qimen-after-detail-390.png | bc70c63146684eb2d8b37abc583ef17cf737c60fb716903f7e911b53a477a0da |

复测截图可用环境变量 `QIMEN_SYNTHETIC_SCREENSHOT_DIR` 指向本机私有目录，运行新 spec。与独立紫微候选只重叠 DomainHomePage / ResultTemplatePage 的领域内引入与对应页面组件接线，合并时局部三方差异，不覆盖较新报告或守卫修复。未改台账、未合并、未部署。
