# 历法 provider 固定 UTC+08 节气边界真实验收

本脚本仅在已授权可信机内的明确 loopback HTTP 端口访问既有静态前端同 origin 代理或真实后端；不启动服务、不安装依赖、不读密封知识或实际配置、不登录。只启用固定合成请求，标准库 http.client 明确 127.0.0.1、无代理/重定向、响应限8MiB；所有输出仅固定检查 ID、状态、布尔与计数，不输出响应、命理结果、路径、凭据。外围仍由 `trusted_application_retest.py` 持原锁、精确 commit/tree、独立 pin、verified offline cache，真实静态构建及原29浏览器断言；专项目标脚本以候选 SHA256 校验，使用现有 Python 应用 socket guard（同 counter）、相同 clean env/锁FD和进程清理，在原29通过后运行。推荐调用为 `<ACCEPT_PYTHON> <RUN_GUARD> --counter <EXISTING_COUNTER> run <ABSOLUTE_CANDIDATE_SCRIPT> http://127.0.0.1:<EXISTING_PORT>`；脚本自身 stdout 保存本机私有日志，只抽取本脚本白名单 JSON，真实阶段 exit0/成功及计数为必过门禁；外围仍检查 AI 前后关闭、provider/guard counters零、同一独立 pin 后验、端口释放。不是OS隔离或全量密封验收。脚本未在原机运行。

## 固定请求矩阵

26次 POST：15次 `/api/v1/public/execute`（`domain=bazi,variant=ziping-structural-v1,input={value,zone},mode=production,explain=false`）。立夏固定UTC 1990-05-05T18:35:26Z，−30m/恰秒/+30m三个时刻×上海+09、伦敦+01、东京+09；before 庚辰且上一节谷雨UTC三地一致且非未来、at/after 辛巳并回读精确立夏 UTC，恰秒有现存精度警示。小暑 UTC 1990-07-07T09:00:28Z，+30m×三地癸未、绝对节气起始同一个UTC；另冬季1月15日12Z三地+08/+00/+09非DST对照，只验证实际历法节气绝对时间和月柱一致，不猜未独立验证的天文秒。每个响应必须包含现有 public `calendar` 及 `chart.pillars`，验证月柱一致、出生地IANA offset及输入绝对瞬间；`project_execution` 除审计字段外递归保留顶层公开字段，calendar不在私密键表内，缺字段真实失败，禁止补造。

9次 standalone dayun `/api/v1/scenarios/public`（`scenario_id=dayun,input={birth_value,birth_zone,traditional_role}`）。三地各−30m男顺（future_jie）、+30m女逆（past_jie）、恰节女逆（past_jie）。正反真实公开 `direction.counted_jie.at` 转UTC与出生绝对秒相减为1800；三命 `duration.counting.whole_shichen_counted=0,sub_shichen_remainder_seconds=1800`、时长[0,10)日且8运真实区间，神峰整日零独立未决。恰节顶层与三命 `unresolved`，reason `zero_jie_boundary_convention_unreviewed`，duration.interval_days=null、8运 unresolved/start_interval=null、notice `zero_jie_boundary`；神峰零整日同样未决，不将0秒换算成已知零起运；不重新推导命理规则。

无角色：`bazi-profile` 合法省略 role→HTTP200、不含dayun_presentation；`dayun` 缺 role→HTTP422/detail.code=invalid_scenario_input。AI 前后 GET status HTTP200/false。全矩阵必须25 HTTP200、1 HTTP422、0 other，任一失败固定ID立即停。脚本 fixture 与真实结果严格分开；公开自检 `python calendar_dst_real.py --check-public-contract` 仅合成数据，192检查调用（包含拒绝前已成功的检查）返回成功；编译通过；`python calendar_dst_real.py https://example.com` 退出1且posts0，不启动网络。真实脚本SHA256见代码提交/候选核验；不得仅凭fixture宣称真实通过。

当前原机共享资源/空间须预检；保留现有证据，不用生产、不调用真实AI、不付费、不自动合并部署。
