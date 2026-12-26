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
function axis(pillars:unknown):Axis|null {
  if(!Array.isArray(pillars)||pillars.length!==4)return null;
  const out = {} as Axis;
  for(const name of pillarOrder){
    const matches=pillars.filter(p=>p?.name===name);
    if(matches.length!==1||typeof matches[0].ganzhi!=="string"||!matches[0].ganzhi.trim())return null;
    out[name]=matches[0].ganzhi;
  }
  return out;
}
function tierFor(a:Pillar,b:Pillar):Tier {return a==="day"&&b==="day"?"core":a==="day"||b==="day"?"day_context":"supplemental";}
function completeHits(matrix:any):Row[]|null {
  // The reviewed backend explicitly enumerates all sixteen combinations.
  // Only a complete matrix contract permits an absent hit to mean
  // "no reviewed hit." Old/partial payloads cannot support that inference.
  if(matrix?.interpretation_allowed!==false||!Array.isArray(matrix.hits)||!matrix.summary)return null;
  const counts:Record<Relation|Tier,number>={core:0,day_context:0,supplemental:0,stem_five_combination:0,six_harmony:0,harm:0,clash:0};
  for(const hit of matrix.hits){
    if(!hit||!pillarOrder.includes(hit.person_a_pillar)||!pillarOrder.includes(hit.person_b_pillar)||
       !Object.hasOwn(relationLabels,hit.relation_type)||!Object.hasOwn(tierLabels,hit.tier)||
       hit.tier!==tierFor(hit.person_a_pillar,hit.person_b_pillar))return null;
    const pair=hit.relation_type==="stem_five_combination"?hit.stems:hit.branches;
    if(!Array.isArray(pair)||pair.length!==2||!pair.every(v=>typeof v==="string"&&v.trim()))return null;
    counts[hit.relation_type as Relation]++;counts[hit.tier as Tier]++;
  }
  return Object.entries(counts).every(([k,n])=>matrix.summary[k]===n)?matrix.hits:null;
}
export function completePillarMatrix(matrix:unknown,personA:unknown,personB:unknown):boolean {
  return !!axis(personA)&&!!axis(personB)&&completeHits(matrix)!==null;
}
export function CompatibilityPillarMatrix({matrix,personA,personB,names,hasAggregateEvidence}:{
  matrix:unknown;personA:unknown;personB:unknown;names:{a:string;b:string};hasAggregateEvidence:boolean;
}) {
  const [selected,setSelected]=useState<[Pillar,Pillar]>(["day","day"]);
  const a=axis(personA),b=axis(personB),hits=completeHits(matrix);
  if(!a||!b||!hits)return <p className="compat-pillar-unavailable" role="note">本次未提供完整的逐柱对照数据；不能将空白位置视为未命中。下方仅保留已返回的结构。</p>;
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
