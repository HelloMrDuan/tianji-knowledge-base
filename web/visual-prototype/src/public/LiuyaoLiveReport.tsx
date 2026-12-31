import { useRef, useState } from "react";
import type { ExecuteResponse } from "./api";
import type { LiuyaoChartInput } from "./liuyaoInput";
import { AiInterpretationSection } from "./AiInterpretationSection";
import { CoreInterpretation, DualLayer, DualLayerToggle, EvidenceSection, ProfessionalSection, TechnicalOnly } from "./DualLayer";
import { joinSentences } from "./plainSummary";
import { stringifyFacts } from "./presentation";
import { studyHref } from "./yijingStudyHref";
import "./question.css";
import "./liuyao-live.css";

const labels = ["初爻", "二爻", "三爻", "四爻", "五爻", "上爻"];
type ReturnedPalace = { palace:string; element:string; sequence:string; shi:number; ying:number };
type ReturnedLine = Record<string,unknown> & { position:number };
const isObject = (v:unknown):v is Record<string,unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const isPosition = (v:unknown):v is number => typeof v==="number" && Number.isInteger(v) && v>=1 && v<=6;
const oneOf = (v:unknown,values:readonly string[]):v is string => typeof v==="string" && values.includes(v);
function validPalace(v:unknown):ReturnedPalace|null {
  if(!isObject(v)||!oneOf(v.palace,[..."乾坎艮震巽离坤兑"])||!oneOf(v.element,[..."木火土金水"])||
    !oneOf(v.sequence,["本宫","一世","二世","三世","四世","五世","游魂","归魂"])||
    !isPosition(v.shi)||!isPosition(v.ying)||v.shi===v.ying)return null;
  return {palace:v.palace,element:v.element,sequence:v.sequence,shi:v.shi,ying:v.ying};
}
function returnedLines(v:unknown):ReturnedLine[]|null {
  if(!Array.isArray(v)||v.length!==6||!v.every(row=>isObject(row)&&isPosition(row.position))||
    new Set(v.map(row=>row.position)).size!==6)return null;
  return [...v].sort((a,b)=>a.position-b.position);
}
function returnedMotion(v:unknown, lines:ReturnedLine[]|null):number[]|null {
  if(!Array.isArray(v)||!v.every(isPosition)||new Set(v).size!==v.length||
    !lines||lines.some(row=>typeof row.moving!=="boolean"||row.moving!==v.includes(row.position)))return null;
  // Validate the supplied mask against supplied boolean facts. Do not derive it.
  return [...v].sort((a,b)=>a-b);
}
function returnedEmpty(v:unknown):string[]|null {
  return Array.isArray(v)&&v.length===2&&v.every(x=>oneOf(x,[..."子丑寅卯辰巳午未申酉戌亥"]))&&new Set(v).size===2?v:null;
}
// Verify the two returned line strings against the submitted values and the
// returned row facts. The renderer never synthesizes missing binary strings.
function returnedLineShapes(original:unknown, changed:unknown, lines:ReturnedLine[]|null,
  moving:number[]|null, submitted:number[]) {
  const bits=(v:unknown):v is string=>typeof v==="string"&&/^[01]{6}$/.test(v);
  if(!bits(original)||!bits(changed)||!lines||!moving||submitted.length!==6)return null;
  if(lines.some((row,i)=>{
    const v=row.value;
    return typeof v!=="number"||![6,7,8,9].includes(v)||v!==submitted[i]||
      (original[i]==="1")!==(v===7||v===9)||(changed[i]==="1")!==(v===6||v===7)||
      moving.includes(row.position)!==(v===6||v===9);
  }))return null;
  return {original,changed};
}
function LineGlyph({bit,side}:{bit:string;side:"original"|"changed"}) {
  return <span className="liuyao-line-glyph" data-glyph-side={side} data-bit={bit} role="img"
    aria-label={`${side==="original"?"本卦":"变卦"}${bit==="1"?"阳爻":"阴爻"}`}>
    <span aria-hidden="true" className="liuyao-glyph-ink"><i/>{bit==="0"&&<i/>}</span>
  </span>;
}
const factText = (v:unknown) => typeof v==="string"&&v.trim()?v:"未返回";
const flagText = (v:unknown,yes:string,no:string,missing:string) => v===true?yes:v===false?no:missing;
function PalaceCard({side,name,palace}:{side:"original"|"changed";name:string;palace:ReturnedPalace|null}) {
  const label=side==="original"?"本卦":"变卦";
  return <article data-palace-side={side}>
    <small>{label}</small><h4>{name}</h4>
    {palace?<dl>
      <div><dt>所属宫</dt><dd data-palace-field="palace">{palace.palace}</dd></div>
      <div><dt>宫五行</dt><dd data-palace-field="element">{palace.element}</dd></div>
      <div><dt>八宫位序</dt><dd data-palace-field="sequence">{palace.sequence}</dd></div>
      <div><dt>世爻</dt><dd data-palace-field="shi" data-position={palace.shi}>{labels[palace.shi-1]}</dd></div>
      <div><dt>应爻</dt><dd data-palace-field="ying" data-position={palace.ying}>{labels[palace.ying-1]}</dd></div>
    </dl>:<p role="status">本次{label}归宫资料未完整返回，不补算。</p>}
  </article>;
}

