/** Validate the identity and completeness of returned pair facts, never calculate a pair relation. */
export const annualPillars = ["year","month","day","hour"] as const;
export const annualRelationNames = {six_harmony:"六合",harm:"六害",clash:"六冲"} as const;
type Pillar = typeof annualPillars[number];
type Relation = keyof typeof annualRelationNames;
type Hit = {relation_type:Relation; natal_pillar:Pillar; flow_branch:string; natal_branch:string; branches:string[]; rule_id?:string; evidence_ids?:string[]};
type Row = {pillar:Pillar; branch:string; hits:Hit[]};
type Complete = {flow:string; rows:Row[]; total:number};
const stems="甲乙丙丁戊己庚辛壬癸", branches="子丑寅卯辰巳午未申酉戌亥";
const branch=(v:unknown):v is string=>typeof v==="string"&&v.length===1&&branches.includes(v);
const stem=(v:unknown):v is string=>typeof v==="string"&&v.length===1&&stems.includes(v);
const relation=(v:unknown):v is Relation=>typeof v==="string"&&Object.hasOwn(annualRelationNames,v);
const pillar=(v:unknown):v is Pillar=>typeof v==="string"&&(annualPillars as readonly string[]).includes(v);
export function readAnnualBranchRows(annual:any,natal:any,block:any,targetYear:number):Complete|null {
  return annual?.year===targetYear ? readReturnedBranchRows(annual,natal,block) : null;
}
/** Daily uses the same backend _annual_branch_structure, bound to the returned day. */
export function readDailyBranchRows(day:any,natal:any,block:any,targetDate:string):Complete|null {
  return typeof targetDate==="string" && /^\d{4}-\d{2}-\d{2}$/.test(targetDate) && day?.date===targetDate
    ? readReturnedBranchRows(day,natal,block) : null;
}
function readReturnedBranchRows(annual:any,natal:any,block:any):Complete|null {
  if(!annual||!stem(annual.stem)||!branch(annual.branch)||annual.ganzhi!==annual.stem+annual.branch||
     !block||block.flow_branch!==annual.branch||block.interpretation_allowed!==false||block.evaluated_pairs!==4||
     !Array.isArray(block.natal_branches_checked)||block.natal_branches_checked.length!==4||
     !Array.isArray(natal?.pillars)||natal.pillars.length!==4||!Array.isArray(block.hits)||
     !block.counts||typeof block.counts!=="object"||Object.keys(block.counts).length!==3||
     !Array.isArray(block.rule_ids)||block.rule_ids.length!==3||new Set(block.rule_ids).size!==3||
     !block.rule_ids.every((id:unknown)=>typeof id==="string"&&!!id.trim())) return null;
  const rows:Row[]=[];
  for(const name of annualPillars) {
    const chart=natal.pillars.filter((p:any)=>p?.name===name);
    const checked=block.natal_branches_checked.filter((p:any)=>p?.pillar===name);
    if(chart.length!==1||checked.length!==1||!branch(checked[0].branch)||chart[0]?.branch?.value!==checked[0].branch||
       typeof chart[0].ganzhi!=="string"||chart[0].ganzhi.length!==2||!stem(chart[0].ganzhi[0])||chart[0].ganzhi[1]!==checked[0].branch||
       (chart[0].stem?.value!=null&&chart[0].stem.value!==chart[0].ganzhi[0])) return null;
    rows.push({pillar:name,branch:checked[0].branch,hits:[]});
  }
  const counts={six_harmony:0,harm:0,clash:0};
  const rulesByKind=new Map<Relation,string>();
  for(const hit of block.hits) {
    if(!hit||!pillar(hit.natal_pillar)||!relation(hit.relation_type)||hit.flow_branch!==block.flow_branch||
      !Array.isArray(hit.branches)||hit.branches.length!==2||
      hit.branches[0]!==block.flow_branch||typeof hit.rule_id!=="string"||!block.rule_ids.includes(hit.rule_id)||
      (hit.relation_type==="six_harmony"&&hit.transformation_effectiveness_assessed!==false)) return null;
    const previousRule=rulesByKind.get(hit.relation_type);
    if((previousRule&&previousRule!==hit.rule_id)||[...rulesByKind].some(([kind,id])=>kind!==hit.relation_type&&id===hit.rule_id)) return null;
    rulesByKind.set(hit.relation_type,hit.rule_id);
    const row=rows.find(r=>r.pillar===hit.natal_pillar)!;
    if(hit.natal_branch!==row.branch||hit.branches[1]!==row.branch||row.hits.some(h=>h.relation_type===hit.relation_type)) return null;
    // A missing public quote is distinct from a missing structural fact. The
    // existing evidence renderer will state that absence, not invent a quote.
    const ids=Array.isArray(hit.evidence_ids)&&hit.evidence_ids.every((id:unknown)=>typeof id==="string"&&!!id.trim())
      ? [...new Set<string>(hit.evidence_ids)] : [];
    row.hits.push({relation_type:hit.relation_type,natal_pillar:hit.natal_pillar,flow_branch:hit.flow_branch,
      natal_branch:hit.natal_branch,branches:hit.branches,rule_id:hit.rule_id,evidence_ids:ids});
    counts[hit.relation_type as Relation]++;
  }
  if((Object.keys(counts) as Relation[]).some(k=>block.counts[k]!==counts[k])) return null;
  return {flow:block.flow_branch,rows,total:block.hits.length};
}
