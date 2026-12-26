import type { ExecuteResponse } from "./api";
import "./qimen-returned-facts.css";

type RecordValue = Record<string,unknown>;
const record=(v:unknown):RecordValue|null=>v!==null&&typeof v==="object"&&!Array.isArray(v)?v as RecordValue:null;
const OUTER=[..."12346789"], ALL=[..."123456789"];
const BRANCHES=[..."子丑寅卯辰巳午未申酉戌亥"];
const TERMS="立春 雨水 惊蛰 春分 清明 谷雨 立夏 小满 芒种 夏至 小暑 大暑 立秋 处暑 白露 秋分 寒露 霜降 立冬 小雪 大雪 冬至 小寒 大寒".split(" ");
const STARS="天蓬 天任 天冲 天辅 天英 天禽 天芮 天柱 天心".split(" ");
const DOORS="休门 生门 伤门 杜门 景门 死门 惊门 开门".split(" ");
const textIn=(v:unknown,allowed:readonly string[]):v is string=>typeof v==="string"&&allowed.includes(v);
const pillar=(v:unknown):v is string=>typeof v==="string"&&/^[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]$/.test(v);
// Validate the wire representation only. Do not parse, convert timezones, round
// seconds, derive a solar term, or compute a pillar in the browser.
const instant=(v:unknown):v is string=>typeof v==="string"&&/^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])[T ](?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?[+-](?:[01]\d|2[0-3]):[0-5]\d$/.test(v);
const sameIfPresent=(r:RecordValue|null,key:string,value:unknown)=>!r||!Object.hasOwn(r,key)||r[key]===value;
const UNAVAILABLE="资料缺失或不一致，暂不呈现";
type Fact={id:string;label:string;value:string|null;note?:string};
function FactGrid({facts}:{facts:Fact[]}){
  return <dl className="qimen-fact-grid">{facts.map(f=>
    <div key={f.id} className={f.value===null?"qimen-fact-unavailable":undefined}>
      <dt>{f.label}</dt>
      <dd data-qimen-fact={f.id}>{f.value??UNAVAILABLE}</dd>
      {f.value!==null&&f.note&&<small>{f.note}</small>}
    </div>
  )}</dl>;
}
function returnedFacts(result:ExecuteResponse){
  const chart=record(result.chart),cal=record(chart?.calendar),outerCal=record(result.calendar);
  // Qimen's input calendar, when present in the envelope, repeats chart.calendar.
  // Reject disagreements only in the affected fact; never substitute the envelope.
  function calendarFact(key:string,valid:(v:unknown)=>v is string,chartDuplicate=false):string|null{
    const v=cal?.[key];
    return valid(v)&&sameIfPresent(outerCal,key,v)&&(!chartDuplicate||sameIfPresent(chart,key,v))?v:null;
  }
  const star=record(chart?.chief_star),door=record(chart?.chief_door);
  const starOrigin=star?.origin,starActual=star?.palace,doorRaw=chart?.chief_door_raw,doorActual=door?.palace;
  const starMap=record(chart?.star_positions),doorMap=record(chart?.door_positions);
  // Validate duplicate properties and placement references, not calculate an
  // origin nor transform a palace. A center-origin star is not exposed by this
  // registered rotating-plate engine and must not be manufactured from other data.
  const starNames=star?.names;
  const starNamesValid=Array.isArray(starNames)&&
    (star?.name==="禽芮" ? starNames.length===2&&starNames.includes("天禽")&&starNames.includes("天芮") :
      starNames.length===1&&textIn(star?.name,STARS)&&starNames[0]===star.name);
  const starOriginValid=textIn(starOrigin,OUTER)&&chart?.chief_star_origin===starOrigin;
  const starActualValid=textIn(starActual,OUTER)&&chart?.chief_star_palace===starActual&&starNamesValid&&starNames.every(n=>textIn(n,STARS)&&starMap?.[n]===starActual);
  const doorPairValid=textIn(doorRaw,ALL)&&textIn(doorActual,OUTER)&&chart?.chief_door_palace===doorActual&&
    textIn(door?.name,DOORS)&&doorMap?.[door.name]===doorActual&&(doorRaw===doorActual||(doorRaw==="5"&&doorActual==="2"));
  const calendar:Fact[]=[
    {id:"local_datetime",label:"本次排盘当地时刻",value:calendarFact("local_datetime",instant)},
    {id:"solar_term_started_at",label:"交节准确时刻",value:calendarFact("solar_term_started_at",instant)},
    {id:"solar_term",label:"所用节气",value:calendarFact("solar_term",(v):v is string=>textIn(v,TERMS),true)},
    {id:"futou_branch",label:"符头地支",value:textIn(chart?.futou_branch,BRANCHES)?chart.futou_branch:null},
    {id:"day_ganzhi",label:"日干支",value:calendarFact("day_ganzhi",pillar,true)},
    {id:"hour_ganzhi",label:"时干支",value:calendarFact("hour_ganzhi",pillar,true)},
    {id:"day_boundary",label:"日界口径",value:calendarFact("day_boundary",(v):v is string=>v==="midnight"),note:"午夜 0 点换日"},
    {id:"calendar_provider",label:"历法来源",value:calendarFact("calendar_provider",(v):v is string=>v==="lunar-python==1.4.8")},
  ];
  const chiefs:Fact[]=[
    {id:"chief_star_origin",label:"值符原宫",value:starOriginValid?starOrigin:null,note:"原局宫号"},
    {id:"chief_star_palace",label:"值符实际落宫",value:starActualValid?starActual:null,note:"本次星盘落宫号"},
    {id:"chief_door_raw",label:"值使寄宫前落宫",value:doorPairValid?doorRaw:null,note:"时序起算落宫号，并非值使本位"},
    {id:"chief_door_palace",label:"值使实际落宫",value:doorPairValid?doorActual:null,note:"本次门盘落宫号"},
  ];
  return {calendar,chiefs,rehosted:doorPairValid&&doorRaw==="5"&&doorActual==="2"};
}
/** Shared result section for entry and detail; the returned facts are read-only. */
export function QimenReturnedFacts({result}:{result:ExecuteResponse}){
  const {calendar,chiefs,rehosted}=returnedFacts(result);
  return <section className="qimen-returned-facts" aria-label="本次起局时刻与值符值使核对">
    <h3>起局时刻与值符值使核对</h3>
    <p>核对本次历法口径、精确交节和宫位。下列数值直接取自本次计算响应，不由前端换算或重新起局。</p>
    <h4>历法及节令</h4><FactGrid facts={calendar}/>
    <h4>原宫与实际落宫（宫号）</h4><FactGrid facts={chiefs}/>
    {rehosted&&<p className="qimen-destination-note" data-qimen-rehost>本次值使寄宫前落宫 5 → 实际落宫 2（中宫寄坤）。</p>}
  </section>;
}
