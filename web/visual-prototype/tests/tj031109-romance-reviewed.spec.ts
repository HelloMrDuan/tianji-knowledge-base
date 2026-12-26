import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const FIXTURES=JSON.parse(readFileSync(new URL("./fixtures/tj031109-romance-reviewed-public.json",import.meta.url),"utf8"));
const make=(name:string)=>structuredClone(FIXTURES[name]);
async function submit(page:Page,body:any,year=2026,role=""){
 let posts=0;
 await page.addInitScript(()=>localStorage.setItem("tianji.theme","night"));
 await page.route("**/api/v1/ai/status",r=>r.fulfill({status:200,json:{ai_enabled:false}}));
 await page.route("**/api/v1/scenarios/public",r=>{
  posts++; return r.fulfill({status:200,json:body});
 });
 await page.goto("/romance-structure");
 await page.getByRole("button",{name:"填入示例",exact:true}).click();
 await page.getByLabel("观察年份",{exact:true}).fill(String(year));
 if(role)await page.locator(".romance-input-grid select").selectOption(role);
 await page.getByRole("button",{name:"查看桃花结构",exact:true}).click();
 await expect(page.locator(".romance-result")).toBeVisible();
 return ()=>posts;
}
test("R10 real public fixture: all own natal groups, four annual rows and dual xianchi, B9 roleless",async({page})=>{
 const calls=await submit(page,make("hit")),n=page.getByLabel("原局已审关系查阅",{exact:true}),a=page.getByLabel("流年与原局四柱查阅",{exact:true}),b=page.getByLabel("同次计算事实在场状态",{exact:true});
 for(const theme of ["night","paper"]){
  if(theme==="paper")await page.locator(".theme-toggle").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme",theme);
  for(const mode of ["大众解读","专业详解"]){
   const toggle=page.getByTestId("dual-layer-toggle");
   await toggle.getByRole("tab",{name:mode,exact:true}).click();
   await expect(n.locator("[data-natal-group]")).toHaveCount(5);
   for(const [id,count,text] of [["stem_five_combinations",1,"年柱 己、日柱 甲"],["branch_six_harmonies",1,"月柱 丑、日柱 子"],["branch_six_harms",1,"月柱 丑、时柱 午"],["branch_six_clashes",1,"日柱 子、时柱 午"],["branch_triple_harmonies",0,"未命中本类已审结构"]] as const){
    const g=n.locator('[data-natal-group="'+id+'"]');await expect(g.locator("[data-natal-row]")).toHaveCount(count);await expect(g).toContainText(text);
   }
   await expect(a).toContainText("流年天干十神：食神");
   await expect(a).toContainText("共核对 4 对；命中 2 对");
   for(const [id,kind,text] of [["year","none","年柱 卯 ↔ 流年 午"],["month","harm","月柱 丑 ↔ 流年 午"],["day","clash","日柱 子 ↔ 流年 午"],["hour","none","时柱 午 ↔ 流年 午"]] as const){
    await expect(a.locator('[data-annual-pillar="'+id+'"]')).toHaveAttribute("data-annual-relation",kind);
    await expect(a.locator('[data-annual-pillar="'+id+'"]')).toContainText(text);
   }
   await expect(page.locator(".romance-basis-grid")).toContainText("原局位置：日柱");
   await expect(page.locator(".romance-basis-grid")).toContainText("未命中目标支");
   await expect(b.locator('[data-presence="dayun"]')).toContainText("未选择传统口径，大运未计算");
   await expect(b.locator("[data-presence]")).toHaveCount(4);
   await expect(page.getByLabel("日支与流年地支关系",{exact:true})).toContainText("六冲");
   await expect(page.getByLabel("配偶星候选位置与流年干支配对",{exact:true})).toHaveCount(0);
   for(const width of [360,390,1280]){
    await page.setViewportSize({width,height:844});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    const expected=width===1280?4:1;
    expect(await a.locator(".annual-grid").evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(" ").length)).toBe(expected);
    expect(await n.locator(".nata-grid").evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(" ").length)).toBe(width===1280?3:1);
   }
  }
 }
 expect(calls()).toBe(1);
});
test("R10 distinguishes four checked none from a missing response",async({page})=>{
 const first=await submit(page,make("none"),2028),a=page.getByLabel("流年与原局四柱查阅",{exact:true});
 await expect(a).toContainText("共核对 4 对；命中 0 对");
 await expect(a.locator('[data-annual-relation="none"]')).toHaveCount(4);
 await expect(a).toContainText("流年天干十神：偏财");expect(first()).toBe(1);
});
test("B9 selected role assembled; preserve .97 candidate positions and do not fetch a time axis",async({page})=>{
 const calls=await submit(page,make("role"),2026,"female");
 const b=page.getByLabel("同次计算事实在场状态",{exact:true});
 await expect(b.locator('[data-presence="dayun"]')).toContainText("已计算（8 运序列）；本页不展开时间轴");
 await expect(page.locator(".romance-result")).not.toContainText("本场景不计算大运");
 await expect(page.getByLabel("逐位查看候选及配对",{exact:true}).locator("[data-position-key]")).toHaveCount(2);
 expect(calls()).toBe(1);
});
test("B9 selected role with no assembly does not pretend the sequence was computed",async({page})=>{
 const body=make("role_unassembled");
 const calls=await submit(page,body,2026,"female");
 const card=page.getByLabel("同次计算事实在场状态").locator('[data-presence="dayun"]');await expect(card).toContainText("已选传统口径，本次大运装配未返回结果");await expect(card).not.toContainText("8 运序列");expect(calls()).toBe(1);
});
for(const [name,year,yearHit,dayHit] of [["day_hit",2029,false,true],["year_hit",2032,true,false]] as const)test("R10 exact true dual-basis activation "+name,async({page})=>{
 const calls=await submit(page,make(name),year);
 const cards=page.locator(".romance-basis-grid > article");
 await expect(cards.nth(0).locator(".romance-signal").nth(1).locator("b")).toHaveText(yearHit?"命中目标支":"未命中目标支");
 await expect(cards.nth(1).locator(".romance-signal").nth(1).locator("b")).toHaveText(dayHit?"命中目标支":"未命中目标支");
 expect(calls()).toBe(1);
});
for(const [name,mutate,group,expected] of [
 ["missing", (x:any)=>{delete x.annual_branch_relations;delete x.natal_relations;delete x.fact_linkage;delete x.target_year_activation;}, "annual", "本次未返回可核验的结构事实"],
 ["three rows", (x:any)=>{x.annual_branch_relations.relations.pop();x.annual_branch_relations.pairs_checked=3;}, "annual","格式异常"],
 ["unknown branch", (x:any)=>{x.annual_branch_relations.relations[0].natal_branch="?";},"annual","格式异常"],
 ["fortune relation", (x:any)=>{x.annual_branch_relations.relations[1].relation_type="fortune";},"annual","格式异常"],
 ["wrong own natal stem", (x:any)=>{x.natal_relations.stem_five_combinations[0].stems[0]="乙";},"natal","格式异常"],
 ["natal absent", (x:any)=>{delete x.natal_relations.branch_six_harms;},"natal","格式异常"],
 ["roleless assembled presence", (x:any)=>{x.fact_linkage.dayun.status="assembled";},"presence","格式异常"],
 ["malformed activation", (x:any)=>{x.target_year_activation.year_branch_basis.matched=true;},"activation","激活事实无法核对"],
] as const)test("R10/B9 rejects or distinguishes "+name,async({page})=>{
 const body=make("hit");mutate(body.result);await submit(page,body);
 const labels={annual:"流年与原局四柱查阅",natal:"原局已审关系查阅",presence:"同次计算事实在场状态"};
 const region=group==="activation"?page.locator(".romance-basis-grid"):page.getByLabel(labels[group],{exact:true});
 await expect(region).toContainText(expected);
 if(group==="annual")await expect(region.locator("[data-annual-pillar]")).toHaveCount(0);
 if(group==="natal")await expect(region.locator("[data-natal-row]")).toHaveCount(0);
 if(group==="presence")await expect(region.locator("[data-presence]")).toHaveCount(0);
 if(name==="missing"){await expect(page.locator(".romance-basis-grid")).toContainText("未返回激活事实");await expect(page.getByLabel("原局已审关系查阅")).toContainText("本次未返回");await expect(page.getByLabel("同次计算事实在场状态")).toContainText("本次未返回");}
});
