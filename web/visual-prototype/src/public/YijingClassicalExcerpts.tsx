import "./yijing-classical-excerpts.css";
import { Link } from "../shared/router";
import { YIJING_HEXAGRAM_BITS } from "./domainPages";

// Only render the already-admitted verbatim public fields. A missing or
// mismatched number/mask is not an invitation to synthesize classical text.
const labels = ["初爻", "二爻", "三爻", "四爻", "五爻", "上爻"];
const text = (v: unknown): v is string => typeof v === "string" && !!v.trim();
const scope = "verbatim_classical_hexagram_text_not_a_verdict";
const canonicalBits = Object.values(YIJING_HEXAGRAM_BITS);
function studyHref(number: unknown, binary: unknown, line?: number): string | null {
  if (typeof number !== "number" || !Number.isInteger(number) || number < 1 || number > 64 ||
      canonicalBits[number - 1] !== binary ||
      (line !== undefined && (!Number.isInteger(line) || line < 1 || line > 6))) return null;
  return "/yijing?study=" + number + (line === undefined ? "" : "&line=" + line) + "#yijing-study";
}
export function YijingClassicalExcerpts({ chart, moving }: { chart: Record<string, any>, moving: number[] }) {
  const c = chart.zhouyi_classic;
  const original = c?.original, changed = c?.changed, rows = original?.moving_line_texts;
  const good = c?.scope === "verbatim_classical_excerpts_only" && c?.source_level === "L0-public-domain-classic" && c?.personal_prediction === false &&
    Number.isInteger(original?.number) && original.number === chart.original?.number && Number.isInteger(changed?.number) && changed.number === chart.change?.number &&
    original?.judgment_scope === scope && changed?.judgment_scope === scope &&
    text(original?.name) && text(changed?.name) && text(original?.judgment) && text(original?.image) && text(changed?.judgment) &&
    Array.isArray(rows) && rows.length === moving.length &&
    !Object.hasOwn(original || {}, "special_use") && !Object.hasOwn(changed || {}, "special_use") &&
    rows.every((row: any, i: number) => row?.line === moving[i] && Number.isInteger(row.line) && row.line >= 1 && row.line <= 6 && text(row.position) && text(row.text));
  const originalStudy = good ? studyHref(original.number, chart.original?.binary) : null;
  const changedStudy = good ? studyHref(changed.number, chart.change?.binary) : null;
  return <section className="yijing-classical-excerpts" aria-label="周易原典查阅">
    <h3>周易原典查阅</h3><p>仅原文摘录，不作占断；未登记的用九、用六取用规则不在这里选用。</p>
    {!good ? <p role="status">本次未返回可核验原典，或原典摘录与所算卦爻不一致，暂不展示原文；已计算的卦象结构仍可查阅。</p> : <>
      <div className="yijing-classic-columns">
        <article data-part="original"><h4>本卦 · 第{original.number}卦 · {original.name}</h4><strong>卦辞</strong><blockquote data-original-judgment>{original.judgment}</blockquote><strong>象辞</strong><blockquote data-original-image>{original.image}</blockquote>{originalStudy && <Link className="text-action" href={originalStudy}>查阅本卦完整六爻原文</Link>}</article>
        <article data-part="changed"><h4>变卦 · 第{changed.number}卦 · {changed.name}</h4><strong>卦辞</strong><blockquote data-changed-judgment>{changed.judgment}</blockquote><p>变卦只是本次动爻翻转的结果。</p>{changedStudy && <Link className="text-action" href={changedStudy}>查阅变卦完整六爻原文</Link>}</article>
      </div>
      <h4>本次动爻原文 · {rows.length}爻</h4>
      {rows.length ? rows.map((row: any) => <article key={row.line} data-moving-line={row.line}><h5>{labels[row.line-1]} · {row.position}</h5><blockquote>{row.text}</blockquote>{originalStudy && <Link className="text-action" href={studyHref(original.number, chart.original?.binary, row.line)!}>定位原典{labels[row.line-1]}</Link>}</article>) : <p>本次无动爻；仅供查阅本卦与变卦原文，不据此选择占断文句。</p>}
      <small>传世《周易》 · 已收录原典 · 不代表事件结论。</small>
    </>}
  </section>;
}
