import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { ConsumerResultSummary } from "./ConsumerResultSummary";
import { Icon } from "../shared/Icon";
import { Link, useSearch } from "../shared/router";
import { periodHref, readNavigationDate, validNavigationDate } from "./periodNavigation";
import "./period-navigation.css";
import { executeDailyScenario, type ScenarioExecuteResponse } from "./api";
import { AiInterpretationSection } from "./AiInterpretationSection";
import { DualLayer, DualLayerToggle, CoreInterpretation, ProfessionalSection, EvidenceSection, TechnicalOnly } from "./DualLayer";
import { GlossaryTerm, HowToRead, TraceFacts } from "./PresentationBlocks";
import { PILLAR_PLAIN_LABELS } from "./presentation";
import "./presentation-blocks.css";
import { joinSentences, dayMasterLine } from "./plainSummary";
import { captureBirthProfileAutoSaveGuard, readSavedBirthProfile, saveBirthProfile } from "./birthProfile";
import { toApiValue, toApiZone, fromLegacy, toSolarDateString, isConvertedFromLunar, fromSolarEdit, withUpdatedTime } from "./birthProfile";
import "./daily-structure.css";
import { annualRelationNames, readDailyBranchRows } from "./yearlyBranchRows";
import { DailyObservationContext, HourNatalComparisons } from "./DailyObservationContext";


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


const relationNames: Record<string, string> = {six_harmony: "六合", harm: "六害", clash: "六冲"};
const pillarNames: Record<string, string> = {year: "年柱", month: "月柱", day: "日柱", hour: "时柱"};

// B1/B2 联动事实层（TJ-031.28 渲染层）：只转述后端已计算的公开
// 字段，不推导、不新增规则。
// - 五合只作结构事实与传统配属说明（“五合结构：甲己合，传统配属
//   化土；成化与否未评估”），不写“五合化某元素”，不暗示合化成立。
// - 喜用对照只报在场与否，永不渲染候选干支序列（sequence_stems、
//   candidate_stems、basis_stems 均不读），公开层只作存在性对照。
function presenceWord(value: unknown): string {
  if (value === true) return "在";
  if (value === false) return "不在";
  return "暂不可比";
}

function stemPairText(pair: any): string {
  if (!pair) return "—";
  if (pair.same_stem) return "同干";
  const combo = pair.five_combination || {};
  if (combo.matched) {
    const stems = Array.isArray(combo.stems) ? combo.stems.join("") : "";
    const element = combo.traditional_result_element || "—";
    return `五合结构：${stems}合，传统配属化${element}；成化与否未评估。`;
  }
  return "无五合、无同干";
}

function branchHitsText(hits: any): string {
  if (!Array.isArray(hits) || hits.length === 0) return "无命中配对";
  return hits.map((hit: any) => {
    const name = relationNames[hit.relation_type] || hit.relation_type;
    if (hit.relation_type === "six_harmony" && hit.traditional_result_element) {
      return `${name}（传统配属化${hit.traditional_result_element}；成化与否未评估）`;
    }
    return name;
  }).join("、");
}

// 立春区间 / 节气月区间：保留后端返回的具体交节时间，不截断为仅
// 日期。后端区间为 Asia/Shanghai ISO 时间（+08:00），墙钟时间即
// 北京时间，标注“北京时间”；偏移不是 +08:00 时原样显示，不冒标。
function intervalMoment(value: unknown): string {
  if (typeof value !== "string") return "";
  const match = value.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})([+-]\d{2}:\d{2})?/);
  if (!match) return "";
  return match[3] === "+08:00" ? `${match[1]} ${match[2]}` : value;
}

function intervalText(start: unknown, end: unknown): string {
  const s = intervalMoment(start);
  const e = intervalMoment(end);
  if (!s || !e) return "—";
  const beijing = typeof start === "string" && start.endsWith("+08:00") &&
    typeof end === "string" && end.endsWith("+08:00");
  return beijing ? `${s} → ${e}（北京时间）` : `${s} → ${e}`;
}

function displayEvidence(id: string, source: Record<string, any>) {
  const title = source.classic_title || source.title || source.source_title;
  const quote = source.original_text;
  if (typeof title !== "string" || !title.trim() ||
      typeof quote !== "string" || !quote.trim()) return null;
  return {id, title, quote, grade: typeof source.evidence_level === "string" ? source.evidence_level : "未标注",
    excerpt: source.original_text_excerpt === true || source.classic_title_excerpt === true};
}

