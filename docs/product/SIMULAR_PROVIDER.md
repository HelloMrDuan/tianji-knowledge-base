# Simular Sai AI Provider 接入说明（TJ-031.45）

状态：实现 + 离线验收完成；2026-12-19 集成批 rebase 到 live main 并建 PR 停独立复审，**未合并，未部署，`ai_enabled` 保持 False**。
分支：`tj-simular-provider`，离线实现基线 main `849fd0ff`，集成基线见台账 E0454。真实 API 调用次数：0。

## 1. 这是什么

在现有 AI 架构（`ai_vendor_config` 注册表 → `ai_providers.provider_from_vendor` →
`ai_call_manager.complete_text` / `complete_text_stream` → `ai_metering`）上，
正式接入 Simular Sai API 作为可配置 AI 推理供应商。不是临时 Demo 或单独测试脚本：
它走同一授权门禁、同一预算台账、同一计量、同一提示词与回复校验链路。

Simular 不是 OpenAI 兼容接口：它是异步 agent API（提交任务 → 轮询事件 →
取文本），且自带一台 Windows 云电脑。Provider 实现按官方文档的实际协议工作，
不把它当作 Chat Completions 直接调用。

## 2. 文件与改动范围

新增：

- `src/tianji_kb/ai_simular.py` — SimularClient（异步协议客户端）、SimularProvider
  （chat / chat_stream，`session_key` 多轮）、SimularSessionStore（进程级会话绑定）、
  `parse_usage` / `parse_events_payload`（防御性解析）、`probe_simular_status`。
- `src/tianji_kb/ai_key_pool.py` — 通用多 Key 资源池（ApiKeySlot / ApiKeyPool，
  调度、健康、冷却、ToS 门）。
- `tests/test_simular_provider.py`（28）、`tests/test_simular_key_pool.py`（16）、
  `tests/test_simular_call_manager.py`（18）、`tests/test_simular_acceptance.py`（20）。

修改：

- `src/tianji_kb/ai_vendor_config.py` — 注册 `simular`（base
  `https://api.simular.ai/v1/agents`，模型 `auto`，quota `free_daily_credits`，
  key_env `TIANJI_AI_KEY_SIMULAR`，failover_priority 4，enabled True，driver
  `simular`，probe_kind `simular`）；VendorConfig 增加 `driver` / `probe_kind`；
  **默认故障转移顺序不变（AMD → 端砚），Simular 不在其中**，须经
  `TIANJI_AI_FAILOVER_ORDER` 显式选择。
- `src/tianji_kb/ai_providers.py` — `provider_from_vendor` 按 settings 的 driver
  分发（`simular` → SimularProvider）。
- `src/tianji_kb/ai_metering.py` — MeterRecord 增加 cache_read_tokens /
  cache_write_tokens / cost_usd / actual_model / key_fingerprint / session_id /
  model_calls；summary 聚合这些字段；`estimate_cost("simular")` → None（无官方价目），
  `cost_unit_for("simular")` → `"usd"`。
- `src/tianji_kb/ai_call_manager.py` — USD 授权分支（`budget_usd` ≤ 0.50）、
  临时保留费率 `SIMULAR_USD_PER_1K_TOKENS = 0.01`（PROVISIONAL，见第 5 节）、
  台账单位标签（`pts_spent` / `pts_reserved` 字段名保留，值按记录单位存放并附
  `unit`）、`_build_provider` 与 `_probe_vendor` 的 Simular 分支、
  `AiCallResult.extra` 透传 Simular 计量、`complete_text_session(session_key, …)`、
  **Simular turn 在 manager 层永不重试**（见第 4 节）。
- `tests/test_tj0428_call_manager.py`、`tests/test_tj0428_vendor_config.py` —
  仅更新两处注册表期望列表（新供应商加入，仍为精确相等断言）与 key-material
  扫描列表（加入两个新源文件，收紧门禁）。

未改动：提示词、回复校验、场景接线、命理规则、台账文件、生产配置。

## 3. 接入架构

```
interpret_scene (ai_interpretation)
  -> call_fn = complete_text / complete_text_session (ai_call_manager)
    -> _build_provider("simular") -> SimularProvider(settings, pool=get_pool("simular"))
      -> _resolve_slot()          # 池取槽（单 Key 时走 settings 直连）
      -> client.new_session()     # 单次调用每次轮换全新会话；多轮复用绑定会话
      -> client.submit_message()  # POST /message, wait=false, 恰好一次
      -> client.wait_turn()       # GET /events 轮询，cursor 续读，瞬时失败在预算内重试
      -> parse_events_payload()   # 按事件 id 去重 text-delta；非文本事件失败关闭
    -> _record_detail() -> AiCallResult.extra -> record_call() -> MeterStore
  -> verify_interpretation_text() # 引文逐字校验 + 禁用内容（既有链路，不动）
```

关键契约：

- **文本前缀**：每次提交的消息以 `Only respond with text. Do not use computer tools. `
  开头；`autonomous` 永不发送；`/approve` 永不调用。
