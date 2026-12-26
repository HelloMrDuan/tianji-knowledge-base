# TJ-031.107｜已返回六爻报告的双主题可读性
独立基线 `d8e0c7fcb1503114c2a39467ac57f1a0afeda6cc` / tree `74f4bb5d6c2d88420d2e94199a2230f91d8d598e`。全结果态只读审计独立分支 [59bd8310](https://github.com/HelloMrDuan/tianji-knowledge-base/tree/59bd8310f8e89032b727ecc2f40f3080376bf135/docs/product/audits/result-visual-20261226)；22种公开 fixture 状态、264项几何、用户目标17个实际结果和额外传统梦象。专业八字目前未接线，不宣称已测试生产报告。

## 已复现的实质缺陷
夜景一事占问、专业六爻详情使用同一个实际计算后的 LiuyaoLiveReport。旧 question.css 把双层核心/专业/典籍面板强行设为浅纸 #fffdf6，夜景浅金 #f0d6a0 字直接落在其上，实际标题20px及正文15–18px对比 **1.39:1**、专业标题1.39、摘要1.76、提示1.78，四项值1.35、盘面行最小1.31、规则ID1.39。宣纸核心12.28；两主题共享的小字结果标签2.89/3.51、规则解释3.48、边界3.66。全部为旧版真实 DOM 实测，不是入口态或假定配色。
[同一公开fixture的一事占问真实旧→新](../evidence/TJ031107/ask-before-after.webp)。[最终三处真实结果](../evidence/TJ031107/three-live-results-after.webp)：生活占问、专业首页真实计算报告、带参数专业完整结果页，各复用现有确定性公开 fixture。

修复只改 `liuyao-live.css` 的真实报告作用域，使用已有 panel/ink/paper/border/muted/gold 主题色；不改通用 theme.css、计算、请求、资料存储、静态示例及其他工具页面。共享证据卡也统一自己的背景，不影响其他场景引用同一 CSS 类。专业首页旧浅色容器标题规则的最高 specificity 与组件规则相同、加载更晚；新作用域仅提升实际报告标题优先级。domain-home 的局部 entry-surface 故意仍浅纸，动爻与原典引用改用主题 paper/ink 配对。专业首页表单外壳依然保持原色。

## 原始错误记录与真实验收
- 原始问题由旧完整公开 fixture 的真实结果截图及计算样式复现；初步候选问/详情通过，但新 original-app 专项在专业首页第13布局失败（1101 checks, 2 HTTP200, failure=professional_home_contrast_.dual-core h2，未宣称验收成功）。新3入口专项第二轮仍在专业首页标题失败，实测1.255:1：计算色 rgb(36,56,46)，卡底 rgb(16,38,46)，theme.css 同 specificity 晚加载；修正后再次捕获专业首页动爻行1.357:1，根因 domain-home 改写 entry-surface。分别修复，阈值未放宽，原失败保留。
- 最终产品源 `6fe09c9d9e3d606209bd891810b68a0c5641d0a7` / tree `2f03737265c3c2007a3facd87a055997f68e99ec`，完整最终50/50 Chromium通过，47.7秒、零重试、退出0；三新增用例置于原已接 CI 的 dual-layer-dream-ask.spec.ts，每个实际结果入口一次。包括既有静态示例、不完整参数、503拒绝/重试、隐私输入、长字段、多主题和外域样式回归，无新增算法/fixture。TypeScript/Vite 154模块 PASS。
- 单独原机真实专项 `scripts/trusted_daily/liuyao_result_contrast_real.mjs` 预检：同 exact 静态构建，原公开 fixture 保持不变，**3350 checks、36 layouts、3138 对比度实际检查，最低 5.08:1**（要求≥4.5）；三真实页面三次HTTP200/3浏览器200、三组来源一致、2无数据/坏参负例、3截图；外联、拦截、重定向、WS、页面错误均0，AI前后false。三次请求均为固定本卦公开输入 2000-01-07 12:00、9/7/7/7/7/7；没有其它业务请求，专业备注和占问问题不进入计算请求。现有回放仅证明视觉/请求契约，不代表原机密封计算通过。
- 原可信机复验：已审可信服务 loopback，AUDIT_BASE_URL/AUDIT_SOURCE_DIR/AUDIT_EXPECTED_SHA/AUDIT_OUTPUT_DIR/PLAYWRIGHT_MODULE_DIR/PROTOTYPE_CHROMIUM；独立 fresh 输出目录，核验实际静态文件和精确源、AI状态、仅允许上述三次固定POST，不打印原始响应。保留已有原机六爻守卫不修改。生产未动。
