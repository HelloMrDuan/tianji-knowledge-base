# 事业 / 人生总览完整大运：可信机真实验收

**尚未执行真实后端**：此脚本只在公开共享环境完成 node 语法与非 loopback 拒绝检查，不能据此宣称密封验收。候选前端已在 Chromium 受控响应测试 8/8，既有定向 8/8，build 成功；此次可信机步骤另行由获授权原机操作员执行。

## 版本和运行前提

原公开实测候选父版本为 fceb2c13f3f219c05620d376c665c8447f15f618；新独立分支基于 82c18c2bc1bf5bbafa3a61884509fd17762add99，已由 GitHub 回读逐 blob 确认三个修复/测试文件完全一致。旧公开候选 patch SHA-256 791a06b23dc8776fc34b1645f981181cd42e0b83a3898ac744087317a44384f6。脚本要求调用者传入**最终登记的候选精确40位 commit**，校验 clean tracked checkout 和两个修复文件的 Git blob 固定为 510a87c2f7669c09ee850601194818b46958ffb8 / d83904ebcd011e4cf5f2218fbc6dc4207916599e（如再改产品代码，需独立复审后更新脚本）。正式 CI、台账等非产品改动可与该源文件一致并纳入最终 SHA。操作员依已有可信机规程固定依赖 npm ci / npm run build，保留构建日志；启动已有隔离真实 API 和同 origin 静态 dist 服务，不得使用 dev server、mock、生产、真实 AI、代理或公网。不得在其他验收占用同资源时执行。

脚本核对实际从静态入口服务取得的 HTML 和引用 JS/CSS 与候选 dist 文件逐字节一致，并校验源提交；这不是密码学构建来源证明，仍需原机独立保留构建证据。脚本不自行构建、启动/停止服务或装配密封库。只接受显式 http://127.0.0.1:port，真实 AI status 前后必须为 200 / false。

进入候选 checkout 的 web/visual-prototype 目录，替换占位值：

```bash
DAYUN_BASE_URL=http://127.0.0.1:<ISOLATED_PORT> \
DAYUN_OUTPUT_DIR=<NEW_ABSOLUTE_EMPTY_EVIDENCE_DIR> \
DAYUN_EXPECTED_SHA=<EXACT_REVIEWED_COMMIT_SHA> \
PLAYWRIGHT_MODULE_DIR="$PWD" \
PROTOTYPE_CHROMIUM=<AUTHORIZED_CHROMIUM_EXECUTABLE> \
node <authorized-script-directory>/report-dayun-real.mjs
```

## 实际用户动作与正确性

两域各一条链路，使用公开已有真实后端脚本 tests/tj0422-career-life.spec.ts 的合成示例：真实 UI「填入示例」，阳历 2000-01-07 12:00，上海时区 +08:00，观察 2026，事业传统口径 male / 人生 female。fresh 浏览器 context 无用户数据或预置资料，显式检查日期时间和精确请求（birth_value / birth_zone / target_year / traditional_role；bazi-profile 的 value / zone / strength_variant / traditional_role）。示例是否仍能完成真机实际计算由运行结果决定，不改资料或断言去掩盖真实失败。

每域通过正常 UI 点击，依次 1. 主报告真实 POST 200，匹配实际响应主标题；2. 完整大运点击真实 bazi-profile HTTP POST，route.fetch 真实200返回并暂时保留原始响应，不修改 JSON/headers；3. 旧响应未交付时，相同资料重新提交，主报告再次真实200、实际标题一致；4. 释放旧真实200，检查新主报告标题仍与新响应一致，按钮恢复 enabled、尚未显示完整旧八运、无旧错误；5. 再点击完整大运，第三方未参与的真实 bazi-profile 200 原样交付，8行实际 DOM 标题、干支与十神、交运区间/合法缺失状态逐条对应真实响应。只比较已返回字段，不要求当前大运归属、吉凶或区间近似值，不重算引擎。默认三命口径，已验场景必须真实返回完整可显示8行；合法领域拒绝/未解析应如实记录并人工复核，不当作新业务 bug。

每域4次浏览器 POST/4次真实上游 POST/4个浏览器200，旧 response 在新报告完成前不可交付。释放时若旧请求已接近前端30秒超时（27秒保护线），报告测试时序条件不成立而非强行据此认定修复失败。输入相同也能明确证伪旧完整大运提前渲染，无需假造不同命理结果；不同输入与旧422的覆盖已由公开受控测试证明，未冒充密封真实拒绝验收。

浏览器使用显式 origin guard、阻断其它写/AI interpret/WS/重定向，route.fetch maxRedirects=0 / maxRetries=0，真实响应未修改，所有浏览器与真实上游计数分别核对；只允许已计划且精确入参的8个场景POST。AI前后状态、零调用企图/外联/额外写/WS/页面异常；无法独立测量后端内部供应商计数，原机操作员须同时以现有禁用/监控证据证明真实供应商调用0。

stdout 只打印白名单状态、固定断言 ID、计数、毫秒和源/静态 SHA；原始响应/命理事实/资料/异常原文禁止输出。四张截图及 summary.json 仅在新绝对空证据目录，0700默认权限、0600文件；不得复制截图或密封响应至公开仓库。以退出0、success=true、两个域 success=true、8次真实200和全部断言为本专项成功，不能代替已有完整密封门禁。

## 公开检查 / CI接线建议

node --check 通过。非loopback HTTPS 负例退出1、failure_check=explicit_loopback，0 POST/截图、未创建输出目录。未启动真实API、未执行浏览器真实后端验收。真实脚本未加入公开CI；公开新 spec 已在独立分支的 .github/workflows/tj03122-dual-layer-playwright.yml 第35行现有列表末尾追加 tests/report-dayun-request-binding.spec.ts（保留原全部6项和 workers/阈值/配置）。正式分支公开CI及原机复验尚待执行。

## 第一次原机专项失败与脚本合同纠正

原机候选 c6e1b72d79e9234bbb086aba8f985f5215a41603 的既有 29/29 复验通过，但本专项 exit 1，failure_phase=career_fresh_lazy / failure_check=career_full_sanming_contract。事业真实 HTTP 200 四次，旧响应释放耗时 2541ms、stale_discarded=true；完整专项目标未通过，不把四次200当作通过。该检查原误要求 sanming.status=resolved。公开正式 validator src/tianji_kb/bazi_dayun_public.py:615–628、712–721、751–755 明确只接受方法 converted/unresolved，而 top presented 时 sanming 必须 converted；公开 tj0173-q1-scenario.json 同样是 presented/converted/8。此轮只纠正验收脚本为 top presented + sanming method= sanming + converted + 8 entries，并核对角色与正式 explicit_historical_category_not_inferred_identity 选择；不接受 unresolved 作为完整时间线成功。逐行 DOM 事实、每域 4 次真实请求、27s 守卫、AI/外联/错误/版本等原断言不变，前端业务、规则、算法及公开 CI 不变。

公开无真实后端自检：在仓库根目录执行 `node --check scripts/trusted_daily/report-dayun-real.mjs` 和 `node scripts/trusted_daily/report-dayun-real.mjs --check-public-contract`，实际 8/8（正式 fixture 正例，错 role、错 selection、unresolved top、resolved 与 unresolved 方法状态、7行、错 method 均拒绝）。非 loopback 拒绝依旧退出1、0请求/0截图、未创输出目录。修正版脚本 SHA-256 29a8261b27e1a8c3801776935b086842644841c7e2d3514819047d50997f8bf7；真实事业与人生专项均须在新精确HEAD重新执行，仍未宣称通过。原始私有收据留原机。
