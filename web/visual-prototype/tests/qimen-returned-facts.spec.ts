import { expect, test, type Locator, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Only the calendar rows are actual independent public calendar() outputs.
// The returned plate envelopes below are controlled UI fixtures; no sealed
// Qimen engine is invoked by this browser spec and no missing facts are computed.
const calendars:Record<string,Record<string,string>>=JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)),"fixtures/qimen-returned-facts-calendar.json"),"utf8"));
const entries=Object.keys(calendars), noon=entries[0], rehost=entries[1], before=entries[2], at=entries[3], last=entries[4], next=entries[5];
const UNAVAILABLE="资料缺失或不一致，暂不呈现";
const panelLabel="本次起局时刻与值符值使核对";
const plate=()=>{
  // The noon positions here are the published Golden subset in
  // evals/explanations/cases-v1.json. Other timestamps reuse a controlled
  // shape to prove display binding, not to assert those charts are true.
  return {
    earth_plate:{"2":"戊","3":"己","4":"庚","5":"辛","6":"壬","7":"癸","8":"丁","9":"丙","1":"乙"},
    sky_plate:{"1":"己","2":"壬","3":"丙","4":"戊","5":"辛","6":"丁","7":"乙","8":"庚","9":"癸"},
    star_positions:{"天蓬":"7","天任":"6","天冲":"1","天辅":"8","天英":"3","天禽":"4","天芮":"4","天柱":"9","天心":"2"},
    door_positions:{"景门":"1","生门":"2","惊门":"3","开门":"4","杜门":"6","伤门":"7","死门":"8","休门":"9"},
    deity_positions:{"玄武":"1","太阴":"2","九天":"3","值符":"4","白虎":"6","六合":"7","九地":"8","腾蛇":"9"},
    chief_star:{name:"禽芮",names:["天禽","天芮"],origin:"2",palace:"4"},
    chief_star_origin:"2",chief_star_palace:"4",
    chief_door:{name:"死门",palace:"8"},chief_door_raw:"8",chief_door_palace:"8",
  };
};
function fixture(value:string):any{
  const calendar=structuredClone(calendars[value]),c:any={...plate(),calendar,solar_term:calendar.solar_term,day_ganzhi:calendar.day_ganzhi,hour_ganzhi:calendar.hour_ganzhi,futou_branch:"子",dun:"阳",bureau:2,yuan:"上元"};
  if(value===rehost){ // synthetic valid rehosting relationship; trusted real run verifies candidate time
    c.chief_door_raw="5";c.chief_door_palace="2";c.chief_door.palace="2";c.door_positions["死门"]="2";c.door_positions["生门"]="8";
  }
  if(value===before)c.bureau=6;
  if(value===at){c.dun="阴";c.bureau=9;}
  return {domain:"qimen",variant:"qfdk-exact-term-midnight-v2",mode:"production",deterministic:true,chart:c,calendar:structuredClone(calendar),evidence:{},rule_matches:[],trace:[],warnings:[],limitations:["仅盘面结构，不作吉凶判断"],explanation:null,explanation_status:"disabled"};
}
const expected=(c:any)=>({
 local_datetime:c.calendar.local_datetime,solar_term:c.calendar.solar_term,solar_term_started_at:c.calendar.solar_term_started_at,
 day_ganzhi:c.calendar.day_ganzhi,hour_ganzhi:c.calendar.hour_ganzhi,futou_branch:c.futou_branch,
 day_boundary:c.calendar.day_boundary,calendar_provider:c.calendar.calendar_provider,
 chief_star_origin:c.chief_star.origin,chief_star_palace:c.chief_star.palace,
 chief_door_raw:c.chief_door_raw,chief_door_palace:c.chief_door.palace
});
async function setup(page:Page,mutate?:(response:any)=>void){
  const calls:any[]=[],fixtures:any[]=[],errors:string[]=[],aiPosts:string[]=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("request",r=>{if(r.method()==="POST"&&r.url().includes("/api/v1/ai/"))aiPosts.push(r.url())});
  await page.route("**/api/v1/ai/status",r=>r.fulfill({json:{ai_enabled:false}}));
  await page.route("**/api/v1/public/execute",r=>{
    const req=r.request().postDataJSON();calls.push(req);
    const f=fixture(req.input.value);mutate?.(f);fixtures.push(f);
    return r.fulfill({json:f});
  });
  return {calls,fixtures,errors,aiPosts};
}
async function assertFacts(panel:Locator,chart:any){
  await expect(panel).toBeVisible();
  await expect(panel.locator("[data-qimen-fact]")).toHaveCount(12);
  for(const [key,val] of Object.entries(expected(chart)))await expect(panel.locator('[data-qimen-fact="'+key+'"]')).toHaveText(String(val));
  await expect(panel.getByText("值使寄宫前落宫",{exact:true})).toBeVisible();
  await expect(panel.getByText("时序起算落宫号，并非值使本位")).toBeVisible();
}
async function contrast(loc:Locator){
  return loc.evaluate(el=>{
    const rgb=(s:string)=>s.match(/[\d.]+/g)!.map(Number);let cur:Element|null=el,background=[255,255,255],parents:number[][]=[];
    while(cur){parents.push(rgb(getComputedStyle(cur).backgroundColor));cur=cur.parentElement;}
    for(const c of parents.reverse()){const a=c[3]??1;background=background.map((v,i)=>v*(1-a)+c[i]*a);}
    const c=rgb(getComputedStyle(el).color),L=(a:number[])=>a.slice(0,3).map(x=>(x/=255)<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((x,v,i)=>x+v*[.2126,.7152,.0722][i],0);
    return (Math.max(L(c),L(background))+.05)/(Math.min(L(c),L(background))+.05);
  });
}
for(const theme of ["night","paper"])for(const width of [360,390,1440]){
 test(`returned Qimen facts same in entry and detail, ${theme}/${width}`,async({page})=>{
  await page.addInitScript(t=>localStorage.setItem("tianji.theme",t),theme);
  await page.setViewportSize({width,height:844});const s=await setup(page);
  for(const [i,value] of [noon,rehost,last,next].entries()){
    await page.goto("/qimen");await page.locator("#field-date").fill(value.slice(0,10));await page.locator("#field-time").fill(value.slice(11,16));await page.getByRole("button",{name:"确认资料",exact:true}).click();
    const panel=page.getByRole("region",{name:panelLabel});await expect(panel).toBeVisible();await assertFacts(panel,s.fixtures[2*i].chart);
    await expect(panel.locator("[data-qimen-rehost]")).toHaveCount(value===rehost?1:0);
    if(value===rehost)await expect(panel.locator("[data-qimen-rehost]")).toContainText("5 → 实际落宫 2（中宫寄坤）");
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    for(const node of await panel.locator("h3,h4,p,dt,dd,small").all())expect(await contrast(node),await node.evaluate(e=>[e.textContent,getComputedStyle(e).color,getComputedStyle(e).getPropertyValue("--panel-ink"),getComputedStyle(e.parentElement!).backgroundColor].join(" | "))).toBeGreaterThanOrEqual(4.5);
    if(process.env.QIMEN_FACT_SCREENSHOTS&&theme==="night"&&value===noon){await page.setViewportSize({width,height:1400});await panel.screenshot({path:process.env.QIMEN_FACT_SCREENSHOTS+"/qimen-home-"+width+".png"});await page.setViewportSize({width,height:844});}
    const previous=s.calls.length;await page.getByRole("link",{name:"查看完整结果页",exact:true}).click();await expect(panel).toBeVisible();await assertFacts(panel,s.fixtures[2*i+1].chart);
    expect(s.calls.length).toBe(previous+1);expect(s.calls.at(-1)).toEqual(s.calls.at(-2));
    for(const node of await panel.locator("h3,h4,p,dt,dd,small").all())expect(await contrast(node),await node.evaluate(e=>[e.textContent,getComputedStyle(e).color,getComputedStyle(e).getPropertyValue("--panel-ink"),getComputedStyle(e.parentElement!).backgroundColor].join(" | "))).toBeGreaterThanOrEqual(4.5);
    const nine=page.getByRole("region",{name:"九宫查阅"});await expect(nine.locator("[data-palace]")).toHaveCount(9);
    await nine.getByRole("button",{name:"查阅巽4宫"}).click();expect(s.calls.length).toBe(previous+1);
    for(const name of ["专业详解","大众解读"]){await page.getByRole("tab",{name,exact:true}).click();await assertFacts(panel,s.fixtures[2*i+1].chart);expect(s.calls.length).toBe(previous+1);}
    if(process.env.QIMEN_FACT_SCREENSHOTS&&theme==="night"&&value===noon){await page.setViewportSize({width,height:1400});await panel.screenshot({path:process.env.QIMEN_FACT_SCREENSHOTS+"/qimen-detail-"+width+".png"});await page.setViewportSize({width,height:844});}
  }
  expect(s.calls).toHaveLength(8);expect(s.errors).toEqual([]);expect(s.aiPosts).toEqual([]);
 });
}
test("second boundary uses existing exact detail inputs and displays backend values verbatim",async({page})=>{
 const s=await setup(page);
 for(const [i,value] of [before,at].entries()){
  await page.goto("/qimen/result?value="+encodeURIComponent(value));
  const panel=page.getByRole("region",{name:panelLabel});await expect(panel).toBeVisible();await assertFacts(panel,s.fixtures[i].chart);
  await expect(panel.locator('[data-qimen-fact="solar_term"]')).toHaveText(i?"夏至":"芒种");
  await expect(page.getByTestId("core-interpretation")).toContainText(i?"阴第9局":"阳第6局");
  expect(s.calls[i].input.value).toBe(value);
 }
 expect(s.calls).toHaveLength(2);expect(s.errors).toEqual([]);expect(s.aiPosts).toEqual([]);
});
const badCases:[string,(f:any)=>void,string[]][]=[
 ["missing raw",(f)=>delete f.chart.chief_door_raw,["chief_door_raw","chief_door_palace"]],
 ["illegal center redirect",(f)=>{f.chart.chief_door_raw="5";},["chief_door_raw","chief_door_palace"]],
 ["door duplicate conflict",(f)=>f.chart.chief_door_palace="2",["chief_door_raw","chief_door_palace"]],
 ["door map conflict",(f)=>f.chart.door_positions["死门"]="2",["chief_door_raw","chief_door_palace"]],
 ["star origin conflict",(f)=>f.chart.chief_star_origin="6",["chief_star_origin"]],
 ["star center origin invented",(f)=>{f.chart.chief_star.origin="5";f.chart.chief_star_origin="5";},["chief_star_origin"]],
 ["star actual mismatch",(f)=>f.chart.chief_star_palace="2",["chief_star_palace"]],
 ["calendar missing and wrong format",(f)=>{delete f.chart.calendar.solar_term_started_at;f.chart.calendar.local_datetime="2000-01-07T12:00:00";},["solar_term_started_at","local_datetime"]],
 ["calendar envelope conflict",(f)=>{f.calendar.day_ganzhi="丙寅";f.calendar.solar_term_started_at="2000-01-06 09:00:43+08:00";},["day_ganzhi","solar_term_started_at"]],
 ["top level pillar conflict",(f)=>f.chart.hour_ganzhi="甲子",["hour_ganzhi"]],
 ["unsupported boundary and provider",(f)=>{f.chart.calendar.day_boundary="zi-start";delete f.chart.calendar.calendar_provider;},["day_boundary","calendar_provider"]],
 ["missing or invalid futou",(f)=>f.chart.futou_branch="甲",["futou_branch"]]
];
for(const [label,mutate,rejected] of badCases)test(`local refusal: ${label}`,async({page})=>{
 const s=await setup(page,mutate);
 await page.goto("/qimen/result?value="+encodeURIComponent(noon));const panel=page.getByRole("region",{name:panelLabel});await expect(panel).toBeVisible();
 for(const [key,val] of Object.entries(expected(fixture(noon).chart)))await expect(panel.locator('[data-qimen-fact="'+key+'"]')).toHaveText(rejected.includes(key)?UNAVAILABLE:String(val));
 await expect(panel.locator("[data-qimen-rehost]")).toHaveCount(0);
 await expect(page.getByRole("region",{name:"九宫查阅"}).locator("[data-palace]")).toHaveCount(9);
 expect(s.calls).toHaveLength(1);expect(s.errors).toEqual([]);expect(s.aiPosts).toEqual([]);
});
