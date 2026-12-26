# 周易原典查阅候选（只复用现正式公开摘录）

2026-12-26，公仓基线 507f2b3a9983f5021ae5a6b597195b383a91ee7c。不增加规则裁定，不改公开门禁、语料或现有研究模块，不改台账、不部署。十二长生四settled/六conflict仍为research_only/public=false（`bazi_changsheng_table.py`, `bazi_changsheng_compute.py`）；紫微时序没有正式审定，均不接线。

现有问题：`operations/yijing_chart.py` 仅返回本/变/错/综/互数学结构。用户实际 `/yijing` 和合法 `/yijing/result` 只看到结构，不能直接阅读已存在的周易字面原文；`operations/yijing_reading.py` 仅研究，`candidate_texts` 明确标 public=false、reading一律拒判，因此**不调用、不升格**。既有 `config/knowledge_sources.json` yijing.source.zhouyi01–64 注册的是同一古籍公版（C），既有正式六爻 `liuyao_chart._classical_reading` 已公开投影本卦卦辞/象辞/实际动爻、变卦卦辞；`public_projection._annotate_judgment_scope` 已统一标 verbatim_classical_hexagram_text_not_a_verdict，未发现仅允许六爻载体的专用公开domain门禁（`PUBLIC_EXECUTION_DOMAINS` 现有yijing和liuyao）。不复制文字到代码/前端，亦不另读/增密封文本字段。

整改：在已正式开放的 `POST /api/v1/public/execute`，仅 `domain=yijing` 且原有正式结构运算成功后复用同一已审最小摘录选择器（原有校验/语料路径不变、只取它已经公开的字段）并经原 `project_execution`；输入动爻先经过原结构验证再排序取字。显式 `include_special_use=False`，既有六爻的乾坤六动特殊文规则原样保存，**周易取用九、六仍未登记，不予选择**。不调用研究 `reading`/`candidate_texts`，不改正式结构chart或各自变爻算法、命理结论、源注册、公开投影代码。若结构已合法计算，但可选摘录发生已知I/O/形制错误，保持既有结构HTTP200，扣留全部摘录，返回明确缺失提示、无私有路径。若正式计算或明确完整性门拒绝，仍按原503拒绝。前端双路复用 `YijingClassicalExcerpts`，只有符合原典scope、source_level、原卦/变卦编号与实际动爻完整序列、一律无特殊用文时才显示；否则明确不展示，保留已有正常结构展示。无动爻只展示本卦与同一变卦原文，无爻文；不依据占断规则增删/权衡。任何新古籍、时序、预测、A/B流派或裁定均不涉及。

本地实测（所有语料皆标合成，无密封真实原文）：
- 公共合成FastAPI真实TestClient 3/3：四种mask（0/1/3/6）对既有六爻正式公开文本严格等值，唯在周易排除其special_use及scope；无特殊文规则仍正确；缺失/错误源扣留全部摘录保留合法200且无私有路径；research/explain/重复动爻在选择器前拒绝。
- 真实Chromium 3/3：两页面3条具体动爻及各卦原文等值、360/390/1280宽度，缺失/错卦编号/非法特殊文/错动爻序均不显示任何原文且仍保留结构；既有多动爻输入/重复和非法链接回归。Vite开发服务器在无后端时AI status GET有ECONNREFUSED，预检用独立合成loopback服务复测无此问题。TS无错、Vite production build 136模块。
- 正式候选独立 `scripts/trusted_daily/yijing_classical_excerpts_real.mjs` 原机guard本地全流程，实际production dist SHA256 `3958090098c8ec43fc7372631e3e583a8c4ccbd0e78b5252518606a31b438f3e`，合成loopback固定三例（0动、1/3/6动、全动）每例首页/详情及原六爻公开接口；137/137、9 HTTP200（浏览器响应一致）、18本/变摘录/18动爻行、3严格等值、3图、AI前后false、外联/拒绝/WS/页面异常/重定向0，3个非法URL无HTTP。截图仅保留本地合成证据。真实密封计算/源等值/原机证据尚未进行，严禁标通过。正式guard本机固定POST白名单、静态产物逐字节、字段等值不导出私有原文，保持既有安全守卫。
- 验收要求：在原可信机跑该guard，只有3例9真实HTTP200、18+18行及3等值（只去除六爻用九/六字段，保持其原表述）、无改动现有结构与研究门禁、AI false及外联0等通过才可集成。现有用九/用六六爻测试必须继续通过。若原审定范围另有明确限制六爻载体，此候选停止不合并。

组合审计追补：以ad280旧代码与ea8ff初版的真实合成HTTP反例比较，旧execute成功但五类可选源故障仍200，初版FileNotFound/ValueError/KeyError误503、AttributeError/PermissionError误500；两版execute本身RuntimeUnavailable均503。修复只覆盖可选源的预期I/O与形制错误，并明确提示，不弱化真实执行完整性拒绝。

修正后公开复验：57项中54通过、3项仅因密封语料缺失按设计跳过；包含旧4096变换、公开投影、AI关闭及缺运行时门禁。新API专项4/4，6种可选文本故障均HTTP200且完整旧结构/trace/evidence/其它字段不变，仅追加一条无敏感信息的限界；真实执行→EvidenceResolver→load_catalog完整性拒绝仍503、无摘录调用，实际无密封语料的公开checkout请求亦503。此前第一轮公开复验的只读沙箱临时目录错误经独立可写TMP重跑通过，不改变原测试。原有密封依赖的整套 `test_phase1_yijing`、`test_phase2_yijing`、`test_tj0424_yijing_wiring`、`test_yijing_complete`、`test_phase3_api`、`test_phase3_runtime`、`test_public_execution_projection_api.ProjectionSmoke` 真实语料测试保留，未在公开机冒充执行通过；现有公共分支和原机验收分工不变。
