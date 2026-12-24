# 接管审计快照（2026-12-24）

这是一次固定基线的证据记录，不是新的实时任务台账，也不表示全部接管验收已完成。当前任务状态仍以 WBS / TASK_STATUS / TASK_HISTORY 和真实 PR 为准。

## 基线与发现

- 公开基线 `9161bb91ef5e447920e3c4c150cb9179b2b95c40`（#639）；私有基线通过获授权的 GitHub 仓库证据核对（精确版本留在私有交接记录）；本次没有迁移私有原文、运行生产或访问真实用户资料。
- 公开 #640 正在审查，仅关账，已在其独立未合并分支占用 E0473–E0478，不能覆写或绕开顺序校验。此接管草案先在独立开发分支持久化；完成正式任务登记及基线复核后再提接管 PR，不自行合并 #640。
- 当前公开台账解析实际为 157 个原子任务，其中 80 已合并、21 已部署验收、24 进行中、18 已提交PR、10 阻塞、4 待做。此数字只代表台账，不代表功能覆盖率或部署实测。选题从用户可用功能反推，不继续把盲目关账、供应商扩张作为核心产出。
- `docs/product/KNOWLEDGE_GAPS.md` 为历史机器派生报告（生成依赖知识制品），仍以早期口径写“暂停页面开发”、较窄推演范围。实际 `scenario_engine.py` 已有经过限定审定的旺衰、格局 D-1、分体系喜用、角色门控大运和岁运接线；`api.py` 有非 AI 的梦境文化/解释入口。不可直接修改机器报告或把全部研究晋级：待可信环境重建覆盖检查再修正生成逻辑与报告。
- 统一计算异常回退经过二次源码核验：`tests/test_tj0426_unified_compute.py` 明确要求运行时不可用时回退、完整性异常传播；`BaziProfilePage.tsx` 有研究详批缺失提示。不是确认的缺陷，勿擅自移除回退或改变既有裁定。

## 本地实际验证（仅公开代码）

| 核验 | 结果 | 证据边界 |
| --- | --- | --- |
| Python 3.12、lunar-python 1.4.8 等依赖安装 | PASS | 真实本地公开仓 |
| `python scripts/check_task_tracking.py` | 157 任务、101 已完成态、472 历史事件 | 台账结构校验 |
| `python -m unittest discover -s tests -p 'test_task_tracking*.py' -q` | 24/24 PASS | 含接管 JSON 派生新测试；未改历史 |
| `python -m unittest discover -s tests -p 'test_tz_birth_calendar.py' -v` | 29/29 PASS | 公开历法与请求契约，非密封场景 |
| 合成输入 30 组 | 30/30 可复现；30 个不同四柱组合 | 仅确定性历法，不是专业预测准确性或 30 份报告验收 |
| `npm ci`、`npm run build` | PASS | 前端本地构建 |
| `python scripts/build_production_runtime.py` | BLOCKED：缺少 yijing 已审知识 bundle，退出 1 | 知识分仓的预期边界，禁止伪造制品 |
| FastAPI TestClient `/health`、`/api/v1/capabilities` | 503 | 真实缺失运行制品，不是线上故障 |
| FastAPI TestClient `/api/v1/scenarios` | 200；2 个 production、8 个 production_limited、1 个 research | 注册状态，不等于真实运行；dream 场景研究态，不等同独立非 AI 梦文化入口 |
| Uvicorn 本地 HTTP `/api/v1/scenarios/public` 样例八字请求 | 503 `runtime_unavailable` | 实际网络调用；未配置密封制品，非伪造结果 |
| 本地 Chromium：原首页 + 出生档案 56 项 | 52 通过 / 4 失败 | 2 项缺运行时前置；2 项指向旧解梦路由，已复核真实页面改为 `/dream-interpret`，修正对应测试，仍保留 AI 未启用及表单断言 |
| 修正后完整首页浏览器测试 | 20/20 PASS | 11 入口真实点击导航，移动端几何验证；解梦页标题、AI 未启用、表单可见，不证明后端已审查运行 |

30 组合成历法复现方法（在装好公开依赖的仓库运行，不输入真人资料）：

```python
from tianji_kb.calendar_tz import calendar_for_zone
from datetime import datetime
from zoneinfo import ZoneInfo
cases = []
for i in range(30):
    zone = ['Asia/Shanghai','Asia/Tokyo','Europe/London','America/New_York','Asia/Hong_Kong'][i % 5]
    birth = datetime(1960+i*2, 1+i%12, 1+i*7%27, i%24, 30, tzinfo=ZoneInfo(zone))
    result = calendar_for_zone(birth.isoformat(), zone)
    assert result == calendar_for_zone(birth.isoformat(), zone)
    cases.append(tuple(result[k] for k in ('year_ganzhi','month_ganzhi','day_ganzhi','hour_ganzhi')))
assert len(set(cases)) == 30
```

## 核心优先级和未完成门禁

