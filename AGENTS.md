# 天机项目接管入口

先读 [产品开发总目录](docs/product/README.md)，而非仅依据历史聊天、台账概述或 CI 数量判断项目已完成。

## 唯一依据与阅读顺序

1. [产品总纲](docs/product/PRODUCT_MASTER_PLAN_V1.md)、[原设计](docs/product/ORIGINAL_DESIGN_BASELINE_V1.md) 与 [页面规格](docs/product/PAGE_SPECIFICATIONS_V1.md)：面向真实用户的生活场景优先，保留已经确认的古风设计。
2. [实施计划](docs/product/IMPLEMENTATION_PLAN_V1.md) → [WBS 任务定义](docs/product/DETAILED_DELIVERY_BACKLOG_V1.md) → [当前逐任务状态](docs/product/TASK_STATUS.md) → [追加式历史](docs/product/TASK_HISTORY.md)。父级 [EXECUTION_LEDGER](docs/product/EXECUTION_LEDGER.md) 仅作汇总和历史参考，不能覆盖原子任务状态。按 [执行制度](docs/product/TASK_EXECUTION_RULES.md) §7 的现行批次规则；保留校验器支持的合法单任务 PR。
3. [架构](docs/ARCHITECTURE.md)、[场景执行链](docs/scenarios/RUNTIME.md)、[能力地图](docs/product/KNOWLEDGE_CAPABILITY_MAP.md)、[知识缺口](docs/product/KNOWLEDGE_GAPS.md)。具体命理裁定查对应任务的 WBS、历史事件、审议文档及用户明确结论；研究成果、事实、正式判断不得混同。
4. [公开资料边界](docs/PUBLIC_DATA_SURFACE.md)、[私有迁移](docs/PRIVATE_KNOWLEDGE_CUTOVER.md)、[可信机器验收](docs/product/TRUSTED_MACHINE_COMMANDS.md)：密封知识、私有原文、manifest、生产配置和密钥不得进入公开仓、日志、前端或共享构件。

## 接手与开发

- 核对 main/工作分支 HEAD、未合并 PR、干净度和当前实际部署证据；先辨别源码、公开 CI、离线密封验收、线上实测四种状态，记录尚未验证项。禁止将历史文档中的 SHA 当当前运行版本。
- 以用户价值、核心计算和业务调用链优先；查看 WBS 和真实代码，先修已知错误与已具依据的断链，再完善独立核心任务。统一裁定未获批准不意味着整领域停工；保持原裁定及研究级别。无明确产品价值的供应商扩张、外围工具与重复关账暂缓。
- 运行 `python scripts/check_task_tracking.py --json` 获取由现有 Markdown 台账实时派生的状态摘要（不是第二套台账，也不证明真实合并或部署）。开发先认领任务，检查现有调用链，补正/反/边界用例，走真实 API 或浏览器路径；任务及阻塞记录回填 WBS、TASK_STATUS 和 TASK_HISTORY。继续其他不依赖阻塞项的任务，以产品效果为进度衡量。
- 每轮交接记录确切 public/private SHA（权限允许时）、分支及 HEAD、PR、环境实际运行版本（有证据才填）、已完成/在做/阻塞/待授权、工作现场和复现步骤、下一项有价值任务。用现有状态和历史承载事实，不另立可编辑表。

## 本地验证与边界

公开工程安装、启动与前端入口见 [根 README](README.md) 及 [可信机器验收](docs/product/TRUSTED_MACHINE_COMMANDS.md)。公开代码可以单独审查和跑非敏感测试；完整运行、真实知识算法和密封验收须具备经授权的可信知识快照，缺失即注明未验证。用公开命令检查任务门禁：

```bash
python scripts/check_task_tracking.py
python -m unittest discover -s tests -p 'test_task_tracking*.py' -v
```

向开发分支提交和提 PR 可在用户授权内执行；**合并 main、生产部署、真实 AI 调用、外部费用、不可逆数据库/历史数据操作、重大命理裁定及整体产品或视觉变更均须用户明确批准**。保持 ai_enabled=false；不得自行触发自动部署或绕过门禁。待授权时继续其他独立任务。
