import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { executeYijing, ApiError } from "./api";
import type { ExecuteResponse } from "./api";
import { YIJING_HEXAGRAM_BITS } from "./domainPages";
import { useSearch } from "../shared/router";
import "./yijing-classic-library.css";

// The existing selector is already the fixed order of the sixty-four hexagrams.
// No separate embedded corpus or independently maintained text table.
const hexagrams = Object.entries(YIJING_HEXAGRAM_BITS);
// These labels index the two existing three-bit halves only. The bit order is
// bottom-to-top as specified by YIJING_HEXAGRAM_BITS and the reviewed gateway;
// this is not a second chart engine or a new classical text table.
const trigramLabels = {
  "111": "乾", "110": "兑", "101": "离", "100": "震",
  "011": "巽", "010": "坎", "001": "艮", "000": "坤",
} as const;
const trigrams = Object.values(trigramLabels);
// The eight image labels and the composed 64 display names were checked
// against the existing reviewed seed.json; no new text corpus is involved.
const trigramImages: Record<(typeof trigrams)[number], string> = {
  乾:"天", 兑:"泽", 离:"火", 震:"雷", 巽:"风", 坎:"水", 艮:"山", 坤:"地",
};
const trigramName = (bits: string) => trigramLabels[bits as keyof typeof trigramLabels];
const indexEntries = hexagrams.map(([name, bits], i) => {
  const lower = trigramName(bits.slice(0, 3)), upper = trigramName(bits.slice(3));
  const fullName = lower === upper
    ? upper + "为" + trigramImages[upper]
    : trigramImages[upper] + trigramImages[lower] + name;
  return {name, bits, number: i + 1, lower, upper, fullName};
});
function filteredEntries(keyword: string, upper: string, lower: string) {
  const k = keyword.normalize("NFKC").trim();
  const sequence = /^(?:第\s*)?(\d{1,2})(?:\s*卦)?$/.exec(k);
  return indexEntries.filter(row =>
    (!k || (sequence ? row.number === Number(sequence[1]) :
      (k !== "卦" && (row.name.includes(k.replace(/卦$/, "")) || row.fullName.includes(k.replace(/卦$/, "")))))) &&
    (!upper || row.upper === upper) && (!lower || row.lower === lower));
}
const positions = [1, 2, 3, 4, 5, 6];
const positionNames = ["初爻", "二爻", "三爻", "四爻", "五爻", "上爻"];
const scope = "verbatim_classical_hexagram_text_not_a_verdict";
const text = (v: unknown): v is string => typeof v === "string" && !!v.trim();

type ClassicRecord = {
  number: number;
  name: string;
  judgment: string;
  image: string;
  upper: string;
  lower: string;
  sourceTitle: string | null;
  sourceLevel: string;
  lines: { line: number; position: string; text: string }[];
};

// Only the public excerpt fields already released by the same structural
// endpoint may reach the independent cultural reading view. The full six-line
// mask selects all six original excerpts; no resulting transformed chart,
// special-use text, research interpretation or personal prediction is rendered.
function readRecord(
  reply: ExecuteResponse, bits: string, number: number,
): ClassicRecord | null {
  const selected = indexEntries[number - 1];
  if (!selected || selected.bits !== bits) return null;
  const chart = reply.chart;
  const c = chart.zhouyi_classic;
  const o = c?.original, v = c?.changed, rows = o?.moving_line_texts;
  if (reply.domain !== "yijing" || reply.variant !== "bottom-up-six-lines-v1" ||
      reply.mode !== "production" || reply.deterministic !== true ||
      reply.explanation_status !== "disabled" ||
      chart.original?.binary !== bits || chart.original?.number !== number ||
      (chart.original?.upper !== undefined && chart.original.upper !== selected.upper) ||
      (chart.original?.lower !== undefined && chart.original.lower !== selected.lower) ||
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
    upper: selected.upper, lower: selected.lower,
    sourceTitle: text(c.title) && c.title === "《周易》卦辞与爻辞" ? c.title : null,
    sourceLevel: c.source_level,
    lines: positions.map((pos, i) => ({ line: pos, position: rows[i].position, text: rows[i].text })),
  };
}