export function DailyStructurePage() {
  const search = useSearch();
  return <DailyStructureContent key={search} search={search} />;
}
function DailyStructureContent({ search }: { search: string }) {
  const navigation = readNavigationDate(search, true);
  const saved = useMemo(readSavedBirthProfile, []);
  const today = useMemo(beijingToday, []);
  const [birthDate, setBirthDate] = useState(() => toSolarDateString(saved));
  const [birthTime, setBirthTime] = useState(saved.time);
  const [targetDate, setTargetDate] = useState(navigation.date || (navigation.invalid ? "" : today));
  // 目标时辰可选，默认不指定（""）：未指定时不传 target_hour，
  // 日期层按后端既有中午参考取样、时辰层未列。
  const [targetHour, setTargetHour] = useState("");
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

  function fillSample() {
    setBirthDate("2000-01-07");
    setBirthTime("12:00");
    // 已选择的查询日（或待修正的空日期）不重置；目标时辰仍恢复默认。
    setTargetHour("");
    invalidateResult();
  }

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
      const next = await executeDailyScenario({
        birth_value: birthValue(currentProfile),
        target_date: targetDate,
        // 目标时辰可选：未指定时不传 target_hour，日期层按后端既有
        // 中午参考取样、时辰层未列；显式选择后交由后端按该时辰统一
        // 计算流年、流月与时辰层（子时后端拒判，不推导）。
        ...(targetHour === "" ? {} : {target_hour: Number(targetHour)}),
        birth_zone: toApiZone(currentProfile),
      });
      if (version !== requestVersion.current) return;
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
        setError(err instanceof Error ? err.message : "今日结构计算失败。");
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }

  const payload = result?.result || {};
  const target = payload.target_day || {};
  const natal = payload.natal || {};
  const xianchi = payload.xianchi || {};
  const activation = xianchi.target_day_activation || {};
  const evidence = result
    ? Object.entries(result.evidence).map(([id, value]) => displayEvidence(id, value))
        .filter((row): row is NonNullable<typeof row> => row !== null)
    : [];
  const evidenceById = new Map(evidence.map((row) => [row.id, row]));
  const branchRows = readDailyBranchRows(target, natal, payload.day_branch_interactions, targetDate);

  // B1/B2 联动事实层：后端 _daily 返回的六个公开键；缺失时各块只
  // 显示后端原话或“未列”，不补算、不推导。
  const flowYearLinkage: any = payload.flow_year_linkage || null;
  const xiyongPresence: any = payload.flow_day_xiyong_presence || null;
  const dayunLinkage: any = payload.dayun_linkage || null;
  const flowMonthLinkage: any = payload.flow_month_linkage || null;
  const hourLayer: any = payload.hour_layer || null;
  const strengthSide: any = payload.strength_side_by_side || null;
  const roleLabels: Record<string, string> = {subject: "所论之神", disease: "病", medicine: "药", none: "无角色"};
  const xiyongRolesText = (() => {
    if (!xiyongPresence || xiyongPresence.status !== "computed" ||
        !Array.isArray(xiyongPresence.bingyao?.roles)) return null;
    const present = Array.from(new Set(
      xiyongPresence.bingyao.roles
        .map((item: any) => item.role)
        .filter((role: any) => role !== "none"),
    ));
    return present.map((role: any) => roleLabels[role] || role).join("、") || "无角色";
  })();
  // 大运逐运列举只列命中配对的运；其余各运无命中配对（与后端摘要
  // 句口径一致）。当期运未定位，永不指定当期。
  const dayunHitPeriods: Array<any> = Array.isArray(dayunLinkage?.periods)
    ? dayunLinkage.periods.filter((row: any) =>
        (Array.isArray(row.branch_pair_hits) && row.branch_pair_hits.length > 0) ||
        row.stem_pair?.same_stem ||
        row.stem_pair?.five_combination?.matched)
    : [];
  const hitCount =
    Number(Boolean(activation.year_branch_basis?.matched)) +
    Number(Boolean(activation.day_branch_basis?.matched));

  // TJ-031.22 Lane A: 核心解读只组合本次真实返回的字段，不推断、不编造。
  // 释义句只转述已审页面文字或纯结构事实：日主是日柱天干（见
  // BaziProfilePage.tsx:1126 日主与干支的对照写法）；十神是五行生克与
  // 阴阳结构（CompatibilityStructurePage.tsx:721）；咸池命中只表示地支
  // 与固定目标相等（CompatibilityStructurePage.tsx:793）；六合/六害/六冲
  // 命中仅为已审核的结构关系（YearlyStructurePage.tsx:518）。
  const dailyDayMaster = natal.day_master?.stem || null;
  const dailyCoreLead = joinSentences([
    target.ganzhi ? `${target.date || targetDate}的干支是${target.ganzhi}。` : null,
    dayMasterLine(dailyDayMaster),
    dailyDayMaster ? "日主就是日柱的天干，在本页代表本人，是其他干支对照的基准。" : null,
  ]);
  const dailyCorePoints = [
    target.stem && target.stem_ten_god && dailyDayMaster
      ? `当日天干${target.stem}，相对日主${dailyDayMaster}为${target.stem_ten_god}。十神是按五行生克与阴阳，把这根天干相对日主归入的类别，只表示关系命中，不判定吉凶。`
      : null,
    `咸池查表：年支与日支两个基准中，命中 ${hitCount} 项。命中只表示当天地支等于查出的固定目标支，不等于桃花或感情事件一定发生。`,
    branchRows
      ? branchRows.total > 0
        ? `当日地支${branchRows.flow}与出生四柱逐一对照，命中 ${branchRows.total} 条已审核的六合、六害或六冲。六合、六害、六冲是三类已审核的地支成对结构关系，命中不代表吉凶或事件必然发生。`
        : "当日地支与出生四柱对照，未命中本版审核的六合、六害或六冲。"
      : "本次当日地支与原局四柱的对照资料未返回或不完整，暂不可核对，不认作未命中。",
  ].filter((line): line is string => line !== null);

  return (
    <div className="daily-page">
      <div className="breadcrumb">
        <Link href="/">生活场景</Link>
        <Icon name="chevron" size={12} />
        <span>今日结构</span>
      </div>

      <section className="daily-hero">
        <div>
          <span className="eyebrow">{targetDate === today ? "每日回访入口 · 今日结构" : "指定日期 · 日结构"}</span>
          <h1>{targetDate === today ? "今天的运势，有什么可看的？" : "这一天的运势，有什么可看的？"}</h1>
          <p>
            如果你已经做过“人生总览”，出生资料会自动带入。这里每天只更新目标日干支、
            当日天干十神、两套咸池查表，以及当日地支与出生四柱的已审冲合害结构。
          </p>
        </div>
        <div className="daily-date-mark">
          <strong>{targetDate.slice(5).replace("-", "·")}</strong>
          <span>北京时间</span>
          <small>每日可重算</small>
        </div>
      </section>

      {navigation.invalid && <p className="period-navigation-notice" role="status">链接日期无效，请手动选择有效日期后再查看。</p>}
      {navigation.origin && navigation.date && <div className="period-navigation-notice">
        <span aria-live="polite">{validNavigationDate(targetDate)
          ? `当前选择 ${targetDate}，请核对出生资料后计算，目标时辰可选。`
          : "请选择有效的查看日期后再返回周期。"}</span>
        {validNavigationDate(targetDate) && <Link href={periodHref(targetDate, navigation.origin)}>{navigation.origin === "weekly" ? "返回这一周" : "返回这一月"}</Link>}
      </div>}
      <section className="daily-entry">
        <form onSubmit={submit}>
          <div className="daily-entry-head">
            <div>
              <span className="eyebrow">{saved.year > 0 && saved.time ? "已带入上次资料" : "建立每日档案"}</span>
              <h2>查看当天结构</h2>
            </div>
            <button type="button" className="sample-fill" onClick={fillSample}>填入示例</button>
          </div>

          <div className="daily-input-grid">
            <label>
              <span>出生日期</span>
              <input type="date" value={birthDate} onChange={(e) => { invalidateResult(); setBirthDate(e.target.value); }} required />
            </label>
            <label>
              <span>出生时间</span>
              <input type="time" value={birthTime} onChange={(e) => { invalidateResult(); setBirthTime(e.target.value); }} required />
            </label>
            <label>
              <span>查看日期</span>
              <input type="date" value={targetDate} onChange={(e) => { invalidateResult(); setTargetDate(e.target.value); }} required />
            </label>
            <label>
              <span>目标时辰（可选）</span>
              <select value={targetHour} onChange={(e) => { invalidateResult(); setTargetHour(e.target.value); }}>
                <option value="">不指定</option>
                {Array.from({length: 24}, (_, hour) => (
                  <option key={hour} value={hour}>{hour} 时</option>
                ))}
              </select>
            </label>
          </div>

          <div className="daily-entry-note">
            <Icon name="shield" size={16} />
            <span>不指定目标时辰时，日期层按北京时间中午参考取样、时辰层未列；选择时辰后，流年、流月与时辰层按该时辰统一计算。子时（23、0 时）日子归属未裁定，时辰层不推导。AI 不参与计算。</span>
          </div>
          <button className="button primary daily-submit" type="submit" disabled={loading}>
            {loading ? "正在计算…" : targetDate === today ? "查看今日结构" : "查看这一天的结构"}
            {!loading && <Icon name="arrow" size={18} />}
          </button>
          {error && <p className="question-error" role="alert">{error}</p>}
        </form>

        <aside>
          <span className="eyebrow">每天真正变化的部分</span>
          <h2>日干支 + 十神 + 咸池 + 地支冲合害 + 跨层对照</h2>
          <ul>
            <li>当天是什么干支</li>
            <li>当天的天干与你日主是什么十神</li>
            <li>当天地支是否等于年支基准咸池目标</li>
            <li>当天地支是否等于日支基准咸池目标</li>
            <li>当日地支与原局四柱是否匹配已审六合、六害、六冲</li>
            <li>流年与流月干支，以及它们与当日干支的配对</li>
            <li>日干在原局喜用四体系中的在场与否（只报在场与否，不推演喜用）</li>
            <li>大运逐运列举（未给传统口径时不列）</li>
            <li>时辰层（可选目标时辰，未指定时未列）</li>
            <li>当日十神与原局旺衰事实并列（不建立推导关系）</li>
          </ul>
          <p>当前不会把这些信号换算成“幸运指数”或宜忌清单。</p>
        </aside>
      </section>

      {!result && !loading && (
        <section className="daily-empty">
          <span>今</span>
          <div>
            <h2>{saved.year > 0 ? "你的出生资料已经准备好" : "先填一次出生资料"}</h2>
            <p>{saved.year > 0 ? "直接点击上方按钮，就能生成今天的真实结构。" : "生成后会保存在当前浏览器，明天回来无需重复填写。"}</p>
          </div>
        </section>
      )}

      {result && (
        <section className="daily-result">
          <DualLayer printable>
          <DualLayerToggle />
          <CoreInterpretation locateOnArrival eyebrow="今日运势" title={`${target.ganzhi || "—"} · ${target.date || targetDate}`}>
            <p className="dual-core-lead">{dailyCoreLead}</p>
            <DailyObservationContext day={target} flowYear={flowYearLinkage?.flow_year} flowMonth={flowMonthLinkage} hourLayer={hourLayer} />
            {dailyCorePoints.map((line, index) => <p key={index}>{line}</p>)}
            {branchRows && <section className="daily-branch-quick" aria-label="今日四柱关系速览">
              <div className="daily-branch-quick-head"><h3>四柱关系速览</h3><span>当日地支 {branchRows.flow} · 已核 4 组 · 命中 {branchRows.total} 条</span></div>
              <ul>{branchRows.rows.map(row => <li key={row.pillar} data-daily-quick-pillar={row.pillar}>
                <b>{pillarNames[row.pillar]} · {row.branch}</b>
                <span>{row.hits.length ? row.hits.map(hit => annualRelationNames[hit.relation_type]).join("、") : "本组未命中"}</span>
              </li>)}</ul>
              <small>只列已审核的六合、六害、六冲；逐柱事实及本条原典依据见专业详解。</small>
            </section>}
            {/* TJ-031.24 (R2): natal pillars, with palace labels — the
                chart the day's branches are checked against. */}
            {Array.isArray(natal.pillars) && natal.pillars.length === 4 && (
              <p>
                四柱：{natal.pillars.map((pillar: any) => `${PILLAR_PLAIN_LABELS[pillar.name] || pillar.name} ${pillar.ganzhi}`).join(" · ")}。
                日主是日柱的天干。
              </p>
            )}
            <p>
              术语点开看白话解释：<GlossaryTerm term="咸池" /> <GlossaryTerm term="十神" />
            </p>
          </CoreInterpretation>
          <HowToRead
            points={[
              "先看核心解读：当日干支、十神与咸池命中都在上面。",
              "四柱是年、月、日、时四组干支；当日地支与四柱逐一对照，只呈现已审核的六合、六害、六冲。",
              "结构命中不等于今天一定有桃花、恋爱或关系事件。",
              "凡是写“暂不可判”的，都是本次计算没有已审规则，不是省略。",
            ]}
          />
          {/* TJ-031.22 Lane F: AI 解读区插入点 */}
          {/* TJ-031.36 (E0446): AI 解读接线。只解读上方已算出的确定性结果，
              未启用时如实展示未启用，不发起模型调用。 */}
          <AiInterpretationSection
            scene="daily"
            getRequest={() => ({
              input: {
                birth_value: birthValue(),
                target_date: targetDate,
                birth_zone: toApiZone(readSavedBirthProfile()),
              },
            })}
          />
          <ConsumerResultSummary scenario="daily" response={result} />
          <header className="daily-result-head">
            <div>
              <TechnicalOnly><span className="eyebrow">真实计算 · 今日结构</span></TechnicalOnly>
              <h2>{target.date || targetDate} · {target.ganzhi || "—"}</h2>
              <p>
                日主 <strong>{natal.day_master?.stem || "—"}</strong>
                <span> × </span>
                当日天干 <strong>{target.stem || "—"}</strong>
              </p>
            </div>
            <span className="daily-limited">每日结构</span>
          </header>

          {/* TJ-031.22 remediation: 当日干支卡片与地支对照逐项重复核心解读，
              收进专业详解；大众模式只看核心解读里的结论与释义。 */}
          <ProfessionalSection id="daily-detail" title="当日干支与地支对照" summary="天干十神与当日地支冲合害的逐项对照，结论见上方核心解读。">
          <section className="daily-main-card">
            <div className="daily-ganzhi">
              <small>目标日干支</small>
              <strong>{target.ganzhi || "—"}</strong>
              <span>{target.structure_group_label || "—"}结构</span>
            </div>
            <div className="daily-relation">
              <span className="eyebrow">当天最核心的确定性关系</span>
              <h3>{target.stem || "—"} 相对 {natal.day_master?.stem || "—"} 为 {target.stem_ten_god || "—"}</h3>
              <p>{payload.summary?.text || "该关系由已审核十神规则计算。"}</p>
            </div>
          </section>

          <section className="daily-section daily-branch-structure" aria-label="日地支与原局关系">
            <div className="result-section-heading">
              <div><span>支</span><h2>今日地支 × 出生四柱</h2></div>
            </div>
            {!branchRows ? <p role="note">本次当日地支与原局四柱的对照资料未返回或不完整，暂不可核对；不认作未命中。</p> : <>
              <p>今天的地支 <strong>{branchRows.flow}</strong> 与四柱逐一对照。已核 4 组结构 · 命中 {branchRows.total} 条；只呈现已审核的六合、六害、六冲。</p>
              <div className="daily-branch-hits" aria-label="当日对照原局四柱逐柱事实">
                {branchRows.rows.map(row => (
                  <article key={row.pillar} data-daily-pillar={row.pillar} aria-label={pillarNames[row.pillar] + "地支对照"}>
                    <h3 className="daily-branch-row-title">{pillarNames[row.pillar]} · {row.branch}</h3>
                    <p>当日地支 {branchRows.flow} ↔ 原局地支 {row.branch}</p>
                    {row.hits.length === 0 ? <p>本组未命中本版审核的六合、六害或六冲。</p> : row.hits.map(hit => {
                      const linked = (hit.evidence_ids || []).map(id => evidenceById.get(id))
                        .filter((source): source is NonNullable<typeof source> => source !== undefined);
                      return (
                        <div className="daily-branch-hit" key={hit.relation_type}>
                          <b>{annualRelationNames[hit.relation_type]}</b>
                          <strong>{hit.flow_branch} ↔ {hit.natal_branch}</strong>
                          <TechnicalOnly>{hit.rule_id && <span>{hit.rule_id}</span>}</TechnicalOnly>
                          {linked.length ? (
                            <details>
                              <summary>对应原典依据（{linked.length}）</summary>
                              {linked.map(ref => (
                                <blockquote key={ref.id}>
                                  <small>{ref.title} · 证据等级 {ref.grade}</small>
                                  <p>{ref.quote}{ref.excerpt ? "（节选）" : ""}</p>
                                </blockquote>
                              ))}
                            </details>
                          ) : <p>暂无可核验的原典短引，不追加解释。</p>}
                        </div>
                      );
                    })}
                  </article>
                ))}
              </div>
            </>}
            <p className="daily-note">结构命中不是吉凶、宜忌、婚期或投资建议。</p>
          </section>
          </ProfessionalSection>

          {/* TJ-031.28 渲染层：B1/B2 联动事实层。六个公开键只陈列已
              计算字段，不推导、不新增规则；各块缺失时只显示后端原
              话或“未列”，不补算。 */}
          <ProfessionalSection id="daily-linkage" title="流年 · 流月 · 大运 · 时辰对照" summary="流年、流月、喜用对照、大运列举、时辰层与旺衰并列的事实层，只陈列已计算字段，不作推导与吉凶判断。">
          <section className="daily-section daily-linkage" aria-label="流年流月大运时辰对照">
            <div className="result-section-heading">
              <div><span>联</span><h2>流年 · 流月 · 大运 · 时辰</h2></div>
              <small>事实层 · 不作推导</small>
            </div>
            <p>以下六项均取自本次真实计算的公开事实层；只陈列、不推导、不作吉凶判断。</p>
            <p>
              术语点开看白话解释：<GlossaryTerm term="流年" /> <GlossaryTerm term="大运" /> <GlossaryTerm term="喜用" /> <GlossaryTerm term="十神" />
            </p>
            <div className="daily-linkage-grid">
              <article aria-label="流年对照">
                <h3>流年</h3>
                {flowYearLinkage?.flow_year ? (
                  <>
                    <strong>{flowYearLinkage.flow_year.ganzhi}</strong>
                    <p>流年干相对日主为{flowYearLinkage.flow_year.stem_ten_god}。</p>
                    <p>立春区间：{intervalText(flowYearLinkage.flow_year.lichun_interval?.start_inclusive, flowYearLinkage.flow_year.lichun_interval?.end_exclusive)}。{flowYearLinkage.flow_year.derivation_note || ""}</p>
                    <p>{flowYearLinkage.flow_year.boundary_cross_checked ? "已与立春区间交叉核对。" : "立春区间交叉核对未完成，仅列日历值。"}</p>
                    <p>日干与流年干：{stemPairText(flowYearLinkage.stem_pair)}</p>
                    <p>日支与流年支：{branchHitsText(flowYearLinkage.branch_pair_hits)}</p>
                    {flowYearLinkage.ten_god_parallel && (
                      <p>当日天干十神{flowYearLinkage.ten_god_parallel.day_stem_ten_god}、流年干十神{flowYearLinkage.ten_god_parallel.flow_year_stem_ten_god}：{flowYearLinkage.ten_god_parallel.note}</p>
                    )}
                  </>
                ) : <p>本维未列：后端未返回流年联动事实。</p>}
              </article>

              <article aria-label="流月对照">
                <h3>流月</h3>
                {flowMonthLinkage?.status === "resolved" && flowMonthLinkage.flow_month ? (
                  <>
                    <strong>{flowMonthLinkage.flow_month.ganzhi}</strong>
                    <p>流月干相对日主为{flowMonthLinkage.ten_god_parallel?.flow_month_stem_ten_god || "—"}。</p>
                    <p>节气月区间：{intervalText(flowMonthLinkage.flow_month.start_inclusive, flowMonthLinkage.flow_month.end_exclusive)}。{flowMonthLinkage.flow_month.derivation_note || ""}</p>
                    <p>日干与月干：{stemPairText(flowMonthLinkage.stem_pair)}</p>
                    <p>日支与月支：{branchHitsText(flowMonthLinkage.branch_pair_hits)}</p>
                    {flowMonthLinkage.ten_god_parallel && (
                      <p>当日天干十神{flowMonthLinkage.ten_god_parallel.day_stem_ten_god}、流月干十神{flowMonthLinkage.ten_god_parallel.flow_month_stem_ten_god}：{flowMonthLinkage.ten_god_parallel.note}</p>
                    )}
                  </>
                ) : <p>{flowMonthLinkage?.note || "本维未列：后端未返回流月联动事实。"}{flowMonthLinkage?.reason ? `（${flowMonthLinkage.reason}）` : ""}</p>}
              </article>

              <article aria-label="喜用对照">
                <h3>喜用对照</h3>
                {xiyongPresence?.status === "computed" ? (
                  <>
                    <p>日干{target.stem || "—"}：调候候选序列{presenceWord(xiyongPresence.tiaohou?.present)}，扶抑现代候选干{presenceWord(xiyongPresence.fuyi?.present)}，格局候选格神{presenceWord(xiyongPresence.pattern_yongshen?.present)}，病药对中为{xiyongRolesText || "无角色"}。</p>
                    <p>{xiyongPresence.note || ""}</p>
                  </>
                ) : <p>{xiyongPresence?.note || "本维未列：后端未返回喜用对照事实。"}</p>}
              </article>

              <article aria-label="大运对照">
                <h3>大运</h3>
                {dayunLinkage?.status === "listed" ? (
                  <>
                    {dayunHitPeriods.length > 0 ? (
                      <ul>
                        {dayunHitPeriods.map((row: any) => (
                          <li key={row.period_index}>
                            第{row.period_index}运{row.ganzhi}：
                            {row.stem_pair?.same_stem ? "日干与运干同干" : row.stem_pair?.five_combination?.matched ? `日干与运干${stemPairText(row.stem_pair)}` : ""}
                            {Array.isArray(row.branch_pair_hits) && row.branch_pair_hits.length > 0
                              ? `日支与运支${branchHitsText(row.branch_pair_hits)}`
                              : ""}
                          </li>
                        ))}
                      </ul>
                    ) : <p>大运逐运对照：8 运均无命中配对。</p>}
                    <p>当期运未定位；{dayunLinkage.note || ""}</p>
                  </>
                ) : <p>{dayunLinkage?.note || "本维未列：后端未返回大运联动事实。"}{dayunLinkage?.reason ? `（${dayunLinkage.reason}）` : ""}</p>}
              </article>

              <article aria-label="时辰对照">
                <h3>时辰</h3>
                {hourLayer?.status === "computed" ? (
                  <>
                    <strong>{hourLayer.hour_ganzhi}</strong>
                    <p>所选时辰：{hourLayer.target_hour} 时（{hourLayer.hour_branch}时），流年、流月与时辰层已按该时辰统一计算。</p>
                    <p>时干相对日主为{hourLayer.hour_stem_ten_god}。</p>
                    <p>时支与日支：{branchHitsText(hourLayer.branch_pair_hits?.day)}</p>
                    <p>时支与流年支：{branchHitsText(hourLayer.branch_pair_hits?.flow_year)}</p>
                    <p>时支与流月支：{hourLayer.branch_pair_hits?.flow_month ? branchHitsText(hourLayer.branch_pair_hits.flow_month) : "流月未确定，本项未列。"}</p>
                    <HourNatalComparisons day={target} flowYear={flowYearLinkage?.flow_year} natal={natal} hourLayer={hourLayer} evidence={evidenceById} />
                    <p>{hourLayer.note || ""}</p>
                  </>
                ) : hourLayer?.status === "uncertain_zi_hour" ? (
                  <p>{hourLayer.note || "所给时辰为子时，日子归属未裁定，时辰层不作时干支推导。"}</p>
                ) : hourLayer?.status === "not_provided" ? (
                  <p>未提供目标时辰：时辰层未列。日期层（流年、流月）按目标日中午参考取样；如需时辰对照，请在上方选择目标时辰后重新查看。</p>
                ) : <p>{hourLayer?.note || "本维未列：后端未返回时辰层事实。"}</p>}
              </article>

              <article aria-label="旺衰并列">
                <h3>旺衰并列</h3>
                {strengthSide?.status === "parallel_only" ? (
                  <>
                    <p>当日天干{target.stem || "—"}相对日主{natal.day_master?.stem || "—"}为{strengthSide.day_stem_ten_god || target.stem_ten_god || "—"}。</p>
                    <p>{strengthSide.note || ""}</p>
                  </>
                ) : <p>{strengthSide?.note || "本维未列：后端未返回旺衰并列事实。"}</p>}
              </article>
            </div>
            <p className="daily-note">以上只陈列已计算的结构事实；不作效力与吉凶推断，不作择日、择时或运势建议。</p>
          </section>
          </ProfessionalSection>

          <div className="daily-double">
            <section className="daily-section" data-report-section="今日桃花结构">
              <div className="result-section-heading">
                <div><span>一</span><h2>今日桃花结构</h2></div>
                <small>{hitCount} 个基准命中</small>
              </div>
              <div className="daily-xianchi-grid">
                {[
                  ["year_branch_basis", "年支基准"],
                  ["day_branch_basis", "日支基准"],
                ].map(([key, label]) => {
                  const item = activation[key] || {};
                  return (
                    <article key={key} className={item.matched ? "matched" : ""}>
                      <small>{label}</small>
                      <strong>{item.target_branch || "—"}</strong>
                      <span>今日地支 {item.target_day_branch || target.branch || "—"}</span>
                      <em>{item.matched ? "结构命中" : "未命中"}</em>
                    </article>
                  );
                })}
              </div>
              <p className="daily-note">结构命中不等于今天一定有桃花、恋爱或关系事件。</p>
              <Link className="text-action" href="/romance-structure">查看桃花结构 <Icon name="arrow" size={15} /></Link>
            </section>

            <EvidenceSection id="daily-evidence" title="典籍依据" summary={`本次共 ${evidence.length} 条可核验的典籍短引，含书名、原文与证据等级。`}>
              <div className="daily-evidence-list">
                {evidence.map((item) => (
                  <article className="live-evidence" key={item.id}>
                    <div><strong>{item.title}</strong><span>{item.grade}</span></div>
                    <blockquote>{item.quote}{item.excerpt ? "（节选）" : ""}</blockquote>
                    <small>{item.id}</small>
                  </article>
                ))}
              </div>
            </EvidenceSection>
          </div>

          <section className="daily-return">
            <div>
              <span className="eyebrow">明天回来</span>
              <h2>出生资料不用再填，日结构会随日期变化。</h2>
              <p>这才是网站的每日回访入口；遇到具体事情时，再转到一事占问。</p>
            </div>
            <div>
              {validNavigationDate(targetDate) && <>
                <Link className="button period-cross-link" href={periodHref(targetDate, "weekly")}>查看这一周</Link>
                <Link className="button period-cross-link" href={periodHref(targetDate, "monthly")}>查看这一月</Link>
              </>}
              <Link className="button outlined" href="/life-overview">返回人生总览</Link>
              <Link className="button primary" href="/ask">有事就问 <Icon name="arrow" size={16} /></Link>
            </div>
          </section>

          <ProfessionalSection id="daily-trace" title="计算过程" summary="服务端按确定性步骤计算，步骤清单只在专业详解里展开。">
            <TechnicalOnly>
              <details className="trace-section daily-trace">
                <summary>
                  <span className="trace-icon"><Icon name="layers" size={19} /></span>
                  <div><strong>查看今日计算过程</strong><small>{result.trace.length} 个 deterministic steps</small></div>
                  <Icon name="chevron" size={18} />
                </summary>
                <ol>
                  {result.trace.map((step, index) => (
                    <li key={index}>
                      <span>{String(index + 1).padStart(2, "0")}</span>
                      {step.step || step.rule_id || "deterministic"}
                    </li>
                  ))}
                </ol>
                {/* TJ-031.24 (R2): trace fact details, professional layer. */}
                <TraceFacts trace={result.trace} />
              </details>
            </TechnicalOnly>
          </ProfessionalSection>

          {/* TJ-031.22 remediation: 完整边界说明收进专业详解；大众模式只留
              一句短边界线。 */}
          <p className="daily-boundary-line">本页只作结构对照，不作今日吉凶判断。</p>
          <ProfessionalSection id="daily-boundary" title="当前边界" summary="本页不作今日吉凶判断，完整限制只在专业详解里展开。">
          <section className="daily-boundary">
            <strong>当前不是“今日吉凶”</strong>
            <p>{result.limitations.join(" ")}</p>
          </section>
          </ProfessionalSection>
          </DualLayer>
        </section>
      )}
    </div>
  );
}
