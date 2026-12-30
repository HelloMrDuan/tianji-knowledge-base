/** Read only the public, already executed Qimen bureau result. This is not a
 * bureau calculator: no date arithmetic, tables, solar-term or yuan derivation.
 * Public rule/evidence aliases are local to one response, never stable IDs. */
const VARIANT = "qfdk-exact-term-midnight-v2";
const TERMS = "立春 雨水 惊蛰 春分 清明 谷雨 立夏 小满 芒种 夏至 小暑 大暑 立秋 处暑 白露 秋分 寒露 霜降 立冬 小雪 大雪 冬至 小寒 大寒".split(" ");
const BRANCHES = [..."子丑寅卯辰巳午未申酉戌亥"];
const FIELD_KEYS = ["dun","bureau","yuan","solar_term","futou_branch"] as const;
export type BureauField = typeof FIELD_KEYS[number];
type Dict = Record<string, unknown>;
type Fact = { state: "available"; value: string | number } | { state: "missing" | "invalid" };
type Citation = { title: string; text: string; titleExcerpt: boolean; textExcerpt: boolean };
type Sources = { state: "confirmed"; citations: Citation[] } | { state: "unavailable" | "no_c" };
export type QimenBureauView = { facts: Record<BureauField,Fact>; sources: Sources } | null;
const object = (v: unknown): v is Dict => v !== null && typeof v === "object" && !Array.isArray(v);
const has = (r: Dict, key: string) => Object.hasOwn(r,key);
const textIn = (v: unknown, options: readonly string[]) => typeof v === "string" && options.includes(v);
const alias = (value: unknown, prefix: "R" | "E"): value is string =>
  typeof value === "string" && value.trim() === value && new RegExp("^"+prefix+"(?:0[1-9]|[1-9][0-9]+)$").test(value);
const excerpt = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0 && [...value].length <= 120;
const allowedGrades = ["A","B","C","D"];
const unavailable: Sources = { state: "unavailable" };

function field(chart: Dict, key: BureauField, valid: (v: unknown) => boolean): Fact {
  if(!has(chart,key)) return {state:"missing"};
  const value=chart[key];
  return valid(value) && (typeof value === "string" || typeof value === "number") ?
    {state:"available",value} : {state:"invalid"};
}
function solarTerm(chart: Dict, result: Dict): Fact {
  const fact=field(chart,"solar_term",v=>textIn(v,TERMS));
  if(fact.state!=="available") return fact;
  // Calendar envelopes are optional duplicates, not fallbacks. Never substitute
  // a missing chart value from another level, even if a calendar carries it.
  for(const calendar of [chart.calendar,result.calendar]){
    if(calendar===null||calendar===undefined)continue;
    if(!object(calendar)||(has(calendar,"solar_term")&&calendar.solar_term!==fact.value))return {state:"invalid"};
  }
  return fact;
}
function readSources(result: Dict): Sources {
  if(!Array.isArray(result.rule_matches)||!object(result.evidence)||!Array.isArray(result.trace))return unavailable;
  const rows=result.rule_matches;
  // This exact published variant executes five steps in the fixed order
  // calendar, bureau, earth, chiefs, plates, with one algorithm_selection
  // appended for the bureau step. Public trace only contains numbered steps;
  // use this contract and response-local aliases, not display titles or fixed IDs.
  if(rows.length!==6||!rows.every(object)||result.trace.length!==5||
     !result.trace.every((step,i)=>object(step)&&step.step==="计算步骤 "+String(i+1).padStart(2,"0")))return unavailable;
  const selected=rows.filter(row=>row.kind==="algorithm_selection");
  const executed=rows.filter(row=>row.kind==="executed_calculation");
  if(selected.length!==1||executed.length!==5||rows[5]!==selected[0]||rows.slice(0,5).some((row,i)=>row!==executed[i])||
     !executed.every(row=>row.matched===true&&alias(row.rule_id,"R"))||new Set(executed.map(row=>row.rule_id)).size!==5)return unavailable;
  const selection=selected[0],bureau=executed[1];
  if(selection.matched!==true||!alias(selection.rule_id,"R")||selection.rule_id!==bureau.rule_id||
     rows.filter(row=>row.kind==="executed_calculation"&&row.rule_id===selection.rule_id).length!==1)return unavailable;
  const ids=selection.evidence_ids, actualIds=bureau.evidence_ids;
  if(!Array.isArray(ids)||ids.length===0||!ids.every(id=>alias(id,"E"))||new Set(ids).size!==ids.length||
     !Array.isArray(actualIds)||actualIds.length!==ids.length||
     !actualIds.every((id,i)=>id===ids[i]))return unavailable;
  const citations:Citation[]=[];
  for(const id of ids){
    if(!has(result.evidence,id))return unavailable;
    const row=result.evidence[id];
    if(!object(row)||!textIn(row.evidence_level,allowedGrades))return unavailable;
    if(row.evidence_level!=="C")continue;
    if(!excerpt(row.classic_title)||!excerpt(row.original_text)||
       typeof row.classic_title_excerpt!=="boolean"||typeof row.original_text_excerpt!=="boolean")return unavailable;
    citations.push({ title:row.classic_title,text:row.original_text,titleExcerpt:row.classic_title_excerpt,textExcerpt:row.original_text_excerpt });
  }
  return citations.length?{state:"confirmed",citations}:{state:"no_c"};
}

export function readQimenBureauEvidence(value: unknown): QimenBureauView {
  if(!object(value)||value.domain!=="qimen"||value.variant!==VARIANT||value.mode!=="production"||
     value.deterministic!==true||value.explanation_status!=="disabled"||!object(value.chart))return null;
  const chart=value.chart;
  // Only when supplied: duplicated variant/ruleset must confirm the public envelope.
  if((has(chart,"variant")&&chart.variant!==VARIANT)||(has(chart,"ruleset")&&chart.ruleset!==VARIANT))return null;
  const facts:Record<BureauField,Fact>={
    dun:field(chart,"dun",v=>textIn(v,["阴","阳"])),
    bureau:field(chart,"bureau",v=>typeof v==="number"&&Number.isInteger(v)&&v>=1&&v<=9),
    yuan:field(chart,"yuan",v=>textIn(v,["上元","中元","下元"])),
    solar_term:solarTerm(chart,value),
    futou_branch:field(chart,"futou_branch",v=>textIn(v,BRANCHES)),
  };
  return {facts,sources:FIELD_KEYS.every(key=>facts[key].state==="available")?readSources(value):unavailable};
}
