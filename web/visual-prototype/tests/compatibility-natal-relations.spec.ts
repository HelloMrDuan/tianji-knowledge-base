import {test,expect,type Page} from "@playwright/test";
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
const fixtures=JSON.parse(readFileSync(fileURLToPath(new URL("./fixtures/tj031105-compatibility-natal.json",import.meta.url)),"utf8"));
const keys=["stem_five_combinations","branch_six_harmonies","branch_six_harms","branch_six_clashes"];
const labels:Record<string,string>={year:"年柱",month:"月柱",day:"日柱",hour:"时柱"};
const chartInputs=[["2024-02-11","16:27"],["1995-06-15","08:30"]];
function natal(body:any){return body.result.compatibility_presentation.sections.find((s:any)=>s.id==="relations").facts.natal_relations;}
function aggregate(body:any){return body.result.relation_evidence_matrix.find((m:any)=>m.id==="cross-pillar-relation-matrix");}
async function enter(page:Page,reverse=false){
 for(let i=0;i<2;i++){
  const input=chartInputs[reverse?1-i:i];
  await page.getByLabel("出生日期",{exact:true}).nth(i).fill(input[0]);
  await page.getByLabel("出生时间",{exact:true}).nth(i).fill(input[1]);
 }
}
async function submit(page:Page){
 await page.getByRole("button",{name:"生成双人结构",exact:true}).click();
 await expect(page.locator(".compat-result")).toBeVisible();
 return page.locator(".compat-natal-section");
}
for(const theme of ["night","paper"]){
 test(`reviewed own-chart rows, mirror, citations, and geometry (${theme})`,async({page})=>{
  test.setTimeout(60000);
  let reverse=false;const requests:any[]=[],unexpected:string[]=[];
  await page.addInitScript(t=>localStorage.setItem("tianji.theme",t),theme);
  await page.route("**/api/**",r=>{
   const path=new URL(r.request().url()).pathname;
   if(path==="/api/v1/ai/status")return r.fulfill({json:{ai_enabled:false}});
   if(path==="/api/v1/scenarios/public"){requests.push(r.request().postDataJSON());return r.fulfill({json:fixtures[reverse?"ba":"ab"]});}
   unexpected.push(path);return r.abort();
  });
  await page.setViewportSize({width:390,height:844});await page.goto("/compatibility-structure");
  await expect(page.locator("html")).toHaveAttribute("data-theme",theme);
  for(const swap of [false,true]){
   reverse=swap;await enter(page,swap);
   if(swap)await expect(page.locator(".compat-natal-section")).toHaveCount(0);
   const section=await submit(page),body=fixtures[swap?"ba":"ab"];
   await expect(section).toBeVisible();
   const report=page.getByRole("table",{name:"双方四柱逐柱对照",exact:true});
   await expect(report.locator("tbody button")).toHaveCount(16);
   expect(requests).toHaveLength(swap?2:1);
   expect(requests.at(-1)).toEqual({scenario_id:"compatibility",input:{
    person_a_birth_value:chartInputs[swap?1:0][0]+"T"+chartInputs[swap?1:0][1]+":00+08:00",
    person_b_birth_value:chartInputs[swap?0:1][0]+"T"+chartInputs[swap?0:1][1]+":00+08:00",
    person_a_zone:"Asia/Shanghai",person_b_zone:"Asia/Shanghai"}});
   for(const mode of ["public","pro"]){
    if(mode==="pro")await page.getByTestId("dual-layer-toggle").getByRole("tab",{name:"专业详解"}).click();
    else if(await page.getByTestId("dual-layer-toggle").getAttribute("data-mode")!=="public")await page.getByTestId("dual-layer-toggle").getByRole("tab",{name:"大众解读"}).click();
    await expect(page.getByTestId("dual-layer-toggle")).toHaveAttribute("data-mode",mode);
    for(const id of ["a","b"]){
     const person=section.locator(`[data-natal-person="${id}"]`);
     await expect(person.locator("[data-natal-group]")).toHaveCount(4);
     for(const key of keys){
      const group=person.locator(`[data-natal-group="${key}"]`),rows=natal(body)["person_"+id][key];
      await expect(group.locator("[data-natal-state]")).toHaveAttribute("data-natal-state",rows.length?"hits":"empty");
      await expect(group.locator("[data-natal-row]")).toHaveCount(rows.length);
      if(!rows.length)await expect(group).toContainText("本次已提供，本组已审结构未命中");
      for(let i=0;i<rows.length;i++){
       const row=rows[i],values=row.stems||row.branches,el=group.locator("[data-natal-row]").nth(i);
       expect(await el.locator("span").textContent()).toBe(labels[row.pillars[0]]+" "+values[0]+" · "+labels[row.pillars[1]]+" "+values[1]);
       if(row.traditional_result_element)await expect(el.locator("small")).toHaveText("传统配属："+row.traditional_result_element+"（不裁定合化）");
       else await expect(el.locator("small")).toHaveCount(0);
      }
     }
    }
    await expect(section.locator("[data-natal-row]")).toHaveCount(5);
    const sources=section.getByLabel("四类结构规则共用古籍依据");
    const summary=sources.locator("summary");if(!await sources.locator("details").evaluate(e=>(e as HTMLDetailsElement).open))await summary.click();
    const refs=aggregate(body).evidence_ids.map((id:string)=>body.evidence[id]);await expect(sources.locator("blockquote")).toHaveCount(refs.length);
    for(let i=0;i<refs.length;i++){const quote=sources.locator("blockquote").nth(i);expect(await quote.locator("strong").textContent()).toBe(refs[i].classic_title+" · C");expect(await quote.locator("p").textContent()).toBe(refs[i].original_text);}
    await expect(sources).toContainText("不是任何一方或某一条原局关系的独立引文");
    expect(await section.innerText()).not.toMatch(/natal_relations|stem_five_combinations|branch_six_|\b[RE][0-9]{2}\b/);
    for(const width of [360,390,1280]){
     await page.setViewportSize({width,height:844});const box=await section.boundingBox();expect(box).not.toBeNull();
     expect(box!.x).toBeGreaterThanOrEqual(0);expect(box!.x+box!.width).toBeLessThanOrEqual(width);
     expect(await page.evaluate(()=>Math.max(document.documentElement.scrollWidth,document.body.scrollWidth)<=innerWidth)).toBe(true);
     expect(await section.evaluate(e=>e.scrollWidth<=e.clientWidth)).toBe(true);
     expect(await section.locator("summary").evaluate(e=>e.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
    }
   }
  }
  expect(requests).toHaveLength(2);expect(unexpected).toEqual([]);
 });
}
test("absent, valid empty, and malformed own-chart groups never appear as false hits",async({page})=>{
 test.setTimeout(90000);
 const cases=[
  {id:"absent-person",edit:(d:any)=>{natal(d).person_a={status:"not_provided",reason:"合成缺失"};},key:keys[1],state:"missing"},
  {id:"empty",edit:(d:any)=>{natal(d).person_a=Object.fromEntries(keys.map(k=>[k,[]]));},key:keys[1],state:"empty"},
  {id:"both-empty",edit:(d:any)=>{for(const id of ["person_a","person_b"])natal(d)[id]=Object.fromEntries(keys.map(k=>[k,[]]));},key:keys[1],state:"empty"},
  {id:"missing-group",edit:(d:any)=>{delete natal(d).person_a[keys[1]];},key:keys[1],state:"missing"},
  {id:"string",edit:(d:any)=>{natal(d).person_a[keys[1]]="garbage";},key:keys[1],state:"invalid"},
  {id:"garbage-row",edit:(d:any)=>{natal(d).person_a[keys[1]]=[{garbage:true}];},key:keys[1],state:"invalid"},
  {id:"unknown-pillar",edit:(d:any)=>{natal(d).person_a[keys[1]][0].pillars[0]="bogus";},key:keys[1],state:"invalid"},
  {id:"same-pillar",edit:(d:any)=>{natal(d).person_a[keys[1]][0].pillars=["day","day"];},key:keys[1],state:"invalid"},
  {id:"bad-character",edit:(d:any)=>{natal(d).person_a[keys[1]][0].branches[0]="无";},key:keys[1],state:"invalid"},
  {id:"wrong-own-pillar",edit:(d:any)=>{natal(d).person_a[keys[1]][0].branches[0]="丑";},key:keys[1],state:"invalid"},
  {id:"bad-element",edit:(d:any)=>{natal(d).person_a[keys[1]][0].traditional_result_element="吉";},key:keys[1],state:"invalid"},
  {id:"duplicate",edit:(d:any)=>{const rows=natal(d).person_a[keys[1]];rows.push(structuredClone(rows[0]));},key:keys[1],state:"invalid"},
  {id:"cross-person",edit:(d:any)=>{natal(d).person_a[keys[2]]=structuredClone(natal(d).person_b[keys[2]]);},key:keys[2],state:"invalid"},
  {id:"missing-outer",edit:(d:any)=>{delete d.result.compatibility_presentation;},key:keys[1],state:"missing"},
  {id:"bad-axis",edit:(d:any)=>{d.result.person_a.pillars[0].stem.value="乙";},key:keys[1],state:"invalid"},
 ];
 let current=cases[0],posts=0;
 await page.route("**/api/v1/ai/status",r=>r.fulfill({json:{ai_enabled:false}}));
 await page.route("**/api/v1/scenarios/public",r=>{posts++;const body=structuredClone(fixtures.ab);current.edit(body);return r.fulfill({json:body});});
 await page.goto("/compatibility-structure");await enter(page);
 for(const c of cases){
  current=c;const section=await submit(page),person=section.locator('[data-natal-person="a"]'),group=person.locator(`[data-natal-group="${c.key}"]`);
  await expect(group.locator("[data-natal-state]"),c.id).toHaveAttribute("data-natal-state",c.state);
  await expect(group.locator("[data-natal-row]"),c.id).toHaveCount(0);
  if(c.state!=="empty")await expect(group).not.toContainText("已审结构未命中");
  if(c.id==="missing-outer")await expect(section.locator('[data-natal-state="missing"]')).toHaveCount(8);
  if(c.id==="empty")await expect(person.locator('[data-natal-state="empty"]')).toHaveCount(4);
  if(c.id==="both-empty")await expect(section.locator('[data-natal-state="empty"]')).toHaveCount(8);
  if(c.id==="absent-person")await expect(person.locator('[data-natal-state="missing"]')).toHaveCount(4);
  if(!["missing-outer","bad-axis","both-empty"].includes(c.id))await expect(section.locator('[data-natal-person="b"] [data-natal-row]')).toHaveCount(2);
 }
 expect(posts).toBe(cases.length);
});
test("common sources require exact aggregate binding, public short C evidence, and honest absence",async({page})=>{
 test.setTimeout(60000);
 let mode="mixed",posts=0;
 await page.route("**/api/v1/ai/status",r=>r.fulfill({json:{ai_enabled:false}}));
 await page.route("**/api/v1/scenarios/public",r=>{
  posts++;const body=structuredClone(fixtures.ab),m=aggregate(body),ids=m.evidence_ids;
  if(mode==="mixed"){
   body.evidence[ids[0]].evidence_level="D";delete body.evidence[ids[1]];body.evidence[ids[2]].original_text="长".repeat(121);
   body.evidence.E99={classic_title:"不相关",original_text:"未绑定",evidence_level:"C"};
  }else if(mode==="missing")m.evidence_ids=[];
  else if(mode==="forged")m.derived_from_rule_ids=["R01","R01","R02","R03"];
  else if(mode==="unbound")m.evidence_ids=["raw-rule"];
  return r.fulfill({json:body});
 });
 await page.goto("/compatibility-structure");await enter(page);
 for(const kind of ["mixed","missing","forged","unbound"]){
  mode=kind;const section=await submit(page),src=section.getByLabel("四类结构规则共用古籍依据");
  if(kind==="mixed"){
   await src.locator("summary").click();await expect(src.locator("blockquote")).toHaveCount(1);await expect(src).toContainText("部分共用来源未返回可核验短引");
   await expect(src).not.toContainText("未绑定");
  }else{await expect(src).toContainText("本次未返回可核验的共用古籍短引");await expect(src.locator("blockquote")).toHaveCount(0);}
  await expect(section.locator("[data-natal-row]")).toHaveCount(5);
 }
 expect(posts).toBe(4);
});
