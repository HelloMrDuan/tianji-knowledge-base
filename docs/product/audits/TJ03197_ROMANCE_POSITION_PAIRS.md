# TJ-031.97 桃花姻缘：候选位置逐项查阅

基线 ba92b27a72188a5e22ef35d35642855b0626e0c7。本次只重组已审配偶星位置与流年关系的公开响应，不新增星曜、婚期、正缘、评分、旺衰喜忌、命理规则或接口。未选择传统口径时保持原行为。

## 实际反例与提升
旧版在 CASE A 形状的公开受控合成响应中只用同一段列出两处候选，再单独列出唯一命中，未命中位置没有独立状态；真实 Chromium 旧版反例 1/1。新版按候选显干/藏干和柱位逐一列出，实际返回的命中和原文可就地查阅，明确区分已审范围内没有命中与返回不全。验证响应内部轴、位置身份、计数、唯一性和传统口径一致性；不重算传统关系。缺失证据不补造。保留原局、流年、两种咸池口径、配偶宫、全局典籍、边界说明及阅读模式。

- [390px 前后](../evidence/TJ03197/comparison-390.webp)
- [1280px 前后](../evidence/TJ03197/comparison-1280.webp)

截图为同一受控合成场景，不是个人资料或封闭库真实推断；新版打开了候选位置内引用。

## 验证
- TS + Vite build：149 modules 成功。
- 真实 Chromium：`CI=true npm test -- tests/b028-booklet-stubs.spec.ts tests/dual-layer-bazi-career-romance.spec.ts --workers=1 --retries=0`，31/31；360/390/1280双模式与单请求、正常空矩阵、显藏同柱区分、损坏及错位响应。不启用真实 AI。
- 原机专项 `scripts/trusted_daily/romance_position_pairs_real.mjs`：用精确代码/静态 dist、公开合成回环 HTTP + Chromium 预检，82 checks，三次许可POST、三 HTTP200、3候选、1命中/2未命中/1无候选、1绑定证据、3截图、外联/拦截/WS/重定向/pageError均0，AI前后false。此预检只验证守卫接线，**不是密封真算**。
- 原可信机按现有守卫约定设置 `AUDIT_BASE_URL`、`AUDIT_SOURCE_DIR`、`AUDIT_EXPECTED_SHA`、`AUDIT_OUTPUT_DIR`、`PLAYWRIGHT_MODULE_DIR`、`PROTOTYPE_CHROMIUM`；运行 `node scripts/trusted_daily/romance_position_pairs_real.mjs`。使用公开 golden CASE A/F/G，固定出生参数，无真实私人信息；真运算和原机结果由总控完成。本次未部署、未合并。