type StudyTarget = { number: number; line: number | null };
function studyTarget(query: string): StudyTarget | null {
  const params = new URLSearchParams(query);
  if ([...params.keys()].some(key => key !== "study" && key !== "line") ||
      params.getAll("study").length !== 1 || params.getAll("line").length > 1) return null;
  const study = params.get("study")!, line = params.get("line");
  if (!/^[1-9]$|^[1-5][0-9]$|^6[0-4]$/.test(study) ||
      (line !== null && !/^[1-6]$/.test(line))) return null;
  return { number: Number(study), line: line === null ? null : Number(line) };
}
export function YijingClassicLibrary() {
  const query = useSearch();
  const requested = new URLSearchParams(query).has("study") || new URLSearchParams(query).has("line");
  return <ClassicLibraryContent key={query} target={studyTarget(query)} requested={requested} />;
}
function ClassicLibraryContent({target, requested}: {target: StudyTarget | null; requested: boolean}) {
  const [name, setName] = useState(target ? hexagrams[target.number - 1][0] : "");
  const sectionRef = useRef<HTMLElement>(null);
  const pendingLine = useRef(target?.line ?? null);
  const [keyword, setKeyword] = useState("");
  const [upper, setUpper] = useState("");
  const [lower, setLower] = useState("");
  const candidates = filteredEntries(keyword, upper, lower);
  const [record, setRecord] = useState<ClassicRecord | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const version = useRef(0);
  useEffect(() => () => { version.current += 1; }, []);
  useEffect(() => {
    if (target && sectionRef.current) {
      sectionRef.current.focus({preventScroll: true});
      sectionRef.current.scrollIntoView({block: "start", behavior: "instant"});
    }
  }, [target?.number, target?.line]);
  useEffect(() => {
    if (record && target?.number === record.number && pendingLine.current !== null) {
      const line = pendingLine.current;
      pendingLine.current = null;
      goToLine(line);
    }
  }, [record, target]);

  function select(value: string) {
    pendingLine.current = null;
    version.current += 1;
    setName(value);
    setRecord(null);
    setError("");
    setLoading(false);
  }
  function filter(nextKeyword: string, nextUpper: string, nextLower: string) {
    setKeyword(nextKeyword);
    setUpper(nextUpper);
    setLower(nextLower);
    // A selected/result hexagram removed by a filter is no longer a valid
    // lookup target. Invalidate late replies and never auto-select another.
    if (name && !filteredEntries(nextKeyword, nextUpper, nextLower).some(row => row.name === name)) select("");
  }
  function goToLine(line: number) {
    const target = document.getElementById(`yijing-study-line-${line}`);
    if (!target) return;
    target.focus({preventScroll: true});
    target.scrollIntoView({block: "start", behavior: "instant"});
  }
  async function lookup(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const index = hexagrams.findIndex(([key]) => name === key);
    if (index < 0 || loading || !candidates.some(row => row.name === name)) return;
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
  return <section id="yijing-study" ref={sectionRef} tabIndex={-1} className="yijing-study" aria-labelledby="yijing-study-title">
    <header>
      <span className="eyebrow">原典研读 · 单卦查阅</span>
      <h2 id="yijing-study-title">六十四卦原典索引</h2>
      <p>按卦名、卦序或上下卦定位已收录的卦辞、象辞及初爻至上爻六条原文。与上方卦象推演独立，无须起卦或选择动爻，不作占断。</p>
    </header>
    {requested && !target && <p role="alert">原典定位参数无效，请手动选择所需卦。</p>}
    {target && <p>本链接指向第{target.number}卦{target.line === null ? "" : " · " + positionNames[target.line - 1]}；可重新选择。确认查阅后才请求原文，不自动起卦。</p>}
    <form onSubmit={lookup} className="yijing-study-form">
      <div className="yijing-study-filters" role="group" aria-label="原典筛选">
        <label className="yijing-study-search" htmlFor="yijing-study-search">按卦名或卦序检索
          <input id="yijing-study-search" type="search" value={keyword}
            maxLength={30} placeholder="如：乾、山火贲、第22卦"
            onChange={e => filter(e.target.value, upper, lower)} />
        </label>
        <label htmlFor="yijing-study-upper">上卦
          <select id="yijing-study-upper" aria-label="上卦" value={upper} onChange={e => filter(keyword, e.target.value, lower)}>
            <option value="">不限</option>
            {trigrams.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
        <label htmlFor="yijing-study-lower">下卦
          <select id="yijing-study-lower" aria-label="下卦" value={lower} onChange={e => filter(keyword, upper, e.target.value)}>
            <option value="">不限</option>
            {trigrams.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
        <div className="yijing-study-filter-summary">
          <span role="status">筛选结果 {candidates.length} / 64 卦</span>
          <button type="button" className="button" disabled={!keyword && !upper && !lower}
            onClick={() => filter("", "", "")}>清除筛选</button>
        </div>
      </div>
      <label htmlFor="yijing-study-name">原典查阅卦名
        <select id="yijing-study-name" value={name} onChange={e => select(e.target.value)}
          disabled={candidates.length === 0}>
          <option value="">{candidates.length ? "请选择一卦" : "没有符合条件的卦"}</option>
          {candidates.map(row => <option key={row.name} value={row.name}>{row.number} · {row.fullName}</option>)}
        </select>
      </label>
      <button type="submit" className="button primary" disabled={!candidates.some(row => row.name === name) || loading}>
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
        <p data-study-trigrams>上卦 {record.upper} · 下卦 {record.lower}（按所选卦结构）</p>
        <p data-study-source data-source-level={record.sourceLevel}>来源：{record.sourceTitle ?? "本次接口未返回来源书名"} · 公版古籍原文（L0）</p>
        <p className="yijing-study-source-note">版本、页码未由本接口返回；仅作已收录原文的文化查阅，不补造出处。</p>
      </header>
      <div className="yijing-study-texts">
        <section><h4>卦辞</h4><blockquote data-study-judgment>{record.judgment}</blockquote></section>
        <section><h4>象辞</h4><blockquote data-study-image>{record.image}</blockquote></section>
      </div>
      <h4>六爻原文 · 初爻至上爻</h4>
      <nav className="yijing-study-line-nav" aria-label="定位爻辞">
        {positions.map(pos => <button type="button" key={pos} onClick={() => goToLine(pos)}>
          {positionNames[pos - 1]}
        </button>)}
      </nav>
      <ol className="yijing-study-lines">
        {record.lines.map(row => <li key={row.line} data-study-line={row.line}
          id={`yijing-study-line-${row.line}`} tabIndex={-1}>
          <h5>{positionNames[row.line - 1]} · {row.position}</h5>
          <blockquote>{row.text}</blockquote>
        </li>)}
      </ol>
    </article>}
    <p className="yijing-study-note">这里仅提供已收录文本的字面查阅；未登记的用九、用六取用规则与个人占断均不提供。不复制现代释义，不扩大原典公开范围。</p>
  </section>;
}
