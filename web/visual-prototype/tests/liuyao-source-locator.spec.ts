import { test, expect } from "@playwright/test";
const value="2000-01-07T12:00:00+08:00", values=[9,7,7,8,8,8], href="/liuyao/result?"+new URLSearchParams({value,yao_values:values.join(",")});
const scope="verbatim_classical_hexagram_text_not_a_verdict";
function fixture(): any {
 return {domain:"liuyao",variant:"jingfang-eight-palaces-v1",mode:"production",deterministic:true,explanation_status:"disabled",explanation:null,
 chart:{original:{name:"合成本卦",number:11},changed:{name:"合成变卦",number:46},changing_lines:[1],
 lines:values.map((value,i)=>({position:i+1,value,moving:i===0})),zhouyi_classic:{title:"合成测试文本，不是古籍",scope:"verbatim_classical_excerpts_only",source_level:"L0-public-domain-classic",personal_prediction:false,
 original:{number:11,name:"合成本卦",judgment_scope:scope,judgment:"测试本卦辞",image:"测试本卦象辞",moving_line_texts:[{line:1,position:"测试初爻",text:"测试初爻辞"}]},
 changed:{number:46,name:"合成变卦",judgment_scope:scope,judgment:"测试变卦辞"}}},
 calendar:{},rule_matches:[],evidence:{},trace:[],warnings:[],limitations:[]};
}
test("source locator is exact, reversible and retains current report without new request",async({page})=>{
 let count=0;await page.route("**/api/v1/public/execute",r=>{count++;return r.fulfill({json:fixture()})});
 await page.route("**/api/v1/ai/status",r=>r.fulfill({json:{ai_enabled:false,vendor_available:false,vendors:[]}}));
 await page.goto(href);const pane=page.getByLabel("本次卦爻原典定位");
 await expect(pane.locator("button")).toHaveCount(4);
 const button=pane.locator("[data-source-link=line-1]");await button.focus();await page.keyboard.press("Enter");
 const target=page.locator("[data-source-target=line-1]");await expect(target).toBeFocused();await expect(target).toHaveAttribute("data-source-active","true");await expect(target).toContainText("测试初爻辞");
 await target.getByRole("button",{name:"返回本次排盘"}).click();await expect(button).toBeFocused();await expect(target).toHaveAttribute("data-source-active","false");
 expect(count).toBe(1);expect(page.url()).toContain(href);
});
test("mismatched scope or hexagram never provides locator; invalid moving-line evidence has no line locator",async({page})=>{
 let f=fixture();await page.route("**/api/v1/public/execute",r=>r.fulfill({json:f}));
 await page.route("**/api/v1/ai/status",r=>r.fulfill({json:{ai_enabled:false,vendor_available:false,vendors:[]}}));
 for(const mutate of [(x:any)=>x.chart.zhouyi_classic.original.number=46,(x:any)=>x.chart.zhouyi_classic.personal_prediction=true,(x:any)=>delete x.chart.zhouyi_classic.original.judgment_scope,(x:any)=>x.chart.zhouyi_classic.source_level="D",(x:any)=>delete x.chart.zhouyi_classic]){
  f=fixture();mutate(f);await page.goto(href);await page.locator(".liuyao-live-report").waitFor();await expect(page.locator("[data-source-link]")).toHaveCount(0);
 }
 for(const mutate of [(x:any)=>x.chart.zhouyi_classic.original.moving_line_texts[0].line=2,(x:any)=>x.chart.zhouyi_classic.original.moving_line_texts[0].text="",(x:any)=>x.chart.zhouyi_classic.original.moving_line_texts=[],(x:any)=>x.chart.lines[0].moving=false]){
  f=fixture();mutate(f);await page.goto(href);await page.locator(".liuyao-live-report").waitFor();await expect(page.locator("[data-source-link]")).toHaveCount(3);await expect(page.locator("[data-source-link^=line-]")).toHaveCount(0);
 }
 f=fixture();delete f.chart.zhouyi_classic.original.image;await page.goto(href);await page.locator(".liuyao-live-report").waitFor();await expect(page.locator("[data-source-link=original-image]")).toHaveCount(0);
});

test("six-yao canonical library links use only verified public locations and keep current report",async({page,context})=>{
 let f=fixture(),calls=0;
 f.chart.original.binary="111000";f.chart.changed.binary="011000";
 await context.route("**/api/v1/public/execute",r=>{calls++;return r.fulfill({json:f});});
 await context.route("**/api/v1/ai/status",r=>r.fulfill({json:{ai_enabled:false,vendor_available:false,vendors:[]}}));
 await page.goto(href);
 const report=page.locator(".liuyao-live-report"), group=report.getByRole("group",{name:"独立周易原典馆"});
 await expect(group.locator("a")).toHaveCount(3);
 const links=group.locator("a");
 await expect(links.nth(0)).toHaveAttribute("href","/yijing?study=11#yijing-study");
 await expect(links.nth(1)).toHaveAttribute("href","/yijing?study=46#yijing-study");
 await expect(links.nth(2)).toHaveAttribute("href","/yijing?study=11&line=1#yijing-study");
 for(const width of [360,390,1280]){
  await page.setViewportSize({width,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
 }
 for(const link of await links.all()){
  await expect(link).toHaveAttribute("target","_blank");await expect(link).toHaveAttribute("rel","noopener noreferrer");
 }
 const opened=context.waitForEvent("page");await links.nth(2).click();const library=await opened;
 const index=library.getByRole("region",{name:"六十四卦原典索引",exact:true});
 await expect(index.getByLabel("原典查阅卦名")).toHaveValue("泰");
 await expect(index).toContainText("第11卦 · 初爻");
 await expect(index.getByTestId("yijing-study-record")).toHaveCount(0);
 expect(calls).toBe(1);await expect(report).toContainText("合成本卦");expect(page.url()).toContain(href);
 await library.close();
 f.chart.original.binary="000000";await page.goto(href);
 await expect(report.getByRole("group",{name:"独立周易原典馆"}).locator("a")).toHaveCount(1);
 await expect(report.locator("[data-study-link=changed-judgment]")).toHaveCount(1);
 await expect(report.locator("[data-source-link=line-1]")).toHaveCount(1);
 f.chart.changed.binary="111111";await page.goto(href);await expect(report.locator("[data-study-link]")).toHaveCount(0);
 f=fixture();f.chart.original.binary="111000";f.chart.changed.binary="011000";f.chart.zhouyi_classic.original.moving_line_texts[0].line=2;
 await page.goto(href);await expect(report.locator("[data-study-link]")).toHaveCount(2);await expect(report.locator("[data-study-link^=line-]")).toHaveCount(0);
 f.chart.zhouyi_classic.personal_prediction=true;await page.goto(href);await expect(report.locator("[data-study-link]")).toHaveCount(0);
});
