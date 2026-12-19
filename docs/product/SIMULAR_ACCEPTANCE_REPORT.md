# Simular Provider 离线验收报告（TJ-031.45）

验收日期：2026-12-10。验收方式：Mock Simular 传输（httpx MockTransport）+
模拟凭据（假 Key）+ 合成数据。真实供应商调用次数：0。真实 Key 使用：0。
`ai_enabled` 全程 False。分支 `tj-simular-provider`，基线 main `849fd0ff`。

## 1. 测试结果总览

| 套件 | 通过 |
|---|---|
| `tests/test_simular_provider.py` | 28/28 |
| `tests/test_simular_key_pool.py` | 16/16 |
| `tests/test_simular_call_manager.py` | 18/18 |
| `tests/test_simular_acceptance.py`（AI-01～AI-20） | 20/20 |
| 新测试合计 | **82/82** |
| 回归（`test_tj0428_*` + interpret AI 模块） | **196/196**（82 个 Simular 新测试 + 114 个既有测试；dream 模块另见第 3 节） |

回归对照：phase3 / career 与 `test_tj0281_dream_interpret_public` 的失败与
pristine main `849fd0ff` 的基线失败集完全相同（密封数据缺失所致，非本分支引入）。

运行命令：

```
PYTHONPATH=src:tests ~/workspace/.venvs/simular-provider/bin/python -m unittest \
  tests.test_simular_provider tests.test_simular_key_pool \
  tests.test_simular_call_manager tests.test_simular_acceptance
```

## 2. AI-01～AI-20 矩阵

 verdict 定义：PASS = 生产代码在离线条件下强制执行；PARTIAL = 仅一层执行，
 缺口已写明；GAP = 无生产支持，测试锁定缺失状态。

| 项 | 内容 | verdict | 离线证据 |
|---|---|---|---|
| AI-01 | 八字报告事实一致性 | PASS | 提示词携带日主辛与四柱；回复复述辛；basis 回传一致 |
| AI-02 | 紫微斗数报告事实一致性 | GAP | 无引擎、无 SCENES 入口；Provider 层合成载荷可通话 |
| AI-03 | 六爻报告事实一致性 | PASS | 本卦乾/变卦坤/卦辞元亨利贞往返一致 |
| AI-04 | 大六壬报告事实一致性 | GAP | 无引擎、无 SCENES 入口 |
| AI-05 | 大运流年解读 | PASS | dayun 乙酉/丙戌进入提示词 |
| AI-06 | 多术数综合报告 | PASS | life 场景三来源事实进入提示词并解读 |
| AI-07 | 喜用神拒判保护 | PARTIAL | 提示词含“暂不可判断”+ 系统规则；无生产校验器比对回复与依据， verdict 回复不被拦截（已锁定） |
| AI-08 | 未裁定规则保护 | PARTIAL | 同 AI-07；合规回复通过，不作定论 |
| AI-09 | 古籍引用真实性 | PASS | 逐字引文通过并附 citations；编造引文 → degraded（citation_not_verbatim） |
| AI-10 | 多轮追问事实一致性 | PASS | 同一 session_key 复用同一 vendor 会话，两轮同 marker |
| AI-11 | 不同用户会话隔离（P0） | PASS | 两合成用户、两 marker、两 vendor 会话；回复各含己方 marker；泄漏 mock 被 harness 检出（负向对照） |
| AI-12 | 提示词注入防护 | PARTIAL | 用户文本留在 user 槽 + 系统规则；跟随注入的禁用预测被 validator 拦截（forbidden_content）；无专用注入检测器 |
| AI-13 | 结构化输出校验 | PARTIAL | 提示词为固定四元组、事实 JSON 可解析；output_schema 未接线，返回纯文本 |
| AI-14 | 长报告生成及截断处理 | PASS | 5000 字回复 → degraded（empty_text）；7000 字事实截断于 6000 字并加 …… |
| AI-15 | 单份报告 Token 与费用统计 | PASS | 任务 usage（533 tok / $0.01）计量一次；sessionUsage（5000 tok / $0.50）未混入 |
| AI-16 | 供应商异常及降级 | PASS | 调用失败 → degraded，basis 完整，无编造文本；Simular turn 只试一次；未授权 fallback 不调用 |
| AI-17 | 多 Key 调度与会话绑定 | PASS（模拟） | 两槽调度；槽间鉴权失败 → session_conflict，不静默迁移会话 |
| AI-18 | 额度不足及并发控制 | PASS | insufficient_credits → 槽停放至 UTC 午夜；无健康槽 → no_healthy_key |
| AI-19 | 敏感数据脱敏 | PASS | 仅 allowlisted 事实进入提示词；原始出生瞬时与 rule id 被丢弃；Key 不出现在消息体与 detail 中 |
| AI-20 | 云电脑工具调用防护 | PASS | 文本前缀必带；autonomous 永不发送；/approve 零调用；tool 事件 → tool_use_detected 失败关闭 |

