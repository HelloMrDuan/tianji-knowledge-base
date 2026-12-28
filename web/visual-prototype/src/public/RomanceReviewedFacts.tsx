import { presentationSection } from "./presentation";
import "./romance-reviewed-facts.css";

// R10 and B9 are already-public facts, not a new rule engine. Validate all
// rendered rows against the same response and the submitted target year.
const PILLARS = {year:"年柱",month:"月柱",day:"日柱",hour:"时柱"} as const;
type Pillar = keyof typeof PILLARS;
const GROUPS = {stem_five_combinations:"天干五合",branch_six_harmonies:"地支六合",branch_six_harms:"地支六害",branch_six_clashes:"地支六冲",branch_triple_harmonies:"地支三合"} as const;
type Group = keyof typeof GROUPS;
const RELATIONS = {none:"未命中已审成对关系",six_harmony:"六合",harm:"六害",clash:"六冲"} as const;
type Relation = keyof typeof RELATIONS;
const STEMS="甲乙丙丁戊己庚辛壬癸", BRANCHES="子丑寅卯辰巳午未申酉戌亥";
const TEN_GODS=["比肩","劫财","食神","伤官","偏财","正财","七杀","正官","偏印","正印"];
type Data=Record<string,unknown>;
type Status="valid"|"missing"|"invalid";
type Checked<T>={status:Status;value:T|null};
type PillarValue={stem:string;branch:string;ganzhi:string};
type Chart=Record<Pillar,PillarValue>;
type Target={stem:string;branch:string;ganzhi:string;year:number};
type AnnualRow={pillar:Pillar;branch:string;relation:Relation;element:string|null;citations:string[]};
type NatalRow={members:{pillar:Pillar;symbol:string}[];element:string|null};
type SpouseRow={relation_type:Exclude<Relation,"none">;natal_branch:string;flow_branch:string;traditional_result_element?:string;evidence_ids:string[]};
type SpousePalace={natal_day_branch:string;target_year_branch:string;pairs_checked:1;relations:SpouseRow[]};
type Basis={target:string|null;natal:Checked<Pillar[]>;annual:Checked<boolean>};
type Presence={key:string;label:string;computed:boolean;detail:string};
type Citation={id:string;title:string;quote:string;grade:string;excerpt:boolean};
const rec=(v:unknown):v is Data=>!!v&&typeof v==="object"&&!Array.isArray(v);
const own=(o:object,key:unknown):key is string=>typeof key==="string"&&Object.hasOwn(o,key);
const sym=(v:unknown,alphabet:string):v is string=>typeof v==="string"&&v.length===1&&alphabet.includes(v);
const valid=<T,>(value:T):Checked<T>=>({status:"valid",value});
const missing=<T,>():Checked<T>=>({status:"missing",value:null});
const invalid=<T,>():Checked<T>=>({status:"invalid",value:null});
const keys=Object.keys(PILLARS) as Pillar[];
const isGanzhi=(stem:unknown,branch:unknown,ganzhi:unknown):boolean=>sym(stem,STEMS)&&sym(branch,BRANCHES)&&ganzhi===stem+branch&&STEMS.indexOf(stem)%2===BRANCHES.indexOf(branch)%2;
function readChart(raw:unknown):Chart|null {
 if(!Array.isArray(raw)||raw.length!==4)return null;
 const out:Partial<Chart>={};
 for(const p of raw){if(!rec(p)||!own(PILLARS,p.name)||Object.hasOwn(out,p.name)||!rec(p.stem)||!rec(p.branch)||!isGanzhi(p.stem.value,p.branch.value,p.ganzhi))return null;
  out[p.name as Pillar]={stem:p.stem.value as string,branch:p.branch.value as string,ganzhi:p.ganzhi as string};}
 return out as Chart;
}
function readTarget(raw:unknown,year:number):Target|null{
 if(!rec(raw)||raw.year!==year||!isGanzhi(raw.stem,raw.branch,raw.ganzhi))return null;
 return {year,stem:raw.stem as string,branch:raw.branch as string,ganzhi:raw.ganzhi as string};
}
function readElement(value:unknown,symbols:string[],allowDisputed:boolean):string|null{
 if(sym(value,"木火土金水"))return value;
 // Exact reviewed 午未 variant, never select either of the disputed elements.
 if(allowDisputed&&value==="火/土(有争议)"&&symbols.slice().sort().join("")===["午","未"].sort().join(""))return value;
 return null;
}
function readBasis(xianchi:unknown,activation:unknown,chart:Chart|null,target:Target|null,basis:"year_branch"|"day_branch"):Basis{
 const t=rec(xianchi)&&rec(xianchi.targets)&&sym(xianchi.targets[basis],BRANCHES)?xianchi.targets[basis] as string:null;
 let natal=missing<Pillar[]>(),annual=missing<boolean>();
 if(rec(xianchi)&&Object.hasOwn(xianchi,"natal_matches")){
  natal=invalid();
  if(t&&chart&&Array.isArray(xianchi.natal_matches)&&xianchi.natal_matches.every(r=>rec(r)&&["year_branch","day_branch"].includes(r.basis as string))){
   const rows=xianchi.natal_matches.filter(r=>r.basis===basis),positions:Pillar[]=[];
   let ok=true;
   for(const r of rows){
    if(!own(PILLARS,r.pillar)||r.target_branch!==t||chart[r.pillar as Pillar].branch!==t||positions.includes(r.pillar as Pillar)){ok=false;break;}
    positions.push(r.pillar as Pillar);
   }
   // Check completeness by identity only; never add missing rows or look up
   // a Xianchi target independently of the response.
   if(ok&&positions.length===keys.filter(p=>chart[p].branch===t).length)natal=valid(positions);
  }
 }
 if(rec(activation)&&Object.hasOwn(activation,basis+"_basis")){
  const r=activation[basis+"_basis"];
  annual=rec(r)&&t&&target&&r.target_branch===t&&r.target_year_branch===target.branch&&typeof r.matched==="boolean"&&r.matched===(target.branch===t)?valid(r.matched):invalid();
 }
 return {target:t,natal,annual};
}
function readNatal(raw:unknown,chart:Chart|null,approved:boolean):Checked<Record<Group,NatalRow[]>>{
 if(raw===undefined||!approved)return missing();
 if(!rec(raw)||!chart||!rec(raw.spouse_palace)||raw.spouse_palace.pillar!=="day"||raw.spouse_palace.day_branch!==chart.day.branch)return invalid();
 const result={} as Record<Group,NatalRow[]>;
 for(const group of Object.keys(GROUPS) as Group[]){
  const rows=raw[group];if(!Array.isArray(rows))return invalid();
  const out:NatalRow[]=[],seen=new Set<string>();
  for(const r of rows){
   if(!rec(r)||!Array.isArray(r.pillars))return invalid();
   const stem=group==="stem_five_combinations",symbols=stem?r.stems:r.branches,size=group==="branch_triple_harmonies"?3:2;
   if(r.pillars.length!==size||new Set(r.pillars).size!==size||!Array.isArray(symbols)||symbols.length!==size)return invalid();
   const members:NatalRow["members"]=[];
   for(let i=0;i<size;i++){
    const p=r.pillars[i];if(!own(PILLARS,p)||!sym(symbols[i],stem?STEMS:BRANCHES)||chart[p as Pillar][stem?"stem":"branch"]!==symbols[i])return invalid();
    members.push({pillar:p as Pillar,symbol:symbols[i]});
   }
   if(size===3&&new Set(symbols).size!==3)return invalid();
   const id=members.map(m=>m.pillar).sort().join(":");if(seen.has(id))return invalid();seen.add(id);
   const elemental=stem||group==="branch_six_harmonies"||group==="branch_triple_harmonies";
   const element=elemental?readElement(r.traditional_result_element,symbols,group==="branch_six_harmonies"):null;
   if(elemental&&!element||!elemental&&Object.hasOwn(r,"traditional_result_element"))return invalid();
   out.push({members,element});
  }
  result[group]=out;
 }
 return valid(result);
}
function readAnnual(raw:unknown,chart:Chart|null,target:Target|null,approved:boolean):Checked<AnnualRow[]>{
 if(raw===undefined||!approved)return missing();
 if(!rec(raw)||!chart||!target||raw.scope!=="reviewed_annual_branch_pairs_all_pillars"||raw.interpretation_allowed!==false||
    raw.flow_branch!==target.branch||raw.natal_branches_checked!==4||raw.pairs_checked!==4||!Array.isArray(raw.relations)||raw.relations.length!==4)return invalid();
 const result:AnnualRow[]=[],seen=new Set<Pillar>();
 for(const r of raw.relations){
  if(!rec(r)||!own(PILLARS,r.natal_pillar)||!own(RELATIONS,r.relation_type))return invalid();
  const pillar=r.natal_pillar as Pillar,kind=r.relation_type as Relation;
  if(seen.has(pillar)||r.natal_branch!==chart[pillar].branch||r.flow_branch!==target.branch)return invalid();
  seen.add(pillar);
  let element:string|null=null,citations:string[]=[];
  if(kind==="none"){
   if(["rule_id","evidence_ids","traditional_result_element","transformation_effectiveness_assessed","branches"].some(k=>Object.hasOwn(r,k)))return invalid();
  }else{
   if(!Array.isArray(r.branches)||r.branches.length!==2||r.branches[0]!==target.branch||r.branches[1]!==chart[pillar].branch)return invalid();
   if(r.evidence_ids!==undefined&&(!Array.isArray(r.evidence_ids)||!r.evidence_ids.every(id=>typeof id==="string"&&id.trim())))return invalid();
   citations=Array.isArray(r.evidence_ids)?[...new Set(r.evidence_ids as string[])]:[];
   if(kind==="six_harmony"){
    element=readElement(r.traditional_result_element,[target.branch,chart[pillar].branch],true);
    if(!element||r.transformation_effectiveness_assessed!==false)return invalid();
   } else if(Object.hasOwn(r,"traditional_result_element")||Object.hasOwn(r,"transformation_effectiveness_assessed"))return invalid();
  }
  result.push({pillar,branch:chart[pillar].branch,relation:kind,element,citations});
 }
 if(!rec(raw.counts)||Object.keys(raw.counts).some(k=>!["six_harmony","harm","clash"].includes(k)))return invalid();
 for(const kind of ["six_harmony","harm","clash"] as const){
  const n=raw.counts[kind]??0;if(!Number.isSafeInteger(n)||n!==result.filter(r=>r.relation===kind).length)return invalid();
 }
 return valid(keys.map(p=>result.find(r=>r.pillar===p)!));
}
// The same one-pair fact is rendered in three places. Check its identity,
// explicit count and boundary, and compare with the day row when the
// separately returned four-pillar block is valid. No relationship lookup
// or inference is performed here.
function readSpousePalace(raw:unknown,chart:Chart|null,target:Target|null,annual:Checked<AnnualRow[]>):Checked<SpousePalace>{
 if(raw===undefined||raw===null)return missing();
 if(!rec(raw)||!chart||!target||raw.pairs_checked!==1||raw.interpretation_allowed!==false||
    (raw.scope!==undefined&&raw.scope!=="reviewed_spouse_palace_day_branch_and_year_pairs")||
    raw.natal_day_branch!==chart.day.branch||raw.target_year_branch!==target.branch||
    !Array.isArray(raw.relations)||raw.relations.length>1)return invalid();
 const relations:SpouseRow[]=[];
 for(const r of raw.relations){
  if(!rec(r)||!own(RELATIONS,r.relation_type)||r.relation_type==="none"||
    r.natal_branch!==chart.day.branch||r.flow_branch!==target.branch||
    (r.natal_pillar!==undefined&&r.natal_pillar!=="day")||
    (r.branches!==undefined&&(!Array.isArray(r.branches)||r.branches.length!==2||
     r.branches[0]!==target.branch||r.branches[1]!==chart.day.branch)))return invalid();
  if(r.evidence_ids!==undefined&&(!Array.isArray(r.evidence_ids)||
     !r.evidence_ids.every(id=>typeof id==="string"&&id.trim())))return invalid();
  const kind=r.relation_type as SpouseRow["relation_type"];
  const row:SpouseRow={relation_type:kind,natal_branch:chart.day.branch,flow_branch:target.branch,
   evidence_ids:Array.isArray(r.evidence_ids)?[...new Set(r.evidence_ids as string[])]:[]};
  if(kind==="six_harmony"){
   const element=readElement(r.traditional_result_element,[target.branch,chart.day.branch],true);
   if(!element||(r.transformation_effectiveness_assessed!==undefined&&r.transformation_effectiveness_assessed!==false))return invalid();
   row.traditional_result_element=element;
  }else if(Object.hasOwn(r,"traditional_result_element")||Object.hasOwn(r,"transformation_effectiveness_assessed"))return invalid();
  relations.push(row);
 }
 const day=annual.value?.find(r=>r.pillar==="day");
 if(day&&(day.relation!==(relations[0]?.relation_type??"none")||day.element!==(relations[0]?.traditional_result_element??null)))return invalid();
 return valid({natal_day_branch:chart.day.branch,target_year_branch:target.branch,pairs_checked:1,relations});
}
export const spouseUnavailable=(status:Status)=>status==="missing"?"本次未返回日支配对结果，不作为未命中。":"日支配对结果无法核对，不作为未命中。";
function readPresence(raw:unknown,role:string,approved:boolean):Checked<Presence[]>{
 if(raw===undefined||!approved)return missing();
 if(!rec(raw)||raw.scope!=="strength_pattern_xiyong_dayun_presence_only"||typeof raw.note!=="string"||!raw.note.trim())return invalid();
 const labels={strength:"旺衰事实",pattern:"格局事实",xiyong:"喜用事实",dayun:"大运事实"} as const;
 const out:Presence[]=[];
 for(const key of Object.keys(labels) as (keyof typeof labels)[]){
  const r=raw[key];if(!rec(r)||typeof r.note!=="string"||!r.note.trim())return invalid();
  if(key==="dayun"){
   if(!["assembled","not_assembled"].includes(r.status as string)||r.status==="assembled"&&!["male","female"].includes(role))return invalid();
   out.push({key,label:labels[key],computed:r.status==="assembled",detail:r.status==="assembled"?"已计算（8 运序列）；本页不展开时间轴。":role?"已选传统口径，本次大运装配未返回结果。":"未选择传统口径，大运未计算。"});
  }else{
   if(!["computed","not_computed"].includes(r.status as string))return invalid();
   out.push({key,label:labels[key],computed:r.status==="computed",detail:r.status==="computed"?"本次已计算；本页仅报在场。":"本次未计算。"});
  }
 }
 return valid(out);
}
export function readRomanceReviewed(payload:unknown,year:number,role:string){
 const p=rec(payload)?payload:{},n=rec(p.natal)?p.natal:{},chart=readChart(n.pillars),target=readTarget(p.target_year,year);
 // Correct formal section IDs. Keep explicit raw structured facts and
 // avoid generic summary duplication or unqualified “合化” prose.
 const presentation=p.romance_presentation;
 const natalApproved=!!presentationSection(presentation,"natal_marriage_structure");
 const annualApproved=!!presentationSection(presentation,"dayun_liunian_linkage");
 const presenceApproved=!!presentationSection(presentation,"fact_linkage");
 const flow=rec(p.target_year)?p.target_year:{};
 const dayMaster=rec(n.day_master)?n.day_master.stem:null;
 const stemGod=flow.flow_stem_ten_god===undefined?missing<string>():
  annualApproved&&chart&&target&&dayMaster===chart.day.stem&&typeof flow.flow_stem_ten_god==="string"&&TEN_GODS.includes(flow.flow_stem_ten_god)&&
  (flow.stem_ten_god===undefined||flow.stem_ten_god===flow.flow_stem_ten_god)?valid(flow.flow_stem_ten_god):invalid<string>();
 const annual=readAnnual(p.annual_branch_relations,chart,target,annualApproved);
 return {target,stemGod,dayBranch:chart?.day.branch??null,yearBasis:readBasis(p.xianchi,p.target_year_activation,chart,target,"year_branch"),
  dayBasis:readBasis(p.xianchi,p.target_year_activation,chart,target,"day_branch"),
  natal:readNatal(p.natal_relations,chart,natalApproved),annual,
  spouse:readSpousePalace(p.spouse_palace_year_relations,chart,target,annual),
  presence:readPresence(p.fact_linkage,role,presenceApproved),role};
}
type Reviewed=ReturnType<typeof readRomanceReviewed>;
export const natalSignal=(basis:Basis)=>basis.natal.status==="valid"?(basis.natal.value!.length?"有结构命中":"未见结构命中"):basis.natal.status==="missing"?"未返回结构":"结构无法核对";
export const annualSignal=(basis:Basis)=>basis.annual.status==="valid"?(basis.annual.value?"命中目标支":"未命中目标支"):basis.annual.status==="missing"?"未返回激活事实":"激活事实无法核对";
export const natalPositions=(basis:Basis)=>basis.natal.value?.map(p=>PILLARS[p]).join("、")||"";
// Use arithmetic only for the two already-validated booleans, not a new lookup.
export function activationSummary(reviewed:Reviewed){
 const a=reviewed.yearBasis.annual,b=reviewed.dayBasis.annual;
 return a.status==="valid"&&b.status==="valid"?"两个基准中命中 "+(Number(a.value)+Number(b.value))+" 项":"年支、日支的激活事实未完整返回或无法核对";
}
const unavailable=(status:Status)=>status==="missing"?"本次未返回可核验的结构事实。":"本次返回格式异常，无法核对，不作为未命中。";