1. 将 30 组输入扩为真实密封场景验收：全部 11 个生活场景与专业入口分别走实际 API 和浏览器，记录失败、拒判、重复、独立可判子项和真实差异。需要已授权可信机器，不能以公开历法样本替代。不使用真实 AI，不启用生产。
2. 用源代码、运行证据和既有证据链更新实际能力地图，特别区分研究、有限生产、完整生产、独立接线、裁定阻塞。真实知识利用率分母及完整私有原典审核目前未证实，不能以历史文档统计冒充。
3. 从真实测试中优先选最有产品价值、可独立闭环的计算或调用链缺陷；保留已裁定的拒判、角色门控、历法精度边界。避免为产生 PR 寻找不存在的 bug。
4. 优化生命周期场景报告、专业/普通双层交互；保留古风设计。参见 [竞品对标](COMPETITOR_ANALYSIS.md)。之后再安排其他术数、AI、商业能力。未经明确授权不开真实 AI、不合并、不部署、不付费。
5. 完整跨 AI 零上下文接管：验证仅凭 AGENTS 入口、安装说明、任务派生数据、可信快照指引能搭建并选择下一项；独立演练与密封运行仍待验证。本批实际改动是统一入口、导航纠偏和只读机器状态，无第二套台账。

## 第一轮方向纠偏的可复查依据

以冻结基线 TASK_STATUS 中 TJ-031.41～.57 的标题和交付内容为样本，按主要工作目的归类（同一项只归一类，混合项按主体归类；不代表工时、实际完成度或整个项目比例）：

- AI 供应商及配套 5 项：.45/.46/.49/.53/.54；其中安全门控应保留，供应商扩张不是当前核心任务。
- 运维和生产硬化 4 项：.47/.51/.52/.56；保留已有可靠性机制，重大故障除外，不继续扩建外围告警。
- 前台呈现、示例与文案修正 6 项：.41/.42/.43/.44/.48/.50；保留已审显示、术语去工程化与示例标记。
- 解梦知识范围与匹配扩展 2 项：.55/.57；保留已审成果，不宣称全部题材可判。

结论：近期核心八字推演与差异化业务报告不是主要工作批次；不因此否定既有工程和内容成果。接下来的任务优先以真实命盘差异及已有规则可独立接线为准，停止把完成台账作为功能交付。上述 17 项计数不用于替代 157 项全量验收。

## 独立零上下文接管演练（公开代码部分）

独立执行者从远端本分支 `bc5170bd7cf757cb7dd61db06e1b8fa842977302` 的 AGENTS 入口接手，未获历史聊天。真实复跑台账 24/24、出生历法 29/29、节气 19/19、前端构建；密封 runtime build 仍缺已审知识，未通过完整业务接管。复查未合并 PR，选中现有 TJ-029.2 的独立子切片，实际浏览器复现“清除全部本机资料”遗漏新增阅读模式偏好。

[独立产品候选分支](https://github.com/HelloMrDuan/tianji-knowledge-base/tree/dot/tianji-tj0292-reading-mode-reset) `6aa636eb03d663f25b15f093f6c41aea713c0697` 保留 3 个经过实测并逐文件核对的变更。真实 Chromium 6/6：取消保留偏好、确认清除后登记项删除并重新打开默认大众解读，保留非登记项；构建通过。匿名限流标识未改。跨标签阅读模式专项未独立实测，保持待验证。该候选不是已合并任务；因 #640 已预留后续事件，等待正式登记后再提 PR。环境特定的 Chromium 绝对路径不写成固定要求；离线安装依赖如未命中缓存，需要合规依赖镜像或可联网开发机。

## 30 组合成命盘的正式场景验收准备

已增加三个公开安全的测试源码文件：`tests/scenario_matrix_helpers.py`、`tests/test_takeover_scenario_metrics.py`、`tests/test_takeover_scenario_matrix_offline.py`，不包含真实个人资料、私有原文或结果。公开辅助测试 5/5 通过，包括四柱完整性、周/月记录长度、空值/零值/False 区分及不把回显输入计为差异。密封场景测试尚未执行；不会把合成辅助测试冒充真实业务结果。

- 公开：`PYTHONPATH=src:tests python -m unittest -v test_takeover_scenario_metrics`。
- 在已授权可信机器、经现有离线验收流程装配的精确候选运行时内，`PYTHONPATH=src:tests python -m unittest -v test_takeover_scenario_matrix_offline`；不得在缺少可信快照的公开 CI 跑密封测试。现有 accept_offline 的全量套件自动发现此测试，但成功 stdout 可能不保留；需要聚合指标时在同一可信装配中直接运行并保存聚合行。实际场景、警告、拒判、结构差异、完整性和重复文本只输出分场景聚合计数，同时检查 AI 关闭、外部网络及模型调用为零。重复不等于错误，待人工审阅可解释性。占问与梦境单独验证，不冒充命盘案例；真实浏览器全场景另走已有 real API Playwright，更新旧解梦入口后验证。
