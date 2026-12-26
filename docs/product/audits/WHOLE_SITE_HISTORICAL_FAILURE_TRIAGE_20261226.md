# 历史 whole-site.spec.ts 的 16 项失败：固定分层审计（只读）

目的：交接 Muse 时避免把旧演示断言与正式用户路径冲突误当新回归，也不因旧断言失效而删除业务/安全门禁。本次不修改任何测试或产品，不重跑、不访问真实私人后台或原机。

## 证据基线
- 已运行组合 .108+.104 修订：local commit 4c9917a256c2a6bc6f9dc899e383151c58900c5d / tree f398cbbf4bd374e207048198248c0819a7be031a，受控六文件194/194通过；另整跑历史 whole-site 13/29 通过、16失败，总207/223。失败未隐去。
- 先前独立 .104 修订、未含.108的 d2b4a0d5ef108bac7c4313131143eca2c3fd62fc / tree ac39e950b17bcf5444490b7bf4e1d03ef9769c40 上，针对同16例重跑，16/16失败。
- 本轮只读比对两边 Playwright error-context.md 的同名16目录：Error、Locator、Expected、Expected substring、Received string、Timeout 签名逐项16/16完全一致。未复制含详细页面内容的原始 trace。
- 194=此前精确 Chromium 六文件；该证据不是密封后端真算、不是全站194路，也不证明以下额外16项通过。

## 逐例归类（原始完整测试名）

| whole-site.spec.ts 失败测试名 | 观察到的失败以及归属 |
|---|---|
| liuyao validates inputs and shows only an input summary | 旧摘要节点缺失；实际接线提交用了真实 execute；合法请求遭本地无后台 ECONNREFUSED，真结果未验证 |
| qimen validates inputs and shows only an input summary | 同上 |
| ziwei validates inputs and shows only an input summary | 同上 |
| liuren validates inputs and shows only an input summary | 同上 |
| yijing validates inputs and shows only an input summary | 同上 |
| fengshui validates inputs and shows only an input summary | 同上 |
| six lines require all six values; angle excludes 360 degrees | 已走过缺上爻提示、360°不显示摘要断言；合法0°提交后仍要求旧摘要含0，实际无后台；合法结果未验证。旧360°仅检查无摘要，证据不足以证明未发请求，须保持请求计数负例 |
| qimen result states never fabricate computed values | 旧断言“实际结果尚未接入”；实际“尚未提交资料”的已接线无参空态；后续计算中/失败断言未运行 |
| ziwei result states never fabricate computed values | 同上 |
| liuren result states never fabricate computed values | 同上 |
| yijing result states never fabricate computed values | 同上 |
| fengshui result states never fabricate computed values | 同上 |
| admin evaluations filters records, opens details and switches review views | main h1 命中底层 Eval / Golden Cases + drawer 样例标题，strict mode violation；后续标签、手机重载未运行 |
| admin failures filters records, opens details and switches review views | 同类主标题+drawer 两命中，未完成后续 |
| admin users filters records, opens details and switches review views | 同类主标题+drawer 两命中，未完成后续 |
| admin logs filters records, opens details and switches review views | 期望 .module-table tbody tr 演示行；B024 已改成 LogsPanel，未授权前禁止真实请求/演示数据；未提供测试 token，不应把没表当真实故障 |

## 现行合同/CI 所有权（只读核对）

