import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Icon } from "../shared/Icon";
// QuestionPage uses divination time (Beijing), not birth profile
import { Link } from "../shared/router";
import { executeLiuyao, type ExecuteResponse } from "./api";
import { AiInterpretationSection } from "./AiInterpretationSection";
import {
  CoreInterpretation,
  DualLayer,
  DualLayerToggle,
  EvidenceSection,
  ProfessionalSection,
  TechnicalOnly,
} from "./DualLayer";
import { joinSentences } from "./plainSummary";
import { stringifyFacts } from "./presentation";
import "./question.css";

const labels = ["初爻", "二爻", "三爻", "四爻", "五爻", "上爻"];
const yaoText: Record<number, string> = {
  6: "老阴 · 动",
  7: "少阳 · 静",
  8: "少阴 · 静",
  9: "老阳 · 动",
};

function chinaNow() {
  const formatter = new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = Object.fromEntries(
    formatter.formatToParts(new Date()).map((item) => [item.type, item.value]),
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
  };
}

type CoinCast = { faces: [2 | 3, 2 | 3, 2 | 3]; value: number };

function castThreeCoins(): CoinCast {
  const bytes = new Uint8Array(3);
  crypto.getRandomValues(bytes);
  const faces = bytes.map((value) => (value & 1 ? 3 : 2)) as unknown as [2 | 3, 2 | 3, 2 | 3];
  return { faces, value: faces[0] + faces[1] + faces[2] };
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

export function QuestionPage() {
  const initial = useMemo(chinaNow, []);
  const [question, setQuestion] = useState("");
  const [date, setDate] = useState(initial.date);
  const [time, setTime] = useState(initial.time);
  const [yaoValues, setYaoValues] = useState<Array<number | null>>([null, null, null, null, null, null]);
  const [coinHistory, setCoinHistory] = useState<Array<CoinCast | null>>([null, null, null, null, null, null]);
  const [result, setResult] = useState<ExecuteResponse | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const requestVersion = useRef(0);
  const completed = yaoValues.filter((value) => value !== null).length;
  const nextLine = yaoValues.findIndex((value) => value === null);

  useEffect(() => () => { requestVersion.current += 1; }, []);

  function invalidateResult() {
    requestVersion.current += 1;
    setResult(null);
    setError("");
    setLoading(false);
  }

  function castNext() {
    if (nextLine === -1) return;
    const cast = castThreeCoins();
    const values = [...yaoValues];
    const history = [...coinHistory];
    values[nextLine] = cast.value;
    history[nextLine] = cast;
    setYaoValues(values);
    setCoinHistory(history);
    invalidateResult();
  }

  function randomCast() {
    const casts = Array.from({ length: 6 }, castThreeCoins);
    setYaoValues(casts.map((cast) => cast.value));
    setCoinHistory(casts);
    invalidateResult();
  }

  function resetCasting() {
    setYaoValues([null, null, null, null, null, null]);
    setCoinHistory([null, null, null, null, null, null]);
    invalidateResult();
  }

  function selectYao(index: number, raw: string) {
    const next = [...yaoValues];
    const history = [...coinHistory];
    next[index] = raw === "" ? null : Number(raw);
    history[index] = null;
    setYaoValues(next);
    setCoinHistory(history);
    invalidateResult();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (question.trim().length < 2) {
      setError("请先写清楚想问的事情（至少两个字）。");
      return;
    }
    if (yaoValues.length !== 6 || yaoValues.some((value) => value === null || ![6, 7, 8, 9].includes(value))) {
      setError("请先完成六次起卦，或逐爻录入六个有效结果。");
      return;
    }
    const version = ++requestVersion.current;
    setError("");
    setLoading(true);
    setResult(null);
    try {
      const value = `${date}T${time}:00+08:00` // 起卦时间固定北京时间;
      const response = await executeLiuyao({ value, yao_values: yaoValues as number[] });
      if (version === requestVersion.current) setResult(response);
    } catch (err) {
      if (version === requestVersion.current)
        setError(err instanceof Error ? err.message : "排盘请求失败，请检查后端服务。");
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }

  const chart = result?.chart || {};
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
    <div className="question-page">
      <div className="breadcrumb">
        <Link href="/">生活场景</Link>
        <Icon name="chevron" size={12} />
        <span>一事占问</span>
      </div>

      <section className="question-hero">
        <div>
          <span className="eyebrow">一事占问 · 六爻先行版</span>
          <h1>心里有一件事，就从这一件事问起。</h1>
          <p>先写下这一件事，再从初爻到上爻掷六次铜钱。系统只把六次实际起卦结果交给已审核的六爻引擎，生成本卦、变卦和经典依据；不预设答案。</p>
        </div>
        <div className="question-boundary">
          <strong>当前边界</strong>
          <span>真实排盘</span>
          <span>真实 RuleMatch</span>
          <span>真实 Evidence</span>
          <span>AI 解读关闭</span>
        </div>
      </section>

      <form className="question-workspace" onSubmit={submit}>
        <section className="question-form-card">
          <div className="result-section-heading">
            <div><span>一</span><h2>写下这件事</h2></div>
          </div>
          <label className="question-field">
            <span>你现在最想问什么？</span>
            <textarea
              value={question}
              onChange={(e) => { invalidateResult(); setQuestion(e.target.value); }}
              placeholder="例如：现在这个工作机会，我是否适合继续推进？"
              maxLength={180}
              minLength={2}
              required
            />
            <small>问题用于当前页面阅读，不发送给排盘引擎；排盘只使用起卦时间与六爻值。</small>
          </label>
          <div className="question-time-grid">
            <label className="question-field">
              <span>起卦日期</span>
              <input type="date" value={date} onChange={(e) => { invalidateResult(); setDate(e.target.value); }} required />
            </label>
            <label className="question-field">
              <span>起卦时间</span>
              <input type="time" value={time} onChange={(e) => { invalidateResult(); setTime(e.target.value); }} required />
            </label>
          </div>
          <p className="question-zone">固定口径：北京时间（UTC+8）</p>
        </section>

        <section className="question-form-card">
          <div className="question-card-title">
            <div className="result-section-heading">
              <div><span>二</span><h2>亲手完成六次起卦</h2></div>
            </div>
          </div>
          <p className="question-help">三枚铜钱法：每枚随机取 2 或 3，三枚相加得到 6、7、8 或 9。六次从下向上，先初爻后上爻。也可直接录入真实投币结果。</p>
          <div className="coin-casting" aria-label="六次铜钱起卦">
            <div className="coin-casting-progress">
              <strong>已完成 {completed} / 6 爻</strong>
              <div role="progressbar" aria-label="起卦进度" aria-valuemin={0} aria-valuemax={6} aria-valuenow={completed}>
                <span style={{ width: `${completed / 6 * 100}%` }} />
              </div>
              <small>{nextLine === -1 ? "六爻已齐，可以查看真实排盘。" : `下一次：${labels[nextLine]}`}</small>
            </div>
            <div className="coin-casting-actions">
              <button className="button primary" type="button" onClick={castNext} disabled={nextLine === -1}>
                {nextLine === -1 ? "六次起卦已完成" : `掷第 ${nextLine + 1} 次铜钱 · ${labels[nextLine]}`}
              </button>
              <button className="button outlined compact-button" type="button" onClick={randomCast}>一次投完六次</button>
              <button className="button outlined compact-button" type="button" onClick={resetCasting} disabled={completed === 0}>重新起卦</button>
            </div>
          </div>
          <div className="yao-input-list">
            {yaoValues.map((value, index) => (
              <label key={index} className={value === 6 || value === 9 ? "is-moving" : ""}>
                <span className="yao-order">{labels[index]}</span>
                <span className={"mini-yao " + (value === 7 || value === 9 ? "yang" : value === null ? "unset" : "yin")}>
                  <i /><i />
                </span>
                <div className="yao-cast-value">
                  <select
                    aria-label={`${labels[index]}结果`}
                    value={value ?? ""}
                    onChange={(e) => selectYao(index, e.target.value)}
                  >
                    <option value="">未起卦</option>
                    {[6, 7, 8, 9].map((item) => <option key={item} value={item}>{item} · {yaoText[item]}</option>)}
                  </select>
                  {coinHistory[index] && (
                    <small>铜钱：{coinHistory[index]!.faces.join(" + ")} = {coinHistory[index]!.value}</small>
                  )}
                </div>
              </label>
            ))}
          </div>
          <button className="button primary question-submit" disabled={loading || completed !== 6 || question.trim().length < 2} type="submit">
            {loading ? "正在排盘…" : "开始推演"}
            {!loading && <Icon name="arrow" size={18} />}
          </button>
          {completed !== 6 && <p className="question-help">六爻未完成：还差 {6 - completed} 爻，完成后才能进行排盘。</p>}
          {error && <div className="question-error" role="alert">{error}</div>}
        </section>
      </form>

      {!result && !loading && (
        <section className="question-empty">
          <span>问</span>
          <div>
            <h2>先写问题，再亲手起六爻</h2>
            <p>结果不会使用静态示例替代。后端不可用时会明确报错，不生成假的盘面。</p>
          </div>
        </section>
      )}

      {result && (
        <section className="live-result">
          <DualLayer>
          <DualLayerToggle />
          <div className="live-result-head">
            <div>
              <span className="eyebrow">确定性结果</span>
              <h2>{original.name || `第 ${original.number || "—"} 卦`} → {changed.name || `第 ${changed.number || "—"} 卦`}</h2>
              {question && <p>本次问题：{question}</p>}
            </div>
            <span className="live-badge">真实 API</span>
          </div>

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
            <p>你写下的问题只作当前页面阅读，不进入排盘计算；排盘只使用起卦时间与六爻值。</p>
          </CoreInterpretation>

          <AiInterpretationSection
            scene="liuyao"
            getRequest={() => ({
              input: {
                value: `${date}T${time}:00+08:00`,
                yao_values: yaoValues as number[],
              },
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
      )}
    </div>
  );
}
