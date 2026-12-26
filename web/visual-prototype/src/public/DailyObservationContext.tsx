import { validNavigationDate } from "./periodNavigation";
import "./daily-observation-context.css";

const stems = "甲乙丙丁戊己庚辛壬癸";
const branches = "子丑寅卯辰巳午未申酉戌亥";
const pillars = ["year", "month", "day", "hour"] as const;
type Pillar = typeof pillars[number];
const pillarName: Record<Pillar, string> = { year:"年柱", month:"月柱", day:"日柱", hour:"时柱" };
const relationNames = {six_harmony:"六合",harm:"六害",clash:"六冲"} as const;
type Relation = keyof typeof relationNames;
type Source = { id:string; title:string; quote:string; grade:string; excerpt:boolean };
type Observation = {status:"missing"|"invalid"} | {status:"valid"; instant:string; hour:number; noon:boolean};
const isBranch=(v:unknown):v is string=>typeof v==="string"&&v.length===1&&branches.includes(v);
const isGanzhi=(v:unknown):v is string=>typeof v==="string"&&v.length===2&&stems.includes(v[0])&&branches.includes(v[1]);
const isPillar=(v:unknown):v is Pillar=>typeof v==="string"&&(pillars as readonly string[]).includes(v);
const isRelation=(v:unknown):v is Relation=>typeof v==="string"&&Object.hasOwn(relationNames,v);

// Validate only the time identity in the response, in its own timezone
// convention. The returned instant and computed pillars stay untouched.
function readObservation(day: any, flowYear: any, hourLayer: any): Observation {
  const raw=flowYear?.observation_instant;
  if (raw == null || raw === "") return {status:"missing"};
  if (typeof raw!=="string" || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(raw)
      || !validNavigationDate(raw.slice(0,10)) || !validNavigationDate(day?.date)
      || !Number.isFinite(Date.parse(raw))) return {status:"invalid"};
  const parts=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{
    timeZone:"Asia/Shanghai",year:"numeric",month:"2-digit",day:"2-digit",
    hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23",
  }).formatToParts(new Date(raw)).map(p=>[p.type,p.value]));
  const observedDate=parts.year+"-"+parts.month+"-"+parts.day, hour=Number(parts.hour);
  if (observedDate!==day.date) return {status:"invalid"};
  if (hourLayer?.status==="computed" || hourLayer?.status==="uncertain_zi_hour") {
    const zi=hour===23||hour===0;
    if (hourLayer.target_hour!==hour || zi!==(hourLayer.status==="uncertain_zi_hour"))
      return {status:"invalid"};
    if (hourLayer.status==="computed" && (!isGanzhi(hourLayer.hour_ganzhi)||hourLayer.hour_ganzhi[1]!==hourLayer.hour_branch))
      return {status:"invalid"};
  }
  return {status:"valid",instant:raw,hour,noon:hour===12&&parts.minute==="00"&&parts.second==="00"};
}

function receivedGanzhi(row: any) {
  if (!isGanzhi(row?.ganzhi)) return "未列";
  if (row.stem != null && row.stem!==row.ganzhi[0]) return "暂不可核";
  if (row.branch != null && row.branch!==row.ganzhi[1]) return "暂不可核";
  return row.ganzhi;
}
export function DailyObservationContext({day,flowYear,flowMonth,hourLayer}: {day:any;flowYear:any;flowMonth:any;hourLayer:any}) {
  const state=readObservation(day,flowYear,hourLayer);
  return <section className="daily-observation-context" aria-label="本次观察时刻">
    <h3>本次观察时刻</h3>
    {state.status!=="valid" ? <p>{state.status==="missing"?"未返回实际观察时刻；不以选择值或当前时间补造。":"返回的观察时间与日期或时辰不一致，暂不可核对。"}</p> : <>
      <time dateTime={state.instant}>{state.instant}</time>
      <p>日干支按目标日北京时间中午参考取样；流年、流月以本次实际观察时刻确定。</p>
      <dl>
        <div><dt>流年</dt><dd data-observation-layer="year">{receivedGanzhi(flowYear)}</dd></div>
        <div><dt>流月</dt><dd data-observation-layer="month">{flowMonth?.status==="resolved"?receivedGanzhi(flowMonth.flow_month):"未列"}</dd></div>
        <div><dt>时辰</dt><dd data-observation-layer="hour">{hourLayer?.status==="computed"?hourLayer.hour_ganzhi:hourLayer?.status==="uncertain_zi_hour"?"暂不可判":"未列"}</dd></div>
      </dl>
      {hourLayer?.status==="not_provided"&&<p>{state.noon?"未指定时辰，本次采用中午参考时刻；时辰层未列。":"未提供目标时辰，时辰层未列；观察时刻按实际返回值展示。"}</p>}
      {hourLayer?.status==="uncertain_zi_hour"&&<p>子时日子归属未裁定，时干支不推导。</p>}
      {flowYear.boundary_cross_checked===false&&<p>流年立春区间未完成交叉核对，仅列返回的日历值。</p>}
      {flowMonth?.status!=="resolved"&&<p>流月区间未确定或未返回，本维未列。</p>}
    </>}
  </section>;
}

