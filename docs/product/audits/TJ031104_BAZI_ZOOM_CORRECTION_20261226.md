# TJ-031.104 — 200% 手机缩放的独立修正（复验）
产品基线 d8e0c7fcb1503114c2a39467ac57f1a0afeda6cc；精确修订 d2b4a0d5ef108bac7c4313131143eca2c3fd62fc / tree ac39e950b17bcf5444490b7bf4e1d03ef9769c40。本提交仅补证据，不改变被测树的产品代码或原守卫。
 
## 旧反例（实际 Chromium）
- 原 b0084 两个 CSS 200% 等价缩放 180/195px 用例：.104 前 31ea2962a655aed4636a5384499ef01bc6c38cd3 为 2/2 通过；.104 后 d8e0c7fc 为 0/2，文档宽198/206px，横溢18/11px；独立 .108 初版也复现同两失败。原失败不是测试误判。
- 180px：操作区两列各53px，最长按键 client51/scroll104px；195px：两列各60.5px，最长按键 client59/scroll104px；nowrap 实际跨出容器。此处为真实 CSS 原因。
- 修订仅在≤300px：操作回流为一列，保持字体字号和全标签，允许换行，触摸高度至少44px；其他布局不变。首次新增四例测得清空确认按钮宽35/42.5px（四例失败），同一窄屏操作区统一单列后四例全部通过。未隐藏、裁剪、缩小字体或放宽任何旧断言。

## 精确修订验收（公开契约/静态回放，非密封）
- 新增双主题180/195px四例全部通过，真实四动作与清空确认按钮均≥44px，内部及文档无溢出；填入固定示例/保存/键盘打开确认/取消，原本机档案不变，POST=0。
- 原完整独立 Chromium 201/201 PASS，0失败/跳过，2.6min，包含完整 b0084、entry-visual-readability（旧6+新4）、tj03185-entry-experience、tj0428_site_contrast、dual-layer-bazi-career-romance、tj031103-dayun-return。180/195 原有两例恢复通过。既有360/390首字段、1280桌面、主题、对比度、报告行为均未削弱。
- TS/Vite 154 modules build PASS。
- 原未修改 scripts/trusted_daily/entry_visual_readability_real.mjs 精确远端候选+静态构建+公开 loopback 健康回放：202 checks、18布局、Bazi 首字段4/4桌面2/2、36正常文字对比度最低6.54、60目标、3截图；sourceExact/staticExact=true、AI before/after=false、POST/外联/blocked/WS/redirects/pageErrors=0，退出0。
- 原机密封验收、正式合并与部署不在本任务内。无新命理、数据留存、业务请求改动。CI 已包含原专项，无新增工作流或重复运行项。
