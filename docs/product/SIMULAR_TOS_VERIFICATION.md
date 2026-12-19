# Simular 协议与服务条款核实记录（TJ-031.45）

核实日期：2026-12-10。核实人：子代理（离线文档阅读，未调用真实 API）。
结论摘要：协议已按官方文档实现并经 Mock 离线验收；**条款现状不允许面向客户使用，
多账户汇集免费额度属于被禁的规避行为**；因此 Simular 不在默认故障转移顺序中，
多 Key 池默认只启用单槽，生产端用户流量接入保持关闭。

## 1. 官方文档（已读）

| 来源 | URL | 核实内容 |
|---|---|---|
| Sai API 文档 | https://platform.simular.ai/documentation | Base URL、鉴权、会话、提交、轮询、事件、用量、限流（API 0.4.0，1.0.0 之前可能变化） |
| Sessions 文档 | https://platform.simular.ai/documentation（Sessions 节） | 每 Key 每台电脑一个会话；`/new-session` 轮换；显式 sessionId 续会话；同一账户多 Key 可互相列出并读取会话 |
| Terms of Use | https://simular.ai （最后更新 2026-11-16） | 许可范围、禁止行为、合理使用、数据保留（全文已读，关键条见第 3 节） |
| 旧版 Browser（2024）/ Cloud（2025）条款 | 同上 | 账户不得共享他人、评估用途仅限个人非商业（与现行条款一致的方向） |

## 2. 协议核实（已实现并经 Mock 测试）

- Base URL `https://api.simular.ai/v1/agents`；鉴权 `Authorization: Bearer sapi_...`。
- 免费账户 1 个 Key，付费最多 20 个；每 API Key 每台电脑一个会话；
  `POST /new-session {channel: "api"}` 轮换会话（下一条消息从零上下文开始）；
  显式 sessionId 续会话；模型 `auto` 或 `/models` 中的 id，写入会话后保持。
- `POST /message`：`wait` 默认 true（SSE 流）/ false（202 + 轮询 `/events`）。
  本实现只用 `wait: false` + 轮询。`autonomous` 默认 false——**本实现永不发送**，
  永不调用 `/approve`。
- `options` 支持结构化输出（output_schema、inputs、success_criteria、
  recordTrajectory）——**本实现未接线**，返回纯文本（AI-13 PARTIAL）。
- `GET /turns/{turnId}` 存在，本实现未使用（轮询已覆盖）。
- 事件：text-delta（轮询中一个 delta 即整条消息；流中同 id 拼接）、
  reasoning-delta、data-progress、tool-input-start / available、
  tool-output-error（含 `free_computer_time_exhausted`）、
  data-approval-request、finish（finishReason stop）、error（含
  `insufficient_credits` + resetsAt）。状态 running / needs_approval / idle / error。
- cursor 为不透明 base64url，下次作 since 传入；`usage` 为本次任务，
  `sessionUsage` 为整个会话（**禁止把 sessionUsage 累加入单次调用记录**）；
  costUsd 是实时指引而非账单数字（不含选模型、定位元素、任务后 schema/检查调用）。
- 新会话使旧任务脱离上下文（解释了前期测试中缓存 Token 的增长趋势）。
- 每台电脑一次只跑一个任务，忙时消息被停放；免费账户每日首个任务约 2 分钟启动云电脑；
  轮询 429 在每小时 1200 次后出现；`POST /message` 免费 60/小时（付费 600）、
  `/new-session` 免费 20/小时（付费 200）、`/abort` 20/小时、`/approve` 20/分钟；
  每 Key 月度消费上限触发时返回 403 `spend_cap_reached`。
- 免费：1 台共用 Windows 云电脑、每日时长上限、每日积分发放、仅 auto、
  首个 Key 前须手机验证；每日具体数字只在控制台显示。
- `GET /account` 返回套餐与可花积分（Billing 不可达时 credits 为 null；
  无限套餐 credits.usd 为 null）。

