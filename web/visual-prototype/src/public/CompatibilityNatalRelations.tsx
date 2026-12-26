import "./compatibility-natal-relations.css";

const order = ["year","month","day","hour"] as const;
type Pillar = typeof order[number];
const labels:Record<Pillar,string> = {year:"年柱",month:"月柱",day:"日柱",hour:"时柱"};
const groups = [
  {key:"stem_five_combinations",label:"天干五合",field:"stems",element:true},
  {key:"branch_six_harmonies",label:"地支六合",field:"branches",element:true},
  {key:"branch_six_harms",label:"地支六害",field:"branches",element:false},
  {key:"branch_six_clashes",label:"地支六冲",field:"branches",element:false},
] as const;
type Group = typeof groups[number];
type Row = {pillars:[Pillar,Pillar];values:[string,string];element?:string};
type GroupView = {status:"provided";rows:Row[]}|{status:"missing"}|{status:"invalid"};
const stems="甲乙丙丁戊己庚辛壬癸",branches="子丑寅卯辰巳午未申酉戌亥";
function object(value:unknown):value is Record<string,unknown>{
  return !!value&&typeof value==="object"&&!Array.isArray(value);
}
function pillar(value:unknown):value is Pillar{
  return typeof value==="string"&&order.includes(value as Pillar);
}
function ownAxis(pillars:unknown):Record<Pillar,string>|null{
  if(!Array.isArray(pillars)||pillars.length!==4)return null;
  const result={} as Record<Pillar,string>;
  for(const name of order){
    const matches=pillars.filter(p=>object(p)&&p.name===name);
    if(matches.length!==1)return null;
    const row=matches[0],g=row.ganzhi;
    if(typeof g!=="string"||g.length!==2)return null;
    const si=stems.indexOf(g[0]),bi=branches.indexOf(g[1]);
    if(si<0||bi<0||si%2!==bi%2)return null;
    if(row.stem!==undefined&&(!object(row.stem)||row.stem.value!==g[0]))return null;
    if(row.branch!==undefined&&(!object(row.branch)||row.branch.value!==g[1]))return null;
    result[name]=g;
  }
  return result;
}
// Only verify the shape and that each returned pair matches its own
// person's returned pillars. No relation tables, inference or re-computation.
function groupView(block:unknown,group:Group,axis:Record<Pillar,string>|null):GroupView{
  if(block===null||block===undefined)return {status:"missing"};
  if(!object(block))return {status:"invalid"};
  if(block.status==="not_provided"){
    return groups.some(g=>Object.hasOwn(block,g.key))?{status:"invalid"}:{status:"missing"};
  }
  if(Object.hasOwn(block,"status"))return {status:"invalid"};
  if(!Object.hasOwn(block,group.key))return {status:"missing"};
  const entries=block[group.key];
  if(!Array.isArray(entries)||!axis)return {status:"invalid"};
  const rows:Row[]=[],seen=new Set<string>();
  for(const entry of entries){
    if(!object(entry))return {status:"invalid"};
    const ps=entry.pillars,values=entry[group.field],element=entry.traditional_result_element;
    if(!Array.isArray(ps)||ps.length!==2||!pillar(ps[0])||!pillar(ps[1])||ps[0]===ps[1])return {status:"invalid"};
    if(!Array.isArray(values)||values.length!==2)return {status:"invalid"};
    const index=group.field==="stems"?0:1;
    if(values[0]!==axis[ps[0]][index]||values[1]!==axis[ps[1]][index])return {status:"invalid"};
    if(group.element?(typeof element!=="string"||!["木","火","土","金","水"].includes(element)):element!==undefined)return {status:"invalid"};
    const key=[...ps].sort().join(":");
    if(seen.has(key))return {status:"invalid"};
    seen.add(key);
    rows.push({pillars:[ps[0],ps[1]],values:[values[0],values[1]],...(group.element?{element:element as string}:{})});
  }
  return {status:"provided",rows};
}
type Citation={id:string;title:string;quote:string;excerpt:boolean};
function combinedEvidence(matrix:unknown,evidence:unknown):{refs:Citation[];partial:boolean}{
  const none={refs:[],partial:false};
  if(!Array.isArray(matrix)||!object(evidence))return none;
  const matches=matrix.filter(item=>object(item)&&item.id==="cross-pillar-relation-matrix");
  if(matches.length!==1)return none;
  const row=matches[0],rules=row.derived_from_rule_ids,ids=row.evidence_ids;
  // This aggregate is the declaration shared by the four reviewed tables,
  // not proof that an individual natal row has its own source citation.
  if(row.scope!=="cross"||row.interpretation_allowed!==false||!Array.isArray(rules)||
    rules.length!==4||new Set(rules).size!==4||!rules.every(x=>typeof x==="string"&&/^R[0-9]+$/.test(x))||
    !Array.isArray(ids)||new Set(ids).size!==ids.length||!ids.every(x=>typeof x==="string"&&/^E[0-9]+$/.test(x)))return none;
  const refs:Citation[]=[];
  for(const id of ids){
    const raw=evidence[id];
    if(!object(raw)||raw.evidence_level!=="C"||typeof raw.classic_title!=="string"||!raw.classic_title.trim()||
       typeof raw.original_text!=="string"||!raw.original_text.trim()||
       [...raw.classic_title].length>120||[...raw.original_text].length>120)continue;
    refs.push({id,title:raw.classic_title,quote:raw.original_text,excerpt:raw.classic_title_excerpt===true||raw.original_text_excerpt===true});
  }
  return {refs,partial:refs.length<ids.length};
}
export function CompatibilityNatalRelations({natal,personA,personB,names,matrix,evidence}:{
  natal:unknown;personA:unknown;personB:unknown;names:{a:string;b:string};matrix:unknown;evidence:unknown;
}){
  const bound=combinedEvidence(matrix,evidence);
  return <section className="compat-section compat-natal-section" data-report-section="双方各自原局关系" aria-label="双方各自原局关系">
    <h2>双方各自原局关系</h2>
    <p className="compat-natal-note">以下逐条转录两人各自四柱之内的已审关系，不是两人之间的跨柱关系。传统配属仅为查表字段，不裁定合化、吉凶或关系质量。</p>
    <div className="compat-natal-people">
      {([{id:"a",label:"A 方",name:names.a,pillars:personA},{id:"b",label:"B 方",name:names.b,pillars:personB}] as const).map(person=>{
        const axis=ownAxis(person.pillars),block=object(natal)?natal["person_"+person.id]:natal;
        return <article key={person.id} data-natal-person={person.id} className="compat-natal-person">
          <h3>{person.label} · {person.name}</h3>
          {groups.map(group=>{
            const view=groupView(block,group,axis);
            return <div key={group.key} data-natal-group={group.key} className="compat-natal-group">
              <h4>{group.label}</h4>
              {view.status==="missing"?<p data-natal-state="missing">本次未提供本组已审关系。</p>:
               view.status==="invalid"?<p data-natal-state="invalid">本组数据无法核验，不作命中判断。</p>:
               view.rows.length?<ul data-natal-state="hits">{view.rows.map((row,index)=><li key={index} data-natal-row>
                 <span>{labels[row.pillars[0]]} {row.values[0]} · {labels[row.pillars[1]]} {row.values[1]}</span>
                 {row.element&&<small>传统配属：{row.element}（不裁定合化）</small>}
               </li>)}</ul>:<p data-natal-state="empty">本次已提供，本组已审结构未命中。</p>}
            </div>;
          })}
        </article>;
      })}
    </div>
    <div className="compat-natal-sources" aria-label="四类结构规则共用古籍依据">
      <p>古籍依据取自本次关系矩阵四类规则的共用来源，不是任何一方或某一条原局关系的独立引文。</p>
      {bound.refs.length?<details>
        <summary>查看四类结构规则共用古籍依据（{bound.refs.length} 条）</summary>
        {bound.refs.map(ref=><blockquote key={ref.id}><strong>{ref.title} · C</strong><p>{ref.quote}</p>{ref.excerpt&&<small>节选</small>}</blockquote>)}
        {bound.partial&&<p>部分共用来源未返回可核验短引。</p>}
      </details>:<p>本次未返回可核验的共用古籍短引。</p>}
    </div>
  </section>;
}
