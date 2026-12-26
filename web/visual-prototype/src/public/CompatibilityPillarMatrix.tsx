import { useState } from "react";
import "./compatibility-pillar-matrix.css";

const pillarOrder = ["year", "month", "day", "hour"] as const;
type Pillar = typeof pillarOrder[number];
const pillarLabels: Record<Pillar,string> = {year:"年柱",month:"月柱",day:"日柱",hour:"时柱"};
const relationLabels = {stem_five_combination:"天干五合",six_harmony:"地支六合",harm:"地支六害",clash:"地支六冲"} as const;
const shortLabels = {stem_five_combination:"五合",six_harmony:"六合",harm:"六害",clash:"六冲"} as const;
const tierLabels = {core:"日柱核心",day_context:"日柱相关",supplemental:"其他辅助"} as const;
type Relation = keyof typeof relationLabels;
type Tier = keyof typeof tierLabels;
type Row = {person_a_pillar:Pillar;person_b_pillar:Pillar;relation_type:Relation;tier:Tier;stems?:string[];branches?:string[];traditional_result_element?:string};
type Axis = Record<Pillar,string>;
const stems = "甲乙丙丁戊己庚辛壬癸";
const branches = "子丑寅卯辰巳午未申酉戌亥";
function validGanzhi(value: unknown): value is string {
  if(typeof value!=="string"||value.length!==2)return false;
  const stem=stems.indexOf(value[0]),branch=branches.indexOf(value[1]);
  // Syntax of a valid stem-branch pair, not a relationship calculation.
  return stem>=0&&branch>=0&&stem%2===branch%2;
}
function axis(pillars:unknown):Axis|null {
  if(!Array.isArray(pillars)||pillars.length!==4)return null;
  const out = {} as Axis;
  for(const name of pillarOrder){
    const matches=pillars.filter(p=>p?.name===name);
    if(matches.length!==1||!validGanzhi(matches[0].ganzhi))return null;
    const row=matches[0],ganzhi=row.ganzhi;
    // The detailed fields are optional in older public fixtures, but when
    // provided must agree with the exact two characters on the axis.
    if(row.stem?.value!==undefined&&row.stem.value!==ganzhi[0])return null;
    if(row.branch?.value!==undefined&&row.branch.value!==ganzhi[1])return null;
    out[name]=ganzhi;
  }
  return out;
}
function tierFor(a:Pillar,b:Pillar):Tier {return a==="day"&&b==="day"?"core":a==="day"||b==="day"?"day_context":"supplemental";}
// Validate only internal consistency of returned hits. The backend remains
// the authority on whether a given two-symbol pair triggers any relation.
function consistentHits(matrix:any,a:Axis,b:Axis):Row[]|null {
  if(!Array.isArray(matrix?.hits))return null;
  const seen=new Set<string>();
  for(const hit of matrix.hits){
    if(!hit||!pillarOrder.includes(hit.person_a_pillar)||!pillarOrder.includes(hit.person_b_pillar)||
       !Object.hasOwn(relationLabels,hit.relation_type)||!Object.hasOwn(tierLabels,hit.tier)||
       hit.tier!==tierFor(hit.person_a_pillar,hit.person_b_pillar))return null;
    const stemHit=hit.relation_type==="stem_five_combination";
    const pair=stemHit?hit.stems:hit.branches;
    const axisIndex=stemHit?0:1;
    const av=a[hit.person_a_pillar as Pillar][axisIndex],bv=b[hit.person_b_pillar as Pillar][axisIndex];
    // An unordered two-value multiset, preserving repeated values. Some
    // source renderers may return canonical order rather than A/B order.
    if(!Array.isArray(pair)||pair.length!==2||
       !((pair[0]===av&&pair[1]===bv)||(pair[0]===bv&&pair[1]===av)))return null;
    const key=[hit.person_a_pillar,hit.person_b_pillar,hit.relation_type].join(":");
    if(seen.has(key))return null;
    seen.add(key);
  }
  return matrix.hits;
}
export function validatedPillarHits(matrix:unknown,personA:unknown,personB:unknown):Row[]|null {
  const a=axis(personA),b=axis(personB);
  return a&&b?consistentHits(matrix,a,b):null;
}
function completeHits(matrix:any,a:Axis,b:Axis):Row[]|null {
  // Only the complete backend contract permits absent hits to mean
  // "no reviewed hit." Never turn an old or inconsistent reply into zeroes.
  if(matrix?.interpretation_allowed!==false||!matrix.summary)return null;
  const hits=consistentHits(matrix,a,b);if(!hits)return null;
  const counts:Record<Relation|Tier,number>={core:0,day_context:0,supplemental:0,stem_five_combination:0,six_harmony:0,harm:0,clash:0};
  for(const hit of hits){counts[hit.relation_type]++;counts[hit.tier]++;}
  return Object.entries(counts).every(([k,n])=>matrix.summary[k]===n)?hits:null;
}
export function completePillarMatrix(matrix:unknown,personA:unknown,personB:unknown):boolean {
  const a=axis(personA),b=axis(personB);
  return !!a&&!!b&&completeHits(matrix,a,b)!==null;
}
export function CompatibilityPillarMatrix({matrix,personA,personB,names,hasAggregateEvidence}:{
  matrix:unknown;personA:unknown;personB:unknown;names:{a:string;b:string};hasAggregateEvidence:boolean;
}) {
  const [selected,setSelected]=useState<[Pillar,Pillar]>(["day","day"]);
  const a=axis(personA),b=axis(personB),hits=a&&b?completeHits(matrix,a,b):null;
  if(!a||!b||!hits)return <p className="compat-pillar-unavailable" role="note">本次没有完整可核对的逐柱对照数据；不能将空白位置视为未命中。下方仅保留可核对的已返回结构。</p>;
  const rowsFor=(pa:Pillar,pb:Pillar)=>hits.filter(h=>h.person_a_pillar===pa&&h.person_b_pillar===pb);
  const selectedRows=rowsFor(...selected);
  function openAggregateEvidence(){
    const article=document.querySelector<HTMLElement>('[data-compat-cross-evidence="true"]');
    if(!article)return;
    const section=article.closest(".dual-evidence");
    const outer=section?.querySelector<HTMLDetailsElement>(":scope > details");if(outer)outer.open=true;
    const details=article.querySelector<HTMLDetailsElement>("details");if(details)details.open=true;
    requestAnimationFrame(()=>{article.scrollIntoView({block:"start",behavior:"instant"});article.tabIndex=-1;article.focus({preventScroll:true});});
  }
  return <div className="compat-pillar-explorer">
    <p className="compat-pillar-instruction">横向为 B 方（{names.b}），纵向为 A 方（{names.a}）。可选任一格核对本次已审的五合、六合、六害、六冲；金框仅标日柱核心位置，不代表吉凶。</p>
    <table className="compat-pillar-grid" aria-label="双方四柱逐柱对照">
      <thead><tr><th scope="col">A ↓<br/>B →</th>{pillarOrder.map(p=><th key={p} scope="col" className={p==="day"?"day-axis":""}>{pillarLabels[p]}<b>{b[p]}</b></th>)}</tr></thead>
      <tbody>{pillarOrder.map(pa=><tr key={pa}><th scope="row" className={pa==="day"?"day-axis":""}>{pillarLabels[pa]}<b>{a[pa]}</b></th>{pillarOrder.map(pb=>{
        const rows=rowsFor(pa,pb);const current=selected[0]===pa&&selected[1]===pb;
        return <td key={pb} className={pa==="day"&&pb==="day"?"core-pair":""}><button type="button" data-a={pa} data-b={pb} aria-label={`A方${pillarLabels[pa]} 对照 B方${pillarLabels[pb]}：${rows.length?rows.map(row=>relationLabels[row.relation_type]).join("、"):"已审四类未命中"}`} aria-pressed={current} onClick={()=>setSelected([pa,pb])}>
          {rows.length?rows.map((row,i)=><span key={i}>{shortLabels[row.relation_type]}</span>):<span className="compat-pillar-none">未命中</span>}
        </button></td>;
      })}</tr>)}</tbody>
    </table>
    <section className="compat-pillar-detail" aria-label="所选柱位详情" aria-live="polite">
      <h3>A 方{pillarLabels[selected[0]]} {a[selected[0]]} × B 方{pillarLabels[selected[1]]} {b[selected[1]]}</h3>
      <p>{tierLabels[tierFor(...selected)]} · 结构对照，不作婚姻结果判断</p>
      {selectedRows.length? <ul>{selectedRows.map((row,i)=><li key={i}><strong>{relationLabels[row.relation_type]}</strong><span>{(row.stems||row.branches||[]).join(" · ")}</span>{typeof row.traditional_result_element==="string"&&row.traditional_result_element.trim()&&<small>传统配属：{row.traditional_result_element}（仅表字段，不裁定合化）</small>}</li>)}</ul>:<p>本次已审的五合、六合、六害、六冲未命中；不代表没有其他关系。</p>}
      {hasAggregateEvidence&&<button type="button" className="compat-pillar-evidence" onClick={openAggregateEvidence}>查看整张跨柱矩阵的古籍依据（非此格独立结论）</button>}
    </section>
  </div>;
}
