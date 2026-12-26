# TJ-031.95 事业财运逐组原典依据（2026-12-26）

精确独立基线 main 507f2b3a9983f5021ae5a6b597195b383a91ee7c / tree dad9e338de670d503d3060a4afbccf87edf55ef4。尚未合并或部署。

## 缺口与实际整改

参考成熟产品 [The Pattern](https://www.thepattern.com/) 的专题信息定位、[问真八字](https://www.iwzbz.com/phone-index.html) 专业结构逐层查看，而非复制预测内容。现有桃花页已在配对记录下展示实际引用，人生总览事业屏也能按十神释义展开证据；事业财运完整页的五个结构卡却忽略本次服务端 `interpretation_cards[].evidence_ids`。旧版真 Chromium 证明财星组有明确绑定来源，卡片0个详情/按钮/链接；引文只可在全局“典籍依据”折叠并再次打开对应书目后查阅。

改后保留五组实际位置、计数、释义和原全局证据。仅当卡片属于已审核结构释义且服务器明确 personal_prediction=false，才按返回 evidence_ids 去重关联本次 envelope 中已有、完整且公开的 C 级短引；不补写、不显示规则 ID，不把其他 C 级或非 C 级引用挪入本组。部分缺失显示缺失数量，无可核验引用则明确提示；短引默认折叠，来源可能与其他组共同绑定，不是每组独立预测。只增加原有页面组内交互和纸面样式，无API、规则、数据存储、共享组件、AI或判断边界更改。

## 验证

- 精确旧基线受控 Chromium 反例 1/1。局部卡片无来源入口，全局来源确实存在。第一次反例测试漏点全局书目展开，修正测试定位后通过。
- 第一轮组合 19/20：新增逐组触控测试被原粘性报告导航遮挡，其他18和新增拒绝反例均通过。为新控件增加上下滚动边距，测试和真机守卫明确在视口中部真实点击，不强制、不扩大布局门槛。
- 最终同一精确产品源码构建 PASS（135 modules，既有 bundle 大小提示），Chromium 八字/事业/桃花整套 20/20 PASS（32.3s，单 worker、零重试）。新测试遍历5组×2视角×2主题，匹配单独绑定C级书目及原文，去重，拒绝缺失、非C、未审核和预测标识；全局未绑定其他来源仍可查阅。只有1次场景POST，AI 0。360/390/1280严格无横向溢出；组名、计数、位置和释义文字均通过至少4.5对比度验证。
- 前后截图同一公开合成响应，旧/新各1/1（夜色390、宣纸1280），见 `tj03195/career-{390,paper-1280}-compare.jpg`。仅为实际UI受控契约测试，并非密封算法产出。

```bash
cd web/visual-prototype
npm run build
CI=true npm test -- tests/dual-layer-bazi-career-romance.spec.ts --workers=1 --retries=0
```

## 原可信机独立验收（待实际运行）

```bash
AUDIT_BASE_URL=http://127.0.0.1:<approved-port> \
AUDIT_SOURCE_DIR=<exact-source> AUDIT_EXPECTED_SHA=<final-exact-sha> \
AUDIT_OUTPUT_DIR=<fresh-private-output> PLAYWRIGHT_MODULE_DIR=<built-frontend> \
PROTOTYPE_CHROMIUM=<trusted-browser> node scripts/trusted_daily/career_group_evidence_real.mjs
```

一个固定合成生辰和2026年、不选传统大运口径的真实事业请求；校验全部五组服务端已审释义/位置统计和绑定C级公开书名、短引；两视角两主题反复查看共20组，无额外计算。真实HTTP200、精确源与静态字节，AI前后false，外联/意外请求/重定向/WS拒绝，三个宽度严格无溢出，输出仅固定计数和状态、本机截图，不输出私有后端响应。语法及非loopback拒绝已验证，尚未执行真实密封后端。