export function RomanceNatalReviewed({data}:{data:Reviewed}){
 return <section className="romance-reviewed" aria-label="原局已审关系查阅"><h3>原局已审关系查阅</h3>
 <p>仅查看本次返回的结构，传统配属不代表合化成立。原典见下方典籍依据，不补造逐行引文。</p>
 {data.natal.value?<div className="romance-reviewed-grid nata-grid">{(Object.keys(GROUPS) as Group[]).map(group=><article key={group} data-natal-group={group}>
  <h4>{GROUPS[group]} · {data.natal.value![group].length} 条</h4>
  {data.natal.value![group].length?data.natal.value![group].map((r,i)=><p key={i} data-natal-row="">{r.members.map(m=>PILLARS[m.pillar]+" "+m.symbol).join("、")}{r.element&&<small>传统配属：{r.element}（不判合化）</small>}</p>):<p>未命中本类已审结构。</p>}
 </article>)}</div>:<p role="note">{unavailable(data.natal.status)}</p>}
 </section>;
}
export function RomanceAnnualReviewed({data,evidenceById}:{data:Reviewed;evidenceById:Map<string,Citation>}){
 return <section className="romance-reviewed" aria-label="流年与原局四柱查阅"><h3>流年与原局四柱查阅</h3>
 <p>流年天干十神：{data.stemGod.value?data.stemGod.value+"（流年天干 "+data.target?.stem+"）":unavailable(data.stemGod.status)}</p>
 {data.annual.value?<><p>共核对 4 对；命中 {data.annual.value.filter(r=>r.relation!=="none").length} 对。只陈述结构事实，不推断婚恋。</p>
 <div className="romance-reviewed-grid annual-grid">{data.annual.value.map(row=>{
  const sources=row.citations.flatMap(id=>{const s=evidenceById.get(id);return s?.grade==="C"?[s]:[];});
  return <article key={row.pillar} data-annual-pillar={row.pillar} data-annual-relation={row.relation}>
   <h4>{PILLARS[row.pillar]} {row.branch} ↔ 流年 {data.target!.branch}</h4><p>{RELATIONS[row.relation]}</p>
   {row.element&&<p>传统配属：{row.element}（不判合化）</p>}
   {row.relation!=="none"&&(sources.length?<details><summary>查看对应古籍短引（{sources.length}）</summary>{sources.map(s=><blockquote key={s.id}><strong>{s.title} · C级</strong><p>{s.quote}{s.excerpt?"（节选）":""}</p></blockquote>)}{sources.length<row.citations.length&&<p>部分短引未返回。</p>}</details>:<p>未返回可核验的对应古籍短引。</p>)}
  </article>;
 })}</div></>:<p role="note">{unavailable(data.annual.status)}</p>}
 </section>;
}
export function RomancePresenceReviewed({data}:{data:Reviewed}){
 return <section className="romance-reviewed" aria-label="同次计算事实在场状态"><h3>同次计算事实在场状态</h3>
 <p>只报是否计算，不展示旺衰、格局、喜用或大运判断，不推断跨层效力。</p>
 {data.presence.value?<div className="romance-reviewed-grid presence-grid">{data.presence.value.map(v=><article key={v.key} data-presence={v.key}><h4>{v.label}</h4><p>{v.detail}</p></article>)}</div>:<p role="note">{unavailable(data.presence.status)}</p>}
 </section>;
}
