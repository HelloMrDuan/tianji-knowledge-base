# 合盘跨柱关系公共事实编号一致性：公开验收说明

基线公开 #647 精确 HEAD 196a67507890847b230e26f8cedbb44f02ce46d7 / tree 5139263eb4662bf7bb9acc885e3c222cec313c3b。本项只修已经开放的合盘跨柱结构事实及其公开编号投影；公开规则、证据注册、配偶宫/星口径、角色缺席、拒判、AI状态与所有未裁定命理规则原样保留。未接触原可信机、私有知识、真实AI、生产或合并部署。

## 实际公开反例

使用现行公开合盘测试的已知合成生日 F2=2024-02-11 16:27:07+08 与 B=1995-06-15 08:30:00+08。真实公开 prepare_inputs 得四柱甲辰/丙寅/乙巳/甲申、乙亥/壬午/丁丑/甲辰。按 TJ0222 审定文档第9节已审核固定合冲害表及公开测试的五合表，独立枚举两盘真实历法输入的16对跨柱，没有天干五合，三条地支关系恰为月寅-年亥六合、日巳-年亥六冲、时申-年亥六害。构造与现有 _compatibility 相同的公开合成执行信封字段顺序（facts 在 derived_from_rule_ids 之前）；合成 evidence 则仅用测试占位文字，绝不冒称注册文献或密封计算。

真正的 build_compatibility_presentation + project_execution 对同一合法结构输出错指：顶层六合R06、六冲R07、六害R08，已通过 validator 的 presentation 副本却六合R06、六冲R08、六害R07。真实专业展示层将 rule_id 显示为“规则编号”。旧 helper 只按派生规则声明排列生成 R，而真实 projection 先走 facts.hit，造成错指；通用递归还把已脱敏 R 当原始规则二次注册，随后剥离该副本，导致实际 composite 规则虚耗三个编号（R12，并非实际的第九个规则）。原 fixture 测试 facts 为空、以同helper作为预期；另一个API封套测试仅核对别名格式、不检查同一事实深等价。

## 候选修复

- public_projection 提供同一 _Aliases + _public_facts 首见规则登记机制（不复制排序、不查询密封证据）。合盘正式 envelope 在 result 前固定四个标量字段，builder与actual projection 同源遍历；只允许 relation_evidence_matrix 已声明规则。缺声明仍 fail-closed。其它领域的规则/证据注册算法不改。
- 通用投影仅对 compatibility 的 result 不再重复登记这一单独 lifted presentation。重附前把 validated presentation 跨柱 hit 列表与同请求实际 projected outer hits 深度核对；不一致按既有 scoped projection 门禁剥离这一副本，真实顶层事实、关系矩阵、证据与错误边界保留。不存在重新推断、重写规则、按结果强行补别名或修饰拒判。
- 正常 composite 的公开 response-local 编号因此由虚假 R12 回到实际 R09；证据链接及已审核结构事实不变。合法空hit照常发布，缺角色仍不生成大运，统一裁断None、刑not_evaluated、不作关系推断。

## 公开实测

新增同一已有测试模块的5个方法；旧业务源运行新测试，5方法18失败（exit1）。同一合成事实 A/B 与 B/A 真实顺序及六种 hit排列共12组，旧10/12副本别名错指，且复合规则幽灵注册；新全部通过、同一实际public投影去掉合法副本后与从未附副本的完整信封深相等，rule_matches/Evidence均可解析、没有额外原始ID。注入意外前置规则字段、错误别名、伪原始ID、缺hit、错事实、伪统一裁断均不得发布副本，其他公开结构和证据不变。缺声明拒绝不弱化，空事实与无角色合法通过。

候选核心原116+新增5=121项，88实际通过、33既有需密封设计skip；其他领域既有公开投影回归133/133，合计254项221实际通过、33设计skip、0失败0错误、exit0；git diff --check PASS。 同一原#647历法公开相关229项（见 CALENDAR_PROVIDER_BASELINE_DST_ACCEPTANCE.md 的固定命令）独立复跑229/229、零失败/错误/skip；另原模块与候选对7通用域、10非合盘场景的公开合成投影逐字段深相等17/17（包括伪合盘副本仍剥离）。测试集合存在重合，不把批次数相加冒称唯一用例数。公开合成fixture/真实公共函数计算不等于真实密封/API。本轮没有真实外部服务调用。

复现命令（公开 checkout 根目录，现有 lunar-python==1.4.8、原API测试依赖及本机tzdb）：

```bash
PYTHONPATH=src:tests python -m unittest test_tj0427_compatibility_presentation test_tj0427_scenario_presentations test_tj03143_public_text test_tj0315_public_labels test_tj0451_xing_copy_align test_tj0425_quality_wiring test_public_execution_projection_api.ProjectionSmoke.test_projection_strips_injected_private_paths_in_nested_results -v
PYTHONPATH=src:tests python -m unittest test_b012_tools_public test_b014_tools_public test_tj0123_pattern_public test_tj0133_xiyong_public_presentation test_u1_strength_public_presentation test_tj0173_dayun_public_presentation -v
```

待候选精确HEAD原可信机真实角色/无角色合盘、A/B与B/A两组HTTP公开投影，核实顶层跨柱事实与专业呈现副本一致、rule_matches证据仍可解析、合法拒判与另一组正常合盘不回归；不输出密封ID、文献原文或响应全文，白名单状态及计数即可。未声称全量密封或生产验收通过。
