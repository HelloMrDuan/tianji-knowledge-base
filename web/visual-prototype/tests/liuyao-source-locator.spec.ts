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