**供应商没有工具禁用开关**（2026-12-10 文档核查结论）：提示词层面的“不使用工具”
指令之外无技术强制。Provider 对任何非文本事件失败关闭（fail-closed）。
AI-20 真实 API 验证前不得接入真实用户数据。

## 3. 服务条款核实（关键条，2026-11-16 版）

- §2 许可：有限、非独占、不可转让、不可再许可，仅供客户内部业务或个人生产力用途；
  “任何面向客户的转售、托管服务提供、或为第三方终端用户提供 Box，均须依据适用订单、
  书面企业协议或补充条款获得授权。”
- §4 禁止绕过限流或访问限制，“包括轮换凭据或更换 Connected AI Client”，以及规避
  滥用检测、限流、账户暂停等保护措施；合理使用条款禁止用脚本/自动化手段规避套餐睡眠、
  闲置、使用或资源限制。
- §3：Box 不对 shell 命令、浏览器发邮件、删除文件、更改账户凭据等操作独立要求用户批准，
  批准提示由第三方客户端控制。
- §6：Simular 可为提供服务而存储会话/对话内容；未经客户明确书面选择加入，
  不用客户内容训练公开/第三方/通用跨客户模型。
- §7：Box 会保留文件、应用状态、浏览器登录、Cookie、SSH Key、shell 历史；
  更换客户端不隔离工作区、不清除数据。
- §10：积分不可转让；免费注册积分（含初始 5,000）自发放起 90 天过期；Simular 可提前
  通知后修改、减少、暂停或终止免费积分；从未付费用户闲置 14 天后删除 Box。

**核实结论**：

1. 条款现状不允许面向客户使用，须企业协议。Simular 注册但不在默认故障转移顺序中；
   生产端用户流量接入保持关闭，直至企业授权到位。
2. 多账户汇集免费额度属于被禁的规避行为。单账户测试配置 only，多 Key 只模拟验收；
   `TIANJI_AI_MULTIKEY_TOS_VERIFIED=1` 门默认关闭。
3. 同一账户多 Key 可互相读取会话，Key 分离不是访问控制；用户隔离靠会话轮换 + 本地绑定。

## 4. 未核实项（须真实 API 或官方确认）

- `/new-session` 与 `/account` 的真实响应形状（实现按文档推断 + 防御性解析，
  未知报 unknown，不编造）。
- 每日额度的实际刷新时刻与免费积分发放规则（控制台数字）。
- 会话隔离的真实表现、并发限制的真实行为、云电脑工具调用的实际触发条件。
- 官方按 Token 价目（保留费率 PROVISIONAL，见 SIMULAR_PROVIDER.md 第 5 节）。
- 企业协议的获取路径与适用订单形式（须用户与 Simular 官方确认）。
- API 0.4.0 → 1.0.0 的变更（文档注明 1.0.0 之前可能变化）。

## 5. 九项真实 API 测试观测（2026-12-10 任务书记录，非本次调用）

| 测试 | 耗时 | Token | 费用 |
|---|---|---|---|
| 中文问答 | 5.86s | 533 | $0 |
| 复杂推理 | 9.90s | 1764 | $0 |
| Python 开发 | 29.77s | 7587 | $0.01 |
| Java 开发 | 51.64s | 12793 | $0.01 |
| SQL 优化 | 91.44s | 13858 | $0.01 |
| K8s 运维 | 63.01s | 10247 | $0.01 |
| 长上下文 | 49.81s | 10629 | $0.01 |
| 长代码生成 | 125.10s | 35731 | $0.03 |
| JSON 输出 | 4.51s | 203 | $0 |

账户 1000 → 916 积分；余额 $1.00 → $0.92。最差观测单价约 $0.0013/1k Token
（$0.01 / 7.587k）；保留费率 $0.01/1k Token 约为其 7.6 倍。费用存在显示精度限制
（美分舍入）；每日额度实际刷新机制仍待验证；会话隔离、多轮对话、并发限制仍待验证；
通用测试不代表命理报告质量已验收。
