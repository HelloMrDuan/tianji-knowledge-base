# 节气月实际瞬时基准验收说明（B1/B2）

基线：婚恋已保存候选 358bd9d281af826c081765b3682ca4006165926e，tree 5436791fafff02cd7ad7f06c4c5b47133553d18a；较前一已实测候选仅追加真实婚恋验收脚本及 README。已逐 Git blob 核对本次两产品模块、历法适配器、场景引擎与三既有测试文件。本轮是 B1（TJ-031.26/E0435）与 B2（TJ-031.27/E0436）已裁定节气月、实际观察瞬时的技术对齐，不新增命理规则、推断、角色或审批，不改冻结 calendar.py、年度及司令研究链、名义月干支或日时算法，生产不动。

## 复现

- bazi_liuyue._provider_jie_instant 原将 provider 固定 UTC+08 墙表贴到历史 Asia/Shanghai 民用 +09，B1 自检又读取同样错误基准的冻结历法；bazi_liuri.resolve_flow_month 同样从冻结历法选月。B1 公历月重叠列表及 B2 流日联动均消费这些事实。
- 1990 立夏真实 provider UTC 1990-05-05T18:35:26Z（Shanghai 1990-05-06T03:35:26+09），原 B1 起点 UTC 17:35:26Z；合法观察早30分钟原 B2 误 resolved 辛巳，正确庚辰。1990 小暑真实 UTC 1990-07-07T09:00:28Z（Shanghai 18:00:28+09），原起点 UTC 08:00:28Z；早30分钟原 B2 误 resolved 癸未，正确壬午。#647 已独立对照 lunar-python 1.4.8 与 sxtwl 2.0.7，两者差0.267395秒、0.303528秒，均小于原有60秒精度窗口；本轮不更改精度裁定。
- 原 B2 对一个命名正确但没有时区的 B1 错误端点产生比较 TypeError，违背既有形态不合即 unresolved 的合同；本次仅在该处将其按原合同正确归入 unresolved。

## 最小修复与边界

固定+08 provider 墙表先解释为绝对瞬时，再转上海民用显示（历史 +09）；实际 UTC 上作顺序、半开区间、start+1秒/中点/end−1秒采样与 25..40 天绝对时长检查。B1 公历窗口首月与 overlap 比较、B2 观察月份读取同一正式时区适配器。既有 provider 输出只有整秒，内部奇数秒中点和合法小数秒观察只在 provider 读取时显式 floor，真实 UTC 观察、端点和时长保持原精度，半开区间不提前或推迟归属。首次未 floor 的候选新增四方法通过，但原92项相关批次发生1失败25错误、38既有设计跳过；原因是 provider 整秒审计拒绝 .5秒中点，保留该失败，不改旧断言或扩大规则。

原 B1 五虎遁、区间端点术语、丑月归属前一立春年、2099拒判、公历聚合与节气月区分、B2 pending/shape/mismatch/unresolved 定名、原所有展示和禁止推演旗标不动。月报沿用真实 flow_months_overlapping，不新建接口或计算体系。

## 公开实测

只读公开环境内存编译三候选源，不访问私有材料、原可信机或真实 AI；精确底本逐blob核对。新增 tests/test_tj0435_b1_liuyue.py::HistoricalDstFlowMonthTests 五方法：

- test_term_edges_and_three_equivalent_observation_zones：两个已审真实边界、七个前后秒数、三等价时区，共42组合。实际公开 _daily_observation_instant → B2、真实历法相符、UTC端点与上海+09。
- test_civil_display_and_elapsed_seconds_across_dst_transition：1990 辰月跨上海春季 DST，独立表端点及真实物理秒数核对，原五项检查及研究旗标保留。
- test_gregorian_month_overlap_preserves_exact_jie_split：五月、七月真实 B1 两月相邻且正确分界；半开子窗口边界不多取。实际公开 helper，不冒充密封月报 API。
- test_fractional_observation_retains_half_open_provider_second：2026 巳月 .5秒中点、1990 立夏前后各 .5秒，实际 UTC 归属保真。
- test_b2_unavailable_malformed_or_inconsistent_interval_still_unresolved：pending、非映射、缺字段、naive端点、干支不符、无包含区间的已有边界；无月事实伪造；naive观察仍拒判。

旧基线加载最终五方法实际49子断言失败及1个 TypeError；最终候选5/5。相关 B1/B2/monthly 模块完整93项：55通过、38既有密封设计跳过、0失败/错误、exit0。#647 原历法精确229/229，0跳过/失败/错误，exit0。额外1986–1992与2026八年96节气月真实公开对照：192端点与独立固定+08 provider原表绝对瞬时全部相等；60月全字段不变、36月只改变时间边界/检查，其中60端点校正，所有其余字段深等价，连续与时长检查全部通过；exit0。各测试批有重叠，不合计唯一测试数。

原机及真实受保护 HTTP 未执行。下一步只在授权隔离环境以候选精确源码、独立 pin、原锁和守卫验证流日/公历月真实接口；不得用现有生产响应冒充新版本，未经授权不得迁移密封资料、合并或部署。
