# 六爻公开结构链真实 HTTP 补充验收

本脚本只补已审结构事实的下游接口证据，不新增算法、裁定或公开研究功能。使用现有可信机真实后端、原始 PIN、锁、静态构建、应用 socket guard 与零供应商调用的既有验收流程。原机器的 protected source 和原始响应不能复制或输出。

## 运行

```sh
python -B scripts/trusted_daily/liuyao_structure_real.py --check-public-contract
python -B scripts/trusted_daily/liuyao_structure_real.py http://127.0.0.1:<原验收配置web端口>
```

第一条为合成投影夹具自检（6 正、12 负、6 个非法 URL），不是 HTTP 实测、不是密封知识实测。第二条仅接受显式 IPv4 loopback URL 与合法十进制端口；不接受代理、重定向或额外路径。由既有可信机 runner 经同一 socket guard 执行，前后读取 `/api/v1/ai/status` 并要求 ai_enabled=false；原 runner 另核 provider/guard/浏览器外联计数、真实锁与监听清理。无 real AI、无生产访问。

真实固定矩阵 **8 POST：5 次合法 public execute、1 次合法 question、2 次非法 public execute；6 HTTP200、2 HTTP422**。公开入口由 `src/tianji_kb/api.py` 的 public_execute_request 与 public_scenario_request 声明；question 输入与 result 由 `src/tianji_kb/scenario_engine.py::_question/_normalize_raw` 定义。正确错误码 invalid_input；其他状态不视作预期失败。execute 使用 production、explain=false、variant jingfang-eight-palaces-v1；question 不接受手工日月。每个输入固定 zone=Asia/Shanghai。

|公开时间|六爻（自下而上）|日柱/月柱|旬空、月破、动爻位置|
|---|---|---|---|
|1990-05-06T03:05:26+09:00|全7|辛未/庚辰|[6]/[6]/[]|
|1990-05-06T03:35:26+09:00|全7|辛未/辛巳|[6]/[]/[]|
|1990-05-06T04:05:26+09:00|全7|辛未/辛巳|[6]/[]/[]|
|2000-01-07T12:00:00+08:00|全7|甲子/丁丑|[6]/[]/[]|
|2000-01-07T12:00:00+08:00|第4=9，其余7|甲子/丁丑|[6]/[]/[4]|
|复用恰节时间|全7，question|同 execute|同 execute|
|首例错误+08:00|全7|拒绝|422|
|首例附手输 month_branch=辰|全7|拒绝|422|

依据 `tests/test_tj0424_liuyao_xunkong_yuepo.py` 的 Qian Golden 六纳甲甲子、甲寅、甲辰、壬午、壬申、壬戌和 `src/tianji_kb/operations/liuyao_chart.py` 实际生产 chart；1990 立夏绝对时点使用已审 calendar provider DST baseline（1990-05-05T18:35:26Z）。公共 execute 的 calendar 必须绑定真实输入 instant、offset、日/月和节气时点；question 按合同没有 calendar，须与同输入 execute.chart 及公开引用完全一致。逐爻 position/value/najia/moving/empty/month_break 均核实，所有六份合法响应共36爻、1个月破命中、1个动爻、43条公开规则匹配。真实规则匹配为七个已执行规则，月破额外 selection 必须复用第七个（实际已执行月破规则）的响应内 R/E 引用；不写死任何实际 R 序号。每个证据别名要有公开目标，所有公开证据被引用，原始ID与原文不输出。周易原/变卦和动爻索引需与计算相符，严格 personal_prediction=false；不请求推断或吉凶。

L4/L5 日冲、日破、旺衰 **不是** 该 public HTTP chart 字段。单独的公开 helper 证据：`tests/test_tj0424_liuyao_xunkong_yuepo.py` 及 `tests/test_tj0426_liuyao_lane4.py` 中相应公开函数测试；同一 2000 输入 `prepare_inputs` 后对六乾枝调 `day_break_assessment`，第4均日冲，静→day_break=None / undetermined_weak_unknown，动→False / not_day_break_moving；`assess_wangshuai(line_month_day_structure(...))` 两者均 insufficient_basis、wangshuai=None、verdict=None。另使用前述3个DST时刻与2个坏输入核对公开 prepare_inputs；这些仅为真实公开纯函数验证，不冒称 HTTP 返回研究字段或密封规则源码已验证。

stdout 仅 JSON 白名单计数、布尔状态、固定失败断言标识，成功 exit0，否则 exit1；不打印实际盘面、典籍原文、错误回显、证据ID或任意响应。真实结果必须由原机执行产生。
