import { useState } from "react";
import type { ExecuteResponse } from "./api";
import "./qimen-palace-explorer.css";
import { QimenReturnedFacts } from "./QimenReturnedFacts";
import { QimenBureauEvidence } from "./QimenBureauEvidence";

// Published nine-palace reading orientation, matching the existing diagram.
// This is a layout key only, not a plate-generation formula.
const PALACES = [
  ["4","巽"],["9","离"],["2","坤"],["3","震"],["5","中"],["7","兑"],["8","艮"],["1","坎"],["6","乾"]
] as const;
const NUMBERS = PALACES.map(([id])=>id);
const OUTSIDE = NUMBERS.filter(id=>id!=="5");
const STEMS = [..."戊己庚辛壬癸丁丙乙"];
const STARS = ["天蓬","天任","天冲","天辅","天英","天禽","天芮","天柱","天心"];
const DOORS = ["休门","生门","伤门","杜门","景门","死门","惊门","开门"];
const GODS = ["值符","腾蛇","太阴","六合","白虎","玄武","九地","九天"];

function exactMap(value:unknown, labels:readonly string[], allowed:readonly string[]):Record<string,string>|null{
  if(!value||typeof value!=="object"||Array.isArray(value))return null;
  const entries=Object.entries(value);
  if(entries.length!==labels.length||!labels.every(label=>Object.hasOwn(value,label))||
    !entries.every(([k,v])=>labels.includes(k)&&typeof v==="string"&&allowed.includes(v)))return null;
  return value as Record<string,string>;
}
function completeBijection(value:unknown,keys:readonly string[],destinations:readonly string[]){
  const map=exactMap(value,keys,destinations);
  return map&&new Set(Object.values(map)).size===destinations.length?map:null;
}
function starsAt(map:Record<string,string>|null,palace:string,kind:string){
  if(!map)return kind+"资料未完整返回";
  return Object.entries(map).filter(([,v])=>v===palace).map(([k])=>k).join("、") || "本口径中宫未布"+kind;
}
export function QimenPalaceExplorer({result,chartAnchorId}:{result:ExecuteResponse;chartAnchorId?:string}){
  const [selected,setSelected]=useState<string>("5");
  const chart=result.chart;
  const earth=completeBijection(chart.earth_plate,NUMBERS,STEMS);
  let sky=completeBijection(chart.sky_plate,NUMBERS,STEMS);
  if(earth&&sky&&earth["5"]!==sky["5"])sky=null;
  const rawStars=exactMap(chart.star_positions,STARS,OUTSIDE);
  const stars=rawStars&&rawStars["天禽"]===rawStars["天芮"]&&new Set(Object.values(rawStars)).size===8?rawStars:null;
  const doors=completeBijection(chart.door_positions,DOORS,OUTSIDE);
  const gods=completeBijection(chart.deity_positions,GODS,OUTSIDE);
  const evidence=Object.values(result.evidence).flatMap(row=>{
    const title=row.classic_title||row.title||row.source_title,quote=row.original_text||row.quote;
    return row.evidence_level==="C"&&typeof title==="string"&&title.trim()&&
      typeof quote==="string"&&quote.trim()?[{title,quote,titleExcerpt:row.classic_title_excerpt===true,textExcerpt:row.original_text_excerpt===true}]:[];
  });
  const current=PALACES.find(([id])=>id===selected) || PALACES[4];
  function flags(id:string) {
    const chiefStar=Array.isArray(chart.chief_star?.names)&&chart.chief_star.names.length>0&&stars&&
      chart.chief_star.names.every((name:string)=>stars[name]===id)&&chart.chief_star.palace===id;
    const chiefDoor=doors&&typeof chart.chief_door?.name==="string"&&doors[chart.chief_door.name]===id&&chart.chief_door.palace===id;
    return [chiefStar?"值符星":"",chiefDoor?"值使门":""].filter(Boolean).join("、");
  }
  function fields(id:string){
    return <>
      <span>地盘干：{earth?.[id]||"地盘资料未完整返回"}</span>
      <span>天盘干：{sky?.[id]||"天盘资料未完整返回"}</span>
      <span>星：{starsAt(stars,id,"星")}</span>
      <span>门：{starsAt(doors,id,"门")}</span>
      <span>神：{starsAt(gods,id,"神")}</span>
      {flags(id)&&<span className="qimen-palace-marker">{flags(id)}</span>}
    </>;
  }
  return <><section className="qimen-palace-explorer" aria-label="九宫查阅">
    <QimenReturnedFacts result={result} />
    <h3>本次九宫实盘</h3>
    <p>南上北下，按宫位查阅天地盘干、星、门、神与值符值使。以下只整理本次真实起局返回的符号，不作方位吉凶判断。</p>
    <p>地盘 {earth?"9宫":"未完整"} · 天盘 {sky?"9宫":"未完整"} · 星 {stars?"9星/8宫":"未完整"} · 门 {doors?"8门":"未完整"} · 神 {gods?"8神":"未完整"}。</p>
    <div className="qimen-palace-grid" aria-label="九宫实际盘面" id={chartAnchorId} role={chartAnchorId ? "region" : undefined} tabIndex={chartAnchorId ? -1 : undefined} data-professional-chart-target={chartAnchorId ? "" : undefined}>
      {PALACES.map(([id,name])=><button type="button" key={id} data-palace={id}
        className="qimen-palace-cell" aria-pressed={selected===id} aria-label={"查阅"+name+id+"宫"} onClick={()=>setSelected(id)}>
        <strong>{name} · {id}宫</strong>{fields(id)}
      </button>)}
    </div>
    <div className="qimen-palace-detail" role="region" aria-label="所选九宫资料" aria-live="polite">
      <h4>{current[1]} · {current[0]}宫</h4>
      <div>{fields(current[0])}</div>
      {typeof chart.center_star_policy==="string"&&<p>{chart.center_star_policy}</p>}
      <p>当前仅基本符号盘；暗干、格局占断、超神接气及置闰未接入，不据此预测结果。</p>
    </div>
    <details className="qimen-palace-source"><summary>本次可公开的已审典籍依据（{evidence.length}）</summary>
      {evidence.length?evidence.map((row,index)=><blockquote key={index}><strong>{row.title} · C{row.titleExcerpt ? " · 书名截取" : ""}{row.textExcerpt ? " · 原文截取" : ""}</strong><p>{row.quote}</p></blockquote>):<p>本次响应未返回完整C级短引，不补写来源。</p>}
    </details>
  </section><QimenBureauEvidence result={result}/></>;
}
