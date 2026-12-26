# TJ-031.101 日运：实际观察时刻及已返回时支×原局事实

独立基线 #669 candidate 78d9848544d5f7c5d514040f2d39b1a7d468220a / tree 44d5abde24e4ac70604ed50c5d956478ee7a67f3。仅修改 DailyStructurePage 的两个结果渲染接线及独立展示组件，不碰表单、请求、跨标签出生资料保存、API、规则、AI 或正式台账。

## 实际缺口

`scenario_engine._daily` 以目标日北京时间中午取样日干支，另以实际观察时刻统一归属流年流月，显式时辰也只按既有口径计算；`flow_year_linkage.flow_year.observation_instant` 已返回但旧前端完全未读。真实公开 pinned `lunar-python==1.4.8` 纯函数验证 `test_tj0436_b2_liuri.py` 同日跨节气 golden：
- 2026-02-04 02:00：己酉日、乙巳年、己丑月、乙丑时 → 05:00：仍己酉日、丙午年、庚寅月、丁卯时。
- 2026-03-05 20:00：庚寅月；22:00：辛卯月，日干支仍戊寅。
- 子时（日子归属未裁定）拒判不变，未给目标时辰不计算时辰层。

旧版 Chrome 1/1 同日两个受控回放中核心 DOM 文本逐字相同；专业时辰卡已有日/流年/流月对照，但遗漏实际返回 `hour_layer.natal_branch_structure` 四组原局对照及命中证据。新版在核心用实际响应 ISO 时刻、日干支固定取样说明、流年/流月/时辰实际干支与未决状态，保留响应偏移，绝不把选择值、当前时间或缺失值当成计算事实。身份不一致时不呈现新确认数据。专业时辰卡仅核响应内部四柱轴、返回命中及计数，逐项显示结构命中/已审未命中、绑定短引或未提供；不重算关系、不追加效力推断，缺失/异常不能当成未命中。没有启用日运传统大运口径（现有契约明确拒绝）。

- [390px 前后](../evidence/TJ031101/comparison-390.webp)
- [1280px 前后](../evidence/TJ031101/comparison-1280.webp)
- [同日 02:00/05:00 可视差异](../evidence/TJ031101/same-date-two-hours.webp)

截图为同一公开受控 fixture 的真实 Chromium 页面，人工核验；没有私人记录或密封计算。fixture generator `web/visual-prototype/tests/fixtures/generate-tj031101-daily-observation.py` 使用仓库锁定 lunar-python 1.4.8 公开纯函数，旧公开录制的样例原局作合成底板，时支配对记录和引文明确是接线合成 fixture，不冒称真实封闭库证据。

## 验收

- TS + Vite：154 modules。
- 真实 Chromium：`CI=true npm test -- tests/tj031101-daily-observation.spec.ts tests/dual-layer-fortune-stubbed.spec.ts tests/period-navigation.spec.ts --workers=1 --retries=0`，22/22；同日两时、默认、子时、惊蛰两时、绑定引文/缺引文，日期时间/轴/计数/重复/缺失异常拒显；夜景/宣纸、大众/专业、360/390/1280、可键盘操作及44px，旧日期导航/跨标签保存接线保持，无额外计算。
- `scripts/trusted_daily/daily_observation_real.mjs` 用精确静态 dist、公开合成响应和真实 Chromium 回环 HTTP 全链路预检：164 checks，6 HTTP200、6 时刻、16 四柱位置、3 命中/13 无命中位置、2 有绑定引用、2 拒判/无时辰场景、12 layouts、3 截图；AI前后false、0 外联/拦截/WS/redirect/pageError。**仅合成预检，不是密封验收**。
- 原机运行守卫沿用 `AUDIT_BASE_URL`、`AUDIT_SOURCE_DIR`、`AUDIT_EXPECTED_SHA`、`AUDIT_OUTPUT_DIR`、`PLAYWRIGHT_MODULE_DIR`、`PROTOTYPE_CHROMIUM`。请求仅允许六个已定公开样例，一定从真实响应核日期、年/月、时刻、时辰状态、四柱关系、原文；禁止非计划请求与外联。原可信机真实验收待总控，不合并、不部署。
