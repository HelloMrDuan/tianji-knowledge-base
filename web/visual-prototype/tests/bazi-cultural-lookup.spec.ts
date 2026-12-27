/** Actual browser, synthetic response fixture. No actual classical corpus. */
import { expect,test,type Route } from "@playwright/test";
const routePath="**/api/v1/bazi/cultural-lookup";
const stems="甲乙丙丁戊己庚辛壬癸",branches="子丑寅卯辰巳午未申酉戌亥";
const cycle=Array.from({length:60},(_,i)=>stems[i%10]+branches[i%12]);
function fixture(ganzhi:string) {
  const i=cycle.indexOf(ganzhi), j=Math.floor(i/2)*2,h=Math.floor(i/10)*10;
  const editions=["国图明万历刻本","哈佛燕京约1735补刊本"];
  const cite=(edition:string,text:string,chapter:string,locator="PDF 1R")=>({edition,text,chapter,locator,grade:"C"});
  const chapter="卷一·論納音取象";
  return {status:"reviewed_culture_lookup",scope:"仅传统文化查阅，不作命理判断。",ganzhi,ai_enabled:false,
    nayin:{pair:cycle.slice(j,j+2),element:"金",editions:editions.map((edition,n)=>({
      ...cite(edition,n===0?"甲樣金":"乙樣金",chapter),
      reading_uncertain:n===0,alternate_readings:n===0?[cite(edition,"丙樣金",chapter,"PDF 2R")]:[],
    }))},
    xunkong:{xun_start:cycle[h],members:cycle.slice(h,h+10),unlisted_branches:[branches[(h+10)%12],branches[(h+11)%12]],
      editions:editions.map(e=>cite(e,"甲乙丙丁戊己庚辛壬癸","卷三·論空亡")),note:"循环推导，不声称原书逐条列载。"}};
}
test("explicit symbol, no natal input, editions separate, mobile, negative",async ({page},testInfo)=>{
  await page.setViewportSize({width:390,height:844});
  const bodies:unknown[]=[];
  await page.route(routePath,r=>{const body=r.request().postDataJSON();bodies.push(body);return r.fulfill({json:fixture(body.ganzhi)});});
  await page.goto("/bazi-profile");
  await page.getByText("专业查阅 · 纳音与六旬",{exact:true}).click();
  const select=page.getByLabel("干支",{exact:true});
  const submit=page.getByRole("button",{name:"查阅典籍"});
  await expect(submit).toBeDisabled();await expect(select).toHaveValue("");expect(bodies).toEqual([]);
  await select.selectOption("甲子");await submit.click();
  const out=page.getByRole("region",{name:"传统干支查阅结果"});
  await expect(out).toContainText("甲樣金（疑读，保留原版差异）");
  await expect(out).toContainText("乙樣金");await expect(out).toContainText("同版异文：丙樣金");
  await expect(out).toContainText("旬首：甲子");await expect(out).toContainText("未列二支：戌、亥");
  expect(bodies).toEqual([{ganzhi:"甲子"}]);
  await page.locator("#bazi-culture-lookup").screenshot({path:testInfo.outputPath("synthetic-mobile-lookup.png")});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBeTruthy();
  await page.unroute(routePath);await page.route(routePath,r=>r.fulfill({status:503,json:{detail:"source not admitted"}}));
  await select.selectOption("癸亥");await expect(out).toHaveCount(0);await submit.click();
  await expect(page.locator("#bazi-culture-lookup").getByRole("alert")).toContainText("暂未完成资料核验");await expect(out).toHaveCount(0);
});
test("late old response cannot overwrite newer input, malformed response rejected",async({page})=>{
  let old:Route|null=null;let release:()=>void=()=>{};
  await page.route(routePath,async r=>{
    const body=r.request().postDataJSON();
    if(body.ganzhi==="甲子") {
      old=r; await new Promise<void>(resolve=>{release=resolve;});return r.fulfill({json:fixture("甲子")});
    }
    if(body.ganzhi==="癸亥") return r.fulfill({json:fixture("癸亥")});
    return r.fulfill({json:{...fixture(body.ganzhi),raw_private:"not permitted"}});
  });
  await page.goto("/bazi-profile");await page.getByText("专业查阅 · 纳音与六旬",{exact:true}).click();
  const select=page.getByLabel("干支",{exact:true});const submit=page.getByRole("button",{name:"查阅典籍"});
  await select.selectOption("甲子");await submit.click();await expect.poll(()=>Boolean(old)).toBe(true);
  await select.selectOption("癸亥");await submit.click();
  const out=page.getByRole("region",{name:"传统干支查阅结果"});
  await expect(out).toContainText("癸亥 · 传统名目查阅");await expect(out).toContainText("未列二支：子、丑");
  const done=page.waitForResponse(r=>r.url().endsWith("/api/v1/bazi/cultural-lookup")&&r.request().postDataJSON().ganzhi==="甲子");
  release();await done;await expect(out).toContainText("癸亥 · 传统名目查阅");
  await select.selectOption("甲戌");await submit.click();
  await expect(page.locator("#bazi-culture-lookup").getByRole("alert")).toContainText("服务不可用");await expect(out).toHaveCount(0);
});
