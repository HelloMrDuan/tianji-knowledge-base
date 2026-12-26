# TJ-031.99 人生总览：已有主题事实可查阅

基线 #668 候选 b1f7e15f917a64da03cd207022d8fa620d323dfd/tree 3bedcf1624aa79fea3440121fe9896f1789d3da3；不涉及引擎计算、规则、请求、AI、权限或台账。

## 缺口与依据
旧 `lifeThemeSummary` 仅显示 `lines.slice(0,2)`、`facts.slice(0,3)`，无查看余项手段。`build_life_presentation` 使用同请求的 `build_bazi_profile_presentation` 与 `build_romance_presentation`。复用公开 `test_tj0427_life_presentation`、`test_tj0427_romance_presentation` 输入，经实际两个 builder 验证的同盘合成 fixture，两年均返回：
- 八字五行 7 lines，旧版 2 可见（丢失天干、地支、藏干、合计及不作判断说明）。
- 桃花/配偶星宫 9、原局婚姻结构 6、流年联动 4、事实并列 5 facts，旧版各仅3可见；流年边界口径丢失。
- 旧版真实 Chromium 1/1 复现（2026，指定合成输入，传统口径），同主题原版、新版实际报告局部截图：[390px](../evidence/TJ03199/comparison-390.webp)、[1280px](../evidence/TJ03199/comparison-1280.webp)。

新版仅对已审且明确可公开的稳定字段和段落 ID 按原顺序原位追加，首屏仍保留已有摘要。局部展开原生 details、可键盘 Enter、按钮44px；显示剩余/总数量、原有公开文案清洗，无前端推断或重算。仅桃花的公开 summary 原文允许补充。扶抑研究、真太阳时研究及有研究引用的旺衰节均不新增展开，标明边界并保留原摘要；不把事业/合盘的不同型 content 无差别 dump，也不补缺失字段或假称单人总览可合盘。本轮不扩大研究模型、评分、神煞或新规则。

## 验收边界和方法
- TS/Vite build：151 modules。
- 真实 Chromium：`CI=true npm test -- tests/tj03199-life-theme-facts.spec.ts tests/dual-layer-compat-life.spec.ts --workers=1 --retries=0`，12/12；专项另重跑1/1。逐项源字段等值，键盘可达，360/390/1280、夜景/宣纸、大众/专业，切分屏不重算，切到下一年只一请求且旧内容退场。
- fixture 生成器 `web/visual-prototype/tests/fixtures/generate-tj03199-life-themes.py` 为公开单测合成输入，不是密封真算，也不是个人资料。开发环境 lunar-python 1.5.0 用于导入（本测试不执行历法/命盘运算）；正式仓库依赖 pin 未改。
- 原机脚本 `scripts/trusted_daily/life_theme_facts_real.mjs` 在公开构建器合成响应 + 精确静态 dist + 真 Chromium 回环 HTTP 完整预检：135 checks、2 HTTP200、14 lines/20 facts逐项、6 sections、2年、12 layouts、2截图；0外联/拦截/WS/重定向/pageError，AI前后false。**仅预检，不是密封验收**。
- 原可信机按现有脚本设置 `AUDIT_BASE_URL`、`AUDIT_SOURCE_DIR`、`AUDIT_EXPECTED_SHA`、`AUDIT_OUTPUT_DIR`、`PLAYWRIGHT_MODULE_DIR`、`PROTOTYPE_CHROMIUM`；运行 `node scripts/trusted_daily/life_theme_facts_real.mjs`。实际固定合成输入使用同源真实响应逐项核验，严格拒绝非回环、非计划请求及错误。尚未执行密封，不部署、不合并。
