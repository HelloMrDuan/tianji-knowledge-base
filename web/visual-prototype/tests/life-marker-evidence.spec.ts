import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
const FIX=JSON.parse(readFileSync(new URL("./fixtures/tj03199-life-themes.json",import.meta.url),"utf8"));
const bindings=[
 ["natal_foundation","命盘基础","foundation","all_natal_charts_identical","strength_factor_evidence_present","E01"],
 ["annual_career","事业财运结构","career","all_target_years_identical","annual_career_evidence_present","E02"],
 ["annual_romance","桃花与夫妻宫结构","romance","all_target_years_identical","spouse_structure_evidence_present","E03"],
];
function fixture(year=2026): any {
 const f=JSON.parse(JSON.stringify(FIX[String(year)]));
 const r=f.result;
 Object.assign(r,{report_version:"life-overview-v1",target_year:year,release_scope:"deterministic_aggregate_only"});
 r.profile.strength_context={boundary:"合成结构边界",evidence_ids:["E01"]};
 r.career.annual_reading={evidence_ids:["E02"]};
 r.romance.spouse_palace_year_relations.evidence_ids=["E03"];
 r.integrated_reading={target_year:year,headline:"合成总览",foundation:"合成命盘事实",career:"合成事业事实",romance:"合成桃花事实",dayun:"未提供",
   boundary:"不作个人预测",personal_prediction:false,evidence_ids:["E01","E02","E03"]};
 r.integration_provenance={all_natal_charts_identical:true,all_target_years_identical:true,scope:"cross_scenario_source_identity_and_composition_only",
   evidence_identity_conflicts:0,independent_evidence_claim:false,interpretation_allowed:false,evidence_ids:["E01","E02","E03"]};
 r.condition_markers=bindings.map(([dimension,label,exit,identity,evidence,id])=>({
   dimension,label,condition:"available",scope:"reviewed_structure_only",statement:"具备解释条件",reason_category:null,
   exit_text:r.integrated_reading[exit],basis:{[identity]:true,[evidence]:true},evidence_ids:[id]
 }));
 r.condition_markers.push({dimension:"strength_classification",label:"旺衰不可判",condition:"not_available",statement:"本项尚未具备解释条件",reason:"仍未裁定",evidence_ids:["E01"]});
 f.evidence=Object.fromEntries(["E01","E02","E03"].map((id,i)=>[id,{classic_title:"合成书目"+(i+1),original_text:"合成短引"+(i+1),evidence_level:"C",original_text_excerpt:i===1}]));
 return f;
}
async function submit(page:import("@playwright/test").Page,year=2026){
 await page.goto("/life-overview");await page.getByRole("button",{name:"填入示例",exact:true}).click();
 await page.getByLabel("观察年份").fill(String(year));await page.getByRole("button",{name:"生成我的人生总览"}).click();
 const section=page.locator("#life-condition-markers");await section.locator("..").locator(":scope > summary").click();await expect(section).toBeVisible();return section;
}
test("three structural markers display only their own C-level evidence and returned identity basis",async({page})=>{
 const spacedQuote="合成短引1  甲\n乙    丙";
 let count=0;await page.route("**/api/v1/scenarios/public",r=>{count++;const data=fixture();data.evidence.E01.original_text=spacedQuote;return r.fulfill({json:data})});
 await page.route("**/api/v1/ai/status",r=>r.fulfill({json:{ai_enabled:false}}));
 const section=await submit(page);const cards=section.locator("details.life-marker-evidence");await expect(cards).toHaveCount(3);
 for(let i=0;i<3;i++){
  const card=cards.nth(i),btn=card.locator("summary");await expect(btn).toContainText("1 条可查短引");await btn.focus();await page.keyboard.press("Enter");
  await expect(card.locator("blockquote")).toHaveCount(1);await expect(card.locator("blockquote")).toContainText("合成书目"+(i+1));await expect(card.locator("blockquote")).toContainText("合成短引"+(i+1)+(i===1?"（节选）":""));
  if(i===0){const q=card.locator("blockquote p");expect(await q.textContent()).toBe(spacedQuote);expect(await q.innerText()).toBe(spacedQuote);expect(await q.evaluate(el=>getComputedStyle(el).whiteSpace)).toBe("pre-wrap");for(const width of [360,390,1280]){await page.setViewportSize({width,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);}}
  await expect(card).toContainText("不是独立印证或个人判断");await expect(card).not.toContainText(/E0[123]/);await expect(btn).toBeFocused();
  await page.keyboard.press("Enter");await expect(card).not.toHaveAttribute("open","");
 }
 await expect(section.getByText("本项尚未具备解释条件",{exact:true})).toBeVisible();
 for(const width of [360,390,1280]){await page.setViewportSize({width,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);}
 expect(count).toBe(1);
});
test("wrong dimension alias, year, scope, source identity and evidence grade never become another dimension's proof",async({page})=>{
 let f=fixture();await page.route("**/api/v1/scenarios/public",r=>r.fulfill({json:f}));
 await page.route("**/api/v1/ai/status",r=>r.fulfill({json:{ai_enabled:false}}));
 for(const mutate of [
  (f:any)=>f.result.condition_markers[0].evidence_ids=["E02"],
  (f:any)=>f.result.condition_markers[0].basis.all_natal_charts_identical=false,
  (f:any)=>f.result.condition_markers[0].exit_text="不同报告文本",
  (f:any)=>f.result.condition_markers[0].evidence_ids=["E01","E01"],
  (f:any)=>f.result.condition_markers[0].basis.strength_factor_evidence_present=false,
 ]){
  f=fixture();mutate(f);const section=await submit(page);await expect(section.locator("details.life-marker-evidence")).toHaveCount(2);await expect(section.getByText("本项公开依据未完整返回或无法核对，不追加判断。",{exact:true})).toHaveCount(1);
 }
 for(const mutate of [
  (f:any)=>f.result.integrated_reading.target_year=2027,
  (f:any)=>f.result.integration_provenance.independent_evidence_claim=true,
  (f:any)=>f.result.integration_provenance.evidence_identity_conflicts=1
 ]){
  f=fixture();mutate(f);const section=await submit(page);await expect(section.locator("details.life-marker-evidence")).toHaveCount(0);await expect(section.getByText("本项公开依据未完整返回或无法核对，不追加判断。",{exact:true})).toHaveCount(3);
 }
 for(const mutate of [
  (f:any)=>delete f.evidence.E01,
  (f:any)=>f.evidence.E01.evidence_level="D",
  (f:any)=>f.evidence.E01.original_text=""
 ]){
  f=fixture();mutate(f);const section=await submit(page);const card=section.locator("details.life-marker-evidence").first();await card.locator("summary").click();await expect(card.locator("blockquote")).toHaveCount(0);await expect(card).toContainText("未返回可核验的对应C级短引");await expect(card).not.toContainText("合成短引2");
 }
 f=fixture();f.result.condition_markers[0].condition="not_available";const section=await submit(page);await expect(section.locator("details.life-marker-evidence")).toHaveCount(2);
});
