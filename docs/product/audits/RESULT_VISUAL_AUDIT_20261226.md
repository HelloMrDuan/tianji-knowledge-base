# 2026-12-26 结果态跨模块视觉审计（只读）
精确候选 `d8e0c7fcb1503114c2a39467ac57f1a0afeda6cc` / tree `74f4bb5d6c2d88420d2e94199a2230f91d8d598e`。复用仓库现有公开正例和已录制/合成 fixture（原文件不改；局部测试副本在原断言之后增加DOM测量），真实 Chromium 显示、真实交互；本次不是原可信机密封计算，无个人命盘/新知识/生产改动。19既有正例加1完整周易正例全部通过、零重试；另外2个实际低对比聚焦种子通过并观察对比失败，不将 fixture 通过冒充原算法验收。未提交测试副本或改变既有 fixture。审计选择仅覆盖现有正例能生成的状态。

## 结果几何
实际 22 个状态，18 路由（11生活、6专业、额外传统梦象查阅）；每状态2主题×2读法×360/390/1280，合计 264 次实际报告 DOM 度量。主题/模式/尺寸切换无额外业务POST、无外联；零文档横溢，零可见报告节点越右边界、显式隐藏裁切、可见横向滚动溢出。高度是合成/公开报告 DOM 高度，不是产品上限。原测试验证实际入口提交、事实来源、表格轴、按钮点击、证据边界等；不声称遍历每个按钮实际点击。可见小目标尺寸单独记录，不将小于44px一概判为不可操作。

| 路由/状态 | 几何次数 | 最长报告px | 同时表格数峰值 | 文档溢出/显式裁切/越界/滚动溢出 |
|---|---:|---:|---:|---:|
| /ask / main | 12 | 3548 | 0 | 0/0/0/0 |
| /bazi-profile / main | 12 | 19300 | 1 | 0/0/0/0 |
| /career-wealth-structure / main | 12 | 9568 | 0 | 0/0/0/0 |
| /compatibility-structure / main | 12 | 9430 | 1 | 0/0/0/0 |
| /daily-structure / main | 12 | 6198 | 0 | 0/0/0/0 |
| /dream-culture / matched | 12 | 1454 | 0 | 0/0/0/0 |
| /dream-culture / unmatched | 12 | 976 | 0 | 0/0/0/0 |
| /dream-interpret / matched | 12 | 2938 | 0 | 0/0/0/0 |
| /dream-interpret / unmatched | 12 | 2574 | 0 | 0/0/0/0 |
| /fengshui/result / main | 12 | 3470 | 0 | 0/0/0/0 |
| /life-overview / long-themes | 12 | 8592 | 0 | 0/0/0/0 |
| /life-overview / main | 12 | 6264 | 0 | 0/0/0/0 |
| /liuren/result / main | 12 | 4832 | 0 | 0/0/0/0 |
| /liuyao/result / main | 12 | 8376 | 0 | 0/0/0/0 |
| /monthly-structure / main | 12 | 14462 | 0 | 0/0/0/0 |
| /qimen/result / main | 12 | 4891 | 0 | 0/0/0/0 |
| /romance-structure / main | 12 | 5212 | 0 | 0/0/0/0 |
| /weekly-structure / main | 12 | 7817 | 0 | 0/0/0/0 |
| /yearly-structure / main | 12 | 7342 | 0 | 0/0/0/0 |
| /yijing/result / complete-fixture | 12 | 3597 | 0 | 0/0/0/0 |
| /yijing/result / main | 12 | 4252 | 0 | 0/0/0/0 |
| /ziwei/result / main | 12 | 5388 | 0 | 0/0/0/0 |

专业八字 `/bazi` 当前仅资料确认摘要，`ResultTemplatePage.connected` 未含 bazi；未假装存在专业结果。八字生活报告 `/bazi-profile` 用实际公开四柱记录测试。周易原典专项 fixture 故意未提供上下卦，观测标题出现 undefined；另用仓库既有完整 yijingFixture 验证实际标题无缺项，不把部分合成包当成生产故障。
梦象命中及未命中/未审核均单独测；原断言保证空态不编造释义。生命总览含长主题正例，未宣称所有分页极限数据组合全覆盖。

## 重大可读性现象（.107 候选）
一事占问及专业六爻详情同一 LiuyaoLiveReport，question.css 旧硬编码浅纸面覆盖双层语义主题。390实际背景 #fffdf6 与夜景浅金 #f0d6a0：核心标题20px/正文15–18px **1.39:1**，专业标题1.39、摘要1.76、提示1.78；四项值1.35、六爻盘面12px文字最低1.31、规则ID1.39。宣纸核心12.28，但两主题既有小字结果说明2.89/3.51、规则描述3.48、边界3.66，低于4.5。均实测不透明小卡上标准 sRGB 亮度比；未把渐变背景估算当精确值。两真实fixture截图见下。部分报告辅助按钮/折叠摘要低于本项目44px增强目标（如合盘口径34.7、高频结论摘要27.2、配偶星短引20.4），仍原点击通过；作为待观察体验项，不在此审计自动修改。
- [关键反例实际两主题四图](result-visual-20261226/actual-low-contrast.webp)
- [生活周期报告](result-visual-20261226/core-panel-0.webp)、[八字与关系报告](result-visual-20261226/core-panel-1.webp)、[梦/占问/总览](result-visual-20261226/core-panel-2.webp)、[五专业报告](result-visual-20261226/professional-panel.webp)
- [固定几何记录](result-visual-20261226/result-metrics.json)、[两路线旧对比度](result-visual-20261226/liuyao-contrast-old.json)。
