import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Icon } from "../shared/Icon";
import { Link, useSearch } from "../shared/router";
import { dailyHref, periodHref, readNavigationDate, validNavigationDate } from "./periodNavigation";
import "./period-navigation.css";
import { layoutPeriodCalendar, periodResponseMatchesRequest, weekdayNames } from "./periodCalendar";
import {readPeriodXianchi,readMonthXianchi,periodXianchiBasisText} from "./periodXianchiFacts";
import {
  executeMonthlyScenario,
  executeWeeklyScenario,
  type ScenarioExecuteResponse,
} from "./api";
import { captureBirthProfileAutoSaveGuard, readSavedBirthProfile, saveBirthProfile } from "./birthProfile";
import { AiInterpretationSection } from "./AiInterpretationSection";
import { DualLayer, DualLayerToggle, CoreInterpretation, ProfessionalSection, EvidenceSection, TechnicalOnly } from "./DualLayer";
import { HowToRead, TimelineOverview, TraceFacts } from "./PresentationBlocks";
import "./presentation-blocks.css";
import { joinSentences, dayMasterLine } from "./plainSummary";
import { toApiValue, toApiZone, fromLegacy, toSolarDateString, isConvertedFromLunar, fromSolarEdit, withUpdatedTime } from "./birthProfile";
import "./period-structure.css";

const relationLabel: Record<string, string> = {six_harmony: "六合", harm: "六害", clash: "六冲"};
const pillarLabel: Record<string, string> = {year: "年柱", month: "月柱", day: "日柱", hour: "时柱"};

const groupLabel: Record<string, string> = {
  wealth: "财星",
  authority: "官杀",
  output: "食伤",
  resource: "印星",
  peers: "比劫",
};

// TJ-031.40: keep the exact solar-term transition time with its
// Beijing label; a non-+08:00 offset is shown as-is, never
// relabelled as Beijing time (#610 convention).
function formatTermInstant(iso: string): string {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})([+-]\d{2}:\d{2}|Z)?$/.exec(iso || "");
  if (!match) return iso || "—";
  const [, day, time, offset] = match;
  if (offset === "+08:00") return `${day} ${time}（北京时间）`;
  return `${day} ${time}${offset ? `（UTC${offset}）` : ""}`;
}

function presenceWord(value: boolean | null | undefined): string {
  if (value === true) return "在";
  if (value === false) return "不在";
  return "暂不可比";
}

// Five-combination is a structure fact plus traditional attribution
// only; never phrase it as an established transformation.
function stemPairText(pair: any): string {
  if (!pair) return "—";
  if (pair.same_stem) return "同干";
  if (pair.five_combination?.matched)
    return `五合（传统配属${pair.five_combination.traditional_result_element}，仅结构事实，未裁定合化成立）`;
  return "无五合、无同干";
}

