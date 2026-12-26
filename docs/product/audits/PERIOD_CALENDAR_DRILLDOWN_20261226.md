# TJ-031.90 周/月历 → 日结构 → 原周期（2026-12-26）
 
基线候选 b7f900d3958317b1ac8a9c7de8acc8aaa2c5f19a / tree 1651135488e8ed4d59533afc8ffc96b1f1eb5f34。独立开发候选，未合并/未部署。

## 成熟产品对标与旧问题
- CHANI 的[公开产品入口](https://www.chani.com/app?view=home)与 [The Pattern](https://www.thepattern.com/) 的时间内容组织均提供清晰的时间主题与导航；仅借鉴信息层次，不采用其预测或算法。
- 真实 Chromium 390×844、公开合成契约：选择 2026-10，月历首日是普通 article，无链接；旧页尾点击“今日”，查看日期成了当时北京时间 2026-12-26。旧界面也存在夜色下月历外层灰底、浅金标题难读的问题。
- 改后沿用原日历数据，新增日结构入口，日期来自后端返回的逐日行。日运页面明确显示具体日期，确认生辰和可选时辰后提交已有 daily 请求；保留回原自然周或公历月入口，原周期再次计算。月历和自然周仍不等于节气月，不计算新预测。

## 边界
- URL 只带目标公历日期及可选来源，绝不含出生档案、备注、真实报告、性别或规则资料。合法年段 1900–2100 与三个场景既有后端契约一致，严格校验日期、拒绝重复/未知参数；无效链接日期留空且明确提醒，不静默替换为今天。
- 无自动POST；前进、后退、同路由参数变化按新组件状态重新绑定，原有迟到请求版本校验仍在。选择“填入示例”不丢失明确日期。既有出生档案只按原有授权/自动保存守卫复用；不加新本地持久化。
- 无私有规则改动、无新命理推断、无AI开关。日历所在周和所在月链接以当前周期参考日定位；“今日（当前日期）”明示区别；流年入口沿用原有独立系统的年份偏好，本轮不改变其已验收步进逻辑。

## 验证
公开契约测试不等同密封算法实测。旧缺口复现 1/1；新链路最初 5/5；已有周期显示、请求延迟和导航组合 26/26；最终加入日历标题与说明 AA 对比度校验和精确日期标题后再次运行最终候选，26/26 PASS（55.7s，1 worker，零重试）。TypeScript/Vite 最终构建通过（136 modules，仅既有 bundle 大小警告）。截图在 period-navigation-20261226/ 下，均为公开测试 fixture、虚构出生资料，不是密封计算结果。

```bash
cd web/visual-prototype
npm run build
CI=true npm test -- tests/period-navigation.spec.ts tests/dual-layer-fortune-stubbed.spec.ts tests/tj03188-report-navigation.spec.ts --workers=1 --retries=0
```

## 原可信机真正调用（待独立执行）
在已授权的密封快照和最新精确候选正式构建后，沿用 report_navigation_real 同样环境变量和应用/浏览器守卫方式：

```bash
AUDIT_BASE_URL=http://127.0.0.1:<approved-port> \
AUDIT_SOURCE_DIR=<exact-source> AUDIT_EXPECTED_SHA=<final-exact-sha> \
AUDIT_OUTPUT_DIR=<fresh-private-output> PLAYWRIGHT_MODULE_DIR=<built-frontend> \
PROTOTYPE_CHROMIUM=<trusted-browser> node scripts/trusted_daily/period_navigation_real.mjs
```

限定两个合成场景固定生辰、各三个已知POST（总计6）。验证真实周/月日期记录与独立日运干支和日干十神一致，返回同一期，三宽度严格无滚动溢出、目标命中和无自动POST；AI前后false，外联/重定向/WS/意外请求均拒绝。仅输出固定计数、成功布尔、阶段标识与本机截图，绝不输出真实知识响应。已本地通过语法和非loopback拒绝；没有假称密封后端已运行。