type Hit={relation_type:Relation; natal_pillar:Pillar; natal_branch:string; evidence_ids:string[]};
type Row={pillar:Pillar;branch:string;hits:Hit[]};
function readHourRows(natal:any,hourLayer:any):Row[]|null {
  const block=hourLayer?.natal_branch_structure;
  if (!block||hourLayer.status!=="computed"||block.interpretation_allowed!==false
    ||!isBranch(hourLayer.hour_branch)||block.flow_branch!==hourLayer.hour_branch
    ||block.evaluated_pairs!==4||!Array.isArray(block.natal_branches_checked)
    ||block.natal_branches_checked.length!==4||!Array.isArray(block.hits)
    ||!block.counts||!Array.isArray(natal?.pillars)||natal.pillars.length!==4) return null;
  const rows:Row[]=[];
  for (const pillar of pillars) {
    const chart=natal.pillars.filter((p:any)=>p?.name===pillar);
    const checked=block.natal_branches_checked.filter((p:any)=>p?.pillar===pillar);
    if (chart.length!==1||checked.length!==1||!isBranch(checked[0].branch)
      ||!isGanzhi(chart[0].ganzhi)||chart[0].ganzhi[1]!==checked[0].branch
      ||(chart[0].branch?.value != null && chart[0].branch.value!==checked[0].branch)) return null;
    rows.push({pillar,branch:checked[0].branch,hits:[]});
  }
  const counts={six_harmony:0,harm:0,clash:0};
  for (const hit of block.hits) {
    if (!hit||!isPillar(hit.natal_pillar)||!isRelation(hit.relation_type)||hit.flow_branch!==hourLayer.hour_branch
      ||!Array.isArray(hit.branches)||hit.branches.length!==2||!hit.branches.every(isBranch)
      ||!Array.isArray(hit.evidence_ids)||!hit.evidence_ids.every((id:unknown)=>typeof id==="string"&&!!id)) return null;
    const row=rows.find(r=>r.pillar===hit.natal_pillar)!;
    // Identity consistency only; do not recalculate any branch relation.
    if (hit.natal_branch!==row.branch
      ||[...hit.branches].sort().join("")!==[hourLayer.hour_branch,row.branch].sort().join("")
      ||row.hits.some(h=>h.relation_type===hit.relation_type)) return null;
    if (hit.relation_type==="six_harmony"&&hit.transformation_effectiveness_assessed!==false) return null;
    row.hits.push(hit);counts[hit.relation_type as Relation]++;
  }
  if ((Object.keys(counts) as Relation[]).some(k=>block.counts[k]!==counts[k])) return null;
  return rows;
}

export function HourNatalComparisons({day,flowYear,natal,hourLayer,evidence}: {day:any;flowYear:any;natal:any;hourLayer:any;evidence:Map<string,Source>}) {
  const rows=readObservation(day,flowYear,hourLayer).status==="valid"?readHourRows(natal,hourLayer):null;
  return <section className="daily-hour-natal" aria-label="时支与原局四柱">
    <h4>时支与原局四柱</h4>
    {!rows?<p>本次时支与原局对照事实未返回或不完整，暂不可核；不认作无命中。</p>:<>
      <p>已核对 4 组；仅展示已返回的六合、六害、六冲结构，不作效力或事件判断。</p>
      {rows.map(row=><div className="daily-hour-natal-row" data-hour-pillar={row.pillar} key={row.pillar}>
        <b>{pillarName[row.pillar]} · 时支 {hourLayer.hour_branch} ↔ 原局地支 {row.branch}</b>
        {row.hits.length===0?<p className="daily-hour-nohit">本组未命中已审配对。</p>:row.hits.map(hit=>{
          const refs=[...new Set(hit.evidence_ids)].map(id=>evidence.get(id)).filter((r):r is Source=>!!r);
          return <div data-hour-relation={hit.relation_type} key={hit.relation_type}>
            <p>{relationNames[hit.relation_type]}</p>
            {refs.length>0?<details><summary>本条原典依据（{refs.length}）</summary>{refs.map(ref=><blockquote key={ref.id}><b>{ref.title} · 证据等级 {ref.grade}</b><p>{ref.quote}{ref.excerpt?"（节选）":""}</p></blockquote>)}</details>
              :<p>本条未返回可核验的原典短引，不追加解释。</p>}
          </div>;
        })}
      </div>)}
    </>}
  </section>;
}