function beijingToday() {
  const formatter = new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = Object.fromEntries(
    formatter.formatToParts(new Date()).map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}


type PeriodMode = "weekly" | "monthly";

export function PeriodStructurePage({ mode }: { mode: PeriodMode }) {
  const search = useSearch();
  return <PeriodStructureContent key={mode + search} mode={mode} search={search} />;
}
function PeriodStructureContent({ mode, search }: { mode: PeriodMode; search: string }) {
  const navigation = readNavigationDate(search);
  const saved = useMemo(readSavedBirthProfile, []);
  const today = useMemo(beijingToday, []);
  const [birthDate, setBirthDate] = useState(() => toSolarDateString(saved));
  const [birthTime, setBirthTime] = useState(saved.time);
  const [anchorDate, setAnchorDate] = useState(navigation.date || (navigation.invalid ? "" : today));
  const [targetMonth, setTargetMonth] = useState(navigation.date ? navigation.date.slice(0, 7) : navigation.invalid ? "" : today.slice(0, 7));
  const [result, setResult] = useState<ScenarioExecuteResponse | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const requestVersion = useRef(0);
  useEffect(() => () => { requestVersion.current += 1; }, []);
  function invalidateResult() {
    requestVersion.current += 1;
    setResult(null);
    setError("");
    setLoading(false);
  }

  const isWeekly = mode === "weekly";
  const title = isWeekly ? "本周结构" : "本月结构";
  const glyph = isWeekly ? "周" : "月";

  function birthValue(currentProfile = readSavedBirthProfile()) {
    const initialSolar = toSolarDateString(currentProfile);
    // 如果用户未修改日期，使用原始档案（含农历信息）；否则按阳历编辑处理
    if (birthDate === initialSolar && birthTime === currentProfile.time) {
      return toApiValue(currentProfile);
    }
    if (birthDate === initialSolar) {
      return toApiValue(withUpdatedTime(currentProfile, birthTime));
    }
    return toApiValue(fromSolarEdit(birthDate, birthTime, currentProfile.region, currentProfile));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const version = ++requestVersion.current;
    setLoading(true);
    setError("");
    setResult(null);
    try {
      const canAutoSave = captureBirthProfileAutoSaveGuard();
      const currentProfile = readSavedBirthProfile();
      const next = isWeekly
        ? await executeWeeklyScenario({ birth_value: birthValue(currentProfile), birth_zone: toApiZone(currentProfile), anchor_date: anchorDate })
        : await executeMonthlyScenario({
            birth_value: birthValue(currentProfile),
            birth_zone: toApiZone(currentProfile),
            target_month: targetMonth,
            // Only the current month carries an observation (today,
            // Beijing); other months send none and no flow month is
            // marked. The backend refuses an out-of-month value.
            ...(targetMonth === today.slice(0, 7)
              ? { observation_date: today }
              : {}),
          });
      if (version !== requestVersion.current) return;
      const returnedPeriod = isWeekly ? next.result?.week : next.result?.month;
      if (!periodResponseMatchesRequest(mode, returnedPeriod, isWeekly ? anchorDate : targetMonth)) {
        throw new Error("返回周期与本次查看的日期或月份不一致或缺失，请重新查看。");
      }
      (() => {
        if (!canAutoSave()) return;
        const initialSolar = toSolarDateString(currentProfile);
        if (birthDate === initialSolar && birthTime === currentProfile.time) {
          return; // 未修改，不覆写
        }
        if (birthDate === initialSolar) {
          saveBirthProfile(withUpdatedTime(currentProfile, birthTime));
          return;
        }
        saveBirthProfile(fromSolarEdit(birthDate, birthTime, currentProfile.region, currentProfile));
      })();
      setResult(next);
    } catch (err) {
      if (version === requestVersion.current)
        setError(err instanceof Error ? err.message : `${title}计算失败。`);
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }

  const payload = result?.result || {};
  const period = isWeekly ? payload.week || {} : payload.month || {};
  const days = Array.isArray(period.days) ? period.days : [];
  const calendar = layoutPeriodCalendar<any>(mode, period, days);
  const summary = payload.summary || {};
  const counts = summary.structure_group_counts || {};
  const xianchiFacts=readPeriodXianchi(days,summary.xianchi_hit_dates,calendar!==null&&calendar.actualCount===calendar.expectedCount);
  const xianchiDates=xianchiFacts.hitDates;
  const branchDates: Array<any> = Array.isArray(summary.branch_relation_dates) ? summary.branch_relation_dates : [];
  const branchCounts = summary.branch_relation_counts || {};
  const verifiedEvidence = result?.evidence || {};
  // TJ-031.22 Lane A: 周期内所有引文去重后进 EvidenceSection；逐条关系
  // 下的折叠引文保留不动（period-branch-evidence.spec.ts 覆盖）。
  const periodEvidence = Object.entries(verifiedEvidence)
    .map(([id, record]) => {
      if (!record || typeof record !== "object") return null;
      const source = record as Record<string, any>;
      const title = source.classic_title || source.title || source.source_title;
      const quote = source.original_text;
      if (typeof title !== "string" || !title.trim() ||
          typeof quote !== "string" || !quote.trim()) return null;
      return { id, title, quote,
        grade: typeof source.evidence_level === "string" ? source.evidence_level : "未标注",
        excerpt: source.original_text_excerpt === true || source.classic_title_excerpt === true };
    })
    .filter((row): row is NonNullable<typeof row> => row !== null);

  // TJ-031.22 Lane A: 核心解读只组合本次真实返回的字段，不推断、不编造。
  // 释义句只转述已审页面文字或纯结构事实：日主是日柱天干（见
  // BaziProfilePage.tsx:1126）；十神是五行生克与阴阳结构
  // （CompatibilityStructurePage.tsx:721）；咸池命中只表示查表结构相同
  // （PeriodStructurePage.tsx:316，LifeOverviewPage.tsx:1513）；六合/
  // 六害/六冲只是结构分布，不判断作用效力（PeriodStructurePage.tsx:365）。
  const periodDayMaster = payload.natal?.day_master?.stem || null;
  const periodCoreLead = joinSentences([
    `${title}共 ${days.length} 天。`,
    dayMasterLine(periodDayMaster),
    periodDayMaster ? "日主就是日柱的天干，在本页代表本人，是每天对照的基准。" : null,
  ]);
  const tenGodDistribution = (Object.entries(groupLabel) as Array<[string, string]>)
    .map(([id, label]) => `${label}${counts[id] || 0}天`).join("、");
  // TJ-031.40: real flow-month facts overlapping the target Gregorian
  // month, composed only from this response. The calendar stays a
  // Gregorian aggregation; the solar-term months are a separate view.
  const flowMonthLinkage = !isWeekly ? payload.flow_month_linkage || null : null;
  const flowMonths: Array<any> = Array.isArray(flowMonthLinkage?.months)
    ? flowMonthLinkage.months : [];
  const flowMonthGanzhis = flowMonths
    .map((item: any) => item.flow_month?.ganzhi).filter(Boolean);
  const flowYearGanzhis = Array.from(new Set(
    flowMonths.map((item: any) => item.flow_month?.flow_year_ganzhi)
      .filter(Boolean)));
  const periodCorePoints = [
    `十神结构分布：${tenGodDistribution}。十神是按五行生克与阴阳，把每天的天干相对日主归入的类别，这里只数分布，不判定吉凶。`,
    xianchiDates===null ? "咸池查表命中日汇总暂不可核对：日期或两基准对应资料未齐、或汇总与逐日资料不一致。不视为零命中。" : `咸池查表命中 ${xianchiDates.length} 天。命中只表示当天干支等于固定查表目标，不等于感情事件一定发生。`,
    summary.branch_relation_counts
      ? `六合 ${branchCounts.six_harmony || 0} 条、六害 ${branchCounts.harm || 0} 条、六冲 ${branchCounts.clash || 0} 条，出现于 ${branchDates.length} 个日期。六合、六害、六冲是三类已审核的地支成对结构关系，这里只数出现情况，不判断作用效力。`
      : null,
    !isWeekly && flowMonthLinkage?.status === "resolved" && flowMonthGanzhis.length > 0
      ? `本公历月跨 ${flowMonthGanzhis.length} 个节气月：${flowMonthGanzhis.join("、")}。日历按公历月聚合，流月按节气交界划分，两种口径不同；流月区间与配对事实在专业详解里，只陈列结构，不判定吉凶。`
      : null,
    !isWeekly && flowMonthLinkage?.status === "unresolved"
      ? "本公历月重叠的节气月区间未能确定，流月事实未列；不以公历月冒充节气月。"
      : null,
  ].filter((line): line is string => line !== null);

  return (
    <div className="period-page">
      <div className="breadcrumb">
        <Link href="/">生活场景</Link>
        <Icon name="chevron" size={12} />
        <span>{title}</span>
      </div>

      <section className="period-hero">
        <div>
          <span className="eyebrow">{title} · 周期结构内测</span>
          <h1>{isWeekly ? "把这一周七天摊开来看。" : "把这个月每天的结构排成一张月历。"}</h1>
          <p>
            每一天都复用真实日干支、十神、咸池和已审地支冲合害。这里做的是周期分布，
            不是把出现次数换算成“好运指数”。
          </p>
        </div>
        <div className="period-mark">
          <strong>{glyph}</strong>
          <span>{isWeekly ? "7 日" : "全月"}</span>
          <small>每日可追</small>
        </div>
      </section>

      {navigation.invalid && <p className="period-navigation-notice" role="status">链接日期无效，请手动选择有效日期后再查看。</p>}
      {navigation.date && <p className="period-navigation-notice">已定位至所选日期所在的{isWeekly ? "自然周" : "公历月"}，核对出生资料后查看。</p>}
      <section className="period-entry">
        <form onSubmit={submit}>
          <div className="period-entry-head">
            <div>
              <span className="eyebrow">{saved.year > 0 ? "已复用人生总览资料" : "出生资料"}</span>
              <h2>生成{title}</h2>
            </div>
          </div>
          <div className="period-input-grid">
            <label>
              <span>出生日期</span>
              <input type="date" value={birthDate} onChange={(e) => { invalidateResult(); setBirthDate(e.target.value); }} required />
            </label>
            <label>
              <span>出生时间</span>
              <input type="time" value={birthTime} onChange={(e) => { invalidateResult(); setBirthTime(e.target.value); }} required />
            </label>
            {isWeekly ? (
              <label>
                <span>本周参考日期</span>
                <input type="date" value={anchorDate} onChange={(e) => { invalidateResult(); setAnchorDate(e.target.value); }} required />
              </label>
            ) : (
              <label>
                <span>查看月份</span>
                <input type="month" value={targetMonth} onChange={(e) => { invalidateResult(); setTargetMonth(e.target.value); }} required />
              </label>
            )}
          </div>
          <div className="period-entry-note">
            <Icon name="shield" size={16} />
            <span>{isWeekly ? "按北京时间自然周：周一至周日。" : "日历按公历自然月聚合；另列重叠的节气月（流月）事实，口径不同。"}</span>
          </div>
          <button className="button primary period-submit" type="submit" disabled={loading}>
            {loading ? "正在计算…" : `查看${title}`}
            {!loading && <Icon name="arrow" size={18} />}
          </button>
          {error && <p className="question-error" role="alert">{error}</p>}
        </form>

        <aside>
          <span className="eyebrow">周期里看什么</span>
          <h2>看分布，不做“哪天必发财”的表。</h2>
          <ul>
            <li>每天的干支与十神关系</li>
            <li>五类十神结构在周期内出现多少天</li>
            <li>哪些日期出现咸池固定查表命中</li>
            <li>哪些日期与出生四柱匹配六合、六冲、六害</li>
            <li>每一天都能回到底层 Evidence</li>
          </ul>
        </aside>
      </section>

      {!result && !loading && (
        <section className="period-empty">
          <span>{glyph}</span>
          <div>
            <h2>{saved.year > 0 ? "出生资料已经准备好" : "先建立一次出生资料"}</h2>
            <p>点击生成后才会展示真实周期结构，不使用预制周运/月运。</p>
          </div>
        </section>
      )}

      {result && (
        <section className="period-result">
          <DualLayer printable>
          <DualLayerToggle />
          <CoreInterpretation locateOnArrival eyebrow={title} title={isWeekly ? `${period.start_date || "—"} → ${period.end_date || "—"}` : period.target_month || targetMonth}>
            <p className="dual-core-lead">{periodCoreLead}</p>
            <section className="period-date-overview" aria-label={isWeekly ? "本周日期速览" : "本月日期速览"}>
              <h3>日期速览</h3>
              {!calendar ? <p role="status">日期资料不一致，暂不可核对。</p> : calendar.actualCount !== calendar.expectedCount ? (
                <p role="status">仅返回 {calendar.actualCount}/{calendar.expectedCount} 日，完整速览暂不可核对；详见下方已返回日期。</p>
              ) : <>
                <div className="period-overview-grid period-overview-weekdays" aria-hidden="true">
                  {weekdayNames.map(day => <span key={day}>{day}</span>)}
                </div>
                {calendar.weeks.map(week => <div className="period-overview-grid" key={week.index}>
                  {week.slots.map((item,column) => {
                    if (!item) return <span key={`blank-${column}`} className="period-overview-blank" aria-hidden="true">—</span>;
                    const count = xianchiFacts.byDate.get(item.date)?.count;
                    const state = count == null ? "unknown" : count > 0 ? "hit" : "none";
                    const gz = typeof item.ganzhi === "string" && /^[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]$/.test(item.ganzhi) && item.ganzhi === item.stem + item.branch ? item.ganzhi : "—";
                    const mark = state === "hit" ? "●" : state === "unknown" ? "?" : "";
                    const described = state === "hit" ? "查表命中" : state === "unknown" ? "资料未齐，暂不可核对" : "查表未命中";
                    return <Link key={item.date} className={`period-overview-day${state === "hit" ? " is-hit" : ""}`} href={dailyHref(item.date,mode)}
                      data-period-quick-date={item.date} data-period-quick-state={state} aria-label={`日期速览：查看 ${item.date} 日结构；${gz}；${described}`}>
                      <span>{item.date.slice(-2)}{mark && <b aria-hidden="true">{mark}</b>}</span><small>{gz}</small>
                    </Link>;
                  })}
                </div>)}
                <p className="period-overview-note">点日期查看日结构。● 为咸池查表命中；? 为资料未齐。均不代表吉凶。</p>
              </>}
            </section>
            {periodCorePoints.map((line, index) => <p key={index}>{line}</p>)}
          </CoreInterpretation>
          <TimelineOverview
            layers={[
              { label: "当前大运", text: null, missingNote: "本页不展开大运，大运见八字命理页。" },
              {
                label: "今年流年",
                text: !isWeekly && flowYearGanzhis.length > 0
                  ? `${flowYearGanzhis.join(" → ")} 年`
                  : (period.start_date || "").slice(0, 4) ? `${(period.start_date || "").slice(0, 4)} 年` : null,
                missingNote: "流年见流年运势页。",
              },
              {
                label: "本月",
                text: isWeekly
                  ? (period.start_date || "").slice(0, 7) || null
                  : flowMonthGanzhis.length > 0
                    ? `${period.target_month || targetMonth} · 流月${flowMonthGanzhis.join("→")}`
                    : period.target_month || targetMonth || null,
                missingNote: "月份未返回。",
              },
            ]}
          />
          <HowToRead
            points={[
              "先看核心解读：这周/这月每天的干支、十神与咸池命中都在上面。",
              "金色标记的日子是咸池查表命中日；只表示固定查表结构相同，不等于一定发生感情事件。",
              "每一天的咸池年支/日支目标与命中状态都写在当天的格子里。",
              "凡是写“暂不可判”的，都是本次计算没有已审规则，不是省略。",
            ]}
          />
          {/* TJ-031.22 Lane F: AI 解读区插入点 */}
          {/* TJ-031.36 (E0446): AI 解读接线。只解读上方已算出的确定性结果，
              未启用时如实展示未启用，不发起模型调用。 */}
          <AiInterpretationSection
            scene={isWeekly ? "weekly" : "monthly"}
            getRequest={() => ({
              input: isWeekly
                ? {
                    birth_value: birthValue(),
                    birth_zone: toApiZone(readSavedBirthProfile()),
                    anchor_date: anchorDate,
                  }
                : {
                    birth_value: birthValue(),
                    birth_zone: toApiZone(readSavedBirthProfile()),
                    target_month: targetMonth,
                  },
            })}
          />
          <header className="period-result-head">
            <div>
              <TechnicalOnly><span className="eyebrow">真实计算 · 结构呈现</span></TechnicalOnly>
              <h2>
                {isWeekly
                  ? `${period.start_date || "—"} → ${period.end_date || "—"}`
                  : period.target_month || targetMonth}
              </h2>
              <p>
                日主 <strong>{payload.natal?.day_master?.stem || "—"}</strong>
                <span> · </span>
                共 <strong>{days.length}</strong> 天
                <span> · </span>
                咸池结构命中日 {xianchiDates===null?<strong>暂不可核对</strong>:<><strong>{xianchiDates.length}</strong> 天</>}
              </p>
            </div>
            <span className="period-limited">{title}</span>
          </header>

          {/* TJ-031.22 remediation: 五类十神计数与核心解读的分布句逐字重复，
              收进专业详解；日历本身仍在下方可见。 */}
          <ProfessionalSection id="period-distribution" title="十神结构分布" summary="五类十神各出现多少天，分布结论见上方核心解读。">
          <section className="period-summary">
            {Object.entries(groupLabel).map(([id, label]) => (
              <article key={id}>
                <small>{label}</small>
                <strong>{counts[id] || 0}</strong>
                <span>天</span>
              </article>
            ))}
          </section>
          </ProfessionalSection>

          <section className="period-section period-calendar" data-report-section={isWeekly ? "七日结构" : "月度日历结构"}>
            <div className="result-section-heading">
              <div><span>一</span><h2>{isWeekly ? "七日结构" : "月度日历结构"}</h2></div>
              <small>金色标记 = 当日两基准资料核对、有咸池命中；选日期继续查看日结构</small>
            </div>
            {!calendar ? (
              <p className="period-calendar-missing" role="status">返回日期不完整或不一致，无法安全排列日历。请重新查看；不补造日结构。</p>
            ) : (
              <>
                <p className="period-calendar-caption">按北京时间公历、周一至周日排列。仅显示本次返回的日结构；空位无本次日期数据。</p>
                {calendar.actualCount !== calendar.expectedCount && (
                  <p className="period-calendar-missing" role="status">本周期返回 {calendar.actualCount}/{calendar.expectedCount} 日，仅显示实际返回日期，缺失日不补造。</p>
                )}
                <div className={isWeekly ? "period-days weekly" : "period-days monthly"}>
                  <div className="period-weekday-heading" aria-hidden="true">
                    {weekdayNames.map(day => <span key={day}>{day}</span>)}
                  </div>
                  {calendar.weeks.map(week => (
                    <div className="period-week-row" key={week.index} data-week-index={week.index}>
                      <h3>{isWeekly ? "本周" : `第 ${week.index + 1} 周`} · {week.first.slice(5)} 至 {week.last.slice(5)}</h3>
                      <div className="period-week-grid">
                        {week.slots.map((item, column) => item ? (
                <article key={item.date} data-period-date={item.date} data-weekday={weekdayNames[column]} className={(xianchiFacts.byDate.get(item.date)?.count??0)>0 ? "xianchi-hit" : ""}>
                  <small className="period-card-date">{item.date.slice(5)} <span>{weekdayNames[column]}</span></small>
                  <strong>{item.ganzhi}</strong>
                  <span>{item.stem_ten_god}</span>
                  <em>{item.structure_group_label || "—"}</em>
                  {/* TJ-031.24 (R2): per-day xianchi activation targets,
                      computed but previously unshown. */}
                  <span>咸池年支目标 {periodXianchiBasisText(xianchiFacts.byDate.get(item.date)?.year)} · 咸池日支目标 {periodXianchiBasisText(xianchiFacts.byDate.get(item.date)?.day)}</span>
                  {(xianchiFacts.byDate.get(item.date)?.count??0)>0 && <b>咸池 {xianchiFacts.byDate.get(item.date)?.count}</b>}
                  {xianchiFacts.byDate.get(item.date)?.count==null && <small>本日两基准或命中计数未齐，暂不可核对。</small>}
                  {item.branch_interactions?.hits?.length > 0 && <b>冲合害 {item.branch_interactions.hits.length}</b>}
                  {validNavigationDate(item.date) && <Link className="period-day-drill" href={dailyHref(item.date, mode)} aria-label={`查看 ${item.date} 日结构`}>查看日结构 <Icon name="chevron" size={14} /></Link>}
                </article>
                        ) : <div className="period-calendar-blank" key={"blank-" + column} aria-hidden="true">—</div>)}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>

          {xianchiDates!==null && xianchiDates.length > 0 && (
            <section className="period-section" data-report-section="咸池结构命中日期">
              <div className="result-section-heading">
                <div><span>二</span><h2>咸池结构命中日期</h2></div>
              </div>
              <div className="period-hit-list">
                {xianchiDates.map((item: any) => (
                  <span key={item.date}>{item.date} · {item.ganzhi} · {item.hit_count} 个基准</span>
                ))}
              </div>
              <p className="period-note">这些日期只表示固定查表结构相同，不等于一定发生感情事件。</p>
            </section>
          )}

          {summary.branch_relation_counts && (
            /* TJ-031.22 remediation: 周期地支冲合害逐条证据重复核心解读的
               计数句，收进专业详解；日历上的冲合害标记仍在下方可见。 */
            <ProfessionalSection id="period-branch" title="周期地支冲合害" summary="六合、六害、六冲出现在哪几天，逐条依据只在专业详解里展开。">
            <section className="period-section period-branch-evidence" aria-label="周期地支关系">
              <div className="result-section-heading">
                <div><span>支</span><h2>周期地支冲合害</h2></div>
                <small>经过审核的静态成对关系</small>
              </div>
              <p>六合 {branchCounts.six_harmony || 0} 条 · 六害 {branchCounts.harm || 0} 条 · 六冲 {branchCounts.clash || 0} 条；出现于 {branchDates.length} 个日期。</p>
              {branchDates.length ? (
                <div className="period-branch-dates">
                  {branchDates.map((day) => (
                    <article key={day.date}>
                      <strong>{day.date} · {day.ganzhi}</strong>
                      {(Array.isArray(day.relations) ? day.relations : []).map((hit: any, index: number) => {
                        const citations = Array.isArray(hit.evidence_ids) ? hit.evidence_ids.flatMap((id: string) => {
                          const record = verifiedEvidence[id];
                          if (!record || typeof record.original_text !== "string" || !record.original_text.trim()
                              || typeof record.classic_title !== "string" || !record.classic_title.trim()) return [];
                          return [{id, title: record.classic_title, quote: record.original_text,
                                   grade: typeof record.evidence_level === "string" ? record.evidence_level : "未标注",
                                   excerpt: record.original_text_excerpt === true || record.classic_title_excerpt === true}];
                        }) : [];
                        return (
                          <div className="period-branch-relation" key={hit.rule_id + "-" + hit.natal_pillar + "-" + index}>
                            <span>{relationLabel[hit.relation_type] || hit.relation_type} · {hit.flow_branch} ↔ {hit.natal_branch} · {pillarLabel[hit.natal_pillar] || hit.natal_pillar}</span>
                            {citations.length ? (
                              <details>
                                <summary>对应古籍依据（{citations.length}）</summary>
                                {citations.map((ref: {id: string; title: string; quote: string; grade: string; excerpt: boolean}) => (
                                  <blockquote key={ref.id}>
                                    <small>{ref.title} · {ref.grade}</small>
                                    <p>{ref.quote}{ref.excerpt ? "（节选）" : ""}</p>
                                  </blockquote>
                                ))}
                              </details>
                            ) : <small>缺少可核验的对应原典引文，不追加解释。</small>}
                          </div>
                        );
                      })}
                    </article>
                  ))}
                </div>
              ) : <p>本周期未命中本版审核的三类成对结构，不等于没有其他关系。</p>}
              <p className="period-note">只是结构分布，不判断作用效力、宜忌、财富或婚恋事件。</p>
            </section>
            </ProfessionalSection>
          )}

          {!isWeekly && flowMonthLinkage && (
            /* TJ-031.40: real flow-month (solar-term month) facts
               overlapping the target Gregorian month, rendered only
               from this response. Presence-only xiyong, five-
               combination as structure fact, dayun unlisted without
               a traditional role (backend wording verbatim). */
            <ProfessionalSection id="period-liuyue" title="流月事实（节气月）" summary="与本公历月重叠的节气月区间、干支与配对事实，只陈列结构。">
            <section className="period-section period-liuyue" aria-label="流月事实">
              <div className="result-section-heading">
                <div><span>月</span><h2>流月事实（节气月）</h2></div>
                <small>公历月与节气月是两种口径</small>
              </div>
              {flowMonthLinkage.status === "resolved" ? (
                <>
                  <div className="period-liuyue-months">
                    {flowMonths.map((item: any) => {
                      const fm = item.flow_month || {};
                      const monthXianchi=readMonthXianchi(fm,item.xianchi_month);
                      const presence = item.xiyong_presence || {};
                      const branchHits: Array<any> = Array.isArray(item.month_branch_structure?.hits)
                        ? item.month_branch_structure.hits : [];
                      const flowYearHits: Array<any> = Array.isArray(item.flow_year_pair?.branch_pair_hits)
                        ? item.flow_year_pair.branch_pair_hits : [];
                      const roleLabels: Record<string, string> = {
                        subject: "所论之神", disease: "病",
                        medicine: "药", none: "无角色",
                      };
                      const presentRoles: string[] = Array.isArray(presence.bingyao?.roles)
                        ? Array.from(new Set<string>(presence.bingyao.roles
                            .map((row: any) => row.role)
                            .filter((role: string) => role !== "none")))
                        : [];
                      return (
                        <article key={fm.ganzhi}>
                          <strong>
                            流月 {fm.ganzhi}
                            {item.contains_observation ? <b>观察日所在流月</b> : null}
                          </strong>
                          {item.contains_observation ? (
                            <p className="period-note">
                              观察日为日期型观察值，按北京时间中午参考取样确定所在流月，不代表实时观察时刻。
                            </p>
                          ) : null}
                          <p>
                            {fm.start_term} {formatTermInstant(fm.start_inclusive)} 起，
                            至{fm.end_term} {formatTermInstant(fm.end_exclusive)}；
                            与本公历月重叠 {formatTermInstant(item.overlap_start_inclusive)}
                            {" → "}{formatTermInstant(item.overlap_end_exclusive)}。
                          </p>
                          <p>
                            月干{fm.stem}相对日主{periodDayMaster || "—"}为{item.month_stem_ten_god}；
                            所属流年{fm.flow_year_ganzhi}。
                          </p>
                          <ul>
                            {(Array.isArray(item.natal_stem_rows) ? item.natal_stem_rows : []).map((row: any) => (
                              <li key={row.natal_pillar}>
                                月干{row.month_stem}与{pillarLabel[row.natal_pillar] || row.natal_pillar}干{row.natal_stem}：{stemPairText(row)}
                              </li>
                            ))}
                            {branchHits.length > 0 ? branchHits.map((hit: any, index: number) => (
                              <li key={`branch-${index}`}>
                                月支{hit.flow_branch}与{pillarLabel[hit.natal_pillar] || hit.natal_pillar}支{hit.natal_branch}：{relationLabel[hit.relation_type] || hit.relation_type}
                              </li>
                            )) : <li>月支{fm.branch}与原局四支无命中配对</li>}
                            <li>
                              咸池年支目标 {periodXianchiBasisText(monthXianchi.year)} ·
                              咸池日支目标 {periodXianchiBasisText(monthXianchi.day)}
                            </li>
                            <li>
                              月干{fm.stem}与流年干{item.flow_year_pair?.stem_pair?.flow_year_stem || "—"}：{stemPairText(item.flow_year_pair?.stem_pair)}；
                              月支{fm.branch}与流年支{fm.flow_year_ganzhi?.slice(1) || "—"}：
                              {flowYearHits.length > 0
                                ? flowYearHits.map((hit: any) => relationLabel[hit.relation_type] || hit.relation_type).join("、")
                                : "无命中配对"}
                            </li>
                            {presence.status === "computed" ? (
                              <li>
                                月干{fm.stem}：调候候选序列{presenceWord(presence.tiaohou?.present)}，
                                扶抑现代候选干{presenceWord(presence.fuyi?.present)}，
                                格局候选格神{presenceWord(presence.pattern_yongshen?.present)}，
                                病药对中为{presentRoles.length > 0
                                  ? presentRoles.map((role: string) => roleLabels[role] || role).join("、")
                                  : "无角色"}（只报在场与否）
                              </li>
                            ) : (
                              <li>{presence.note || "喜用对照暂不可列。"}</li>
                            )}
                          </ul>
                        </article>
                      );
                    })}
                  </div>
                  <p className="period-note">{flowMonthLinkage.note}</p>
                  <p className="period-note">{flowMonthLinkage.strength_side_by_side?.note}</p>
                  <p className="period-note">{flowMonthLinkage.dayun_linkage?.note}</p>
                </>
              ) : (
                <>
                  <p>{flowMonthLinkage.summary?.text || flowMonthLinkage.note}</p>
                  <p className="period-note">{flowMonthLinkage.dayun_linkage?.note}</p>
                  <TechnicalOnly>
                    <p className="period-note">{flowMonthLinkage.reason}</p>
                  </TechnicalOnly>
                </>
              )}
            </section>
            </ProfessionalSection>
          )}

          {periodEvidence.length > 0 && (
            <EvidenceSection id="period-evidence" title="典籍依据" summary={`本周期共 ${periodEvidence.length} 条可核验的典籍短引，含书名、原文与证据等级。`}>
              <div className="period-evidence-list">
                {periodEvidence.map((item) => (
                  <article className="live-evidence" key={item.id}>
                    <div><strong>{item.title}</strong><span>{item.grade}</span></div>
                    <blockquote>{item.quote}{item.excerpt ? "（节选）" : ""}</blockquote>
                    <small>{item.id}</small>
                  </article>
                ))}
              </div>
            </EvidenceSection>
          )}

          <section className="period-return">
            <div>
              <span className="eyebrow">周期入口已经连起来</span>
              <h2>今日 → 本周 → 本月 → 流年</h2>
              <p>出生资料继续复用，不需要每次重新填写。</p>
            </div>
            <div>
              <Link href="/daily-structure">今日（当前日期）</Link>
              <Link href={validNavigationDate(isWeekly ? anchorDate : targetMonth + "-01") ? periodHref(isWeekly ? anchorDate : targetMonth + "-01", "weekly") : "/weekly-structure"}>所在周</Link>
              <Link href={validNavigationDate(isWeekly ? anchorDate : targetMonth + "-01") ? periodHref(isWeekly ? anchorDate : targetMonth + "-01", "monthly") : "/monthly-structure"}>所在月</Link>
              <Link href="/yearly-structure">流年</Link>
            </div>
          </section>

          <ProfessionalSection id="period-trace" title="计算过程" summary="服务端按日逐条确定性计算，步骤清单只在专业详解里展开。">
            <TechnicalOnly>
              <details className="trace-section period-trace">
                <summary>
                  <span className="trace-icon"><Icon name="layers" size={19} /></span>
                  <div><strong>查看周期计算过程</strong><small>{result.trace.length} 个日级 Trace</small></div>
                  <Icon name="chevron" size={18} />
                </summary>
                <ol>
                  {result.trace.map((step, index) => (
                    <li key={index}>
                      <span>{String(index + 1).padStart(2, "0")}</span>
                      {step.date || "—"} · {step.facts?.ganzhi || "—"} · {step.facts?.ten_god || "—"}
                    </li>
                  ))}
                </ol>
                {/* TJ-031.24 (R2): trace fact details, professional layer. */}
                <TraceFacts trace={result.trace} />
              </details>
            </TechnicalOnly>
          </ProfessionalSection>

          {/* TJ-031.22 remediation: 完整边界说明收进专业详解；大众模式只留
              一句短边界线（咸池命中日期区的说明仍在上方可见）。 */}
          <p className="period-boundary-line">本页只作周期结构分布，不判定吉凶或事件。</p>
          <ProfessionalSection id="period-boundary" title="当前边界" summary="本页不判定吉凶或事件，完整限制只在专业详解里展开。">
          <section className="period-boundary">
            <strong>当前边界</strong>
            <p>{result.limitations.join(" ")}</p>
          </section>
          </ProfessionalSection>
          </DualLayer>
        </section>
      )}
    </div>
  );
}