1. **7个输入相关（6+1）：陈旧的仅摘要成功断言；合法执行需后端、此次未验证。** `DomainHomePage.tsx:366–440` connected 包含六爻/周易/六壬/紫微/奇门/风水；submit 选择真实接口并清除旧摘要，B012/B014注释明确校验失败不发请求、计算失败不复用旧结果。不能靠恢复假表或关闭真实请求修“旧绿”。`dual-layer-ai.spec.ts:888–980` 受控 fixture 覆盖六专业结果和零AI；`.github/workflows/tj03122-dual-layer-playwright.yml:35` 显式执行该文件、`dual-layer-tools-home.spec.ts` 及四个专业结果专项（紫微宫、奇门宫、六壬盘、周易原文），公开受控路径已存在。独立 `liuyao-professional.spec.ts:17,36,44,56,82`、`yijing-multiple-moving.spec.ts:7,39`、`fengshui-sector-lookup.spec.ts:3` 提供请求/非法参数/详情专项；本审计未发现这三文件在当前公开workflow中显式列入，不能把存在文件等同CI全量执行。B012/B014 `b012-yijing.spec.ts`、`b012-liuren.spec.ts`、`b014-ziwei.spec.ts`、`b014-qimen.spec.ts`、`b014-fengshui.spec.ts` 的文件头要求已组装 localhost:8000真实后端，且明确非公共CI。真实验收应归原机所有者：`scripts/trusted_daily/liuyao_professional_real.mjs`、`yijing_multiple_moving_real.mjs`、`fengshui_sector_real.mjs`、`ziwei_palace_explorer_real.mjs`、`qimen_palace_explorer_real.mjs`、`liuren_plate_explorer_real.mjs`、`yijing_classical_excerpts_real.mjs`。本轮未运行，不能替代正式密封结果。未来若整理历史用例，分别保留非法输入零请求、合法最小/边界参数、准确请求体/返回对应、异常及旧结果清除；真实执行用合规原机，公开CI用固定已审 HTTP fixture，不注入真实资料，不猜测命断。

2. **5个结果状态：旧占位语义已被真实模式取代。** `ResultTemplatePage.tsx:65–150,418–460` connected、参数校验、realMode 路由与拒绝/成功边界清楚；无参不自动计算，不能要求重新显示未接入。 `dual-layer-tools-home.spec.ts:270–282` 明确以已接通周易无参空态→预览计算中→失败保留不造结果的义务，另保留真正未接通的旧模板；已由 tj03122 workflow 执行。上述五域轮转的完整状态矩阵仍宜由未来独立前端/真实服务测试负责；不把一个周易代表用例说成全部通过。保留零请求、无旧盘面、诚实失败/空态与真实接口成功时返回字段一致的断言。

3. **三个后台 Drawer：定位器冲突是实证，不是产品语义错误的证明。** B020 `Drawer.tsx:5–52` 设计保留底层列表与模态详情，role=dialog、aria-modal、aria-labelledby；两个 h1 是尊重叠层设计的 DOM 证据。 `b020-drawer.spec.ts:39–95` 独立验证 drawer 与底层表并存、桌面/移动几何、关闭和 Escape，`.github/workflows/b020-drafts-drawer.yml:46` 公开CI运行，受控且无后台。未来应将详情标题限定在命名 dialog（并保留底层列表可见的单独断言），严格检查所有原详情标签、记录身份、重载、关闭/焦点恢复；真实 Tab/Shift+Tab 焦点隔离、背景 inert/无障碍树及三页面一致性本轮未测，需单独可复现观察，未授权改动，不能以 strict locator 失败宣称真实语义/焦点缺陷或宣布完全无障碍。

4. **日志：旧演示数据断言已与权限审计合同冲突。** `ModulePage.tsx:316–318,464–469` 指向真实 LogsPanel，B024 明确不再展示静态演示行。`b024-logs.spec.ts:105–166` 验证零授权请求/无假记录、合成授权角色返回实条目、401/403/404/503及无假记录，`.github/workflows/b024-boundary-logs.yml:44` 执行。无可信现场授权 token 的本轮日志不能验证真实持久化/权限返回；未来由后台审计所有者独立在合法受控 staging/原机用合成记录、最小授权做真实核对，严禁公开实际日志、跳过授权或恢复演示表充数。

5. **CI入口边界。** 当前 `.github/workflows/tj0074-save-retry-playwright.yml:47` 仅通过 --grep "sample favorites persist|library filtering" 选中 whole-site 的 library filtering 场景（另一个名字在 prototype.spec.ts），不是全文件；其余正式公开workflow 按显式 spec 选择。旧 whole-site 全文件额外运行不等同正式 CI 失败、也不能删除或把它新增为不分类门槛。保留历史证据与测试文件；下一轮如批准重整，按业务所有权逐例迁移/增强同等或更强断言，并进行新旧反例证明；不得仅通过放宽选择器到任意文本或跳过合法真实测试获得全绿。

**结论：** 16项确定为基线同样失败；其中7项的合法成功阶段和1项真实授权日志阶段明确尚未验证，5项旧空态语义已由连接路径取代，3项后台定位冲突可能掩盖未验证的后续行为。没有证据表明本轮新增产品回归，也没有证据表明全站已验收。停止在只读审计，不修改代码、测试、共享台账、CI、原机或生产。