- **单次调用全新会话**：`complete_text` 每次经 `POST /new-session` 轮换，
  旧任务的上下文不进入新调用。`machineId` 为必填（2026-12-19 真实 API
  验证：不带返回 400 `invalid_body`；不轮换会继承既往上下文，实测
  input 107773 tokens）。解析口径（TJ-031.46）：配置
  `TIANJI_AI_SIMULAR_MACHINE_ID` 优先；否则经 `GET /machines` 解析，
  账户恰一台电脑才用（按凭据槽缓存），零/多台 fail-closed 报
  `machine_id_unresolved`，无 machineId 时 `new_session` 拒绝发请求。
- **提交恰好一次**：`POST /message` 超时时错误带 `submit_unknown=True`，
  调用方永不重提（重提会产生重复任务并重复计费）。
- **轮询内重试**：`wait_turn` 在轮询预算内用 cursor 重试瞬时失败（500、网络抖动），
  保持去重；预算耗尽报 `timeout`。
- **失败关闭**：任何非文本事件（tool-input-start、tool-output、approval request）、
  非 `stop` 的 finish 原因、空文本、超时，均报 SimularError，不合成文本。
- **费用**：`usage` 是本次任务，`sessionUsage` 是整个会话——**禁止把 sessionUsage
  累加入单次调用记录**。`costUsd == 0` 且有 Token 消耗时记 `rounded_zero=True`，
  费用视为未知、永不算免费；台账此时按保留费率结算，永不记 0。
- **实际模型**：以 `usage.byModel` 中费用最大的条目为准（provider 标记与实际推理模型
  可能不同）。

## 4. 多 Key 资源池与会话隔离

池（`ai_key_pool.py`）是通用供应商能力，不是 Simular 专属：

- 每 Key 独立启用/禁用、健康状态、并发限制、调用统计、冷却状态、额度状态。
- 调度：在途最少优先，并列时已知余额最高优先。
- 鉴权失败 → 槽永久隔离（`isolated`，直至运维重配）；额度耗尽（insufficient_balance /
  computer_time_exhausted / spend_cap_reached）→ 停放至下一 UTC 午夜；限流 → 冷却 60 秒；
  瞬时故障 → 冷却 30 秒。
- 凭据标识只用 Key 的 SHA-256 前 12 位十六进制；`ApiKeySlot` 的 `key` 字段
  `repr=False`，`describe()` 只含指纹，日志与计量中永不出现原始 Key。
- **ToS 门**：未设置 `TIANJI_AI_MULTIKEY_TOS_VERIFIED=1` 时，只有第一个槽可用，
  其余为 `disabled_pending_tos`。多账户汇集免费额度属于 Simular 条款禁止的规避行为，
  见 `SIMULAR_TOS_VERIFICATION.md`；多 Key 能力只做模拟验收。

会话（`ai_simular.SimularSessionStore`，进程级，线程安全）：

- `complete_text_session(session_key, …)`：首次调用轮换新会话并绑定
  （local key → vendor session id → 凭据槽指纹）；后续调用复用绑定，同一会话不跨槽迁移。
- 双向绑定冲突均拒绝（`session_conflict`）：local key 已绑其他 vendor 会话，或
  vendor 会话已绑其他 local key。
- 每会话同时最多一个在途 turn，第二个报 `session_busy`；会话 turn 只尝试一次，
  不重试（重试会在同一会话上重复提交）。
- `session_key` 由调用方提供的不透明键；存储与日志中只出现其 SHA-256 前 12 位。

## 5. 配置与授权

环境变量（Key 只经环境变量注入，永不进 Git、前端、日志、测试报告）：

| 变量 | 说明 |
|---|---|
| `TIANJI_AI_KEY_SIMULAR` | 单 Key（必需；或共享 `TIANJI_AI_API_KEY`） |
| `TIANJI_AI_KEYS_SIMULAR` | 多 Key 时为环境变量名列表（逗号分隔），如 `TIANJI_AI_KEY_SIMULAR_A,TIANJI_AI_KEY_SIMULAR_B` |
| `TIANJI_AI_SIMULAR_MACHINE_ID` | 稳定计算机标识（`/new-session` 必填）；不设则经 `GET /machines` 解析，恰一台才用、零/多台失败关闭 |
| `TIANJI_AI_KEY_SIMULAR_MAX_CONCURRENCY` | 每槽并发上限（默认 1；供应商每台电脑一次只跑一个任务） |
| `TIANJI_AI_MULTIKEY_TOS_VERIFIED` | `1` 时打开多槽（须先核实服务条款，见第 6 节）；默认关闭 |
| `TIANJI_AI_FAILOVER_ORDER` | 显式加入 `simular` 才会被 `complete_text` 选用 |
| `TIANJI_AI_VENDOR` | 主供应商选 `simular` 时 `complete_text_session` 才可用 |

授权记录（`ai product call` scope，与既有规则相同）：approver 恰为 `user`、
24h 内有效、单次认领、attempt 上限。Simular 分支的预算字段是 **`budget_usd`**
（正数且 ≤ 0.50，即半个免费日额度）；带 `budget_pts` 的记录对 Simular 无效，
带 `budget_usd` 的记录对 pts 供应商无效。

