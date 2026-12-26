import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { executeYijing, ApiError } from "./api";
import type { ExecuteResponse } from "./api";
import { YIJING_HEXAGRAM_BITS } from "./domainPages";
import "./yijing-classic-library.css";

// The existing selector is already the fixed order of the sixty-four hexagrams.
// No separate embedded corpus or independently maintained text table.
const hexagrams = Object.entries(YIJING_HEXAGRAM_BITS);
const positions = [1, 2, 3, 4, 5, 6];
const positionNames = ["初爻", "二爻", "三爻", "四爻", "五爻", "上爻"];
const scope = "verbatim_classical_hexagram_text_not_a_verdict";
const text = (v: unknown): v is string => typeof v === "string" && !!v.trim();

type ClassicRecord = {
  number: number;
  name: string;
  judgment: string;
  image: string;
  lines: { line: number; position: string; text: string }[];
};

// Only the public excerpt fields already released by the same structural
// endpoint may reach the independent cultural reading view. The full six-line
// mask selects all six original excerpts; no resulting transformed chart,
// special-use text, research interpretation or personal prediction is rendered.
function readRecord(
  reply: ExecuteResponse, bits: string, number: number,
): ClassicRecord | null {
  const chart = reply.chart;
  const c = chart.zhouyi_classic;
  const o = c?.original, v = c?.changed, rows = o?.moving_line_texts;
  if (reply.domain !== "yijing" || reply.variant !== "bottom-up-six-lines-v1" ||
      reply.mode !== "production" || reply.deterministic !== true ||
      reply.explanation_status !== "disabled" ||
      chart.original?.binary !== bits || chart.original?.number !== number ||
      chart.change?.binary !== [...bits].map(b => b === "1" ? "0" : "1").join("") ||
      c?.scope !== "verbatim_classical_excerpts_only" ||
      c?.source_level !== "L0-public-domain-classic" || c?.personal_prediction !== false ||
      o?.number !== number || v?.number !== chart.change?.number ||
      !Number.isInteger(v?.number) || v.number < 1 || v.number > 64 ||
      o?.judgment_scope !== scope || v?.judgment_scope !== scope ||
      Object.hasOwn(o || {}, "special_use") || Object.hasOwn(o || {}, "special_use_scope") ||
      Object.hasOwn(v || {}, "special_use") || Object.hasOwn(v || {}, "special_use_scope") ||
      !text(o?.name) || !text(o?.judgment) || !text(o?.image) ||
      !text(v?.name) || !text(v?.judgment) ||
      !Array.isArray(rows) || rows.length !== 6 ||
      !positions.every((pos, i) => rows[i]?.line === pos &&
        text(rows[i]?.position) && text(rows[i]?.text))) return null;
  return {
    number, name: o.name, judgment: o.judgment, image: o.image,
    lines: positions.map((pos, i) => ({ line: pos, position: rows[i].position, text: rows[i].text })),
  };
}

export function YijingClassicLibrary() {
  const [name, setName] = useState("");
  const [record, setRecord] = useState<ClassicRecord | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const version = useRef(0);
  useEffect(() => () => { version.current += 1; }, []);

  function select(value: string) {
    version.current += 1;
    setName(value);
    setRecord(null);
    setError("");
    setLoading(false);
  }
  async function lookup(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const index = hexagrams.findIndex(([key]) => name === key);
    if (index < 0 || loading) return;
    const bits = hexagrams[index][1];
    const generation = ++version.current;
    setRecord(null);
    setError("");
    setLoading(true);
    try {
      // This is an on-demand excerpt lookup for ONE selected hexagram, using
      // the existing six-position selector, NOT a new research API or casting.
      const reply = await executeYijing({ bits, changing_lines: [...positions] });
      if (generation !== version.current) return;
      const found = readRecord(reply, bits, index + 1);
      if (found) setRecord(found);
      else setError("本次未返回完整、对应所选卦的可核验原典，暂不展示任何原文。");
    } catch (err) {
      if (generation === version.current)
        setError(err instanceof ApiError ? err.message : "原典查阅失败，请稍后重试。");
    } finally {
      if (generation === version.current) setLoading(false);
    }
  }
  return <section id="yijing-study" className="yijing-study" aria-labelledby="yijing-study-title">
    <header>
      <span className="eyebrow">原典研读 · 单卦查阅</span>
      <h2 id="yijing-study-title">六十四卦原典索引</h2>
      <p>按卦名查阅已收录的卦辞、象辞及初爻至上爻六条原文。与上方卦象推演独立，无须起卦或选择动爻，不作占断。</p>
    </header>
    <form onSubmit={lookup} className="yijing-study-form">
      <label htmlFor="yijing-study-name">原典查阅卦名
        <select id="yijing-study-name" value={name} onChange={e => select(e.target.value)}>
          <option value="">请选择一卦</option>
          {hexagrams.map(([key], i) => <option key={key} value={key}>{i + 1} · {key}</option>)}
        </select>
      </label>
      <button type="submit" className="button primary" disabled={!hexagrams.some(([key]) => key === name) || loading}>
        {loading ? "正在查阅…" : "查阅本卦原文"}
      </button>
    </form>
    <div aria-live="polite" className="yijing-study-message">
      {loading && <p role="status">正在查阅所选卦的原文…</p>}
      {error && <p role="alert">{error}</p>}
      {record && <p role="status">已取得本卦卦辞、象辞及六条爻辞。</p>}
    </div>
    {record && <article data-testid="yijing-study-record" aria-label="所选卦原文">
      <header><h3>第 {record.number} 卦 · {record.name}</h3>
        <p>传世《周易》 · 已收录原典 · 文化查阅</p></header>
      <div className="yijing-study-texts">
        <section><h4>卦辞</h4><blockquote data-study-judgment>{record.judgment}</blockquote></section>
        <section><h4>象辞</h4><blockquote data-study-image>{record.image}</blockquote></section>
      </div>
      <h4>六爻原文 · 初爻至上爻</h4>
      <ol className="yijing-study-lines">
        {record.lines.map(row => <li key={row.line} data-study-line={row.line}>
          <h5>{positionNames[row.line - 1]} · {row.position}</h5>
          <blockquote>{row.text}</blockquote>
        </li>)}
      </ol>
    </article>}
    <p className="yijing-study-note">这里仅提供已收录文本的字面查阅；未登记的用九、用六取用规则与个人占断均不提供。不复制现代释义，不扩大原典公开范围。</p>
  </section>;
}
