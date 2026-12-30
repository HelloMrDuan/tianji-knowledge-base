import { useEffect, useRef, useState } from "react";
import type { FormEvent, MouseEvent } from "react";
import { ConsumerResultSummary } from "./ConsumerResultSummary";
import { Icon } from "../shared/Icon";
import { Link } from "../shared/router";
import { executeDayunScenario, executeYearlyScenario, type ScenarioExecuteResponse } from "./api";
import { AiInterpretationSection } from "./AiInterpretationSection";
import { captureTargetYearAutoSaveGuard, isValidTargetYear, MIN_TARGET_YEAR, MAX_TARGET_YEAR } from "./targetYear";
import {
  BRANCH_ELEMENTS,
  consumePendingYearRequest,
  computeDayunFingerprint,
  getSelectedDayunMethod,
  getSelectedYear,
  locateYearInDayun,
  requestDayunReturn,
  setSelectedYear,
  STEM_ELEMENTS,
  subscribe as subscribeYearContext,
  type DayunMethod,
  type DayunPresentation,
} from "./yearContext";
import { captureBirthProfileAutoSaveGuard, getSavedBirthFingerprint, readSavedBirthProfile, saveBirthProfile } from "./birthProfile";
import { DualLayer, DualLayerToggle, CoreInterpretation, ProfessionalSection, EvidenceSection, TechnicalOnly } from "./DualLayer";
import { DayunEvidence, HowToRead, TimelineOverview, TraceFacts } from "./PresentationBlocks";
import "./presentation-blocks.css";
import { joinSentences, formatPillars, dayMasterLine } from "./plainSummary";
import { toApiValue, toApiZone, fromLegacy, toSolarDateString, isConvertedFromLunar, fromSolarEdit, withUpdatedTime } from "./birthProfile";
import { currentPeriod, currentPeriodText, flowBoundaryRowForYear } from "./presentation";
import "./yearly-structure.css";
import { annualRelationNames, readAnnualBranchRows } from "./yearlyBranchRows";

const pillarNames: Record<string, string> = {
  year: "年柱",
  month: "月柱",
  day: "日柱",
  hour: "时柱",
};

function displayEvidence(id: string, source: Record<string, any>) {
  const title = source.classic_title || source.title || source.source_title;
  const quote = source.original_text;
  if (typeof title !== "string" || !title.trim() ||
      typeof quote !== "string" || !quote.trim()) {
    return null;
  }
  return {
    id,
    title,
    quote,
    grade: typeof source.evidence_level === "string" ? source.evidence_level : "未标注",
    excerpt: source.original_text_excerpt === true || source.classic_title_excerpt === true,
  };
}

const dayunMethodLabels: Record<DayunMethod, string> = {
  sanming: "三命通会",
  shenfeng: "神峰通考",
};

