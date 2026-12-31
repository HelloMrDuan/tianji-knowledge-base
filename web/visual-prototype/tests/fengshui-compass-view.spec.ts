import { expect, test, type Page } from "@playwright/test";

const exec = "**/api/v1/public/execute";
type Row = { mountain:string; center_degrees:number; start_degrees:number; end_degrees:number; wraps_zero:boolean; direction:string; element:string };
const north:Row = {mountain:"子",center_degrees:0,start_degrees:352.5,end_degrees:7.5,wraps_zero:true,direction:"北",element:"水"};
const south:Row = {mountain:"午",center_degrees:180,start_degrees:172.5,end_degrees:187.5,wraps_zero:false,direction:"南",element:"火"};
const next:Row = {mountain:"癸",center_degrees:15,start_degrees:7.5,end_degrees:22.5,wraps_zero:false,direction:"北",element:"水"};
const nextOpp:Row = {mountain:"丁",center_degrees:195,start_degrees:187.5,end_degrees:202.5,wraps_zero:false,direction:"南",element:"火"};
const before:Row = {mountain:"壬",center_degrees:345,start_degrees:337.5,end_degrees:352.5,wraps_zero:false,direction:"北",element:"水"};
const beforeOpp:Row={mountain:"丙",center_degrees:165,start_degrees:157.5,end_degrees:172.5,wraps_zero:false,direction:"南",element:"火"};
function response(degrees:number, own:Row, opposite:Row) {
  return {domain:"fengshui",variant:"compass-half-open-explicit-epoch-v1",mode:"production",deterministic:true,explanation_status:"disabled",rule_matches:[],trace:[],evidence:{},warnings:[],limitations:[],
    chart:{degrees,mountain:own.mountain,mountain_element:own.element,opposite:opposite.mountain,trigram:"坎",trigram_element:"水",sector:own,opposite_sector:opposite,period:null}};
}
const view = (page:Page)=>page.getByRole("figure",{name:"本次返回的二十四山测向方位图"});
const inputs = (page:Page)=>page.locator('form button[type="submit"]').first();
function visuallyAt(point: string, expected: number) {
  const [x,y]=point.split(",").map(Number);
  const angle=(Math.atan2(x-150,150-y)*180/Math.PI+360)%360;
  const delta=Math.abs((angle-expected+540)%360-180);
  expect(delta).toBeLessThan(1e-6);
}
test("actual rendered geometry follows returned north-crossing and half-open boundaries on both routes",async({page})=>{
  const cases = [[0,north,south],[359.99,north,south],[352.49,before,beforeOpp],[352.5,north,south],[7.49,north,south],[7.5,next,nextOpp]] as const;
  const calls:any[]=[];
  await page.route(exec,r=>{
    const body=r.request().postDataJSON();calls.push(body);
    const row=cases.find(c=>c[0]===body.input.degrees);
    if(!row) throw Error("unexpected degree");
    return r.fulfill({json:response(...row)});
  });
  let previous:string|null=null;
  for(const [degrees,own,other] of cases){
    await page.goto("/fengshui");
    await page.locator("#field-bearing").fill(String(degrees));
    await inputs(page).click();
    await expect(view(page)).toBeVisible();
    await expect(view(page)).toContainText(`本向 ${own.mountain}`);
    await expect(view(page)).toContainText(`对向 ${other.mountain}`);
    await expect(view(page)).toContainText(`${degrees}°`);
    const svg=view(page).locator("svg");await expect(svg).toHaveAttribute("aria-hidden","true");
    await expect(svg.locator("[data-angle]")).toHaveAttribute("data-angle",String(degrees));
    const arrow=await svg.locator("[data-angle]").getAttribute("points");
    visuallyAt(arrow!.split(" ")[0],degrees);
    const ownPath=await svg.locator("[data-sector=own]").getAttribute("d");
    visuallyAt(ownPath!.split(" ").slice(1,3).join(","),own.start_degrees);
    visuallyAt(ownPath!.split(" ").slice(9,11).join(","),own.end_degrees);
    const otherPath=await svg.locator("[data-sector=opposite]").getAttribute("d");
    expect(ownPath).not.toEqual(otherPath);
    if(degrees===359.99) expect(ownPath).toEqual(previous);
    previous=ownPath;
    await page.setViewportSize({width:360,height:844});
    await page.getByRole("link",{name:"查看完整结果页",exact:true}).click();
    const core=page.getByTestId("core-interpretation");
    await expect(core).toBeFocused();
    await expect.poll(()=>core.evaluate(e=>{
     const nav=e.closest(".dual-layer")?.querySelector(".report-navigator")?.getBoundingClientRect();
     const heading=e.querySelector("h2")!.getBoundingClientRect();
     const bottom=document.querySelector(".mobile-bottom-nav")?.getBoundingClientRect();
     return heading.top>=Math.max(0,nav?.bottom??0) && heading.bottom<=Math.min(innerHeight,bottom&&bottom.height&&bottom.top>0?bottom.top:innerHeight);
    })).toBe(true);
    await expect(view(page)).toBeVisible();
    await expect(view(page).locator("[data-sector=own]")).toHaveAttribute("d",ownPath!);
    await expect(view(page).locator("[data-sector=opposite]")).toHaveAttribute("d",otherPath!);
  }
  expect(calls.map(c=>c.input.degrees)).toEqual(cases.flatMap(c=>[c[0],c[0]]));
});

