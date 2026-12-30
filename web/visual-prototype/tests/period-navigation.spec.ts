import {test,expect,type Page} from "@playwright/test";
import {readFileSync} from "node:fs";
const fixture=(name:string)=>JSON.parse(readFileSync(`tests/fixtures/dual-layer-fortune-${name}.json`,"utf8"));
async function stub(page:Page){
 const posts:any[]=[]; const blocked:string[]=[];
 await page.route("**/api/**",async r=>{
   const path=new URL(r.request().url()).pathname;
   if(path==="/api/v1/ai/status")return r.fulfill({json:{ai_enabled:false,vendor_available:false,vendors:[]}});
   if(path!=="/api/v1/scenarios/public"){blocked.push(path);return r.abort();}
   const request=r.request().postDataJSON();posts.push(request);const data=fixture(request.scenario_id);
   if(request.scenario_id==="daily")data.result.target_day.date=request.input.target_date;
   // The same recorded week can be requested through any of its seven dates.
   // Echo only that actual request identity; its stored day facts are unchanged.
   if(request.scenario_id==="weekly"){const w=data.result.week;expect(request.input.anchor_date>=w.start_date&&request.input.anchor_date<=w.end_date).toBe(true);w.anchor_date=request.input.anchor_date;}
   return r.fulfill({json:data});
 });return {posts,blocked};
}
async function noOverflow(page:Page){expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);}
async function fill(page:Page){await page.getByLabel("出生日期",{exact:true}).fill("2000-01-07");await page.getByLabel("出生时间",{exact:true}).fill("12:00");}
async function submit(page:Page){await page.locator("form button[type=submit]").first().click();await expect(page.getByTestId("core-interpretation")).toBeVisible();}
for(const [mode,width,date] of [["weekly",360,"2026-09-28"],["monthly",390,"2026-10-01"],["monthly",1280,"2026-10-01"]] as const){
 test(`${mode}/${width}: calendar day -> exact daily request -> same period`,async({page})=>{
  await page.setViewportSize({width,height:844});const {posts,blocked}=await stub(page);
  await page.goto(`/${mode}-structure`);await fill(page);
  if(mode==="weekly")await page.getByLabel("本周参考日期").fill("2026-10-04");else await page.getByLabel("查看月份").fill("2026-10");
  await submit(page);
  const link=page.getByRole("link",{name:`查看 ${date} 日结构`,exact:true});
  await expect(link).toBeVisible();expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await noOverflow(page);expect(posts).toHaveLength(1);
  const contrast = await page.locator(".period-calendar").evaluate(e=>{
   const luminance=(color:string)=>{const v=color.match(/\d+(?:\.\d+)?/g)!.slice(0,3).map(x=>Number(x)/255).map(x=>x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4);return v[0]*0.2126+v[1]*0.7152+v[2]*0.0722;};
   const bg=luminance(getComputedStyle(e).backgroundColor);
   return [...e.querySelectorAll(".result-section-heading h2,.result-section-heading small")].map(x=>{const fg=luminance(getComputedStyle(x).color);return (Math.max(bg,fg)+0.05)/(Math.min(bg,fg)+0.05);});
  });
  expect(contrast).toHaveLength(2);expect(Math.min(...contrast)).toBeGreaterThanOrEqual(4.5);
  if(width===390&&process.env.PERIOD_CAPTURE){await link.scrollIntoViewIfNeeded();await page.screenshot({path:process.env.PERIOD_CAPTURE+"/after-monthly-390.png"});}
  await link.click();await expect(page.getByLabel("查看日期")).toHaveValue(date);
  await expect(page.getByLabel("出生日期")).toHaveValue("2000-01-07");await expect(page.getByLabel("出生时间")).toHaveValue("12:00");const hourControl=page.locator("label").filter({has:page.getByText("目标时辰（可选）",{exact:true})}).locator("select");await expect(hourControl).toHaveCount(1);await expect(hourControl).toHaveValue("");
  expect(posts).toHaveLength(1);expect(page.url()).not.toContain("2000-01-07");await noOverflow(page);
  if(width===390&&process.env.PERIOD_CAPTURE){await page.getByLabel("查看日期").evaluate(e=>e.scrollIntoView({block:"center",behavior:"instant"}));await page.screenshot({path:process.env.PERIOD_CAPTURE+"/after-daily-390.png"});}
  await submit(page);
  expect(posts).toHaveLength(2);expect(posts[1].scenario_id).toBe("daily");expect(posts[1].input.target_date).toBe(date);
  expect(posts[1].input.birth_value).toEqual(posts[0].input.birth_value);expect(posts[1].input.birth_zone).toEqual(posts[0].input.birth_zone);
  expect(posts[1].input).not.toHaveProperty("target_hour");
  await expect(page.getByTestId("core-interpretation")).toContainText(date);
  await page.getByRole("link",{name:mode==="weekly"?"返回这一周":"返回这一月",exact:true}).click();
  await expect(mode==="weekly"?page.getByLabel("本周参考日期"):page.getByLabel("查看月份")).toHaveValue(mode==="weekly"?date:date.slice(0,7));
  expect(posts).toHaveLength(2);await submit(page);expect(posts).toHaveLength(3);
  expect(posts[2].input[mode==="weekly"?"anchor_date":"target_month"]).toBe(mode==="weekly"?date:date.slice(0,7));
  expect(posts[2].input.birth_value).toEqual(posts[0].input.birth_value);expect(blocked).toEqual([]);await noOverflow(page);
 });
}
test("invalid or duplicate date links never silently calculate today",async({page})=>{
 const {posts}=await stub(page);
 for(const query of ["date=2025-02-29&from=weekly","date=2026-01-01&date=2026-01-02","date=2026-01-01&from=bad","date=2026-01-01&birth=private"]){
  await page.goto("/daily-structure?"+query);await expect(page.getByRole("status")).toContainText("链接日期无效");await expect(page.getByLabel("查看日期")).toHaveValue("");
 }
 await page.goto("/monthly-structure?date=2026-02-30");await expect(page.getByLabel("查看月份")).toHaveValue("");expect(posts).toHaveLength(0);
 await page.goto("/daily-structure?date=2024-02-29&from=monthly");await expect(page.getByLabel("查看日期")).toHaveValue("2024-02-29");expect(posts).toHaveLength(0);
 await page.getByRole("button",{name:"填入示例"}).click();await expect(page.getByLabel("查看日期")).toHaveValue("2024-02-29");
});
test("browser back and forward bind date context, discard stale report",async({page})=>{
 const {posts}=await stub(page);await page.goto("/daily-structure?date=2026-10-01&from=monthly");await fill(page);await submit(page);
 await page.getByRole("link",{name:"返回这一月",exact:true}).click();await expect(page.getByLabel("查看月份")).toHaveValue("2026-10");await page.goBack();
 await expect(page.getByLabel("查看日期")).toHaveValue("2026-10-01");await expect(page.getByTestId("core-interpretation")).toHaveCount(0);
 await page.goForward();await expect(page.getByLabel("查看月份")).toHaveValue("2026-10");expect(posts).toHaveLength(1);
});
