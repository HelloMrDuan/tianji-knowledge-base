import type { ExecuteResponse } from "./api";
import type { LiuyaoChartInput } from "./liuyaoInput";
import { AiInterpretationSection } from "./AiInterpretationSection";
import { CoreInterpretation, DualLayer, DualLayerToggle, EvidenceSection, ProfessionalSection, TechnicalOnly } from "./DualLayer";
import { joinSentences } from "./plainSummary";
import { stringifyFacts } from "./presentation";
import "./question.css";
import "./liuyao-live.css";

const labels = ["初爻", "二爻", "三爻", "四爻", "五爻", "上爻"];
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
export function LiuyaoLiveReport({ result, input, question = "", professional = false }: {
  result: ExecuteResponse; input: LiuyaoChartInput; question?: string; professional?: boolean;
}) {
  const chart = result.chart || {};
  const original = chart.original || {};
  const changed = chart.changed || {};
  const palace = chart.palace || {};
  const classic = chart.zhouyi_classic;
  const movingTexts: Array<{ line: number; position: string; text: string }> =
    Array.isArray(classic?.original?.moving_line_texts) ? classic.original.moving_line_texts : [];
  const specialUse: { position: string; text: string } | undefined =
    classic?.original?.special_use && typeof classic.original.special_use.text === "string"
      ? classic.original.special_use
      : undefined;
  const lines = Array.isArray(chart.lines) ? chart.lines : [];
  // Core interpretation: plain-Chinese facts only, composed from the
  // executed chart. The question text is page context only and never
  // enters the computation; the technical chart variant lives in
  // <TechnicalOnly> below and never shows in public mode.
  const originalName = original.name || (original.number ? `第 ${original.number} 卦` : "—");
  const changedName = changed.name || (changed.number ? `第 ${changed.number} 卦` : "—");
  const changingLines = Array.isArray(chart.changing_lines) ? chart.changing_lines : [];
  const emptyBranches = Array.isArray(chart.empty_branches) ? chart.empty_branches : [];
  const evidenceCount = result
    ? Object.values(result.evidence).filter((row) => displayEvidence(row)).length
    : 0;

  return (
        <section className="live-result liuyao-live-report" aria-label={professional ? "六爻真实计算结果" : undefined}>
          <DualLayer>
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
            {[1, 2, 3, 4, 5, 6].includes(palace.shi) && [1, 2, 3, 4, 5, 6].includes(palace.ying) && <p>世爻 {labels[palace.shi - 1]} · 应爻 {labels[palace.ying - 1]}</p>}
          </section>}
          <CoreInterpretation title="核心解读">
            <p className="dual-core-lead">{`本次起卦，本卦为${originalName}，变卦为${changedName}。`}</p>
            <p>
              {joinSentences([
                original.lower && original.upper
                  ? `本卦${originalName}，${original.lower}下 · ${original.upper}上；`
                  : null,
                palace.palace ? `所属${palace.palace}宫${palace.element ? `，五行${palace.element}` : ""}。` : null,
                changingLines.length > 0
                  ? `动爻为${changingLines.join("、")}，自下而上计数。`
                  : "本次六爻均为静爻，无动爻。",
                emptyBranches.length > 0 ? `旬空为${emptyBranches.join("、")}。` : null,
              ])}
            </p>
            <p>本卦是六次起卦直接得到的卦，变卦是动爻翻转后得到的卦；动爻是六爻中发生变化的那一爻，变卦由此次动爻翻转计算，不代表未来事件已经注定。所属宫是本卦在京房八宫中的归属，旬空是本次排盘中被标为空亡的地支；这两项只标示盘面结构，不等同于吉凶结论。</p>
            <p>{professional ? "备注仅供当前页面阅读，不进入排盘计算；排盘只使用起卦时间与六爻值。" : "你写下的问题只作当前页面阅读，不进入排盘计算；排盘只使用起卦时间与六爻值。"}</p>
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
                  <blockquote>{classic.original.judgment}</blockquote>
                  <strong>象辞</strong>
                  <blockquote>{classic.original.image}</blockquote>
                </article>
                <article>
                  <span>变卦 · 第 {classic.changed.number} 卦</span>
                  <h4>{classic.changed.name}</h4>
                  <strong>卦辞</strong>
                  <blockquote>{classic.changed.judgment}</blockquote>
                  <small>变卦由此次动爻翻转计算，不代表未来事件已经注定。</small>
                </article>
              </div>
              <section className="question-moving-classics">
                <h4>本次动爻原文 · {movingTexts.length} 爻</h4>
                {movingTexts.length ? movingTexts.map((item) => (
                  <blockquote key={item.line}>
                    <strong>{labels[item.line - 1]} · {item.position}</strong>
                    <p>{item.text}</p>
                  </blockquote>
                )) : <p>本次六爻均为静爻，无动爻原文需要单独摘录；仍可查阅本卦卦辞与象辞。</p>}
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
              <article><small>所属宫</small><strong>{palace.palace || "—"}宫</strong><span>{palace.sequence || "—"} · 五行 {palace.element || "—"}</span></article>
              <article><small>动爻</small><strong>{changingLines.join("、") || "无"}</strong><span>自下而上计数</span></article>
              <article><small>旬空</small><strong>{emptyBranches.join("、") || "—"}</strong><span>由后端历法计算</span></article>
            </div>
          </ProfessionalSection>

          <div className="live-section">
            <div className="result-section-heading"><div><span>三</span><h2>六爻盘面</h2></div><small>自下而上</small></div>
            <div className="live-lines">
              {[...lines].reverse().map((line: any) => (
                <div key={line.position} className={line.moving ? "live-line moving" : "live-line"}>
                  <span>{labels[(line.position || 1) - 1]}</span>
                  <span>{line.spirit || "—"}</span>
                  <strong>{line.relative || "—"} · {line.najia || "—"}</strong>
                  <span>{line.element || "—"}</span>
                  <span>{line.moving ? "动" : "静"}</span>
                  <span>{line.empty ? "空" : line.month_break ? "月破" : "—"}</span>
                </div>
              ))}
            </div>
          </div>

          {professional && <ProfessionalSection id="liuyao-line-details" title="逐爻完整结构" summary="自下而上核对爻值、六神、纳甲、六亲、动变、世应、旬空与月破。">
            <div className="liuyao-professional-lines">
              {lines.map((line: any) => <article key={line.position} data-line={line.position}>
                <strong>{labels[line.position - 1]} · {line.value ?? "未返回"} · {line.moving === true ? "动" : line.moving === false ? "静" : "未返回"}{line.position === palace.shi ? " · 世" : ""}{line.position === palace.ying ? " · 应" : ""}</strong>
                {[6,7,8,9].includes(line.value) && <p className="liuyao-motion">本爻 {line.value === 7 || line.value === 9 ? "阳" : "阴"} → 变爻 {line.value === 6 || line.value === 7 ? "阳" : "阴"}</p>}
                <p>本爻：{line.najia || "—"} · {line.relative || "—"} · {line.spirit || "—"} · {line.element || "—"}</p>
                <p>变爻纳甲：{line.changed_najia || "—"} · 相对本卦宫六亲：{line.changed_relative_to_original_palace || "—"}</p>
                <p>{line.empty === true ? "旬空" : line.empty === false ? "不在旬空" : "旬空未返回"} · {line.month_break === true ? "月破" : line.month_break === false ? "非月破" : "月破未返回"}</p>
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