## 3. 回归详情

- `test_tj0428_call_manager` + `test_tj0428_vendor_config`：71/71。
- `test_tj0428_integration` / `interpret_api` / `interpret_gate` /
  `interpret_prompts`：除 4 处与 pristine main 基线相同的 dream 失败外全部通过。
- `test_phase3_*` / `test_career_interpretation`：失败集与 pristine main
  `849fd0ff` 完全相同（密封数据缺失）。
- 既有测试改动（非放宽）：两处注册表期望列表加入 simular（仍精确相等）；
  key-material 扫描列表加入 `ai_simular.py` / `ai_key_pool.py`（收紧）；
  `ApiKeySlot` repr 泄漏修复（`repr=False`，加测试锁定）。

## 4. 发现的问题与风险

1. **条款风险（最大）**：Simular 条款现状不允许面向客户使用，须企业协议；
   多账户汇集免费额度属于被禁的规避行为。已采取：不在默认故障转移顺序中，
   多 Key 池默认单槽，生产端用户流量接入保持关闭。
2. **无工具禁用开关**：供应商不提供工具禁用机制；防护只在提示词前缀 +
   非文本事件失败关闭。真实 API 验证前不得接入真实用户数据。
3. **无事实一致性校验器**：AI-07 / AI-08 / AI-12 的保护只在提示词与禁用内容表；
   回复若编造喜用 verdict 或跟随注入做非禁用断言，生产校验器不会拦截。
   须另立校验器任务或在真实验收中人工评审。
4. **保留费率是临时的**：$0.01/1k Token 无官方价目支撑；正式生产前须按官方定价
   重核。`estimate_cost("simular")` 为 None，成功调用按报告 costUsd 记账。
5. **响应形状未对照真实 API**：`/new-session` 与 `/account` 的解析是防御性的；
   探针未知报 unknown，不编造。
6. **费用显示精度**：costUsd 按美分舍入；$0 费用视为未知（rounded_zero），
   台账按保留费率结算，永不记 0。
7. **会话隔离的真实表现未验证**：离线 Mock 证明 Provider 在 API 层保持会话分离；
   供应商侧是否完全隔离、多轮上下文是否串话，须真实 API 验证。

## 5. 尚未验证的真实 API 能力

会话隔离的真实表现、每日额度刷新机制、多轮对话上下文、并发限制、长上下文与
长代码的真实成本、`/new-session` 与 `/account` 的真实响应形状、免费云电脑的
实际启动延迟与工具触发条件、真实命理报告质量（须人工评审）。

## 6. 真实 API 专项测试申请（待用户授权）

在获得用户明确授权前，不进行任何真实 API 调用。本申请待批准后执行：

- **目的**：验证第 5 节所列真实 API 能力与 AI-01～AI-20 中离线无法验证的部分，
  特别是 P0 会话隔离的真实表现。
- **凭据注入方式**：用户在可信环境通过环境变量 `TIANJI_AI_KEY_SIMULAR` 注入
  单个测试 Key；不写入 Git、不写入测试报告、不经过聊天明文传输。
- **数据范围**：合成命盘与合成用户标记 only；不发送真实用户姓名、出生资料、
  联系方式或密封知识库原文。
- **测试用例**：9 项真实测试复核（与任务书相同的 9 类：中文问答、复杂推理、
  Python/Java 开发、SQL 优化、K8s 运维、长上下文、长代码生成、JSON 输出）+
  两合成用户隔离正反例（不同 marker、不同会话）+ 多轮追问 2 轮 +
  额度/探针读取（`/models`、`/account`）。
- **预计消耗**：按九项观测，总 Token 约 10 万，最多约 $0.10（按观测费用合计
  $0.09，留余量）；授权记录 `budget_usd` 上限 $0.50、attempt 上限 5 次，
  24h 有效；超出即停。
- **前置**：本 PR 合并后（或用户另行指定）再申请执行；`ai_enabled` 保持 False，
  直至真实测试通过并经最终复审与合并授权。

## 7. 是否具备进入下一阶段的条件

- **第三阶段（离线验收）**：已完成，82/82 通过，回归 196/196 通过。
- **第四阶段（独立 PR、CI 全绿、停在复审）**：2026-12-19 集成批执行——
  rebase 到 live main、按 TJ-031.45/E0454 立项（旧预期号已随第三批与
  修复车道合并顺位消解）、新基线重跑专项与回归、三门禁/CI/机上密封
  全绿后停独立复审，合并等用户授权。
- **第五阶段后（真实 API 专项测试）**：不具备——须先获用户对第 6 节申请的
  明确授权，且须先完成 PR 与复审。
