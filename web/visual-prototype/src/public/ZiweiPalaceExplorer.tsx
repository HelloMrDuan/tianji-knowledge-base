import { useEffect, useRef, useState } from "react";
import type { ExecuteResponse } from "./api";
import "./ziwei-palace-explorer.css";

// Ordering is the published twelve labels, not a new placement formula.
const PALACES = ["命宫","兄弟","夫妻","子女","财帛","疾厄","迁移","仆役","官禄","田宅","福德","父母"] as const;
const BRANCHES = [..."子丑寅卯辰巳午未申酉戌亥"];
// A reading layout, not an 安星 formula: fixed branch positions on the four
// sides of the twelve-cell chart. Each palace and star stays at the branch
// the actual response returned. The order is also the keyboard reading order.
const CHART_BRANCHES = [..."巳午未申辰酉卯戌寅丑子亥"];
const CHART_POSITION: Record<string, [number,number]> = {
  巳:[1,1], 午:[1,2], 未:[1,3], 申:[1,4], 辰:[2,1], 酉:[2,4],
  卯:[3,1], 戌:[3,4], 寅:[4,1], 丑:[4,2], 子:[4,3], 亥:[4,4],
};
const MAJOR = ["紫微","天机","太阳","武曲","天同","廉贞","天府","太阴","贪狼","巨门","天相","天梁","七杀","破军"];
const AUX = ["左辅","右弼","文昌","文曲","禄存","擎羊","陀罗","天马","地劫","天空"];
const MUTAGENS = ["化禄","化权","化科","化忌"];

