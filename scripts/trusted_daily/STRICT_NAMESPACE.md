# 建议纳入可信机命令文档：已建环境日常代表性验收入口（候选）

此补丁仅补 `docs/product/TRUSTED_MACHINE_COMMANDS.md` 的日常验收入口，不修改首次备份、正式 `scripts/accept_offline.py --suite all` 或产品台账。代码候选为 `trusted_retest.py`、`trusted_retest_config.example.json`、`zero-context-hardened-v2.mjs`、`test_trusted_retest.py`。正式仓库落位及复审另行决定。

## 验收前的受控配置

只由管理员在已授权可信机填写本地配置副本，示例中的尖括号/ABSOLUTE 是故意不可直接运行的占位符。**含实际路径的配置仅保留可信机，禁止提交 Git。** 不配置生产凭据、认证令牌、用户资料或真实 AI；pin 值只在 0600 已建立独立可信来源文件内部，不能复制到配置或打印。

| 字段 | 说明 |
|---|---|
| public_repo_url | 只允许仓库所有者的官方公开 HTTPS Git URL，不能使用本地镜像或重写 origin 绕过 |
| public_ref / public_sha / public_tree | 真实当前分支或标签及两个 40 位固定标识，均须提前从公开 Git 证据独立确认 |
| snapshot / trusted_pin_source / trusted_pin_format | 只读使用原有已授权知识快照；独立 pin 文件与快照、工作根分离。格式 `sha256-text` 为单行 64 位；`acceptance-json` 为管理员控制的历史正式 offline-controlled SUCCESS 回执，仅内部读取其中独立记录的 digest |
| accept_mutex / work_root | 必须使用原来部署/清理/验收共用的现存锁（不会创建替代锁）；工作根须事先存在且脱离 Git、快照和缓存 |
| python / git / node / npm / chromium | 固定已有离线工具链和已审核的正式版本；填写本机绝对路径 |
| node_modules_cache / node_cache_lockfile | 已验证的离线依赖目录及其配套 package-lock.json。锁文件哈希须和精确候选相同；runner 复制依赖到独立目录，拒绝越界/无效的软链接，不写原缓存 |
| browser_script | 加固 v2 脚本绝对路径，固定 SHA-256 门禁，不可替换为旧脚本 |
| unshare / ip | Linux 已存在且已获准使用的系统命令绝对路径；需要当前非特权用户可合法创建 user/network/PID namespace 并启用 namespace 内 loopback |
| bind_host / api_port / web_port | bind_host 固定 127.0.0.1，端口为两项不同的 1024…65535，且在隔离网络空间内检查空闲与退出释放 |

**不假设原可信机支持 user namespace。** 此版选择较严格的 Linux OS 级隔离：仅在受控前置阶段正常从官方公开 GitHub clone，此后要求新的 user/net/PID namespace，只存在 lo、无 IPv4/IPv6 默认路由，PID 1 负责异常结束时清理 namespace 内服务。它不使用 sudo，不变更宿主机/生产网络，不要求新增服务，不安装依赖；如果权限、命令、namespace 或缓存不足，直接失败并保留证据，不降级成程序守卫或放松门禁。旧版原机的19项真实验收已经有程序级后端网络防护、禁止 provider 和浏览器路由，不代表已验证 OS namespace，新版是更强选定门禁，必须另验。

## 使用方法

先把上述候选源码/配置示例从公开交接包放到授权的非生产执行目录，确认实际工作根已建且与快照、缓存隔离。填好本机私密配置副本后：

```bash
# 在本机执行，参数全部为受控配置；不要把路径/配置文件上传到公开仓。
<ACCEPT_PYTHON> trusted_retest.py --config <ABSOLUTE_LOCAL_CONFIG_JSON> --check-config
# 仅 config-valid，不证明任何真实业务。
<ACCEPT_PYTHON> trusted_retest.py --config <ABSOLUTE_LOCAL_CONFIG_JSON>
```

运行器先检查配置哈希和锁，再在全新 0700 隔离目录正常从官方公开 Git clone（仅这一步对外），精确 HEAD/tree/origin/clean 校验，不改 origin、不使用本地镜像。后续业务进入独立 namespace，在其中调用官方 `_assert_public_checkout`、`_verify_snapshot`、`assemble_private_backend`。快照和独立 pin 仅供官方校验/装配读取；工作产物全部写入独立目录，并在最后使用原 pin 复核快照，不能宣称已验证宿主机只读挂载。知识、运行时和覆盖构建通过后，用本地 Node 缓存复制品构建静态 UI，调整复制出的开发配置为隔离后端端口。

独立 API 与正式静态预览只绑定 loopback，使用新数据库路径、干净环境、不读生产配置；程序级 socket guard 及 ForbiddenProvider 明确生效；runner 和加固浏览器均独立检查 AI status 真实 HTTP200/false。浏览器仅访问同一 origin，两个规定 POST 各一次，拒绝其他方法、外联和 WebSocket；未知时刻必须不发 POST。回执由 runner 按闭集校验，含精确候选 commit/tree、独立 pin 匹配、受控构建、前后 AI 关闭、实际 HTTP 状态、29 个固定断言（加固版预期）、请求/阻断计数、provider 调用计数和监听释放；只有全部通过、退出码 0，才算本轮代表性验收 PASS。原始日志、私有装配和密封输出仅留在 0700 本机工作目录；stdout 不输出私料、pin、路径、内部响应或原始异常。运行目录可由受控工作根中的新建目录定位，清理遵循原 retention 策略，本 runner 不做不可逆删除。

## 本次公开验证和边界

在不访问原可信机且不启动真实后端或任何实际工具链子任务的情况下：
- Python 编译通过，Node 加固脚本语法检查通过。
- 19 项新增单元/CLI 负例通过（合成临时目录及绝不应被启动的假工具）：配置缺失/字段不符、非官方 repo、本地镜像 URL、非 loopback、非法 ref/commit/端口、pin 位置/权限、脚本 hash、锁占用不产生工作目录或 clone、namespace 非 loopback 失败、回执结构/类型/外联/AI 异常拒绝。
- namespace 可用性、实际密封装配、真实 HTTP/UI 从未在本轮重新执行，需等当前原机任务释放同一锁，独立审阅并得到授权后另跑。
- 已完成的19项代表性真实验收使用旧版 `zero-context.mjs`，不能与本加固候选预期29项互相冒充；不宣称生产或完整全量密封验收。