保留费率（PROVISIONAL）：`SIMULAR_USD_PER_1K_TOKENS = 0.01`。
九项真实测试观测到的最差单价约 $0.0013/1k Token，费率约为其 7.6 倍；
每记录残余舍入上限为 5 次 × $0.005 = $0.025，远小于 $0.50 上限。
Simular 不公布按 Token 价目，正式生产前必须按官方定价重新核实；
`estimate_cost("simular")` 返回 None，成功调用按供应商报告的 costUsd 记账，
报告为 0 或缺失时按保留费率结算。

逻辑配置项（按既有项目风格命名，均已实现）：provider_enabled（注册表 enabled）、
base_url、default_model（`auto`）、api_keys（环境变量）、request_timeout（settings
timeout，默认 20s）、polling_interval、max_polling_duration、max_concurrency（池）、
retry_limit（提交 0 次重试；轮询内瞬时失败有界重试）、minimum_balance（额度耗尽即停放）、
daily_budget（授权记录 `budget_usd`）、fallback_provider（既有 failover 顺序；
Simular 记录不授权其他供应商时不降级）。

## 6. 服务条款核实结论（摘要）

全文见 `SIMULAR_TOS_VERIFICATION.md`（2026-12-10 核实）。结论：

- 条款现状**不允许面向客户使用**（须企业协议或书面补充条款）；多账户汇集免费额度
  属于被禁的规避行为。因此 Simular **不在默认故障转移顺序中**，多 Key 池默认只启用
  单槽，生产端用户流量接入保持关闭，直至企业授权到位。
- 供应商**没有工具禁用开关**：提示词层面的“不使用工具”之外无技术强制；
  Provider 对任何非文本事件失败关闭（AI-20）。
- 同一账户下的多个 Key 可以互相列出并读取该账户的会话，Key 分离不是 Key 之间的
  访问控制——不同用户的会话隔离靠每次轮换全新会话 + 本地绑定，不靠多 Key。

## 7. 后台管理接线

无需新增页面：管理后台 `ProviderGovernancePage.tsx` 渲染 `/api/v1/ai/status` 的
供应商列表；`get_vendor_status` 已包含 simular（无 Key 时报 `access_ok: false`，
不发网络请求；有 Key 时经 `probe_simular_status` 读 `/models` + `/account`）。
计量行新增字段进入 `MeterStore.summary()` 的 `by_provider` 聚合（cost_usd、
cache_read_tokens、cache_write_tokens、model_calls）与 JSONL 行。

## 8. 已知限制与未验证项

- 紫微斗数与大六壬在 `src/` 中无确定性引擎、无 SCENES 入口：AI-02 / AI-04 只能在
  Provider 层验证，缺口已在验收报告中写明。
- 喜用拒判、未裁定规则、提示词注入的保护目前在提示词指令 + 回复校验层，
  没有把回复与确定性依据逐项比对的生产校验器（AI-07 / AI-08 / AI-12 为 PARTIAL）。
- 结构化输出（output_schema）未接线，Provider 返回纯文本（AI-13 为 PARTIAL）。
- 官方文档为 API 0.4.0，1.0.0 之前可能变化；`/new-session` 须带 machineId 与响应 `{sessionId}`、`/account` 形状已于
  2026-12-19 真实专项测试核实（见 SIMULAR_REAL_API_TEST_REPORT.md）；`/machines`
  响应形状按官方文档防御解析，未真实调用验证（探针解析是防御性的，未知报 unknown）。
- 真实 API 能力尚未验证：会话隔离的真实表现、每日额度刷新机制、多轮上下文、
  并发限制、长上下文与长代码的真实成本。见验收报告的真实 API 专项测试申请。

## 9. 测试与回归

- 新测试 82 个，全部通过（unittest + httpx MockTransport，假 Key、合成数据）：
  `test_simular_provider` 28、`test_simular_key_pool` 16、
  `test_simular_call_manager` 18、`test_simular_acceptance` 20。
- 回归：`test_tj0428_*` + interpret/dream AI 模块 196 个测试全部通过；
  phase3 / career 与 `test_tj0281_dream_interpret_public` 的失败与 pristine
  main `849fd0ff` 的基线失败集完全相同（密封数据缺失所致，非本分支引入）。
- 修复记录：`_worst_case_cost_pts` 曾被改名误删，已恢复（两处既有测试依赖它）；
  `ApiKeySlot` 的 dataclass 默认 repr 会打出原始 Key，已改为 `repr=False`
  （并加测试锁定）；`ai_call_manager` 曾误读 `last_simular_detail`，
  已修正为 Provider 实际暴露的 `last_detail`；保留费率边际的“10 倍”说法算错了，
  已按实测最差单价修正为约 7.6 倍。
- 本地运行：`PYTHONPATH=src:tests ~/workspace/.venvs/simular-provider/bin/python
  -m unittest tests.test_simular_provider tests.test_simular_key_pool
  tests.test_simular_call_manager tests.test_simular_acceptance`。