function exactMap(value: unknown, labels: readonly string[], allowed: readonly string[]): Record<string,string> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const entries = Object.entries(value);
  if (entries.length !== labels.length || !labels.every(k => Object.hasOwn(value,k)) ||
      !entries.every(([k,v]) => labels.includes(k) && typeof v === "string" && allowed.includes(v))) return null;
  return value as Record<string,string>;
}
function textsAt(stars: Record<string,string>, branch: string) {
  return Object.entries(stars).filter(([,location]) => location === branch).map(([name]) => name);
}
function publicEvidence(result: ExecuteResponse) {
  // Only already-projected C evidence; no lookup of internal source IDs or raw tables.
  return Object.values(result.evidence).flatMap(row => {
    const title = row.classic_title || row.title || row.source_title;
    const quote = row.original_text || row.quote;
    return row.evidence_level === "C" && typeof title === "string" && title.trim() &&
      typeof quote === "string" && quote.trim() ? [{title,quote}] : [];
  });
}
export function ZiweiPalaceExplorer({result}: {result: ExecuteResponse}) {
  const [selected, setSelected] = useState<string>("命宫");
  const panel = useRef<HTMLElement>(null);
  const [wide, setWide] = useState(false);
  const [view, setView] = useState<"auto" | "chart" | "list">("auto");
  useEffect(() => {
    const el = panel.current;
    if (!el) return;
    const sync = () => setWide(el.clientWidth >= 600);
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const layout = view === "auto" ? (wide ? "chart" : "list") : view;
  const chart = result.chart;
  const palaces = exactMap(chart.palaces,PALACES,BRANCHES);
  const major = exactMap(chart.major_stars,MAJOR,BRANCHES);
  const aux = exactMap(chart.auxiliary_stars,AUX,BRANCHES);
  const transformations = exactMap(chart.four_transformations,MUTAGENS,[...MAJOR,...AUX]);
  const verified = palaces && new Set(Object.values(palaces)).size === 12 &&
    palaces["命宫"] === chart.life_palace && BRANCHES.includes(chart.body_palace);
  const evidence = publicEvidence(result);
  if (!verified || !palaces) return <section ref={panel} className="ziwei-palace-explorer" aria-label="十二宫查阅"><h3>十二宫查阅</h3><p>本次返回的十二宫资料不完整，暂不组合宫位与星曜。</p></section>;
  const branch = palaces[selected] || palaces["命宫"];
  function starNames(stars: Record<string,string> | null, branch: string, kind: string) {
    if (!stars) return kind+"资料未完整返回";
    return textsAt(stars,branch).join("、") || "本次已返回的"+kind+"中未见落此宫";
  }
  const selectedStars = [...(major ? textsAt(major,branch) : []),...(aux ? textsAt(aux,branch):[])];
  return <section ref={panel} className="ziwei-palace-explorer" aria-label="十二宫查阅">
    <div className="ziwei-palace-intro"><h3>十二宫安星查阅</h3>
      <p>按宫位查看本次实际安星。命宫、身宫可能同宫。仅整理后端返回的宫位与星曜，不判断吉凶。</p>
      <p>本次返回：12宫；主星 {major ? Object.keys(major).length : "未完整"}；辅星 {aux ? Object.keys(aux).length : "未完整"}。</p>
    </div>
    <div className="ziwei-palace-views" role="group" aria-label="十二宫展示方式">
      <button type="button" aria-pressed={layout==="chart"} onClick={()=>setView("chart")}>地支盘面</button>
      <button type="button" aria-pressed={layout==="list"} onClick={()=>setView("list")}>宫位列表</button>
    </div>
    {layout==="chart" && !wide && <p className="ziwei-chart-hint">盘面可左右滑动，或切换宫位列表查看全部星曜。</p>}
    <div className={"ziwei-palace-scroll"+(layout==="chart" ? " ziwei-palace-scroll--chart" : "")}
      role={layout==="chart"&&!wide ? "region" : undefined}
      aria-label={layout==="chart"&&!wide ? "可横向查阅的十二宫盘面" : undefined}
      tabIndex={layout==="chart"&&!wide ? 0 : undefined}>
      <div className={"ziwei-palace-grid ziwei-palace-grid--"+layout} aria-label="十二宫实际星盘" data-layout={layout}>
        {(layout==="chart" ? CHART_BRANCHES.map(branch=>PALACES.find(name=>palaces[name]===branch)!) : PALACES).map(name => {
          const [row,column] = CHART_POSITION[palaces[name]];
          return <button type="button" className="ziwei-palace-cell" key={name}
            aria-label={"查阅"+name} aria-pressed={name===selected} onClick={()=>setSelected(name)}
            data-palace={name} data-branch={palaces[name]}
            style={layout==="chart" ? {gridRow:row,gridColumn:column} : undefined}>
            <strong>{name} · {palaces[name]}</strong>
            <span className="ziwei-palace-tags">{palaces[name]===chart.life_palace ? "命宫 " : ""}{palaces[name]===chart.body_palace ? "身宫" : ""}</span>
            <span>主星：{starNames(major,palaces[name],"主星")}</span>
            <span>辅星：{starNames(aux,palaces[name],"辅星")}</span>
          </button>;
        })}
        {layout==="chart" && <div className="ziwei-palace-center" aria-label="基本盘概要">
          <strong>本次基本安星</strong>
          <span>命宫 {chart.life_palace} · 身宫 {chart.body_palace}</span>
          <span>当前查阅：{selected} · {branch}</span>
          <small>按地支定位，不作吉凶推断。</small>
        </div>}
      </div>
    </div>
    <div className="ziwei-palace-detail" role="region" aria-label="所选宫位星曜" aria-live="polite">
      <h4>{selected} · {branch}</h4>
      <p>主星：{starNames(major,branch,"主星")}</p>
      <p>辅星：{starNames(aux,branch,"辅星")}</p>
      <p>四化（本次D级实施口径）：{transformations && major && aux
         ? Object.entries(transformations).filter(([,star])=>selectedStars.includes(star)).map(([kind,star])=>kind+"→"+star).join("、") || "本次四化表未见所选宫位的星曜"
         : "资料未完整返回"}</p>
      <p>四化实施约定不等同已审古籍定论；宫义吉凶、庙旺、大限流年及三方四正未在本次基本安星中提供。</p>
    </div>
    <details className="ziwei-palace-source"><summary>本次可公开的已审典籍依据（{evidence.length}）</summary>
      {evidence.length ? evidence.map((row,index)=><blockquote key={index}><strong>{row.title} · C</strong><p>{row.quote}</p></blockquote>)
        : <p>本次响应未返回可核验的C级短引，不补写来源。</p>}
    </details>
  </section>;
}