function displayEvidence(evidence: Record<string, any>) {
  // Display only actual reviewed short excerpts, never opaque IDs or invented text.
  const title = evidence.classic_title || evidence.title || evidence.source_title;
  const quote = evidence.original_text || evidence.quote;
  if (typeof title !== "string" || !title.trim() ||
      typeof quote !== "string" || !quote.trim()) return null;
  return { title, quote, grade: typeof evidence.evidence_level === "string"
    ? evidence.evidence_level : "未标注",
    excerpt: evidence.original_text_excerpt === true || evidence.classic_title_excerpt === true };
}

// Same audited response renderer for life-scenario and professional entry.
export function LiuyaoLiveReport({ result, input, question = "", professional = false, locateOnArrival = false }: {
  result: ExecuteResponse; input: LiuyaoChartInput; question?: string; professional?: boolean; locateOnArrival?: boolean;
}) {
  const chart = result.chart || {};
  const original = chart.original || {};
  const changed = chart.changed || {};
  const validEnvelope = result.domain==="liuyao" && result.variant==="jingfang-eight-palaces-v1" && result.mode==="production" && result.deterministic===true && result.explanation_status==="disabled";
  const palace = validEnvelope ? validPalace(chart.palace) : null;
  const changedPalace = validEnvelope ? validPalace(chart.changed_palace) : null;
  // The older summary can show independently delivered valid fields even if
  // the complete palace/roles tuple is absent; never claim that tuple is known.
  const palaceName = validEnvelope && oneOf(chart.palace?.palace,[..."乾坎艮震巽离坤兑"]) ? chart.palace.palace : null;
  const palaceElement = validEnvelope && oneOf(chart.palace?.element,[..."木火土金水"]) ? chart.palace.element : null;
  const palaceSequence = validEnvelope && oneOf(chart.palace?.sequence,["本宫","一世","二世","三世","四世","五世","游魂","归魂"]) ? chart.palace.sequence : null;
  const classic = chart.zhouyi_classic;
  const movingTexts: Array<{ line: number; position: string; text: string }> =
    Array.isArray(classic?.original?.moving_line_texts) ? classic.original.moving_line_texts : [];
  const specialUse: { position: string; text: string } | undefined =
    classic?.original?.special_use && typeof classic.original.special_use.text === "string"
      ? classic.original.special_use
      : undefined;
  const validatedLines = returnedLines(chart.lines);
  const lines = validatedLines || [];
  // Core interpretation: plain-Chinese facts only, composed from the
  // executed chart. The question text is page context only and never
  // enters the computation; the technical chart variant lives in
  // <TechnicalOnly> below and never shows in public mode.
  const originalName = original.name || (original.number ? `第 ${original.number} 卦` : "—");
  const changedName = changed.name || (changed.number ? `第 ${changed.number} 卦` : "—");
  const changingLines = returnedMotion(chart.changing_lines, validatedLines);
  const lineShapes = validEnvelope ? returnedLineShapes(original.binary, changed.binary, validatedLines, changingLines, input.yao_values) : null;
  const emptyBranches = returnedEmpty(chart.empty_branches);
  const evidenceCount = result
    ? Object.values(result.evidence).filter((row) => displayEvidence(row)).length
    : 0;

  // Public response aliases intentionally omit private source locators. Only
  // navigate to actual returned excerpts already present in this report, not
  // to an invented edition/chapter or an external library.
  const reportRef = useRef<HTMLElement>(null);
  const liveChartRef = useRef<HTMLDivElement>(null);
  const originRef = useRef<HTMLButtonElement | null>(null);
  const [sourceFocus, setSourceFocus] = useState<{ result: ExecuteResponse; key: string } | null>(null);
  const focusedSource = sourceFocus?.result === result ? sourceFocus.key : "";
  const scope = "verbatim_classical_hexagram_text_not_a_verdict";
  const excerptText = (v: unknown) => typeof v === "string" && !!v.trim();
  const classicBound = validEnvelope && classic?.scope === "verbatim_classical_excerpts_only" &&
    classic?.source_level === "L0-public-domain-classic" && classic?.personal_prediction === false &&
    Number.isInteger(original.number) && original.number >= 1 && original.number <= 64 &&
    Number.isInteger(changed.number) && changed.number >= 1 && changed.number <= 64 &&
    classic.original?.number === original.number && classic.changed?.number === changed.number &&
    classic.original?.judgment_scope === scope && classic.changed?.judgment_scope === scope &&
    excerptText(classic.title) && excerptText(classic.original?.name) && excerptText(classic.changed?.name);
  const sourceLinks: { key: string; label: string }[] = [];
  if (classicBound) {
    if (excerptText(classic.original.judgment)) sourceLinks.push({key:"original-judgment", label:"本卦卦辞"});
    if (excerptText(classic.original.image)) sourceLinks.push({key:"original-image", label:"本卦象辞"});
    if (excerptText(classic.changed.judgment)) sourceLinks.push({key:"changed-judgment", label:"变卦卦辞"});
    if (changingLines !== null && Array.isArray(classic.original.moving_line_texts) &&
        movingTexts.length === changingLines.length &&
        movingTexts.every((row, i) => row?.line === changingLines[i] &&
          isPosition(row.line) && excerptText(row.position) && excerptText(row.text))) {
      for (const row of movingTexts) sourceLinks.push({key:"line-"+row.line, label:labels[row.line-1]+"原文"});
    }
  }
  // Full-library reading is separate from the report and must not discard an
  // unsaved life-inquiry question. Use only the returned canonical number/bits
  // and already-bound source rows; the new tab receives no personal inputs.
  const studyLinks = sourceLinks.flatMap(link => {
    const side = link.key === "changed-judgment" ? changed : original;
    const line = link.key.startsWith("line-") ? Number(link.key.slice(5)) : undefined;
    if (link.key === "original-image") return [];
    const href = studyHref(side.number, side.binary, line);
    if (!href) return [];
    const label = link.key === "original-judgment" ? "本卦完整六爻" :
      link.key === "changed-judgment" ? "变卦完整六爻" : labels[line! - 1] + "原典";
    return [{ key: link.key, label, href }];
  });
  function openSource(key: string, origin: HTMLButtonElement) {
    if (!sourceLinks.some(link => link.key === key)) return;
    const target = reportRef.current?.querySelector<HTMLElement>('[data-source-target="'+key+'"]');
    const details = target?.closest("details");
    if (!target || !details) return;
    originRef.current = origin;
    details.open = true;
    setSourceFocus({result, key});
    target.focus({preventScroll:true});
    target.scrollIntoView({block:"center", behavior:"instant"});
  }
  function returnSource() {
    const origin = originRef.current;
    setSourceFocus(null);
    if (origin?.isConnected) {
      origin.focus({preventScroll:true});
      origin.scrollIntoView({block:"center", behavior:"instant"});
    }
    originRef.current = null;
  }
  function sourceTarget(key: string) {
    return sourceLinks.some(link => link.key === key) ? {
      tabIndex: -1, "data-source-target": key, "data-source-active": focusedSource === key,
    } : {};
  }
  function sourceReturn(key: string) {
    return focusedSource === key && sourceLinks.some(link => link.key === key)
      ? <button type="button" className="liuyao-source-link" onClick={returnSource}>返回本次排盘</button> : null;
  }

  return (
        <section ref={reportRef} className="live-result liuyao-live-report" aria-label={professional ? "六爻真实计算结果" : undefined}>
          <DualLayer printable>
          <DualLayerToggle />
          <div className="live-result-head">
            <div>
              <span className="eyebrow">确定性结果</span>
              <h2>{original.name || `第 ${original.number || "—"} 卦`} → {changed.name || `第 ${changed.number || "—"} 卦`}</h2>
              {question && <p>{professional ? "本次备注：" : "本次问题："}{question}</p>}
            </div>
            <span className="live-badge">真实 API</span>
          </div>

          {professional && <section className="liuyao-input-facts" aria-label="本次排盘输入">
            <p>起卦时间（北京时间）：{input.value.slice(0, 16).replace("T", " ")}</p>
            <p>爻值（初爻至上爻）：{input.yao_values.join(" · ")}</p>
            {result.calendar?.month_ganzhi && <p>后端历法：月柱 {result.calendar.month_ganzhi} · 日柱 {result.calendar.day_ganzhi || "未返回"}</p>}
            {palace && <p>世爻 {labels[palace.shi - 1]} · 应爻 {labels[palace.ying - 1]}</p>}
          </section>}
          <CoreInterpretation locateOnArrival={locateOnArrival} title="核心解读">
            <p className="dual-core-lead">{`本次起卦，本卦为${originalName}，变卦为${changedName}。`}</p>
            <button type="button" className="professional-chart-jump" aria-controls="liuyao-live-current-chart" onClick={()=>{
              const target=liveChartRef.current;if(!target)return;target.focus({preventScroll:true});target.scrollIntoView({block:"start",behavior:"instant"});
            }}>查看本次六爻盘面 →</button>
            <p>
              {joinSentences([
                original.lower && original.upper
                  ? `本卦${originalName}，${original.lower}下 · ${original.upper}上；`
                  : null,
                palaceName ? `所属${palaceName}宫${palaceElement ? `，五行${palaceElement}` : ""}。` : null,
                changingLines === null ? "本次动爻资料未完整返回或不一致。" : changingLines.length > 0
                  ? `动爻为${changingLines.join("、")}，自下而上计数。`
                  : "本次六爻均为静爻，无动爻。",
                emptyBranches ? `旬空为${emptyBranches.join("、")}。` : "本次旬空地支资料未完整返回。",
              ])}
            </p>
            <p>本卦是六次起卦直接得到的卦，变卦是动爻翻转后得到的卦；动爻是六爻中发生变化的那一爻，变卦由此次动爻翻转计算，不代表未来事件已经注定。所属宫是本卦在京房八宫中的归属，旬空是本次排盘中被标为空亡的地支；这两项只标示盘面结构，不等同于吉凶结论。</p>
            <p>{professional ? "备注仅供当前页面阅读，不进入排盘计算；排盘只使用起卦时间与六爻值。" : "你写下的问题只作当前页面阅读，不进入排盘计算；排盘只使用起卦时间与六爻值。"}</p>
            {sourceLinks.length > 0 && <nav className="liuyao-source-links" aria-label="本次卦爻原典定位">
              <strong>查阅本次已收录的《周易》摘录</strong>
              <div>{sourceLinks.map(link =>
                <button key={link.key} type="button" className="liuyao-source-link" data-source-link={link.key}
                  onClick={e => openSource(link.key, e.currentTarget)}>{link.label}</button>
              )}</div>
              <small>仅定位本报告已收录的原典摘录，不代表已提供整本书或版次页码。</small>
              {studyLinks.length > 0 && <div role="group" aria-label="独立周易原典馆">
                <strong>完整六爻原文（新页查阅）</strong>
                <div className="liuyao-study-links">{studyLinks.map(link =>
                  <a key={link.key} href={link.href} target="_blank" rel="noopener noreferrer"
                    className="liuyao-source-link" data-study-link={link.key}>{link.label}</a>)}</div>
                <small>打开原典馆仅定位卦及爻位，不传递时间、问题或备注；确认后才查阅，当前报告保留。</small>
              </div>}
            </nav>}
          </CoreInterpretation>

          <AiInterpretationSection
            scene="liuyao"
            getRequest={() => ({
              input,
            })}
          />

          {classic?.scope === "verbatim_classical_excerpts_only" && (
            <EvidenceSection
              id="question-classical-report"
              title="本卦与动爻周易原典"
              summary="本次起出的卦，《周易》原文怎么说？详情见专业详解。"
            >
            <div className="question-classical-report">
              <header>
                <span className="eyebrow">真实命盘 × 审核原典</span>
                <h3>本次起出的卦，《周易》原文怎么说？</h3>
                <small>{classic.title} · {classic.source_level} · 原典查阅</small>
              </header>
              <div className="question-classic-grid">
                <article>
                  <span>本卦 · 第 {classic.original.number} 卦</span>
                  <h4>{classic.original.name}</h4>
                  <strong>卦辞</strong>
                  <blockquote {...sourceTarget("original-judgment")}>{classic.original.judgment}{sourceReturn("original-judgment")}</blockquote>
                  <strong>象辞</strong>
                  <blockquote {...sourceTarget("original-image")}>{classic.original.image}{sourceReturn("original-image")}</blockquote>
                </article>
                <article>
                  <span>变卦 · 第 {classic.changed.number} 卦</span>
                  <h4>{classic.changed.name}</h4>
                  <strong>卦辞</strong>
                  <blockquote {...sourceTarget("changed-judgment")}>{classic.changed.judgment}{sourceReturn("changed-judgment")}</blockquote>
                  <small>变卦由此次动爻翻转计算，不代表未来事件已经注定。</small>
                </article>
              </div>
              <section className="question-moving-classics">
                <h4>本次动爻原文 · {movingTexts.length} 爻</h4>
                {movingTexts.length ? movingTexts.map((item) => (
                  <blockquote key={item.line} {...sourceTarget("line-"+item.line)}>
                    <strong>{labels[item.line - 1]} · {item.position}</strong>
                    <p>{item.text}</p>{sourceReturn("line-"+item.line)}
                  </blockquote>
                )) : <p>{changingLines !== null && changingLines.length === 0 ? "本次六爻均为静爻，无动爻原文需要单独摘录；仍可查阅本卦卦辞与象辞。" : "本次未返回可查阅的动爻原文，不据此判断是否有动爻。"}</p>}
                {specialUse && (
                  <blockquote>
                    <strong>六爻皆动 · {specialUse.position}</strong>
                    <p>{specialUse.text}</p>
                  </blockquote>
                )}
              </section>
              <p className="question-classical-limit">这些文字是经过收录的传世古籍原文，并不是针对你所提问题的吉凶判断。完整的用神、旺衰、应期与个人解释仍需进一步审核。</p>
            </div>
            </EvidenceSection>
          )}

          <ProfessionalSection
            id="question-summary-grid"
            title="起卦结果一览"
            summary="本卦、所属宫、动爻与旬空四项盘面事实，详情见专业详解。"
          >
            <div className="live-summary-grid">
              <article><small>本卦</small><strong>{original.name || original.number || "—"}</strong><span>{original.lower || "—"}下 · {original.upper || "—"}上</span></article>
              <article><small>所属宫</small><strong>{palaceName ? palaceName+"宫" : "未完整返回"}</strong><span>{palaceName ? (palaceSequence || "位序未返回")+" · 五行 "+(palaceElement || "未返回") : "不补算归宫"}</span></article>
              <article><small>动爻</small><strong>{changingLines === null ? "未完整返回" : changingLines.join("、") || "无"}</strong><span>自下而上计数</span></article>
              <article><small>旬空</small><strong>{emptyBranches ? emptyBranches.join("、") : "未完整返回"}</strong><span>由后端历法计算</span></article>
            </div>
          </ProfessionalSection>

          <section className="liuyao-palace-comparison" aria-label="本变两卦归宫与世应">
            <h3>本卦与变卦 · 归宫与世应</h3>
            <div className="liuyao-palace-grid">
              <PalaceCard side="original" name={originalName} palace={palace}/>
              <PalaceCard side="changed" name={changedName} palace={changedPalace}/>
            </div>
            <p>两卦归宫、位序及世应均按本次后端原值显示。逐爻盘面中的世应仍指本卦；变爻六亲仍相对本卦宫，不因展示变卦归宫而改换口径。仅为盘面结构，不作吉凶判断。</p>
          </section>
          <div className="live-section" id="liuyao-live-current-chart" ref={liveChartRef} tabIndex={-1} data-professional-chart-target="true">
            <div className="result-section-heading"><div><span>三</span><h2>六爻盘面</h2></div><small>初爻在下，上爻在上</small></div>
            {lineShapes ? <p className="liuyao-glyph-legend">实线为阳爻，断线为阴爻；每行从本卦到变卦，世应仍指本卦。</p> : <p className="liuyao-glyph-legend" role="note">本次返回爻形、爻值或动爻资料不足或不一致，暂不绘制本变爻形；下方仍显示已返回的盘面资料。</p>}
            <div className="live-lines">
              {!validatedLines && <p role="status">本次六爻位置资料未完整返回或不一致，不补画盘面。</p>}
              {[...lines].reverse().map(line => (
                <div key={line.position} data-live-line={line.position} className={line.moving === true ? "live-line moving" : "live-line"}>
                  <span>{labels[line.position - 1]}</span>
                  <span>{factText(line.spirit)}</span>
                  <strong>{factText(line.relative)} · {factText(line.najia)}</strong>
                  <span>{factText(line.element)}</span>
                  <span className="liuyao-compact-motion" data-line-motion>{flagText(line.moving,"动","静","动静未返回")}</span>
                  <div className="liuyao-compact-flags">
                    <span data-line-empty>{flagText(line.empty,"旬空","不在旬空","旬空未返回")}</span>
                    <span data-line-break>{flagText(line.month_break,"月破","非月破","月破未返回")}</span>
                  </div>
                  {lineShapes&&<div className="liuyao-line-pair" aria-label={`${labels[line.position-1]}本变爻形`}>
                    <span className="liuyao-glyph-label">本卦</span><LineGlyph side="original" bit={lineShapes.original[line.position-1]}/>
                    <span className="liuyao-line-pair-arrow" aria-hidden="true">→</span>
                    <span className="liuyao-glyph-label">变卦</span><LineGlyph side="changed" bit={lineShapes.changed[line.position-1]}/>
                    <span className="liuyao-glyph-role">{line.position===palace?.shi?"世":line.position===palace?.ying?"应":""}</span>
                  </div>}
                </div>
              ))}
            </div>
          </div>

          {professional && <ProfessionalSection id="liuyao-line-details" title="逐爻完整结构" summary="自下而上核对爻值、六神、纳甲、六亲、动变、世应、旬空与月破。">
            <div className="liuyao-professional-lines">
              {!validatedLines && <p role="status">本次六爻资料未完整返回，不补算逐爻结构。</p>}
              {lines.map(line => <article key={line.position} data-line={line.position}>
                <strong>{labels[line.position - 1]} · {typeof line.value==="number"&&[6,7,8,9].includes(line.value)?line.value:"未返回"} · {line.moving === true ? "动" : line.moving === false ? "静" : "未返回"}{line.position === palace?.shi ? " · 世" : ""}{line.position === palace?.ying ? " · 应" : ""}</strong>
                {typeof line.value==="number" && [6,7,8,9].includes(line.value) && <p className="liuyao-motion">本爻 {line.value === 7 || line.value === 9 ? "阳" : "阴"} → 变爻 {line.value === 6 || line.value === 7 ? "阳" : "阴"}</p>}
                <p>本爻：{factText(line.najia)} · {factText(line.relative)} · {factText(line.spirit)} · {factText(line.element)}</p>
                <p>变爻纳甲：{factText(line.changed_najia)} · 相对本卦宫六亲：{factText(line.changed_relative_to_original_palace)}</p>
                <p><span data-detail-empty>{flagText(line.empty,"旬空","不在旬空","旬空未返回")}</span> · <span data-detail-break>{flagText(line.month_break,"月破","非月破","月破未返回")}</span></p>
              </article>)}
            </div>
          </ProfessionalSection>}

          <ProfessionalSection
            id="question-rules"
            title="规则命中"
            summary={result.rule_matches.length > 0
              ? `本次命中 ${result.rule_matches.length} 条条件规则，详情见专业详解。`
              : "本次没有额外条件规则命中；盘面计算仍然有效。"}
          >
            {result.rule_matches.length ? (
              <TechnicalOnly>
                {result.rule_matches.map((rule, index) => (
                  <article className="live-rule" key={index}>
                    <strong>{rule.rule_id || `规则 ${index + 1}`}</strong>
                    <p>{stringifyFacts(Object.fromEntries(Object.entries(rule).filter(([key]) => key !== "rule_id"))) || "本规则已命中。"}</p>
                  </article>
                ))}
              </TechnicalOnly>
            ) : (
              <p className="live-muted">本次没有额外条件规则命中；盘面计算仍然有效。</p>
            )}
          </ProfessionalSection>

          <EvidenceSection
            id="question-evidence"
            title="典籍依据"
            summary={evidenceCount > 0
              ? `本次有 ${evidenceCount} 条可核验的古籍短引。`
              : "本次没有可核验的古籍短引，无法据此作额外解释。"}
          >
            {Object.entries(result.evidence).map(([id, raw]) => {
              const evidence = displayEvidence(raw);
              if (!evidence) return null;
              return <article className="live-evidence" key={id}>
                <div><strong>{evidence.title}</strong><span>{evidence.grade}</span></div>
                <blockquote>{evidence.quote}{evidence.excerpt ? "（节选）" : ""}</blockquote>
              </article>;
            })}
            {evidenceCount === 0 &&
              <p className="live-muted">本次没有可核验的古籍短引，无法据此作额外解释。</p>}
          </EvidenceSection>

          {result.warnings.length > 0 && <div className="live-warning">{result.warnings.join("；")}</div>}
          {result.limitations.length > 0 && <div className="live-limit"><strong>当前边界：</strong>{result.limitations.join("；")}</div>}

          <ProfessionalSection
            id="question-trace"
            title="推演过程"
            summary="按步骤了解这张盘的来由，技术细节只在专业详解中展开。"
          >
            <TechnicalOnly>
              <p className="live-muted">排盘口径：{result.variant}</p>
              <ol>
                {result.trace.map((step, index) => (
                  <li key={index}><span>{String(index + 1).padStart(2, "0")}</span>{step.rule_id || step.step || step.operation || JSON.stringify(step)}</li>
                ))}
              </ol>
            </TechnicalOnly>
          </ProfessionalSection>
          </DualLayer>
        </section>
  );
}
