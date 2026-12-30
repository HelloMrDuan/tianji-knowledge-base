import { useState } from "react";
import type { ExecuteResponse } from "./api";
import "./liuren-plate-explorer.css";
import { LiurenSelectionEvidence } from "./LiurenSelectionEvidence";

const BRANCHES=[..."子丑寅卯辰巳午未申酉戌亥"];
const STEMS=[..."甲乙丙丁戊己庚辛壬癸"];
const LESSONS=["一课","二课","三课","四课"];
const TRANSMISSIONS=["初传","中传","末传"];
function branch(value:unknown):value is string{return typeof value==="string"&&BRANCHES.includes(value)}
function validSky(value:unknown):Record<string,string>|null{
 if(!value||typeof value!=="object"||Array.isArray(value))return null;
 const entries=Object.entries(value);
 if(entries.length!==12||!entries.every(([key,val])=>branch(key)&&branch(val))||new Set(entries.map(([,v])=>v)).size!==12)return null;
 return value as Record<string,string>;
}
type Lesson={lesson:number;upper:string;lower:string};
function validLessons(value:unknown):Lesson[]|null{
 if(!Array.isArray(value)||value.length!==4)return null;
 return value.every((row,i)=>row&&row.lesson===i+1&&branch(row.upper)&&
   (i===0?typeof row.lower==="string"&&STEMS.includes(row.lower):branch(row.lower)))?value:null;
}
function validTransmissions(value:unknown):string[]|null{
 return Array.isArray(value)&&value.length===3&&value.every(branch)?value:null;
}
export function LiurenPlateExplorer({result,chartAnchorId}:{result:ExecuteResponse;chartAnchorId?:string}){
 const {chart}=result;
 const sky=validSky(chart.sky_plate),lessons=validLessons(chart.four_lessons),transmissions=validTransmissions(chart.transmissions);
 const [selected,setSelected]=useState("子");
 function locate(upper:string){return sky?BRANCHES.find(earth=>sky[earth]===upper):undefined}
 function focus(upper:string){const earth=locate(upper);if(earth)setSelected(earth)}
 function lessonMarks(earth:string){return lessons&&sky?lessons.filter(l=>l.upper===sky[earth]).map(l=>LESSONS[l.lesson-1]):[]}
 function transmissionMarks(earth:string){return transmissions&&sky?transmissions.flatMap((v,i)=>v===sky[earth]?[TRANSMISSIONS[i]]:[]):[]}
 const evidence=Object.values(result.evidence).flatMap(row=>{
  const title=row.classic_title||row.title||row.source_title,quote=row.original_text||row.quote;
  return row.evidence_level==="C"&&typeof title==="string"&&title.trim()&&typeof quote==="string"&&quote.trim()?[{title,quote,titleExcerpt:row.classic_title_excerpt===true,textExcerpt:row.original_text_excerpt===true}]:[];
 });
 return <><section className="liuren-plate-explorer" aria-label="四课三传天地盘查阅">
  <h3>天地盘与四课三传联查</h3>
  <p>点击四课的上神或本次三传，定位其在已返回天盘中的位置；也可逐支查看地盘与天盘。定位并非另推取传法，不补算寄宫或天将。</p>
  <div className="liuren-plate-lessons" aria-label="四课实算" id={chartAnchorId} role={chartAnchorId ? "region" : undefined} tabIndex={chartAnchorId ? -1 : undefined} data-professional-chart-target={chartAnchorId ? "" : undefined}>
   {lessons?lessons.map((l,i)=><button type="button" key={i} data-lesson={i+1} aria-label={"查阅"+LESSONS[i]} disabled={!sky} onClick={()=>focus(l.upper)}>
    <strong>{LESSONS[i]}</strong><span>上神：{l.upper}</span><span>下神：{l.lower}</span>
    <span>{sky?"上神落地盘："+locate(l.upper):"天地盘资料未完整返回"}</span>
   </button>):<p>本次四课资料未完整返回，不补算。</p>}
  </div>
  <div className="liuren-plate-transmissions" aria-label="三传实算">
   {transmissions?transmissions.map((v,i)=><button type="button" key={i} data-transmission={i+1} aria-label={"查阅"+TRANSMISSIONS[i]} disabled={!sky} onClick={()=>focus(v)}>
    <strong>{TRANSMISSIONS[i]} {v}</strong><span>{sky?"该天盘支落地盘："+locate(v):"天地盘资料未完整返回"}</span>
   </button>):<p>本次三传资料未完整返回，不补算。</p>}
  </div>
  <p>本次后端取传法：{chart.method||"未返回"}。三传允许重复支，按返回顺序保留；特殊方法不使用通用天盘递推替代。</p>
  {sky?<><div className="liuren-plate-grid" aria-label="十二支真实天地盘">
    {BRANCHES.map(earth=><button type="button" key={earth} className="liuren-plate-cell" data-earth={earth} data-sky={sky[earth]} aria-label={"查阅地盘"+earth} aria-pressed={selected===earth} onClick={()=>setSelected(earth)}>
      <strong>地盘 {earth}</strong><span>天盘 {sky[earth]}</span>
      <span>四课上神：{lessons?lessonMarks(earth).join("、")||"本次无":"未完整返回"}</span>
      <span>三传：{transmissions?transmissionMarks(earth).join("、")||"本次无":"未完整返回"}</span>
    </button>)}
   </div>
   <div className="liuren-plate-detail" role="region" aria-label="所选天地盘" aria-live="polite">
    <h4>地盘 {selected} · 天盘 {sky[selected]}</h4>
    <p>四课中的上神：{lessons?lessonMarks(selected).join("、")||"本次无":"资料未完整返回"}</p>
    <p>三传中的同支：{transmissions?transmissionMarks(selected).join("、")||"本次无":"资料未完整返回"}</p>
   </div></>:<p>本次天地盘资料未完整返回，暂不能定位上神或传支。</p>}
  <p>天将未实现：本次六壬不含天将（贵人）排布，不作天将推断。</p>
  <details className="liuren-plate-source"><summary>本次可公开的已审典籍依据（{evidence.length}）</summary>
   {evidence.length?evidence.map((r,i)=><blockquote key={i}><strong>{r.title} · C{r.titleExcerpt ? " · 书名截取" : ""}{r.textExcerpt ? " · 原文截取" : ""}</strong><p>{r.quote}</p></blockquote>):<p>本次响应未返回可核验的C级短引，不补写来源。</p>}
  </details>
 </section><LiurenSelectionEvidence result={result}/></>;
}
