# TJ-031.108 — 专业四柱入口直达受审定排盘（公开回放）
 
产品基线 d8e0c7fcb1503114c2a39467ac57f1a0afeda6cc；候选 0fddff8ed6a53b6f14db510f4c1d8cba01be28ab（tree 017a461ad168cdf220e8f37100284948c6b78910）。旧浏览器反例固定于 7a695a4b99e48c37c2e4f6b11f9a8f84dd812116：专业入口需要重复填写生辰，确认只显示未接入提示且无业务请求，再到真实排盘仍须重填。没有新增命理规则、独立引擎、自动计算或URL个人资料。

## 新旧实测
- 360/390/1280，两主题旧直达入口 y=2107/2084/1096，均非首屏；新 y=566/518/546，均可见且可点击。新按钮高度46px、宽286/316/196px。
- [夜间对照](../evidence/TJ031108/night-all-widths.webp)；[纸色对照](../evidence/TJ031108/paper-all-widths.webp)；[实测几何](../evidence/TJ031108/static-compare.json)。
- Chromium 新专项6/6：两主题三宽度，点击真实 /bazi-profile；三空档案三已有档案全部保持预期，两个实际公开契约回放POST，四柱与公开fixture一致。首次夜间三例遇 about:blank localStorage AccessDenied，调整测试先访问合法origin后6/6；非产品问题。
- 真实 Chromium 全回归163/165，另7/7现有路由、AI边界、跨域用例，共170通过、2失败。失败为原有 .104 的 /bazi-profile 180/195 CSS缩放横溢18/11px：d8e0c7fc同样2/2失败，.104之前31ea2962同样2/2通过；独立 .104 修正而非本任务放松检查。当前不得宣称全绿。
- TS/Vite 154 modules build PASS。
- 独立 trusted_daily/bazi_professional_handoff_real.mjs 在固定公开契约回放+真实静态产物+真实Chrome环境134 checks通过，6 handoff/3已有3空档案/6目标/6布局/4柱、浏览器和上游各2 HTTP200、2截图；AI=false，所有外联/禁止请求/异常守卫0。不是密封真实后端验收；原可信机待合并候选后执行。
