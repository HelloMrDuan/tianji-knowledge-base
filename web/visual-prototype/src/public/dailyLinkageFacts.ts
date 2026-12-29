/** Daily context is presentation-only: validate identities and returned facts, never calculate a relation. */
const stems="甲乙丙丁戊己庚辛壬癸", branches="子丑寅卯辰巳午未申酉戌亥", elements="木火土金水";
const one=(value:unknown,set:string):value is string=>typeof value==="string"&&value.length===1&&set.includes(value);
const stem=(v:unknown):v is string=>one(v,stems);
const branch=(v:unknown):v is string=>one(v,branches);
const element=(v:unknown):v is string=>one(v,elements);
const relationNames={six_harmony:"六合",harm:"六害",clash:"六冲"} as const;
type Kind=keyof typeof relationNames;
const relation=(v:unknown):v is Kind=>typeof v==="string"&&Object.hasOwn(relationNames,v);
type StemPair={same:boolean; combination:boolean; text:string};
type BranchPair={kind:Kind;text:string};
type PairBasis={rules:Record<Kind,string>;evidence:ReadonlySet<string>};
/** _annual_branch_structure returns the three reviewed rule IDs in fixed
 * six_harmony, harm, clash order. Public projection replaces them with
 * response-local aliases, preserving list order. Never match private IDs or
 * assume any particular R01/R02/R03 value; validate this response's registry. */
export function readDailyPairBasis(block:any,evidence:unknown):PairBasis|null {
  if(block?.evaluated_pairs!==4||block.interpretation_allowed!==false||
    !Array.isArray(block.rule_ids)||block.rule_ids.length!==3||new Set(block.rule_ids).size!==3||
    !block.rule_ids.every((id:unknown)=>typeof id==="string"&&/^R\d{2,}$/.test(id))||
    !Array.isArray(block.evidence_ids)||!block.evidence_ids.length||new Set(block.evidence_ids).size!==block.evidence_ids.length||
    !evidence||typeof evidence!=="object"||Array.isArray(evidence)||
    !block.evidence_ids.every((id:unknown)=>typeof id==="string"&&/^E\d{2,}$/.test(id)&&Object.hasOwn(evidence,id)))return null;
  return {rules:{six_harmony:block.rule_ids[0],harm:block.rule_ids[1],clash:block.rule_ids[2]},evidence:new Set<string>(block.evidence_ids)};
}

