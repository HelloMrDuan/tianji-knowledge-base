# TJ-031.108 — 专业四柱入口直达受审定排盘（公开回放）
 
产品基线 d8e0c7fcb1503114c2a39467ac57f1a0afeda6cc；候选 0fddff8ed6a53b6f14db510f4c1d8cba01be28ab（tree 017a461ad168cdf220e8f37100284948c6b78910）。旧浏览器反例固定于 7a695a4b99e48c37c2e4f6b11f9a8f84dd812116：专业入口需要重复填写生辰，确认只显示未接入提示且无业务请求，再到真实排盘仍须重填。没有新增命理规则、独立引擎、自动计算或URL个人资料。

## 新旧实测
- 360/390/1280，两主题旧直达入口 y=2107/2084/1096，均非首屏；新 y=566/518/546，均可见且可点击。新按钮高度46px、宽286/316/196px。
- [夜间对照](../evidence/TJ031108/night-all-widths.webp)；[纸色对照](../evidence/TJ031108/paper-all-widths.webp)；[实测几何](../evidence/TJ031108/static-compare.json)。
- Chromium 新专项6/6：两主题三宽度，点击真实 /bazi-profile；三空档案三已有档案全部保持预期，两个实际公开契约回放POST，四柱与公开fixture一致。首次夜间三例遇 about:blank localStorage AccessDenied，调整测试先访问合法origin后6/6；非产品问题。
- 真实 Chromium 全回归163/165，另7/7现有路由、AI边界、跨域用例，共170通过、2失败。失败为原有 .104 的 /bazi-profile 180/195 CSS缩放横溢18/11px：d8e0c7fc同样2/2失败，.104之前31ea2962同样2/2通过；独立 .104 修正而非本任务放松检查。当前不得宣称全绿。
- TS/Vite 154 modules build PASS。
- 独立 trusted_daily/bazi_professional_handoff_real.mjs 在固定公开契约回放+真实静态产物+真实Chrome环境134 checks通过，6 handoff/3已有3空档案/6目标/6布局/4柱、浏览器和上游各2 HTTP200、2截图；AI=false，所有外联/禁止请求/异常守卫0。不是密封真实后端验收；原可信机待合并候选后执行。

## 在 .104 缩放独立修订后的组合复验（不改变本分支产品）
临时独立组合 local commit 4c9917a256c2a6bc6f9dc899e383151c58900c5d / tree f398cbbf4bd374e207048198248c0819a7be031a = 本分支60907914 + 独立 .104修订 d2b4a0d5ef108bac7c4313131143eca2c3fd62fc（仅2文件/49增行；正式整合由父任务执行）。TS/Vite 154 modules build PASS。
- Chromium 223项额外组合运行：前六份公共受控 spec 194/194 PASS（b0084、entry-visual-readability、tj03185-entry-experience、tj0428_site_contrast、bazi-professional-handoff、dual-layer-ai），原两个180/195例恢复通过，手递原6/6继续通过。额外完整历史 whole-site 文件13/29 PASS；总207 PASS、16 FAIL，不宣称全绿。失败为7旧录入/六爻假设（无真实后台，ECONNREFUSED）、5仍要求已接线专业结果显示“尚未接入”的旧模板、4旧后台（三个双h1严格选择器、一条未显示日志表）。未改相关页面/断言，也未访问私有后台。
- 同一16失败以不含 .108 的精确独立修订 d2b4a0d5 重跑，**16项全部同名失败**（同样断言现象），证明非 .108 增量回归。此额外历史文件不是本任务范围，正式受控守卫照旧不得放宽。
- 原手递守卫在组合树重新运行：134 checks，6路线/6目标/6布局，3保存3空，两个真实浏览器HTTP200/上游HTTP200、4柱等值，AI前后false，其余禁止、外联、WS等守卫0。仅公开固定契约fixture回放，不能作密封命理结果依据。图：[实际Chromium公共固定fixture的四柱表](../evidence/TJ031108/public-fixture-chart.webp)，严格未使用真实个人生辰资料。
