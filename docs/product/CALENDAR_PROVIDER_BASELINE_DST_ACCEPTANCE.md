# 历史夏令时节气固定基准：公开验收说明

## 范围与原始缺陷

公开独立基线 `2d7ee39b4b9840d56dc0086293a0aac76ba22b18` (#646，tree `e586963a86a92b51be6c5efd69748fc00da72131`)。TJ-031.6 已定按节气真实瞬时归属、出生地日时与农历保持当地帧；TJ-017.3 §3.3、§5 已定组合校验失败拒绝整请求，恰逢节零距离不可判，方法并列、禁止岁数/单点日期及效力判定。此次只修同一历法 provider 的固定 UTC+08 读取基准与节距测量；不修改冻结 calendar.py、命理规则、旺衰/喜用裁定、角色、换算、交运精度、来源治理标志、公开边界或真实 AI。

夏令历史反例：已审核公开 `tests/test_tz_solar_term_instant.py` 1990 立夏 UTC 锁定 1990-05-05 18:35:26Z。其前30分钟，上海输入03:05:26+09、伦敦19:05:26+01、东京03:05:26+09 同一瞬时被旧历法提前归为立夏/辛巳，真实应谷雨/庚辰；旧节气起始戳甚至晚于出生。实际 prepare_inputs("bazi") 月柱同错，误差整1小时，远超既有60秒提示窗口。旧 adjacent_jie_distance 同源把 provider 墙读数直接贴上海夏令+09：该例 forward 错数芒种 2691652秒，backward 错数立夏1800秒；真实立夏精确时点 backward 错数3600秒而非0，+30分钟错数5400秒而非1800秒。单改历法会触发原“Birth-derived month pillar disagrees with chart”真实门禁，角色选中时可能使 bazi-profile、career、life、compatibility、dayun 整场景失败（公共处理路径 ValueError→422，非实际 HTTP 验收）；romance 的统一装配仍如实 not_assembled。两 adapter 同步对齐，保留以上原安全门禁。

## 独立公开双源实测证据与 D1纠正

实际包版本 sxtwl==2.0.7 / lunar-python==1.4.8。公开 Golden 所用固定+08表读数分别明确与历史民用时区隔离。可在隔离环境执行以下可复现的独立 replay（公开CI仍只依赖正式锁定的 lunar-python；新增测试固定这次独立结果，不安装新CI依赖）：

```python
import sxtwl
from lunar_python import Solar
from datetime import datetime, timezone, timedelta
fixed = timezone(timedelta(hours=8))
for x in sxtwl.getJieQiByYear(1990):
    if x.jqIndex not in (9, 13): continue
    name = {9:"立夏",13:"小暑"}[x.jqIndex]
    d = sxtwl.JD2DD(x.jd)
    ref = datetime(d.Y,d.M,d.D,int(d.h),int(d.m),0,tzinfo=fixed)+timedelta(seconds=d.s)
    reading = Solar.fromYmd(1990,7,1).getLunar().getJieQiTable()[name].toYmdHms()
    provider = datetime.strptime(reading,"%Y-%m-%d %H:%M:%S").replace(tzinfo=fixed)
    print(name,ref.astimezone(timezone.utc).isoformat(),provider.astimezone(timezone.utc).isoformat(),(provider-ref).total_seconds())
```

| 1990 节 | sxtwl UTC | lunar-python UTC | 差（秒） |
|---|---|---|---:|
| 立夏 | 05-05T18:35:26.267395Z | 05-05T18:35:26Z | -0.267395 |
| 小暑 | 07-07T09:00:28.303528Z | 07-07T09:00:28Z | -0.303528 |

两者差均在既有60秒窗口内；不是新增天文精度承诺。D1 原 test_dst_birth_single_instant 把小暑固定+08墙读数17:00:28误标为上海夏令+09，正确民用标记18:00:28+09，与 UTC 09:00:28Z 同一瞬时；原节距1931428秒纠正为1935028秒，原出生 UTC、+9、135°、真太阳时07:15:19、[2680,2690)日区间及所有既有裁定不变，并加强同时刻历法节气匹配和前1秒仍为夏至。

## 公开测试与保留边界

- 旧基线相关48/48，但新增历史DST临界检验4方法有12个 subtest 失败（exit1）。单修历法70/70；相邻节复测仍15失败、6错误（exit1）；两adapter初次228项有1个上述旧D1错误事实断言失败（保留，不隐去）。最终相关公开229/229，zero failures/errors/skips，exit0，git diff --check PASS。
- 最终新增方法覆盖1990三时区−61/−30/+30/+61分钟、−61/−30/0/+30/+61秒、精度提示、真实 bazi/liuyao/liuren/ziwei prepare_inputs、两方向相邻节与精确零节不可判、旧错月拒绝、2024春节与立春分别归年，原非DST、边界以及True Solar公开纯函数对照全部保留。独立前后84组（3区双日界）：本地日/时/农历/civil全相同，66全字段相同，18只正确区分节气/月柱/节气起始戳。
- 对同 ZoneInfo aware datetime 的墙时间减法边缘另做实际筛查：1949–2099 固定provider 3623节气瞬时×599个本机IANA区，筛查节气后3小时内偏移切换、阈值邻近与回拨差候选；367个墙差潜在阈值不符，实际通过校验的提示误判0（前端8区0）。未证明所有可能历史时间，未复现业务错误，本次不改变精度差的原实现。
- 真实私有序列/HTTP未在公开环境执行；须原可信机按最终精确 Head / 独立 PIN、真实静态后端、明确角色及不选角色进行实际业务验收。尤其检查历史DST前后的月柱/可见时间线、真实节距、零节合法不可判、角色拒判、无角色不调用大运及原真实AI关闭/零供应商。研究/流月/冻结 calendar 路径不扩大本次任务。不得据公开测试宣称真实密封通过、已部署或提高预测准确率。

公开命令（仓库根目录，已锁 lunar-python==1.4.8，tests 由项目原工作流选用）：

```bash
PYTHONPATH=src:tests python -m unittest test_tz_solar_term_instant test_tz_birth_calendar test_tj0317_honest_boundaries test_phase2_bazicalendaraudit test_tj0174_dayun_compose test_tj0173_dayun_timeline_view test_tj0173_dayun_public_presentation test_tj0424_true_solar_time.EquationOfTimeTests test_tj0424_true_solar_time.LongitudeCorrectionTests test_tj0424_true_solar_time.ApparentSolarTimeTests test_tj0424_true_solar_time.Batch3EoTTests test_tj0424_true_solar_time.MoreLongitudeTimezoneTests test_tj0424_true_solar_time.TzdbValidationTests -v
```
