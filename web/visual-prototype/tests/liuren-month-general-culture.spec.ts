import {test,expect} from "@playwright/test";

// Controlled rendering fixtures only, never authentic classical excerpts.
const route="**/api/v1/liuren/month-general-culture";
const reply=(name:string,branch:string)=>({
  status:"reviewed_culture_lookup",kind:"historical_month_general",name,branch,
  historical_term:"合成名",historical_star_segment:"合成次",edition:"六壬指南（国图1925校勘本）",
  locator:"PDF 12；书内卷一二；正文c1",grade:"C",evidence_fragments:name==="神后"?["测试一","测试二"]:["测试原文"],
  fragments_contiguous:name!=="神后",scope:"仅历史文化名目查阅，不重排月将或占断。",ai_enabled:false,personal_prediction:false
});
test("twelve month-general options explicitly query matched names, stale selection never leaks",async({page})=>{
  const calls:unknown[]=[]; let release:()=>void=()=>{};let started:()=>void=()=>{};
  const wait=new Promise<void>(r=>started=r), hold=new Promise<void>(r=>release=r);
  await page.setViewportSize({width:360,height:800});
  await page.route(route,async r=>{
    const body=r.request().postDataJSON();calls.push(body);
    if(body.name==="登明"){started();await hold;}
    await r.fulfill({json:reply(body.name,body.branch)});
  });
  await page.goto("/liuren");
  const panel=page.locator("#liuren-month-general-culture"), select=panel.getByLabel("月将名与地支");
  const submit=panel.getByRole("button",{name:"查阅月将原典"});
  await expect(select.locator("option")).toHaveCount(12);
  expect(calls).toHaveLength(0);
  await submit.click();await wait;
  await select.selectOption("神后");
  release();
  await expect(panel.locator('article')).toHaveCount(0);
  await submit.click();
  await expect(panel.getByRole("heading",{name:/神后（子）/})).toBeVisible();
  await expect(panel.getByText("所列为分段短引", {exact:false})).toBeVisible();
  expect(calls).toEqual([{kind:"historical_month_general",name:"登明",branch:"亥"},{kind:"historical_month_general",name:"神后",branch:"子"}]);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
test("missing and mismatched sources fail closed with no prior quote",async({page})=>{
  await page.route(route,r=>r.fulfill({status:503,body:"missing"}));
  await page.goto("/liuren");
  const panel=page.locator("#liuren-month-general-culture"), submit=panel.getByRole("button",{name:"查阅月将原典"});
  await submit.click();
  await expect(panel.getByRole("alert")).toBeVisible();
  await expect(panel.locator("article")).toHaveCount(0);
  await page.unroute(route);
  await page.route(route,r=>r.fulfill({json:{...reply("登明","亥"),personal_prediction:true}}));
  await submit.click();await expect(panel.getByRole("alert")).toBeVisible();
  await expect(panel.locator("article")).toHaveCount(0);
});
