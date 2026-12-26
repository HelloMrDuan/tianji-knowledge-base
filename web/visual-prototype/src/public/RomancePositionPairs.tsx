import "./romance-position-pairs.css";

const pillarLabels:Record<string,string>={year:"年柱",month:"月柱",day:"日柱",hour:"时柱"};
const relationLabels:Record<string,string>={same_stem:"天干相同",same_branch:"地支相同",six_harmony:"六合",harm:"六害",clash:"六冲"};
type Citation={id:string;title:string;quote:string;grade:string;excerpt:boolean};
type Position={key:string;kind:"visible"|"hidden";pillar:string;stem:string;branch:string;tenGod:string;hits:any[]};
type PositionResult={positions:Position[];visibleCount:number;hiddenCount:number;pairCount:number;target:{year:number;stem:string;branch:string;ganzhi:string}};
const stems="甲乙丙丁戊己庚辛壬癸",branches="子丑寅卯辰巳午未申酉戌亥";
const validSymbol=(value:unknown,alphabet:string):value is string=>typeof value==="string"&&value.length===1&&alphabet.includes(value);
const key=(kind:string,pillar:string,stem:string,tenGod:string)=>[kind,pillar,stem,tenGod].join(":");
// Join the backend's already returned candidate positions and pairing facts.
// Absence of a hit is meaningful for an individual position only when its
// complete reviewed block and same-response chart are internally consistent.
// No calculation of whether a pair forms a traditional relation is done here.
export function readRomancePositions(block:any,pillars:unknown,role:string,year:number,flowYear:any):PositionResult|null {
 if(!block||block.scope!=="reviewed_spouse_star_positions_and_year_pairs"||block.interpretation_allowed!==false||
    block.role_basis!=="user_selected_traditional_lens"||!["male","female"].includes(role)||block.traditional_role!==role||
    !Array.isArray(block.candidate_ten_gods)||!block.candidate_ten_gods.length||
    !Array.isArray(block.candidate_positions?.visible)||!Array.isArray(block.candidate_positions?.hidden)||!Array.isArray(block.pairings)||!Array.isArray(pillars))return null;
 const t=block.target_year;
 if(!t||t.year!==year||!validSymbol(t.stem,stems)||!validSymbol(t.branch,branches)||t.ganzhi!==t.stem+t.branch||
    flowYear?.year!==year||flowYear?.ganzhi!==t.ganzhi||(flowYear.branch!==undefined&&flowYear.branch!==t.branch)||(flowYear.stem!==undefined&&flowYear.stem!==t.stem))return null;
 const out:Position[]=[],byKey=new Map<string,Position>();
 for(const kind of ["visible","hidden"] as const)for(const row of block.candidate_positions[kind]){
   if(!row||!Object.hasOwn(pillarLabels,row.pillar)||!validSymbol(row.stem,stems)||typeof row.ten_god!=="string"||!block.candidate_ten_gods.includes(row.ten_god))return null;
   const matches=pillars.filter(p=>p?.name===row.pillar);if(matches.length!==1)return null;
   const p=matches[0],g=p.ganzhi;
   if(typeof g!=="string"||g.length!==2||!validSymbol(g[0],stems)||!validSymbol(g[1],branches)||stems.indexOf(g[0])%2!==branches.indexOf(g[1])%2)return null;
   if(p.stem?.value!==undefined&&p.stem.value!==g[0]||p.branch?.value!==undefined&&p.branch.value!==g[1])return null;
   if(kind==="visible"&&(row.stem!==g[0]||(p.stem?.ten_god!==undefined&&p.stem.ten_god!==row.ten_god)))return null;
   if(kind==="hidden"&&(row.branch!==g[1]||!Array.isArray(p.branch?.hidden_stems)||!p.branch.hidden_stems.some((h:any)=>h?.stem===row.stem&&h?.ten_god===row.ten_god)))return null;
   const id=key(kind,row.pillar,row.stem,row.ten_god);if(byKey.has(id))return null;
   const position:Position={key:id,kind,pillar:row.pillar,branch:g[1],stem:row.stem,tenGod:row.ten_god,hits:[]};
   byKey.set(id,position);out.push(position);
 }
 if(block.pairs_checked!==out.length||block.pairing_state!==(out.length===0?"no_candidates":block.pairings.length?"paired":"no_pair_hits"))return null;
 const known=new Set<string>();
 for(const hit of block.pairings){
   if(!hit||!Object.hasOwn(relationLabels,hit.relation))return null;
   const id=key(hit.position_kind,hit.pillar,hit.stem,hit.ten_god),pos=byKey.get(id);if(!pos||hit.branch!==pos.branch)return null;
   if(hit.relation==="same_stem"&&hit.stem!==t.stem||hit.relation==="same_branch"&&hit.branch!==t.branch)return null;
   const unique=id+":"+hit.relation;if(known.has(unique))return null;
   known.add(unique);pos.hits.push(hit);
 }
 return {positions:out,visibleCount:block.candidate_positions.visible.length,hiddenCount:block.candidate_positions.hidden.length,pairCount:block.pairings.length,target:t};
}
export function RomancePositionPairs({data,evidenceById}:{data:PositionResult;evidenceById:Map<string,Citation>}) {
 if(!data.positions.length)return <p className="romance-position-empty">所选传统口径下，原局显干与藏干中未见候选十神位置。此处不推断现实婚恋。</p>;
 return <div className="romance-position-list" aria-label="逐位查看候选及配对">
   <p className="romance-position-intro">按候选位置逐一核对本次流年：天干、地支同一性及已审六合、六害、六冲。无命中不代表配偶星或婚恋缺失。</p>
   {data.positions.map(pos=><article className="romance-position-card" key={pos.key} data-position-key={pos.key} data-position-kind={pos.kind} data-pillar={pos.pillar} data-stem={pos.stem}>
     <header><strong>{pillarLabels[pos.pillar]}{pos.kind==="hidden"?"藏干":"显干"} {pos.stem}（{pos.tenGod}）</strong><span>所在柱地支 {pos.branch}</span></header>
     {pos.hits.length?<div className="romance-position-matches">
       <p className="romance-position-status">本位置返回 {pos.hits.length} 项配对事实</p>
       {pos.hits.map(hit=>{
         const ids=Array.isArray(hit.evidence_ids)?[...new Set<string>(hit.evidence_ids.filter((id:unknown):id is string=>typeof id==="string"))]:[];
         const linked=ids.flatMap(id=>{const item=evidenceById.get(id);return item?[item]:[];});
         return <div className="romance-position-hit" key={hit.relation} data-relation={hit.relation}>
           <strong>{relationLabels[hit.relation]}</strong>
           <span>{hit.relation==="same_stem"?`原局天干 ${pos.stem} ↔ 流年天干 ${data.target.stem}`:`原局地支 ${pos.branch} ↔ 流年地支 ${data.target.branch}`}</span>
           {hit.relation==="six_harmony"&&typeof hit.traditional_result_element==="string"&&hit.traditional_result_element&&<small>传统合化结果五行：{hit.traditional_result_element}（合化效力未评估）</small>}
           {linked.length?<details><summary>查看对应古籍短引（{linked.length}）</summary>{linked.map(ref=><blockquote key={ref.id}><b>{ref.title} · {ref.grade}</b><p>{ref.quote}{ref.excerpt?"（节选）":""}</p></blockquote>)}</details>:<p className="romance-position-unavailable">缺少可核验的短引，不追加推断。</p>}
         </div>;
       })}
     </div>:<p className="romance-position-nohit">本位置未命中已审配对；不是婚恋结果判断。</p>}
   </article>)}
 </div>;
}
