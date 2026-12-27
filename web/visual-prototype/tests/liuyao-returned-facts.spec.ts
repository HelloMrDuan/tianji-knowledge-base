import { expect,test } from "@playwright/test";
const VALUE="2000-01-07T12:00:00+08:00",VALUES=[9,7,7,8,8,8];
const labels=["初爻","二爻","三爻","四爻","五爻","上爻"];
const detail="/liuyao/result?"+new URLSearchParams({value:VALUE,yao_values:VALUES.join(",")});
function fixture():any {
  return {domain:"liuyao",variant:"jingfang-eight-palaces-v1",mode:"production",deterministic:true,explanation_status:"disabled",explanation:null,
  chart:{original:{name:"合成本卦",number:11,lower:"乾",upper:"坤"},changed:{name:"合成变卦",number:46},
    palace:{palace:"坤",element:"土",sequence:"三世",shi:3,ying:6},changed_palace:{palace:"震",element:"木",sequence:"四世",shi:4,ying:1},
    changing_lines:[1],empty_branches:["戌","亥"],
    lines:VALUES.map((value,i)=>({position:i+1,value,moving:i===0,najia:"甲子",relative:"父母",spirit:"青龙",element:"水",empty:i===5,month_break:i===5,changed_najia:"乙丑",changed_relative_to_original_palace:"兄弟"}))},
    calendar:{month_ganzhi:"己丑",day_ganzhi:"甲子"},rule_matches:[],evidence:{},trace:[],warnings:[],limitations:["合成：非命断"]};
}
const caseRegion="本变两卦归宫与世应";
async function checkPalaces(page:import("@playwright/test").Page,f:any){
  const pane=page.getByRole("region",{name:caseRegion});await expect(pane).toBeVisible();
  for(const [side,key] of [["original","palace"],["changed","changed_palace"]]){
    const card=pane.locator("[data-palace-side='"+side+"']"),expected=f.chart[key];
    for(const field of ["palace","element","sequence"])await expect(card.locator("[data-palace-field='"+field+"']")).toHaveText(expected[field]);
    for(const field of ["shi","ying"]){const el=card.locator("[data-palace-field='"+field+"']");await expect(el).toHaveText(labels[expected[field]-1]);await expect(el).toHaveAttribute("data-position",String(expected[field]));}
  }
  await expect(pane).toContainText("变爻六亲仍相对本卦宫");
}
async function checkStates(page:import("@playwright/test").Page,f:any){
  for(const row of f.chart.lines){
    const line=page.locator("[data-live-line='"+row.position+"']");
    await expect(line.locator("[data-line-motion]")).toHaveText(row.moving===true?"动":row.moving===false?"静":"动静未返回");
    await expect(line.locator("[data-line-empty]")).toHaveText(row.empty===true?"旬空":row.empty===false?"不在旬空":"旬空未返回");
    await expect(line.locator("[data-line-break]")).toHaveText(row.month_break===true?"月破":row.month_break===false?"非月破":"月破未返回");
    await expect(line.locator("[data-line-motion]")).toBeVisible();await expect(line.locator("[data-line-empty]")).toBeVisible();await expect(line.locator("[data-line-break]")).toBeVisible();
  }
}
test("three real entry renderers share returned original and changed palace independently and preserve simultaneous flags",async({page})=>{
  const f=fixture(),calls:any[]=[];
  await page.route("**/api/v1/public/execute",r=>{calls.push(r.request().postDataJSON());return r.fulfill({json:f});});
  await page.route("**/api/v1/ai/status",r=>r.fulfill({json:{ai_enabled:false,vendor_available:false,vendors:[]}}));
  await page.goto("/liuyao");await page.locator("#field-date").fill("2000-01-07");await page.locator("#field-time").fill("12:00");
  await page.locator("#field-subject").fill("合成备注不外传");
  for(const [i,n] of VALUES.entries())await page.locator("#line-"+i).selectOption(String(n));
  await page.getByRole("button",{name:"确认资料"}).click();await checkPalaces(page,f);await checkStates(page,f);
  await page.getByRole("link",{name:"查看完整结果页"}).click();await checkPalaces(page,f);await checkStates(page,f);
  await page.goto("/ask");await page.locator(".question-workspace textarea").fill("合成问题不外传");
  await page.getByLabel("起卦日期",{exact:true}).fill("2000-01-07");await page.getByLabel("起卦时间",{exact:true}).fill("12:00");
  for(const [i,n] of VALUES.entries())await page.getByLabel(labels[i]+"结果",{exact:true}).selectOption(String(n));
  await page.getByRole("button",{name:"开始推演"}).click();await checkPalaces(page,f);await checkStates(page,f);
  expect(calls).toHaveLength(3);for(const c of calls)expect(c).toEqual({domain:"liuyao",variant:"jingfang-eight-palaces-v1",mode:"production",explain:false,input:{value:VALUE,yao_values:VALUES}});
  for(const theme of ["night","paper"]){
    if(theme==="paper")await page.getByRole("button",{name:"切换为米白宣纸主题"}).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme",theme);
    for(const width of [360,390,1280]){
      await page.setViewportSize({width,height:844});await checkStates(page,f);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
      const ratio=await page.locator(".liuyao-palace-comparison").evaluate(el=>{
        const lum=(c:number[])=>c.slice(0,3).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;}).reduce((v,c,i)=>v+c*[.2126,.7152,.0722][i],0);
        const parse=(c:string)=>c.match(/[\d.]+/g)!.map(Number);
        return Math.min(...[...el.querySelectorAll("h3,h4,p,small,dt,dd")].map(t=>{let node:Element|null=t;const stack:number[][]=[];while(node){stack.push(parse(getComputedStyle(node).backgroundColor));node=node.parentElement;}let bg=[255,255,255];for(const c of stack.reverse()){const a=c[3]??1;bg=bg.map((v,i)=>v*(1-a)+c[i]*a);}const a=lum(parse(getComputedStyle(t).color)),b=lum(bg);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);}));
      });expect(ratio).toBeGreaterThanOrEqual(4.5);
    }
  }
});
test("static and same-palace different-role cases preserve returned values without substituting the original palace",async({page})=>{
  let f=fixture();await page.route("**/api/v1/public/execute",r=>r.fulfill({json:f}));await page.route("**/api/v1/ai/status",r=>r.fulfill({json:{ai_enabled:false,vendor_available:false,vendors:[]}}));
  f.chart.changed_palace={...f.chart.palace,sequence:"一世",shi:1,ying:4};await page.goto(detail);await checkPalaces(page,f);
  f=fixture();f.chart.changed_palace={...f.chart.palace};f.chart.changing_lines=[];for(const row of f.chart.lines){row.moving=false;row.value=7;}await page.goto("/liuyao/result?"+new URLSearchParams({value:VALUE,yao_values:"7,7,7,7,7,7"}));await checkPalaces(page,f);await expect(page.getByTestId("core-interpretation")).toContainText("本次六爻均为静爻");
});
test("withholds malformed palace independently and never treats missing states as no flag or a static cast",async({page})=>{
  let f=fixture();await page.route("**/api/v1/public/execute",r=>r.fulfill({json:f}));await page.route("**/api/v1/ai/status",r=>r.fulfill({json:{ai_enabled:false,vendor_available:false,vendors:[]}}));
  for(const mutate of [
    (x:any)=>delete x.chart.changed_palace,(x:any)=>x.chart.changed_palace.shi=0,(x:any)=>x.chart.changed_palace.ying=x.chart.changed_palace.shi,
    (x:any)=>x.chart.changed_palace.palace="伪造宫",(x:any)=>delete x.chart.changed_palace.element,(x:any)=>x.chart.changed_palace.sequence="伪造位"
  ]){
    f=fixture();mutate(f);await page.goto(detail);
    const pane=page.getByRole("region",{name:caseRegion});
    await expect(pane.locator("[data-palace-side=original] [data-palace-field]")).toHaveCount(5);
    await expect(pane.locator("[data-palace-side=changed] [data-palace-field]")).toHaveCount(0);
    await expect(pane.locator("[data-palace-side=changed]")).toContainText("变卦归宫资料未完整返回");
  }
  f=fixture();delete f.chart.lines[5].empty;f.chart.lines[5].month_break="true";delete f.chart.lines[5].moving;delete f.chart.changing_lines;delete f.chart.empty_branches;
  await page.goto(detail);await checkStates(page,f);await expect(page.getByTestId("core-interpretation")).toContainText("动爻资料未完整返回或不一致");
  await expect(page.getByTestId("core-interpretation")).not.toContainText("本次六爻均为静爻");await expect(page.getByTestId("core-interpretation")).toContainText("旬空地支资料未完整返回");
  f=fixture();f.chart.lines[1].position=1;await page.goto(detail);
  await expect(page.locator("[data-live-line]")).toHaveCount(0);await expect(page.locator(".live-lines")).toContainText("不补画盘面");
  f=fixture();f.chart.changing_lines=[];await page.goto(detail);await expect(page.getByTestId("core-interpretation")).not.toContainText("本次六爻均为静爻");
});
