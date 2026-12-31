/** Controlled UI contract only: repository synthetic fixtures; no actual source or private data. */
import { expect,test } from "@playwright/test";
import {readFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
const here=path.dirname(fileURLToPath(import.meta.url));
const DOMAIN=JSON.parse(readFileSync(path.join(here,"fixtures/tj0427-bazi-profile-domain.json"),"utf8"));
const SCENARIO=JSON.parse(readFileSync(path.join(here,"fixtures/tj0427-bazi-profile-scenario.json"),"utf8"));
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

for (const [theme,width] of [["night",360],["paper",1440]] as const) {
 test(`controlled Bazi result order and culture state (${theme}/${width})`,async({page},testInfo)=>{
  await page.setViewportSize({width,height:width===360?800:900});
  await page.addInitScript(t=>localStorage.setItem("tianji.theme",t),theme);
  const posts:{path:string,body:unknown}[]=[];const errors:string[]=[];
  page.on("request",r=>{if(r.method()==="POST"&&r.url().includes("/api/v1/"))posts.push({path:new URL(r.url()).pathname,body:r.postDataJSON()})});
  page.on("pageerror",e=>errors.push(String(e)));
  await page.route("**/api/v1/ai/status",r=>r.fulfill({json:{ai_enabled:false}}));
  await page.route("**/api/v1/public/execute",r=>r.fulfill({json:DOMAIN}));
  await page.route("**/api/v1/scenarios/public",r=>r.fulfill({json:SCENARIO}));
  await page.route(routePath,r=>r.fulfill({json:fixture(r.request().postDataJSON().ganzhi)}));
  await page.goto("/bazi-profile");
  await expect(page.locator(".bazi-empty")).toBeVisible();
  expect(posts).toEqual([]);
  const independent=page.locator("#bazi-culture-lookup");
  await independent.locator("summary").click();
  await independent.getByLabel("干支",{exact:true}).selectOption("甲子");
  await independent.getByRole("button",{name:"查阅典籍"}).click();
  const lookupResult=independent.getByRole("region",{name:"传统干支查阅结果"});
  await expect(lookupResult).toContainText("甲子");
  const lookupText=await lookupResult.innerText();
  expect(posts).toEqual([{path:"/api/v1/bazi/cultural-lookup",body:{ganzhi:"甲子"}}]);
  const selects=page.locator("form.bazi-input-card select");
  for(const [i,v] of ["2024","2","11","16","27"].entries())await selects.nth(i).selectOption(v);
  await page.getByRole("button",{name:"生成基础档案",exact:true}).click();
  const result=page.locator(".bazi-live-result");
  await expect(result.getByRole("table",{name:"四柱基础速览"})).toBeVisible();
  await expect.poll(()=>posts.map(p=>p.path)).toEqual(["/api/v1/bazi/cultural-lookup","/api/v1/public/execute","/api/v1/scenarios/public"]);
  await expect(lookupResult).toHaveText(lookupText,{useInnerText:true});
  await expect(independent.getByLabel("干支",{exact:true})).toHaveValue("甲子");
  // Actual browser DOM position, same existing result/panel IDs on old and new.
  const order=await page.evaluate(()=>({resultTop:document.querySelector(".bazi-live-result")!.getBoundingClientRect().top+scrollY,lookupTop:document.querySelector("#bazi-culture-lookup")!.getBoundingClientRect().top+scrollY}));
  console.log("ORDER",JSON.stringify({theme,width,...order}));
  await result.locator(".bazi-pillar-overview").scrollIntoViewIfNeeded();
  await page.screenshot({path:testInfo.outputPath("result.png")});
  expect(order.resultTop).toBeLessThan(order.lookupTop);
  const before=posts.slice();
  const jump=page.getByRole("link",{name:"独立查阅干支与十神原典"});
  await expect(jump).toHaveAttribute("href","#bazi-classical-library");
  await jump.focus();await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#bazi-classical-library$/);
  const section=page.getByRole("region",{name:"传统原典查阅"});
  // Preserve the existing viewport assertion and require synchronous
  // arrival as well: a long native smooth scroll can lose to focus scrolling.
  const headingInViewport=()=>page.evaluate(()=>{const rect=document.getElementById("bazi-classical-library-title")!.getBoundingClientRect();return rect.top>=0&&rect.bottom<=innerHeight;});
  expect(await headingInViewport()).toBe(true);
  await expect(section.getByRole("heading",{name:"传统原典查阅"})).toBeInViewport();
  await expect(section).toBeFocused();
  const historyLength=await page.evaluate(()=>history.length);
  // Same-fragment invocation must land again without duplicate history or POSTs.
  await jump.focus();await page.keyboard.press("Enter");
  expect(await headingInViewport()).toBe(true);
  await expect(section).toBeFocused();
  expect(await page.evaluate(()=>history.length)).toBe(historyLength);
  await expect(lookupResult).toHaveText(lookupText,{useInnerText:true});
  expect(posts).toEqual(before);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({path:testInfo.outputPath("shelf.png")});
  await page.emulateMedia({media:"print"});
  await expect(section).toBeHidden();await expect(result).toBeVisible();
  expect(errors).toEqual([]);
 });
}
