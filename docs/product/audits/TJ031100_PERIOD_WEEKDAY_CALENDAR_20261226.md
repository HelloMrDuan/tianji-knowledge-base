# TJ-031.100 周/月日历：真实日期的自然周位置

独立父 commit b1f7e15f917a64da03cd207022d8fa620d323dfd（#668候选）。不修改算法、命理数据、请求、URL隐私、AI、台账或部署。

## 实际缺口和整改

本周/本月页原将服务端 `week.days`/`month.days` 无星期标注地铺入 CSS 7/4/2 列；虽然文案称“自然周/公历月历”，真实返回 2026-10-01 周四却置于桌面第一栏，月初前的实际星期位置不可知。使用库中既有 2026-12-03 真实后端录制响应（2000-01-07 12:00 合成盘，2026-10月31天；2026-09-28至10-04跨月自然周）本地真实 Chromium 旧版2/2复现：1280为7列、390为2列，首行第一个日期均从左始、均无星期。

按返回公历日期确定星期与自然周的布局位置（UTC纯Gregorian日期算术，不生成干支、十神、咸池或断语）；桌面周一至周日七列、有明确空白槽位（无日期值/事实/链接），窄屏两列详细事实卡以实际自然周分组，显示星期；每一真实日期仍只一张卡和同一深链。缺失仅提示实际返回日数，重复/非法/越界日期及不合法自然周拒绝排列日历，不补造事实或日期链接。

- [390px 同录制响应前后](../evidence/TJ031100/comparison-390.webp)
- [1280px 同录制响应前后](../evidence/TJ031100/comparison-1280.webp)

旧图裁取实际网格首两行/首行，新图为实际第一自然周。夜景主题一致，截图已人工核验。旧桌面10-01第一格，新为第四格，前3个为空槽；手机版增加第1周标题及周四至周日。

日运的大运逐运显示仍受 R11/A10 正式不接受 traditional_role 的已有约束，未绕过，未改日运接口。

## 验收

- TS + Vite：152 modules。
- 真实 Chromium：`CI=true npm test -- tests/tj031100-period-weekday-calendar.spec.ts tests/period-navigation.spec.ts tests/dual-layer-fortune-stubbed.spec.ts tests/dual-layer-ai.spec.ts --workers=1 --retries=0`，45/45；录制周/月真实字段回放、合成2024-02闰月29日布局（只日期真实，事实明确为“夹具”）、三宽度、双主题及44px、每个日期唯一链接、缺日/重复/非法/越界拒显、原日期钻取实测回归。
- `scripts/trusted_daily/period_weekday_calendar_real.mjs`：在精确静态dist + 回环 HTTP + 实际 Chromium 上完整预检，3 HTTP200、411 checks、67日期事实/星期/深链、11自然周、18布局、3返回周期、3截图，AI前后false、外联/拦截/WS/重定向/pageError均0。输入两场景为既有录制响应与一场景为明确合成的闰月布局，**非密封真算**。
- 原可信机按既有守卫环境变量 `AUDIT_BASE_URL`、`AUDIT_SOURCE_DIR`、`AUDIT_EXPECTED_SHA`、`AUDIT_OUTPUT_DIR`、`PLAYWRIGHT_MODULE_DIR`、`PROTOTYPE_CHROMIUM` 运行 `node scripts/trusted_daily/period_weekday_calendar_real.mjs`；固定合成出生输入，不是个人资料，三次实际计算的每个返回日期逐项核对，日期深链与回原周期不隐式计算，报告逐卡真实数据不变。旧 `period_navigation_real.mjs` 的完整提交/日计算/返回提交链另由已有验收负责。本次未在原机/生产执行，不合并。