export const unverifiedPair="对照资料未返回或不完整，暂不可核对。";
function validGanzhi(v:any):boolean {
  return v!=null&&stem(v.stem)&&branch(v.branch)&&v.ganzhi===v.stem+v.branch;
}
export function readDailyStemPair(pair:any,left:unknown,right:unknown):StemPair|null {
  const c=pair?.five_combination;
  if(!stem(left)||!stem(right)||!pair||pair.day_stem!==left||pair.flow_stem!==right||
    typeof pair.same_stem!=="boolean"||pair.same_stem!==(left===right)||!c||
    typeof c.matched!=="boolean"||!Array.isArray(c.stems)||c.stems.length!==2||
    c.stems[0]!==left||c.stems[1]!==right||c.transformation_effectiveness_assessed!==false||c.rule_id!==null||
    (c.matched?(!element(c.traditional_result_element)||pair.same_stem):c.traditional_result_element!==null)) return null;
  return {same:pair.same_stem,combination:c.matched,text:`${left} ↔ ${right}：${pair.same_stem?"同干":c.matched?`五合结构：${left}${right}合，传统配属化${c.traditional_result_element}；成化与否未评估。`:"无五合、无同干"}`};
}
// Existing reviewed contract preserves 午未的火/土异说 as one exact
// string; treating it as a malformed one-element value hides a real fact.
// Check the returned scope without calculating any pair or choosing a result.
const disputedHarmonyElement="火/土(有争议)";
function validHarmonyElement(value:unknown,left:string,right:string):boolean {
  const disputed=(left==="午"&&right==="未")||(left==="未"&&right==="午");
  return disputed?value===disputedHarmonyElement:element(value);
}
export function readDailyPairHits(hits:any,left:unknown,right:unknown,basis:PairBasis|null):BranchPair[]|null {
  if(!basis||!branch(left)||!branch(right)||!Array.isArray(hits))return null;
  const out:BranchPair[]=[];
  for(const hit of hits){
    const kind:unknown=hit?.relation_type;
    if(!hit||!relation(kind)||hit.day_branch!==left||hit.flow_branch!==right||
      !Array.isArray(hit.branches)||hit.branches.length!==2||hit.branches[0]!==left||hit.branches[1]!==right||
      hit.rule_id!==basis.rules[kind]||!Array.isArray(hit.evidence_ids)||!hit.evidence_ids.length||
      new Set(hit.evidence_ids).size!==hit.evidence_ids.length||
      hit.evidence_ids.some((id:unknown)=>typeof id!=="string"||!basis.evidence.has(id))||
      out.some(row=>row.kind===kind)||
      (kind==="six_harmony"&&(!validHarmonyElement(hit.traditional_result_element,left,right)||hit.transformation_effectiveness_assessed!==false)))return null;
    out.push({kind,text:relationNames[kind]+(kind==="six_harmony"?`（传统配属${hit.traditional_result_element===disputedHarmonyElement?"：":"化"}${hit.traditional_result_element}；成化与否未评估）`:"")});
  }
  return out;
}
export function stemPairText(pair:any,left:unknown,right:unknown):string {
  return readDailyStemPair(pair,left,right)?.text??unverifiedPair;
}
export function branchPairText(hits:any,left:unknown,right:unknown,basis:PairBasis|null):string {
  const read=readDailyPairHits(hits,left,right,basis);
  return read===null?unverifiedPair:`${left} ↔ ${right}：${read.length?read.map(row=>row.text).join("、"):"无命中配对"}`;
}
type PeriodRow={index:number;ganzhi:string;stemText:string;branchText:string;hasHit:boolean};
/** Public daily is roleless; if a listed contract is ever supplied, it is accepted only as an entire eight-row fact list. */
export function readDailyDayunRows(day:any,linkage:any,basis:PairBasis|null):PeriodRow[]|null {
  if(!validGanzhi(day)||linkage?.status!=="listed"||linkage.current_period!=="not_determined"||
    !Array.isArray(linkage.periods)||linkage.periods.length!==8)return null;
  const rows:PeriodRow[]=[];
  for(let i=0;i<8;i++){
    const row=linkage.periods[i];
    if(!validGanzhi(row)||row.period_index!==i+1||rows.some(item=>item.ganzhi===row.ganzhi))return null;
    const s=readDailyStemPair(row.stem_pair,day.stem,row.stem);
    const b=readDailyPairHits(row.branch_pair_hits,day.branch,row.branch,basis);
    if(s===null||b===null)return null;
    rows.push({index:i+1,ganzhi:row.ganzhi,stemText:s.text,branchText:branchPairText(row.branch_pair_hits,day.branch,row.branch,basis),hasHit:s.same||s.combination||b.length>0});
  }
  return rows;
}
type ActivationKey="year_branch_basis"|"day_branch_basis";
type XianchiRow={key:ActivationKey;label:string;target:string;actual:string;matched:boolean}|{key:ActivationKey;label:string;target:null;actual:null;matched:null};
/** The backend checks the two target branches separately. Missing facts never become a negative hit. */
export function readDailyXianchi(day:any,xianchi:any,date:string):{rows:XianchiRow[];known:number;total:number}{
  const specs=[["year_branch_basis","year_branch","年支基准"],["day_branch_basis","day_branch","日支基准"]] as const;
  const rows:XianchiRow[]=specs.map(([key,targetKey,label])=>{
    const item=xianchi?.target_day_activation?.[key];
    const fixed=xianchi?.targets?.[targetKey];
    if(validGanzhi(day)&&day.date===date&&xianchi?.basis_policy==="year_and_day_reported_separately"&&
      branch(fixed)&&item?.target_branch===fixed&&item.target_day_branch===day.branch&&
      typeof item.matched==="boolean"&&item.matched===(fixed===day.branch)){
      return {key,label,target:fixed,actual:day.branch,matched:item.matched};
    }
    return {key,label,target:null,actual:null,matched:null};
  });
  return {rows,known:rows.filter(row=>row.matched!==null).length,total:rows.filter(row=>row.matched===true).length};
}
