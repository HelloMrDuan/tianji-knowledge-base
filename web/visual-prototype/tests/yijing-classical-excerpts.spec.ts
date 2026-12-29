import { test, expect } from "@playwright/test";
const scope="verbatim_classical_hexagram_text_not_a_verdict";
function fixture(mask:number[],broken=false){
 const o={number:1,name:"合成本卦",binary:"111111"}, c={number:2,name:"合成变卦",binary:mask.length?"010110":"111111"};
 const original={number:1,name:"合成本卦",judgment:"合成卦辞甲",image:"合成象辞",judgment_scope:scope,moving_line_texts:mask.map(i=>({line:i,position:"合成位"+i,text:"合成爻辞"+i}))};
 const changed={number:mask.length?2:1,name:"合成变卦",judgment:"合成卦辞乙",judgment_scope:scope};
 return {domain:"yijing",variant:"bottom-up-six-lines-v1",mode:"production",deterministic:true,chart:{original:o,change:{...c,number:changed.number},opposite:c,inverse:o,nuclear:o,zhouyi_classic:{scope:"verbatim_classical_excerpts_only",source_level:"L0-public-domain-classic",personal_prediction:false,original:{...original,number:broken?9:1},changed}},evidence:{},rule_matches:[],trace:[],warnings:[],limitations:[],explanation_status:"disabled",explanation:null};
}
test("public excerpt renders exact returned text and moving positions on both routes",async({page})=>{
 const seen:any[]=[];await page.route("**/api/v1/public/execute",r=>{const req=r.request().postDataJSON();seen.push(req);return r.fulfill({json:fixture(req.input.changing_lines)})});
 await page.goto("/yijing");await page.locator("#field-hexagram").selectOption("乾");await page.locator("#field-line").selectOption("多动爻（自选）");
 const group=page.getByRole("group",{name:"多动爻选择"});for(const n of ["上爻","初爻","三爻"])await group.getByRole("checkbox",{name:n,exact:true}).check();await page.getByRole("button",{name:"确认资料",exact:true}).click();
 const pane=page.getByRole("region",{name:"周易原典查阅"});
 for(let i=0;i<2;i++){
  if(i===1){
   const core=page.getByTestId("core-interpretation");
   await expect(core).toBeFocused();
   await expect.poll(()=>core.evaluate(e=>{
    const nav=e.closest(".dual-layer")?.querySelector(".report-navigator")?.getBoundingClientRect();
    const heading=e.querySelector("h2")!.getBoundingClientRect();
    const bottom=document.querySelector(".mobile-bottom-nav")?.getBoundingClientRect();
    return heading.top>=Math.max(0,nav?.bottom??0) && heading.bottom<=Math.min(innerHeight,bottom&&bottom.height&&bottom.top>0?bottom.top:innerHeight);
   })).toBe(true);
  }
  await expect(pane.locator("[data-original-judgment]")).toHaveText("合成卦辞甲");await expect(pane.locator("[data-original-image]")).toHaveText("合成象辞");await expect(pane.locator("[data-changed-judgment]")).toHaveText("合成卦辞乙");
  await expect(pane.locator("[data-moving-line]")).toHaveCount(3);for(const n of [1,3,6])await expect(pane.locator(`[data-moving-line='${n}'] blockquote`)).toHaveText("合成爻辞"+n);
  for(const width of [360,390,1280]){await page.setViewportSize({width,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);}
  if(i===0){await page.setViewportSize({width:360,height:844});await page.getByRole("link",{name:"查看完整结果页",exact:true}).click();}
 }
 expect(seen).toHaveLength(2);expect(seen[0]).toEqual(seen[1]);
});
test("missing or mismatched excerpts refuse any partially visible text",async({page})=>{
 let kind="missing";await page.route("**/api/v1/public/execute",r=>{const body=fixture([1],kind==="wrong") as any;if(kind==="missing")delete body.chart.zhouyi_classic;if(kind==="special")body.chart.zhouyi_classic.original.special_use={text:"不应显示"};if(kind==="row")body.chart.zhouyi_classic.original.moving_line_texts[0].line=2;return r.fulfill({json:body});});
 for(kind of ["missing","wrong","special","row"]){await page.goto("/yijing/result?bits=111111&changing_lines=1");const pane=page.getByRole("region",{name:"周易原典查阅"});await expect(pane).toContainText("本次未返回可核验原典");await expect(pane).toContainText("暂不展示原文");await expect(pane.locator("blockquote")).toHaveCount(0);await expect(page.locator('.template-chart')).toContainText('合成本卦');}
});
