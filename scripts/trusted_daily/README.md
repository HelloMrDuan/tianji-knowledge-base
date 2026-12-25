# 独立模式补充建议：既有可信机的 application + browser guarded 日常复验

本候选是原授权可信机既有应用级隔离方法的可复用参数化入口。**它不是严格 OS namespace 版的降级或自动 fallback，不提供 OS namespace 证明。** 原机已获得只读兼容性证据：非特权 unshare 的 mount /proc 被系统拒绝（退出 1）。严格版已原样保留，不适用当前环境，绝不尝试提权、权限改动或绕过。业务模式明确选择独立入口，所有回执固定 mode=application-browser-guarded、os_namespace_proof=false。

## 文件与运行前配置

- trusted_application_retest.py：新增独立入口，仅复用不变的 trusted_retest.py 里的公开 clone、精确版本核验、锁、工具链及回执等公共辅助方法；不调用严格版的 namespace 路径，不执行 unshare。
- application_socket_guard.py：在准备/后端 Python 进程内阻断非 loopback internet socket connect/connect_ex、bind/sendto/sendmsg 和非本地 DNS 请求并计数；ForbiddenProvider 只计数并拒绝调用，不连接供应商。
- trusted_application_retest_config.example.json：配置样板，mode 必须显式 application-browser-guarded，拒绝严格版配置及 namespace 字段。
- zero-context-hardened-v2.mjs：固定 hash 的29预期检查浏览器候选，不是原机已通过的19检查旧版。
- test_trusted_application_retest.py：独立公开负例，不启动真实后端。

与原严格版共用官方公开仓库、固定 commit/tree、独立可信 PIN 文件、现有 retention.lock、已验证 Python/Node/Chromium、配套离线依赖及受控短工作根等配置约定。实际配置在授权机器本地填写，严禁提交公开 Git。PIN 必须是独立来源文件，不得从待验快照自行取值，禁止打印或拷出。

work_root 必须是事先存在、脱离 Git/快照/缓存的受控父目录，绝对路径 UTF-8 长度不超过48字节；实际新目录采用短前缀 tj-，HOME、TMPDIR、后台及前端子目录均用短名，规避曾发生的 Chromium Unix socket 路径过长。端口在持原锁之后先实际检查，再于启动前复查，仅监听 127.0.0.1；发现任一占用立即失败，不停止或替换已有服务。锁忙同样直接失败，不创建工作目录，不启动 Git 或其它工具。

缓存采用显式 node_cache_mode=copy-verified，缓存配套 package-lock 文件与精确候选必须同 SHA256。复制 node_modules 至新目录，保留复制后仍指向复制树内的相对软链接（包括 .bin），拒绝越界或无效软链接，不联网安装。先前已通过的原机直连 symlink 方案属于历史证据；本候选不自动采用可能写入原缓存的直连 symlink，不额外建设缓存基础设施。磁盘或缓存/lockfile 不相容则阻塞，不改变原环境。

## 日常复验命令

将公共文件一同置于已授权可信机的非生产执行目录。由管理员填写本地应用级配置副本，使用原有受控工具链运行：

    <ACCEPT_PYTHON> trusted_application_retest.py --config <ABSOLUTE_LOCAL_CONFIG_JSON> --check-config
    # 仅 config-valid，不是后端或浏览器通过。
    <ACCEPT_PYTHON> trusted_application_retest.py --config <ABSOLUTE_LOCAL_CONFIG_JSON>

1. 持原共享锁、新独占目录、官方公开 GitHub HTTPS 正常 clean clone 指定分支/标签，核实 HEAD/tree/origin/clean 并进入原官方 checkout 校验。若 clone 不通或固定 SHA 不在浅克隆范围，保留失败，不用本地镜像改 origin。
2. 调用原官方快照校验、独立 PIN、装配到新目录；最后使用原 PIN 复核快照。代码按原有流程只读快照，不宣称 OS 只读挂载。准备脚本、后端配置及静态构建产物均局限新目录；清空继承的 proxy/provider/认证环境；Python 准备/服务使用应用 guard，npm 使用离线配置和固定缓存。
3. 实际后端和静态前端仅监听选定本机 loopback；前后真实 AI API HTTP200 且 ai_enabled === false；ForbiddenProvider 拒绝真实解释器调用。加固浏览器同 origin、规定两条 POST 各一次、拒绝其它 POST/外联/WebSocket，真实状态与 UI 断言相符。Python/浏览器守卫的零计数仅证明各自守卫观测，**不能推导系统所有进程、操作系统 DNS 或 Node/Chromium 所有底层网络均无外联，绝非 OS namespace proof**。批准运行时仍依赖既有可信机网络与权限边界；无 OS proof，不称 strict pass。
4. 最终 stdout 与可信机 receipt 仅固定阶段 ID、commit/tree、布尔、计数、HTTP 状态。原始日志、密封装配、内部响应仅保留在0700新目录。成功须完整独立 pin、runtime、实际静态构建、健康、AI false、provider 0、Python guard 阻断尝试 0、v2 29固定检查及退出/监听释放。finally 停止本轮进程组，验证端口可重新绑定并释放锁；真实后台/前端及业务子进程继承现存锁 FD。若整个进程被强杀或宿主故障而无法 finally，不能宣称已清理，须先独立检查本轮进程和端口、确认锁空闲，禁止抢占其它任务。

## 当前证据与限制

- 旧19项代表性真实复验已经在原可信环境 PASS；实际 HTTP200×2，AI0、监听0；原脚本 hash 保持不变。
- 严格 OS namespace 版原样保留，已知原机非特权 mount /proc 被拒绝，不适用当前环境。不提权、不绕过；旧19通过不属于严格版。
- 本应用+浏览器守卫候选仅公开静态和21项单元/CLI测试通过：真实合成锁占用、实际占用 loopback socket（非业务服务）时均 fail closed，未启动工具；非官方 repo、非 loopback、配置模式/缺失、pin/缓存/脚本 hash、AI false 严格布尔、禁止 provider、mock 底层网络函数证明 guard 先拒绝、回执闭集及外联/请求数异常拒绝。
- 加固 v2 的29检查为候选预期，待原机真实独立验收。本轮未使用原机、未运行实际受保护后端或业务外联。任何复验都不自动合并、部署、修改原环境/台账或调用真实AI；须与全量 offline-controlled、生产状态各自分开。

## 固定候选真实回执（2026-12-24）

原可信机用独立短非 Git 临时根复验，`TMPDIR=<受控短临时根> <ACCEPT_PYTHON> -m unittest test_trusted_retest test_trusted_application_retest -q` 40/40，配置 `--check-config` 退出0（配置成功不等于业务成功）。固定候选 `7a27d52440524910c20b0ffd6c89a75cd0e71ea0` 的单条命令实际成功，29/29 检查、两次真实业务 HTTP200、独立 pin 匹配、AI 前后200/false、未知时刻0计算请求、provider/应用级 socket 守卫/外联/额外写/WS/页面错误/监听均0，exit0；回执显式 `os_namespace_proof=false`。其他临时目录过长或位于 Git 根内时，安全前置拒绝系保留证据，不应放宽门禁。正式 PR Head 的独立执行复验待完成。管理员只需提供已授权的本机受控 config 文件位置，不向接手者暴露 PIN 值、实际路径列表或凭据；接手者按上述命令使用配置、输出固定白名单结果。