test("missing or contradictory returned geometry never draws a made-up compass",async({page})=>{
  const bad:((chart:any)=>void)[]=[
    c=>delete c.sector,
    c=>delete c.opposite_sector,
    c=>c.sector={...c.sector,wraps_zero:false},
    c=>c.sector={...c.sector,start_degrees:0},
    c=>c.sector={...c.sector,mountain:"午"},
    c=>c.degrees=7.5,
    c=>c.opposite_sector={...c.opposite_sector,mountain:"丁"},
    c=>c.opposite_sector={...c.opposite_sector,center_degrees:195,start_degrees:187.5,end_degrees:202.5},
    c=>c.degrees=360,
  ];
  let index=0;
  await page.route(exec,r=>{const result=response(0,north,south);bad[index](result.chart);return r.fulfill({json:result});});
  for(index=0;index<bad.length;index++){
    await page.goto("/fengshui/result?degrees=0");
    await expect(page.getByRole("note")).toContainText("方位图暂不可绘制");
    await expect(view(page)).toHaveCount(0);
    await expect(page.locator(".template-chart")).toContainText("本向");
  }
});

test("two themes, mobile and desktop, no overflow and no stale chart after editing",async({page})=>{
  await page.route(exec,r=>r.fulfill({json:response(0,north,south)}));
  await page.goto("/fengshui");
  await expect(view(page)).toHaveCount(0);
  await page.locator("#field-bearing").fill("0");await inputs(page).click();
  await expect(view(page)).toBeVisible();
  for(const theme of ["night","paper"]){
    await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
    for(const width of [320,360,390,768,1280]){
      await page.setViewportSize({width,height:844});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
      expect(await view(page).evaluate(e=>e.scrollWidth<=e.clientWidth)).toBeTruthy();
      await expect(view(page).locator(".compass-key-opposite")).toHaveText("□");
      await expect(view(page).locator(".compass-key-own")).toHaveText("■");
      expect((await inputs(page).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
  }
  await page.locator("#field-bearing").fill("10");
  await expect(view(page)).toHaveCount(0);
});

// Both routes use the same facts, but entry embeds the compass in a fixed paper result card.
test("controlled compass text and diagram contrast on both routes and themes",async({page},ti)=>{
 const {effectiveContrast}=await import("./fixtures/effective-contrast");
 const calls:unknown[]=[];await page.route(exec,r=>{calls.push(r.request().postDataJSON());return r.fulfill({json:response(0,north,south)})});
 const rows:{path:string,theme:string,width:number,text:number,graphic:number}[]=[];
 for(const theme of ["night","paper"]){
  await page.addInitScript(t=>localStorage.setItem("tianji.theme",t),theme);
  await page.goto("/fengshui");await page.locator("#field-bearing").fill("0");await inputs(page).click();await expect(view(page)).toBeVisible();
  for(const path of ["entry","detail"]){
   if(path==="detail"){await page.getByRole("link",{name:"查看完整结果页",exact:true}).click();await expect(view(page)).toBeVisible()}
   const v=view(page);const facts=await v.innerText();const sector=await v.locator('[data-sector=own]').getAttribute('d');
   for(const width of [360,1440]){await page.setViewportSize({width,height:844});await expect(page.locator("html")).toHaveAttribute("data-theme",theme);const results=await Promise.all([effectiveContrast(v.locator("figcaption")),effectiveContrast(v.locator(".compass-cardinal").first(),"fill"),effectiveContrast(v.locator(".compass-measurement"),"stroke"),effectiveContrast(v.locator(".fengshui-compass-legend strong").first())]);const row={path,theme,width,text:Math.min(results[0].ratio,results[1].ratio,results[3].ratio),graphic:results[2].ratio};console.log("CONTRAST",JSON.stringify(row));rows.push(row);expect(await v.innerText()).toBe(facts);expect(await v.locator('[data-sector=own]').getAttribute('d')).toBe(sector);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);if(width===360)await v.screenshot({path:ti.outputPath(`compass-${path}-${theme}.png`)})}
  }
 }
 expect(calls).toHaveLength(4);expect(rows).toHaveLength(8);for(const r of rows){expect(r.text,JSON.stringify(r)).toBeGreaterThanOrEqual(4.5);expect(r.graphic,JSON.stringify(r)).toBeGreaterThanOrEqual(3)}
});
