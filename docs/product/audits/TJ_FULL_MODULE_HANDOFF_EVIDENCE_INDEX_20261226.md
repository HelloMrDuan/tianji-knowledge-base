# 天机全模块整改：证据索引与交接检查点（2026-12-26 18:58 北京时间）

**这是固定时点的交接证据索引，不是第二份任务台账，不是新的发布裁定。** 任务状态以现有 TASK_STATUS/TASK_HISTORY/DETAILED_DELIVERY_BACKLOG 与正式 PR 为准，不能根据本页文字提升研究知识或正式发布范围。生产部署未实施，AI 仍关闭，无付费。用户要求同时整改成熟产品页面体验和全模块能力覆盖，解梦仅是一个例子。

## 现状与验收边界

- [初始22入口、11生活场景、7专业入口对标与差距矩阵](https://github.com/HelloMrDuan/tianji-knowledge-base/blob/7463c3cb54499600a60aa6215ec92339128dc1ae/docs/product/audits/TJ03184_86_FULL_MODULE_COVERAGE_20261226.md) 是原始审计证据；包含成熟产品公开功能参考，不把竞品结果当算法正确性基准。
- 公开主线 `1d1902ce8d18a6d6cb962d0b82b6e7ecfafe8b10`，合并树 `2421769b5139f88ee6814af171e0e77ed7918664`；GitHub 重新核实 #664—#668 全部 merged，#669 仍 draft。
- 已有累计原机基线 #665：5427 项，5383 通过、44 预期跳过、零失败/错误。合并 #668 后累计回归已启动但原机免费额度暂停，未取得该轮最终回执，不宣称其通过。此前 #666—#668 的专项仍分别通过，不能以累计未结束为由误称专项没有做过，也不能反向把专项当全量。
- 18:28 原机实际 Paused/free cooldown，官方界面显示约20:34可恢复；免费恢复后先核旧回执、进程与队列，验证基线和空间，不重复启动，不覆盖任何失败证据。

## 可追溯的产品整改（已合并主线，未部署生产）

| 批次 | 实质变化与真实原机证据 |
|---|---|
| [#664](https://github.com/HelloMrDuan/tianji-knowledge-base/pull/664) | 原22入口三尺寸对标；梦象18个已审场景可发现、搜索分类与两入口联动，42次真实请求；周易多动爻接线覆盖理论4096种掩码组合，不把结构计算当占断。 |
| [#665](https://github.com/HelloMrDuan/tianji-knowledge-base/pull/665) | 专业六爻可用输入接入真正占问、报告章节及二十四山查阅；原机435专项+29基础，45次真实请求（42×200、3预期422）；后续刷新累计5427项全部符合预期。 |
| [#666](https://github.com/HelloMrDuan/tianji-knowledge-base/pull/666) | 周月日运返回与日期绑定、紫微十二宫/主辅星、奇门九宫已有真实数据就近查阅；822项，14次真实HTTP200，6图。 |
| [#667](https://github.com/HelloMrDuan/tianji-knowledge-base/pull/667) | 合盘双人4×4逐格事实，六壬天地盘四课三传，事业财运五组证据可查；1189项，7真实HTTP200，6图。 |
| [#668](https://github.com/HelloMrDuan/tianji-knowledge-base/pull/668) | 八字首屏四柱及专业层360px真实无横溢，桃花命中/未命中逐位置，周易引用既审六爻同源原典；491项，14真实HTTP200，8图，CI35/35。 |

## 正式候选与下一批（不计已合并或密封验证）

- [#669](https://github.com/HelloMrDuan/tianji-knowledge-base/pull/669)，HEAD `78d9848544d5f7c5d514040f2d39b1a7d468220a`、tree `44d5abde24e4ac70604ed50c5d956478ee7a67f3`：人生总览展开已有主题完整事实；周月日历按真实日期自然周、星期结构、手机与下钻返回。CI 32/32，独立组合 Chromium 122/122，已排队原机。等待密封验收和独立核查，不合并、不部署。
- [第七批固定组合](https://github.com/HelloMrDuan/tianji-knowledge-base/tree/31ea2962a655aed4636a5384499ef01bc6c38cd3)，tree `052b7f399edb104ac6052268513549091d2ba59a`，相对 #669 24文件，+907/-29：.101 本次真实返回的日运观察时刻、跨节气流年流月及专业时辰原局关系；.102 档案跨标签同值/ABA旧请求不覆盖最新显式保存；.103 流年返回所属大运恢复原口径、选中运及实际报告，拒错档案/错来源/跨标签；均不增加新算法、自动请求或数据留存。远端精确代码89个不同 Chromium 用例全部观察通过、生产构建154模块成功；三套公开合成/回放守卫共424项、22上游HTTP200与22浏览器HTTP200、16截图、所有防护计数0、AI前后false。**公开回放不是密封实算**；待 #669 实际合并同树后按净差异移植至新主线、正式台账 B055，再原机独立验收。

## 后续内容准入索引（全部未正式晋级）

| 原产品域 | 固定证据 / 核实结果 | 后续必须保持的边界 |
|---|---|---|
| 梦象 | [首批6窄场景及旬空双版](https://github.com/HelloMrDuan/tianji-knowledge-base/blob/32598435757d2c6bc5d3f438c133f6dc3980181b/docs/product/KNOWLEDGE_SOURCE_COLLATION_CANDIDATE.md)、[第二批19窄场景](https://github.com/HelloMrDuan/tianji-knowledge-base/blob/831eb6b7d2961ad79eb135a33e3aa6923450e37a/docs/product/DREAM_SOURCE_COLLATION_SECOND_CANDIDATE.md)。后者两独立馆藏实物19/19对应、第三馆藏11/11，95个人工语义用例。 | 两馆藏或同印本不等于两独立刊刻；第二批尚待异版与私有matcher真实验收。**正式18条仍不变**，6+19均不能算已开放。 |
| 八字 | [纳音双版](https://github.com/HelloMrDuan/tianji-knowledge-base/blob/872f6ed2b1e5617d7df3c46541a3bd9645a4e9e2/docs/product/NAYIN_DUAL_EDITION_COLLATION_CANDIDATE.md) 30组、60合法干支；[旬空两版](https://github.com/HelloMrDuan/tianji-knowledge-base/blob/32598435757d2c6bc5d3f438c133f6dc3980181b/docs/product/KNOWLEDGE_SOURCE_COLLATION_CANDIDATE.md) 60合法干支查表；[十二长生](https://github.com/HelloMrDuan/tianji-knowledge-base/blob/44d40f5fb672c3ab10ba896be69df415e63fdee8/docs/product/CHANGSHENG_SOURCE_VARIANT_COLLATION_CANDIDATE.md)：52/52既有研究测试、明万历三命通会与1929神峰十干图10/10吻合研究A。 | 纳音、旬空候选仅文化查阅，不对岁命、吉凶作断；十二长生五行/十干不同粒度及六干冲突不得擅自统一，星运、自坐不是当前正式公开能力。 |
| 桃花 | [红鸾天喜双文本](https://github.com/HelloMrDuan/tianji-knowledge-base/blob/05c4f24ca3b86445859dc855b96f3deadaea5489/docs/product/HONGLUAN_TIANXI_SOURCE_COLLATION_CANDIDATE.md) 两种文本原图核对24个候选位置。 | 不能作为桃花概率、婚期或感情预测，未裁定不混入口径。 |
| 六壬 | [十二天将名目与异说](https://github.com/HelloMrDuan/tianji-knowledge-base/blob/044c5dcd938fb6e7753adc28bdf1f03802826fe4/docs/product/LIUREN_HEAVENLY_GENERALS_SOURCE_CANDIDATE.md) 不等同排将。 | 历史异文（含天空）独立保留；不修改贵人或排将。 |
| 风水 | [八宅东/西四位原图](https://github.com/HelloMrDuan/tianji-knowledge-base/blob/8a8f92af5540ed9ca21e69c1ecbbbbf8251d1e92/docs/product/BAZHAI_DUAL_SOURCE_COLLATION_CANDIDATE.md) 两种历史文本8/8分组，术语6同、2异。 | 八宅、玄空非同一算法；文献原文边界禁止以八宅名称推出命宅吉凶。 |
| 紫微 | [大限/小限/流年时序](https://github.com/HelloMrDuan/tianji-knowledge-base/blob/ec1dd1c7c6aad72441a10eb3b237262afbf6f85e/docs/product/ZIWEI_PERIODS_SOURCE_COLLATION_CANDIDATE.md) 1870奎章阁原图实例，大限阳男阴女年龄4子→14丑，现D研究候选给亥；小限起宫独立。 | 明刊第二原影受馆内访问条件，未绕过；只能标为一版原图实据、另一文本粗校，方向和起点需独立裁定，不能晋级研究候选或直接翻转正式算法。 |
| 奇门/一事占问/其余议题 | 初始矩阵仍作为工作范围；已有正式结构优先显清，未审拆补、置闰、占类应期及流派问题保持研究边界。 | 不用竞品宣传、AI预测或伪造知识填空；只有原典、独立审查、反例、接口接线与原机验收闭环后才可进入正式能力。 |

## Muse 接手时的操作原则

1. 以正式台账和 exact GitHub HEAD/tree 为准，不把独立候选报告当正式注册或产品可用。
2. 已合并代码和已审知识分开；有研究 helper 不代表拥有可发布算法，存在流派/版本冲突输出明确拒判。
3. 每次新增真实能力需明确最小数据投影、来源材料、同盘异时间/同时间异盘、正反例、隐私边界及零外联；具备真实产物再按同一验收链推进。
4. 继续当前原可信机上的实际验收；生产机及AI不因代码合并而自动更改。若算力平台许可不允许立即恢复，保留证据，继续不依赖原机的工作。