export function YearlyStructurePage() {
  const [date, setDate] = useState(() => toSolarDateString(readSavedBirthProfile()));
  const [time, setTime] = useState(() => readSavedBirthProfile().time);
  const [targetYear, setTargetYear] = useState(getSelectedYear);
  const [result, setResult] = useState<ScenarioExecuteResponse | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  // TJ-031.24 (E0434): the yearly page asks the backend for the
  // dayun presentation itself, directly. The presentation lives in
  // this page's own state only: it is fetched by
  // `executeDayunScenario` (scenario_id "dayun") with a role the user
  // selects on this page, and it is never read from the yearly
  // response (the yearly scenario still rejects traditional_role and
  // carries no dayun) and never read from the session-shared cache
  // (only an explicit return can hand off this response to the bazi
  // page within this tab). The page works
  // without ever visiting the bazi page.
  const [dayunPresentation, setDayunPresentation] = useState<DayunPresentation | null>(null);
  const [dayunFingerprint, setDayunFingerprint] = useState<string | null>(null);
  const [yearlyFingerprint, setYearlyFingerprint] = useState<string | null>(null);
  const [dayunReturnError, setDayunReturnError] = useState("");
  const [dayunLoading, setDayunLoading] = useState(false);
  const [dayunError, setDayunError] = useState("");
  // The role is component state only: it is sent with this page's
  // dayun request and is never saved, never defaulted, never
  // inferred from the birth data.
  const [dayunRole, setDayunRole] = useState<"" | "male" | "female">("");
  const [dayunMethod, setDayunMethod] = useState<DayunMethod>(() => getSelectedDayunMethod());
  const requestVersion = useRef(0);
  const localYearOwned = useRef(false);
  const dayunVersion = useRef(0);

  useEffect(() => () => { requestVersion.current += 1; }, []);

  // A fresh, idle form may follow the shared preference, but a locally
  // selected year or report belongs to this tab. A storage notification
  // must not relabel an existing or pending report with another year.
  useEffect(() => subscribeYearContext(() => {
    if (localYearOwned.current) return;
    setTargetYear((prev) => {
      const next = getSelectedYear();
      return prev === next ? prev : next;
    });
  }), []);

  // TJ-0422 phase 2 slice A: a timeline year link arms a one-shot
  // request; on arrival the yearly scenario is loaded for that year
  // at once (birth data is reused from the saved profile, never
  // re-entered). Without a saved birth profile only the year field
  // is set and the user submits as before.
  useEffect(() => {
    const pending = consumePendingYearRequest();
    if (pending === null) return;
    if (!readSavedBirthProfile().year) return;
    void requestYearly(pending);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function invalidateResult() {
    requestVersion.current += 1;
    setResult(null);
    setYearlyFingerprint(null);
    setDayunReturnError("");
    setError("");
    setLoading(false);
    // The fetched dayun presentation was computed for the old birth
    // data: clear it with the result. The selected role is kept, so
    // the user re-fetches for the new data with one tap.
    dayunVersion.current += 1;
    setDayunPresentation(null);
    setDayunFingerprint(null);
    setDayunError("");
    setDayunLoading(false);
  }

  // The birth value sent by both the yearly request and the dayun
  // request below: the same saved-profile / form-edit rule, so the
  // two calls always describe the same birth data.
  function birthApiValue(currentProfile = readSavedBirthProfile()) {
    const initialSolar = toSolarDateString(currentProfile);
    if (date === initialSolar && time === currentProfile.time) {
      return toApiValue(currentProfile);
    }
    if (date === initialSolar) {
      return toApiValue(withUpdatedTime(currentProfile, time));
    }
    return toApiValue(fromSolarEdit(date, time, currentProfile.region, currentProfile));
  }

  // TJ-031.24 (E0434): the direct dayun call. The role is selected
  // on this page and sent explicitly; the response is the public
  // dayun presentation only (result.dayun_presentation). Nothing is
  // read from the yearly response or from the session cache.
  async function requestDayun(role: "male" | "female", currentProfile = readSavedBirthProfile()) {
    const version = ++dayunVersion.current;
    setDayunLoading(true);
    setDayunError("");
    setDayunReturnError("");
    setDayunFingerprint(null);
    try {
      const birth_value = birthApiValue(currentProfile);
      const birth_zone = toApiZone(currentProfile);
      const response = await executeDayunScenario({
        birth_value,
        traditional_role: role,
        birth_zone,
      });
      if (version !== dayunVersion.current) return;
      const presentation = (response.result as any)?.dayun_presentation ?? null;
      if (!presentation) throw new Error("大运呈现未返回。");
      setDayunPresentation(presentation);
      setDayunFingerprint(computeDayunFingerprint(birth_value, birth_zone));
    } catch (err) {
      if (version === dayunVersion.current) {
        setDayunPresentation(null);
        setDayunError(err instanceof Error ? err.message : "大运呈现获取失败。");
      }
    } finally {
      if (version === dayunVersion.current) setDayunLoading(false);
    }
  }

  function selectDayunRole(role: "male" | "female") {
    setDayunRole(role);
    void requestDayun(role);
  }

  function fillSample() {
    invalidateResult();
    setDate("2000-01-07");
    setTime("12:00");
  }


  async function requestYearly(year: number) {
    localYearOwned.current = true;
    setTargetYear(year);
    const version = ++requestVersion.current;
    setLoading(true);
    setError("");
    setResult(null);
    setYearlyFingerprint(null);
    setDayunReturnError("");
    try {
      if (!isValidTargetYear(year)) throw new Error("请选择 1901 至 2098 年的公历年份");
      const canAutoSave = captureBirthProfileAutoSaveGuard();
      const canSaveYear = captureTargetYearAutoSaveGuard();
      const currentProfile = readSavedBirthProfile();
      const birth_value = birthApiValue(currentProfile);
      const birth_zone = toApiZone(currentProfile);
      const response = await executeYearlyScenario({
        birth_value,
        target_year: year,
        birth_zone,
      });
      if (version !== requestVersion.current) return;
      // The scenario envelope must identify the requested year. Do not
      // relabel another year's facts under the local year input or save
      // edited birth details on a mismatched response.
      if (response.result?.target_year?.year !== year) {
        throw new Error("返回年份与本次查看的年份不一致或缺失，请重新查看。");
      }
      (() => {
        if (!canAutoSave()) return;
        const initialSolar = toSolarDateString(currentProfile);
        if (date === initialSolar && time === currentProfile.time) {
          return;
        }
        if (date === initialSolar) {
          saveBirthProfile(withUpdatedTime(currentProfile, time));
          return;
        }
        saveBirthProfile(fromSolarEdit(date, time, currentProfile.region, currentProfile));
      })();
      if (canSaveYear()) setSelectedYear(year);
      setResult(response);
      setYearlyFingerprint(computeDayunFingerprint(birth_value, birth_zone));
      // TJ-031.24 (E0434): the yearly response carries no dayun (its
      // contract still rejects traditional_role). When a role is
      // selected on this page and no presentation is loaded for the
      // current birth data, fetch it directly now, so the "所属大运"
      // section fills in without a visit to the bazi page.
      if (dayunRole && !dayunPresentation) void requestDayun(dayunRole, currentProfile);
    } catch (err) {
      if (version === requestVersion.current)
        setError(err instanceof Error ? err.message : "年度结构计算失败。");
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    await requestYearly(targetYear);
  }

  // TJ-0422 phase 2 slice A: step to the previous/next year. The year
  // is written to the shared key and the scenario is re-requested at
  // once when a result is already on screen; the birth date/time
  // edits on this page are left untouched (no unsaved change is lost).
  async function changeYear(next: number) {
    if (!isValidTargetYear(next) || next === targetYear) return;
    localYearOwned.current = true;
    setTargetYear(next);
    setSelectedYear(next);
    // The result is deliberately cleared while a yearly request is in flight.
    // A second step must still start a fresh request and invalidate the
    // previous one, otherwise its late result writes back the old year.
    if (result || loading) await requestYearly(next);
    else setError("");
  }

  const annual = result?.result?.target_year || {};
  const natal = result?.result?.natal || {};
  const branchRows = readAnnualBranchRows(annual, natal, result?.result?.annual_branch_interactions, targetYear);
  const pillars = Array.isArray(natal.pillars) ? natal.pillars : [];
  const evidence = result
    ? Object.entries(result.evidence).map(([id, value]) => displayEvidence(id, value))
        .filter((item): item is NonNullable<typeof item> => item !== null)
    : [];
  const evidenceById = new Map(evidence.map((item) => [item.id, item]));
  // TJ-0422 phase 2 slice A: locate this year inside the dayun
  // presentation fetched by this page (returned intervals only;
  // never computed here).
  const yearLocation = locateYearInDayun(dayunPresentation, dayunMethod, targetYear);

  function returnToDayun(event: MouseEvent<HTMLAnchorElement>, periodIndex: number) {
    // New tabs have no session-memory timeline. Do not silently claim
    // that a cross-tab link can restore this report.
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) {
      event.preventDefault();
      setDayunReturnError("本次大运只在当前标签页返回，不会跨标签页保存。");
      return;
    }
    const currentFingerprint = getSavedBirthFingerprint();
    const chartRows = result?.result?.natal?.pillars;
    const matchesChart = Array.isArray(chartRows) && chartRows.length === 4
      && (["sanming", "shenfeng"] as const).every(method => {
        const source = dayunPresentation?.methods?.[method]?.natal?.pillars;
        return source && ["year", "month", "day", "hour"].every(pillar => {
          const rows = chartRows.filter((p: any) => p?.name === pillar);
          return rows.length === 1 && typeof rows[0].ganzhi === "string" && source[pillar] === rows[0].ganzhi;
        }) && source.day_master === result?.result?.natal?.day_master?.stem;
      });
    if (dayunLoading || dayunError || !dayunPresentation || !dayunFingerprint
        || dayunPresentation.role?.traditional_role !== dayunRole
        || dayunFingerprint !== yearlyFingerprint || dayunFingerprint !== currentFingerprint
        || !matchesChart
        || !requestDayunReturn(dayunPresentation, dayunFingerprint, currentFingerprint, dayunMethod, periodIndex)) {
      event.preventDefault();
      setDayunReturnError("本次大运与流年报告或本机出生资料无法确认一致，不能恢复。请在八字基础档案重新生成。");
    }
  }

  // TJ-031.24 (E0434): the backend year-layer facts carried by the
  // yearly result itself — the current-period location (explicit
  // observation instant) and the Li Chun interval row for the
  // target year. When the bazi page's method tab is 神峰通考 the
  // location line is still labelled 三命通会 (the backend only
  // locates in the 三命通会 method); see the section below.
  const yearPeriod = currentPeriod(result?.result ?? null);
  const yearBoundaryRow = flowBoundaryRowForYear(result?.result ?? null, targetYear);

  // TJ-031.22 Lane A: 核心解读只组合本次真实返回的字段，不推断、不编造。
  // 释义句只转述已审页面文字或纯结构事实：日主是日柱天干（见
  // BaziProfilePage.tsx:1126）；四柱是年、月、日、时四组干支（见
  // YearlyStructurePage.tsx:35-38 的年柱/月柱/日柱/时柱对照表）；十神
  // 是五行生克与阴阳结构（CompatibilityStructurePage.tsx:721）；六合/
  // 六害/六冲命中仅为已审核的结构关系（YearlyStructurePage.tsx:518）。
  const yearlyDayMaster = natal.day_master?.stem || null;
  const yearlyPillars = formatPillars(pillars);
  const yearlyCoreLead = joinSentences([
    annual.ganzhi ? `${targetYear}年干支为${annual.ganzhi}。` : null,
    dayMasterLine(yearlyDayMaster),
    annual.stem && annual.stem_ten_god && yearlyDayMaster
      ? `流年天干${annual.stem}，相对日主${yearlyDayMaster}为${annual.stem_ten_god}。`
      : null,
  ]);
  const yearlyCorePoints = [
    yearlyDayMaster ? "日主就是日柱的天干，在本页代表本人，是流年干支对照的基准。" : null,
    annual.stem && annual.stem_ten_god && yearlyDayMaster
      ? "十神是按五行生克与阴阳，把流年天干相对日主归入的类别，只表示关系命中，不判定吉凶。" : null,
    yearlyPillars ? `出生四柱为${yearlyPillars}。四柱就是年、月、日、时四组干支。` : null,
    branchRows
      ? branchRows.total > 0
        ? `流年地支${branchRows.flow}与出生四柱逐一对照，命中 ${branchRows.total} 条六合、六害或六冲。六合、六害、六冲是三类已审核的地支成对结构关系，命中不代表吉凶或事件必然发生。`
        : `流年地支${branchRows.flow}与出生四柱逐一对照，未命中本版审核的六合、六害或六冲。`
      : "本次流年与原局地支对照资料未返回或不完整，暂不可核对，不认作未命中。",
    yearLocation.status === "located"
      ? `按${dayunMethodLabels[dayunMethod]}口径，${targetYear}年处于第 ${yearLocation.periodIndex} 运（${yearLocation.ganzhi}）。这里只说这一年落在第几运，不作该运的吉凶推断。`
      : null,
    evidence.length > 0 ? `本次返回 ${evidence.length} 条可核验的典籍依据。` : null,
  ].filter((line): line is string => line !== null);

  return (
    <div className="yearly-page">
      <div className="breadcrumb">
        <Link href="/">生活场景</Link>
        <Icon name="chevron" size={12} />
        <span>{targetYear} 流年结构</span>
      </div>

      <section className="yearly-hero">
        <div>
          <span className="eyebrow">{targetYear} · 流年结构内测</span>
          <h1>看看 {targetYear} 年的流年运势。</h1>
          <p>
            这一版已经是真实计算，但还不是“全年吉凶报告”。它只把出生四柱、{targetYear}
            干支、流年天干十神及流年地支与四柱的已审核冲合害关系放到一起，并给出来源和边界。
          </p>
        </div>
        <div className="yearly-seal" aria-hidden="true">
          <strong>{result ? annual.ganzhi || "—" : "待计算"}</strong>
          <span>{targetYear}</span>
          <small>结构 · 非断语</small>
        </div>
      </section>

      <section className="yearly-entry">
        {/* TJ-0422 phase 2 slice A: noValidate lets the friendly
            in-page year error show instead of the native bubble;
            the input's validity flags are unchanged. */}
        <form onSubmit={submit} noValidate>
          <div className="yearly-entry-head">
            <div>
              <span className="eyebrow">输入出生资料</span>
              <h2>查看你的 {targetYear} 流年结构</h2>
            </div>
            <button type="button" className="sample-fill" onClick={fillSample}>填入示例</button>
          </div>
          <div className="yearly-input-grid">
            <label>
              <span>出生日期</span>
              <input type="date" value={date} onChange={(e) => { invalidateResult(); setDate(e.target.value); }} required />
            </label>
            <label>
              <span>出生时间</span>
              <input type="time" value={time} onChange={(e) => { invalidateResult(); setTime(e.target.value); }} required />
            </label>
            <div className="yearly-fixed-year yearly-year-field">
              <span>目标年份</span>
              <span className="yearly-year-stepper">
                <button
                  type="button"
                  className="yearly-year-step"
                  aria-label="上一年"
                  disabled={targetYear <= MIN_TARGET_YEAR}
                  onClick={() => void changeYear(targetYear - 1)}
                >
                  ‹ 上一年
                </button>
                <input type="number" aria-label="目标年份" min={MIN_TARGET_YEAR} max={MAX_TARGET_YEAR} step={1} value={targetYear}
                  onChange={(event) => {
                    invalidateResult();
                    const next = Number(event.target.value);
                    localYearOwned.current = true;
                    setTargetYear(next);
                    if (isValidTargetYear(next)) setSelectedYear(next);
                  }}
                  required />
                <button
                  type="button"
                  className="yearly-year-step"
                  aria-label="下一年"
                  disabled={targetYear >= MAX_TARGET_YEAR}
                  onClick={() => void changeYear(targetYear + 1)}
                >
                  下一年 ›
                </button>
              </span>
            </div>
          </div>
          <div className="yearly-entry-note">
            <Icon name="shield" size={16} />
            <span>北京时间 UTC+8；目标年干支由固定历法适配器计算。AI 不参与排盘。</span>
          </div>
          <button className="button primary yearly-submit" type="submit" disabled={loading}>
            {loading ? "正在生成…" : `查看 ${targetYear} 流年结构`}
            {!loading && <Icon name="arrow" size={18} />}
          </button>
          {error && <p className="question-error" role="alert">{error}</p>}
        </form>

        <aside>
          <span className="eyebrow">本轮只回答</span>
          <h2>“结构是什么”，不回答“吉凶如何”</h2>
          <ul>
            <li>你的出生四柱与日主</li>
            <li>{targetYear} 的干支</li>
            <li>流年天干相对日主的十神</li>
            <li>流年地支与原局四柱的六合、六冲、六害</li>
            <li>这条关系引用了哪条审核规则</li>
          </ul>
          <p>旺衰、喜用、格局、桃花、事业、财富、健康、应期均未进入当前公开结论。</p>
        </aside>
      </section>

      {/* TJ-031.22 remediation: 所属大运定位区原先在 <DualLayer> 之外，没有
          模式切换；现移入同一 DualLayer 流程内（六种定位状态的诚实写法
          不变），大众/专业模式由同一 data-mode 管辖。 */}
      <DualLayer printable={!!result && !loading}>
      {/* TJ-031.24 (E0434): the dayun presentation is fetched by this
          page directly (scenario_id "dayun"); the role is selected
          here and the method tab is this page's own state, used
          consistently by the location, the timeline, and the
          evidence block. The backend year-layer facts (current
          period location + Li Chun boundary row) come from the
          yearly result itself. */}
      <section className="yearly-dayun-location" aria-label="所属大运" data-report-section="所属大运">
        <span className="eyebrow">所属大运 · {dayunMethodLabels[dayunMethod]}口径</span>
        <div className="yearly-dayun-switch" role="tablist" aria-label="传统大运口径">
          {(["sanming", "shenfeng"] as const).map((method) => (
            <button
              key={method}
              type="button"
              role="tab"
              aria-selected={dayunMethod === method}
              className={dayunMethod === method ? "active" : ""}
              onClick={() => { setDayunMethod(method); setDayunReturnError(""); }}
            >
              {dayunMethodLabels[method]}
            </button>
          ))}
        </div>
        <div className="yearly-dayun-switch" role="group" aria-label="传统大运口径（男/女）">
          <button
            type="button"
            aria-pressed={dayunRole === "male"}
            className={dayunRole === "male" ? "active" : ""}
            onClick={() => selectDayunRole("male")}
            disabled={dayunLoading}
          >
            男
          </button>
          <button
            type="button"
            aria-pressed={dayunRole === "female"}
            className={dayunRole === "female" ? "active" : ""}
            onClick={() => selectDayunRole("female")}
            disabled={dayunLoading}
          >
            女
          </button>
        </div>
        <p>口径只用于本次请求，不保存。</p>
        {dayunReturnError && <p role="status">{dayunReturnError} <Link href="/bazi-profile">前往八字基础档案</Link></p>}
        {dayunLoading && <p>正在获取大运呈现…</p>}
        {dayunError && (
          <>
            <p>{dayunError}</p>
            {dayunRole && (
              <p>
                <button type="button" onClick={() => void requestDayun(dayunRole)}>
                  重新获取大运呈现
                </button>
              </p>
            )}
          </>
        )}
        {!dayunLoading && !dayunError && yearLocation.status === "no_presentation" && (
          <>
            <h2>尚未查看大运</h2>
            <p>
              本页不知道 {targetYear} 年处在哪段大运：请先在上方选择传统大运口径（男/女），本页直接向后端请求大运呈现；口径只用于本次请求，不保存。
            </p>
          </>
        )}
        {yearLocation.status === "located" && (
          <>
            <h2>{targetYear} 年 · 第 {yearLocation.periodIndex} 运 {yearLocation.ganzhi}</h2>
            <p>
              按{dayunMethodLabels[dayunMethod]}口径，{targetYear} 年处于第 {yearLocation.periodIndex} 运（{yearLocation.ganzhi}，相对日主{yearLocation.tenGod}）。
              另一口径的定位可能不同，可在本页上方切换口径查看。
            </p>
            <p>
              <Link href="/bazi-profile" onClick={(event) => returnToDayun(event, yearLocation.periodIndex)} onAuxClick={(event) => returnToDayun(event, yearLocation.periodIndex)}>返回所属大运</Link>
            </p>
          </>
        )}
        {yearLocation.status === "ambiguous" && (
          <>
            <h2>{targetYear} 年 · 交运年，所属大运不唯一</h2>
            <p>
              按{dayunMethodLabels[dayunMethod]}口径，{targetYear} 年内有第 {yearLocation.toPeriodIndex} 运的交运区间：
              {yearLocation.fromPeriodIndex !== null
                ? `第 ${yearLocation.fromPeriodIndex} 运${yearLocation.fromGanzhi ? ` ${yearLocation.fromGanzhi}` : ""}与第 ${yearLocation.toPeriodIndex} 运 ${yearLocation.toGanzhi}之间`
                : `首运开始之前与第 ${yearLocation.toPeriodIndex} 运 ${yearLocation.toGanzhi}之间`}，
              可能处于交运前后，不强行定归属。
            </p>
            <p>
              <Link href="/bazi-profile" onClick={(event) => returnToDayun(event, yearLocation.toPeriodIndex)} onAuxClick={(event) => returnToDayun(event, yearLocation.toPeriodIndex)}>查看第 {yearLocation.toPeriodIndex} 运</Link>
            </p>
          </>
        )}
        {yearLocation.status === "before_first" && (
          <>
            <h2>{targetYear} 年 · 尚未进入首运</h2>
            <p>
              按{dayunMethodLabels[dayunMethod]}口径，{targetYear} 年在首运交运区间之前，尚未进入首运。
            </p>
            <p>
              <Link href="/bazi-profile">在八字命理页查看完整大运</Link>
            </p>
          </>
        )}
        {yearLocation.status === "not_provided" && (
          <>
            <h2>{targetYear} 年 · 所属大运无法定位</h2>
            <p>
              按{dayunMethodLabels[dayunMethod]}口径，本口径只提供首运交运区间（第 {yearLocation.lastKnownPeriodIndex} 运 {yearLocation.lastKnownGanzhi}之后未提供），
              {targetYear} 年的所属大运无法定位，不以十年平移拟制。
            </p>
            <p>
              <Link href="/bazi-profile">在八字命理页查看完整大运</Link>
            </p>
          </>
        )}
        {yearLocation.status === "unresolved" && (
          <>
            <h2>{targetYear} 年 · 交运时间暂不可判</h2>
            <p>
              按{dayunMethodLabels[dayunMethod]}口径，交运时间暂不可判（出生时刻恰逢节气交界，交运换算口径尚未裁定），{targetYear} 年的所属大运无法定位。
            </p>
            <p>
              <Link href="/bazi-profile">在八字命理页查看完整大运</Link>
            </p>
          </>
        )}
        {/* TJ-031.24 (E0434): the backend year-layer facts from the
            yearly result itself. The current-period location is a
            三命通会-method location (the backend only locates in
            that method); when this page's method tab is 神峰通考,
            the line says so and is never mixed with the 神峰通考
            timeline above. The Li Chun row is the target year's
            interval from the backend flow boundary. */}
        {yearPeriod && (
          <div className="yearly-year-layer">
            <p>
              后端当期运定位{yearPeriod.method === "shenfeng" ? "" : "（三命通会口径）"}
              {yearPeriod.observation ? `，观察时间 ${yearPeriod.observation.slice(0, 10)}` : ""}：
              {currentPeriodText(yearPeriod) || "当期运暂不可判"}
            </p>
            <TechnicalOnly>
              {yearPeriod.basis && <p>{yearPeriod.basis}</p>}
              {yearPeriod.scope && <p>{yearPeriod.scope}</p>}
            </TechnicalOnly>
          </div>
        )}
        {yearBoundaryRow && (
          <p>
            {targetYear} 年立春区间：{yearBoundaryRow.startInclusive.slice(0, 10)} 至 {yearBoundaryRow.endExclusive.slice(0, 10)}，干支 {yearBoundaryRow.ganzhi}。
          </p>
        )}
      </section>

      {!result && !loading && (
        <section className="yearly-empty">
          <span>岁</span>
          <div>
            <h2>真实结果生成后才显示</h2>
            <p>这里没有预制“好运指数”或随机分数。</p>
          </div>
        </section>
      )}

      {result && (
        <section className="yearly-result">
          <DualLayerToggle />
          <CoreInterpretation locateOnArrival eyebrow="流年运势" title={`${targetYear} ${annual.ganzhi || "—"}`}>
            <p className="dual-core-lead">{yearlyCoreLead}</p>
            {branchRows && <section className="yearly-branch-quick" aria-label="流年四柱关系速览">
              <div className="yearly-branch-quick-head"><h3>四柱关系速览</h3><span>流年地支 {branchRows.flow} · 已核 4 组 · 命中 {branchRows.total} 条</span></div>
              <ul>{branchRows.rows.map(row => <li key={row.pillar} data-quick-pillar={row.pillar}>
                <b>{pillarNames[row.pillar]} · {row.branch}</b>
                <span>{row.hits.length ? row.hits.map(hit => annualRelationNames[hit.relation_type]).join("、") : "本组未命中"}</span>
              </li>)}</ul>
              <small>只列已审核的六合、六害、六冲；逐柱事实及本条原典依据见专业详解。</small>
            </section>}
            {yearlyCorePoints.map((line, index) => <p key={index}>{line}</p>)}
          </CoreInterpretation>
          <TimelineOverview
            layers={[
              {
                label: "当前大运",
                text: yearLocation.status === "located"
                  ? `第 ${yearLocation.periodIndex} 运 ${yearLocation.ganzhi}`
                  : null,
                missingNote: "所属大运见上方定位区。",
              },
              {
                label: "今年流年",
                text: annual.ganzhi ? `${targetYear} 年 ${annual.ganzhi}` : null,
                missingNote: "流年干支未返回。",
              },
              { label: "本月", text: null, missingNote: "本页不展开流月，流月见本月运势页。" },
            ]}
          />
          <HowToRead
            points={[
              "先看核心解读：流年干支、十神与地支关系都在上面。",
              "四柱是年、月、日、时四组干支；流年地支与四柱逐一对照，只呈现已审核的六合、六害、六冲。",
              "这年落在第几运，见上方“所属大运”定位区；只说落在哪运，不作该运的吉凶推断。",
              "凡是写“暂不可判”的，都是本次计算没有已审规则，不是省略。",
            ]}
          />
          {/* TJ-031.22 Lane F: AI 解读区插入点 */}
          {/* TJ-031.36 (E0446): AI 解读接线。只解读上方已算出的确定性结果，
              未启用时如实展示未启用，不发起模型调用。 */}
          <AiInterpretationSection
            scene="yearly"
            getRequest={() => ({
              input: {
                birth_value: birthApiValue(),
                target_year: targetYear,
                birth_zone: toApiZone(readSavedBirthProfile()),
              },
            })}
          />
          <ConsumerResultSummary scenario="yearly" response={result} />
          <header className="yearly-result-head">
            <div>
              <TechnicalOnly><span className="eyebrow">真实计算 · 限定呈现</span></TechnicalOnly>
              <h2>
                日主 {natal.day_master?.stem || "—"}
                <span> × </span>
                {targetYear} {annual.ganzhi || "—"}
              </h2>
              <p>流年天干 {annual.stem || "—"} 相对日主：<strong>{annual.stem_ten_god || "—"}</strong></p>
            </div>
            <span className="yearly-limited">结构内测</span>
          </header>

          {/* TJ-031.22 remediation: 流年干支卡片与四柱卡片逐字重复核心解读，
              收进专业详解；大众模式只看核心解读里的结论与释义。 */}
          <ProfessionalSection id="yearly-detail" title="流年干支与原局四柱" summary="流年干支、五行与四柱对照卡片，结论见上方核心解读。">
          <div className="yearly-core">
            <article className="yearly-flow-card">
              <small>{targetYear} 流年干支</small>
              <strong>{annual.ganzhi || "—"}</strong>
              {/* TJ-0422 phase 2 slice A: annual stem/branch elements are
                  a fixed display lookup (see yearContext); the ganzhi,
                  ten-god and branch relations all come from this same
                  scenario result — nothing is computed in the browser. */}
              <div><span>天干</span><b>{annual.stem || "—"}{annual.stem && STEM_ELEMENTS[annual.stem] ? `（${STEM_ELEMENTS[annual.stem]}）` : ""}</b></div>
              <div><span>地支</span><b>{annual.branch || "—"}{annual.branch && BRANCH_ELEMENTS[annual.branch] ? `（${BRANCH_ELEMENTS[annual.branch]}）` : ""}</b></div>
              <div><span>相对日主</span><b>{annual.stem_ten_god || "—"}</b></div>
              <p>{annual.year_boundary || ""}</p>
            </article>

            <div className="yearly-natal">
              <span className="eyebrow">你的原局基础</span>
              <div className="yearly-pillars">
                {pillars.map((item: any) => (
                  <article key={item.name}>
                    <small>{pillarNames[item.name] || item.name}</small>
                    <strong>{item.ganzhi}</strong>
                    <span>{item.stem?.ten_god}</span>
                  </article>
                ))}
              </div>
            </div>
          </div>
          </ProfessionalSection>

          {/* TJ-031.24 (R1/R2): dayun evidence from this response's own
              dayun_presentation when present, else the session cache.
              Rule ids stay in the professional layer. */}
          <ProfessionalSection id="yearly-dayun-evidence" title="大运呈现的依据与口径" summary="这年落在第几运、按什么口径算，只在专业详解里展开。">
            <TechnicalOnly>
              {/* TJ-031.24 (E0434): the evidence block shows only the
                  presentation this page fetched directly; the yearly
                  response carries no dayun, so there is no response
                  fallback here. */}
              <DayunEvidence presentation={dayunPresentation} />
            </TechnicalOnly>
          </ProfessionalSection>

          <section className="yearly-rule" data-report-section="本次结构关系">
            <div className="result-section-heading">
              <div><span>一</span><h2>本次结构关系</h2></div>
            </div>
            {result.rule_matches.map((rule, index) => (
              <article key={rule.rule_id || index}>
                <TechnicalOnly><strong>{rule.rule_id}</strong></TechnicalOnly>
                {/* Line B: the production backend returns the short canonical
                    rule ID "R05" for the annual-branch rule (the public
                    scenario_engine uses the long
                    "bazi.scenario.annual_branch_relations"); accept both so
                    the branch rule renders its branch summary instead of the
                    stem paragraph. */}
                {rule.rule_id === "bazi.scenario.annual_branch_relations" || rule.rule_id === "R05" ? (
                  <p>{branchRows
                    ? `流年地支：${branchRows.flow} · 已核原局四柱地支 · 命中 ${branchRows.total} 条六合、六害或六冲`
                    : "流年地支与原局四柱的返回资料未能核对；不报告命中数。"}</p>
                ) : (
                  <p>
                    日主：{natal.day_master?.stem || "—"} ·
                    流年天干：{annual.stem || "—"} ·
                    十神：{annual.stem_ten_god || "—"}
                  </p>
                )}
                <small>{(rule.rule_id === "bazi.scenario.annual_branch_relations" || rule.rule_id === "R05") && !branchRows
                  ? "本条返回资料暂不可核对。"
                  : "依据：已审结构规则 · 计算过程由服务端校验"}</small>
              </article>
            ))}
          </section>

          {/* TJ-031.22 remediation: 流年地支逐条冲合害对照重复核心解读的
              命中数，收进专业详解；“本次结构关系”一节仍在上方可见。 */}
          <ProfessionalSection id="yearly-branch" title="流年地支 × 四柱冲合害" summary="逐条已审核的冲合害对照与依据，命中数见上方核心解读。">
          <section className="yearly-rule yearly-branch-section" aria-label="流年地支与原局关系">
            <div className="result-section-heading">
              <div><span>支</span><h2>流年地支 × 四柱冲合害</h2></div>
            </div>
            {!branchRows ? <p className="yearly-branch-summary yearly-branch-incomplete" role="note">本次流年与原局地支对照资料未返回或不完整，暂不可核对；不认作未命中。</p> : <>
              <p className="yearly-branch-summary">
                流年地支 <strong>{branchRows.flow}</strong>，逐一对照四个出生地支。 已核 4 组结构。 共命中 <strong>{branchRows.total}</strong> 条。
              </p>
              <div className="yearly-branch-grid" aria-label="流年对照原局四柱逐柱事实">
                {branchRows.rows.map(row => (
                  <section key={row.pillar} className="yearly-branch-row" data-yearly-pillar={row.pillar} aria-label={pillarNames[row.pillar] + "地支对照"}>
                    <h3>{pillarNames[row.pillar]} · {row.branch}</h3>
                    <p className="yearly-branch-row-identity">流年地支 {branchRows.flow} ↔ 原局地支 {row.branch}</p>
                    {row.hits.length === 0 ? <p className="yearly-branch-no-hit">本组未命中本版审核的六合、六害或六冲。</p> : row.hits.map(item => (
                      <article key={item.relation_type} className="yearly-branch-hit">
                        <span>{annualRelationNames[item.relation_type]}</span>
                        <strong>{item.flow_branch} ↔ {item.natal_branch}</strong>
                        <p>{pillarNames[item.natal_pillar]}地支{item.rule_id && <TechnicalOnly>{` · ${item.rule_id}`}</TechnicalOnly>}</p>
                        <small>仅为已审核的结构关系；不代表吉凶或事件必然发生。</small>
                        {(() => {
                          const linked = (item.evidence_ids || []).map(id => evidenceById.get(id))
                              .filter((source): source is NonNullable<typeof source> => source !== undefined);
                          return linked.length > 0 ? (
                            <details className="yearly-branch-sources">
                              <summary>查看本条依据（{linked.length}）</summary>
                              {linked.map(source => (
                                <div key={source.id} className="yearly-branch-source">
                                  <p>{source.title} · 证据等级 {source.grade}</p>
                                  <blockquote>{source.quote}{source.excerpt ? "（节选）" : ""}</blockquote>
                                </div>
                              ))}
                            </details>
                          ) : (
                            <p className="yearly-branch-evidence-missing">本条未返回可核验的原典短引，不能据此追加解释。</p>
                          );
                        })()}
                      </article>
                    ))}
                  </section>
                ))}
              </div>
            </>}
            <p className="yearly-branch-boundary">仅展示已核验的成对结构，不包含刑、破、三合、合化效力、大运作用或应事推断。依据详见下方典籍证据。</p>
          </section>
          </ProfessionalSection>

          <EvidenceSection id="yearly-evidence" title="典籍依据" summary={evidence.length > 0 ? `本次共 ${evidence.length} 条可核验的典籍短引，含书名、原文与证据等级。` : "本次没有收到可展示的完整审核短引。"}>
            {evidence.map((item) => (
              <article className="live-evidence" key={item.id}>
                <div><strong>{item.title}</strong><span>{item.grade}</span></div>
                <blockquote>{item.quote}{item.excerpt ? "（节选）" : ""}</blockquote>
                <small>{item.id}</small>
              </article>
            ))}
          </EvidenceSection>

          {/* TJ-031.22 remediation: “当前不能说什么”与“还差什么”两块边界
              说明收进专业详解；大众模式只留一句短边界线。 */}
          <p className="yearly-boundary-line">本页只呈现已审核的结构关系，不作全年吉凶判断。</p>
          <ProfessionalSection id="yearly-boundary" title="当前不能说什么" summary="本页不作全年吉凶推断，完整限制与还差什么只在专业详解里展开。">
          <section className="live-section yearly-limits">
            <div className="result-section-heading"><div><span>三</span><h2>当前不能说什么</h2></div></div>
            {result.limitations.map((item, index) => <p key={index}>{item}</p>)}
            {result.warnings.map((item, index) => <div className="live-warning" key={index}>{item}</div>)}
          </section>

          <div className="yearly-future">
            <span>运</span>
            <div>
              <h3>完整“{targetYear} 年运势”还差什么？</h3>
              <p>要继续补旺衰、格局、喜用、大运以及流年关系实际效力等证据，再分别形成桃花、事业财运等场景规则。现在不会用一个“食神”就给你下全年吉凶结论。</p>
            </div>
          </div>
          </ProfessionalSection>

          <ProfessionalSection id="yearly-trace" title="计算过程" summary="服务端聚合过程的步骤清单，只在专业详解里展开。">
            <TechnicalOnly>
              <details className="trace-section yearly-trace">
                <summary>
                  <span className="trace-icon"><Icon name="layers" size={19} /></span>
                  <div><strong>查看聚合过程</strong><small>Scenario Trace · 默认折叠</small></div>
                  <Icon name="chevron" size={18} />
                </summary>
                <ol>
                  {result.trace.map((step, index) => (
                    <li key={index}>
                      <span>{String(index + 1).padStart(2, "0")}</span>
                      {step.step || step.rule_id || JSON.stringify(step)}
                    </li>
                  ))}
                </ol>
                {/* TJ-031.24 (R2): trace fact details, professional layer. */}
                <TraceFacts trace={result.trace} />
              </details>
            </TechnicalOnly>
          </ProfessionalSection>

        </section>
      )}
      </DualLayer>
    </div>
  );
}
