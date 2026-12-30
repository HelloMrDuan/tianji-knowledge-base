import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

// Recorded public fixtures (life and romance) and a career envelope wrapping
// the recorded life-career subsection. This is controlled HTTP/real Chromium,
// not a sealed engine or newly generated birth chart.
const fixture = (name:string) => JSON.parse(readFileSync(new URL("./fixtures/"+name+".json",import.meta.url),"utf8"));
const life = fixture("tj03199-life-themes")["2026"];
const romance = fixture("tj031109-romance-reviewed-public")["hit"];
const career = {...life, scenario_id:"career", result:{...life.result.career, release_scope:"career_wealth_structure_only"}};
const cases = [
  {path:"/career-wealth-structure", id:"career", selector:".career-result", submit:"查看事业财运结构", old:career},
  {path:"/romance-structure", id:"romance", selector:".romance-result", submit:"查看桃花结构", old:romance},
  {path:"/life-overview", id:"life", selector:".life-result", submit:/生成人生总览|生成我的人生总览|查看人生总览/, old:life},
];
const stored = (page:any) => page.evaluate(()=>({
  birth:localStorage.getItem("tianji.profile.birth.v1"),
  year:localStorage.getItem("tianji.scenario.target-year.v1")
}));
for(const item of cases) test(`annual response identity: ${item.id} rejects a different year before rendering or saving`,async({page},testInfo)=>{
  const posts:any[]=[];
  let payload=structuredClone(item.old);
  await page.route("**/*",route=>{
    const u=new URL(route.request().url());
    return ["localhost","127.0.0.1"].includes(u.hostname)||["data:","blob:"].includes(u.protocol)?route.continue():route.abort();
  });
  await page.route("**/api/v1/ai/status",route=>route.fulfill({json:{ai_enabled:false}}));
  await page.route("**/api/v1/scenarios/public",route=>{
    posts.push(route.request().postDataJSON());
    return route.fulfill({json:payload});
  });
  await page.setViewportSize({width:390,height:844});
  await page.goto(item.path);
  await page.getByRole("button",{name:"填入示例",exact:true}).click();
  await page.getByLabel("观察年份").fill("2026");
  await page.getByRole("button",{name:item.submit}).click();
  await expect(page.locator(item.selector)).toBeVisible();
  const before=await stored(page);
  expect(before.year).toBe("2026");
  await page.getByLabel("出生日期").fill("2000-01-08");
  await page.getByLabel("观察年份").fill("2027");
  await page.getByRole("button",{name:item.submit}).click();
  await expect.poll(()=>posts.length).toBe(2);
  expect(posts[1]).toMatchObject({scenario_id:item.id,input:{target_year:2027}});
  await expect(page.getByRole("alert")).toContainText("返回的观察年份与请求不一致");
  await expect(page.locator(item.selector)).toHaveCount(0);
  expect(await stored(page)).toEqual(before);
  if(process.env.ANNUAL_IDENTITY_CAPTURE) {
    await page.getByRole("alert").scrollIntoViewIfNeeded();
    await page.screenshot({path:testInfo.outputPath(item.id+"-rejected.png"),animations:"disabled"});
  }
  // Missing, string, and null identities cannot be treated as a valid year.
  for (const invalid of [undefined,"2027",null]) {
    payload=structuredClone(item.old);
    const target=item.id==="life"?payload.result:payload.result.target_year;
    const key=item.id==="life"?"target_year":"year";
    if(invalid===undefined) delete target[key]; else target[key]=invalid;
    await page.getByRole("button",{name:item.submit}).click();
    await expect(page.getByRole("alert")).toContainText("返回的观察年份与请求不一致");
    await expect(page.locator(item.selector)).toHaveCount(0);
    expect(await stored(page)).toEqual(before);
  }
  payload=structuredClone(item.old);
  await page.getByLabel("观察年份").fill("2026");
  await page.getByRole("button",{name:item.submit}).click();
  await expect(page.locator(item.selector)).toBeVisible();
  expect(posts.map(x=>x.input.target_year)).toEqual([2026,2027,2027,2027,2027,2026]);
});

test("annual response identity: life rejects missing or conflicting source-section year even when outer year matches",async({page})=>{
  const bad=[structuredClone(life),structuredClone(life),structuredClone(life),structuredClone(life),structuredClone(life)];
  bad[0].result.yearly.target_year.year=2027;
  delete bad[1].result.romance.target_year.year;
  bad[2].result.career.target_year.year="2026";
  delete bad[3].result.target_year;
  bad[4].result.career.target_year.year=2025;
  let n=0;
  await page.route("**/api/v1/ai/status",route=>route.fulfill({json:{ai_enabled:false}}));
  await page.route("**/api/v1/scenarios/public",route=>route.fulfill({json:bad[n++]??life}));
  await page.goto("/life-overview");
  await page.getByRole("button",{name:"填入示例",exact:true}).click();
  await page.getByLabel("观察年份").fill("2026");
  for(const _ of bad){
    await page.locator(".life-submit").click();
    await expect(page.getByRole("alert")).toContainText("返回的观察年份与请求不一致");
    await expect(page.locator(".life-result")).toHaveCount(0);
    expect(await stored(page)).toEqual({birth:null,year:null});
  }
  await page.locator(".life-submit").click();
  await expect(page.locator(".life-result")).toBeVisible();
  expect(n).toBe(6);
});
