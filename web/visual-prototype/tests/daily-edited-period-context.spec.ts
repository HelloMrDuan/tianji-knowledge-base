import {test,expect} from "@playwright/test";
import {readFileSync} from "node:fs";
const fixture=()=>JSON.parse(readFileSync("tests/fixtures/dual-layer-fortune-daily.json","utf8"));
for(const [origin,original,changed,width] of [["weekly","2025-12-29","2026-01-12",360],["monthly","2024-02-29","2024-03-01",390]] as const){
 test(`${origin}: editing a drilled date updates notice, sample and return destination`,async({page})=>{
   await page.setViewportSize({width,height:844});
   const posts:any[]=[];let release:()=>void=()=>{};
   const gate=new Promise<void>(resolve=>{release=resolve});
   const blocked:string[]=[];
   await page.route("**/api/**",async r=>{
     const path=new URL(r.request().url()).pathname;
     if(path==="/api/v1/ai/status")return r.fulfill({json:{ai_enabled:false,vendor_available:false,vendors:[]}});
     if(path!=="/api/v1/scenarios/public"){blocked.push(path);return r.abort()}
     const request=r.request().postDataJSON();posts.push(request);
     if(posts.length===1)await gate;
     const data=fixture();data.result.target_day.date=request.input.target_date;
     try{await r.fulfill({json:data})}catch{/* route may close after navigation */}
   });
   await page.goto(`/daily-structure?date=${original}&from=${origin}`);
   const date=page.getByLabel("查看日期",{exact:true}),notice=page.locator(".period-navigation-notice");
   const link=notice.getByRole("link",{name:origin==="weekly"?"返回这一周":"返回这一月",exact:true});
   await expect(date).toHaveValue(original);
   await page.getByRole("button",{name:"填入示例"}).click();
   await page.locator("form button[type=submit]").first().click();
   await expect.poll(()=>posts.length).toBe(1);
   await date.fill(changed);
   await expect(notice).toContainText(changed);
   await expect(notice).not.toContainText(original);
   await expect(link).toHaveAttribute("href",`/${origin}-structure?date=${changed}`);
   await page.getByRole("button",{name:"填入示例"}).click();
   await expect(date).toHaveValue(changed);
   release();
   await expect(page.getByTestId("core-interpretation")).toHaveCount(0);
   await page.locator("form button[type=submit]").first().click();
   await expect(page.getByTestId("core-interpretation")).toContainText(changed);
   expect(posts.map(p=>p.input.target_date)).toEqual([original,changed]);
   await expect(link).toHaveAttribute("href",`/${origin}-structure?date=${changed}`);
   expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
   await link.click();
   await expect(page.getByLabel(origin==="weekly"?"本周参考日期":"查看月份",{exact:true})).toHaveValue(origin==="weekly"?changed:changed.slice(0,7));
   expect(posts).toHaveLength(2);expect(blocked).toEqual([]);
   expect(page.url()).not.toContain("2000-01-07");
 });
}
test("a cleared/out-of-range selection does not generate a stale return link; sample keeps the blank",async({page})=>{
  await page.goto("/daily-structure?date=2024-02-29&from=monthly");
  const date=page.getByLabel("查看日期",{exact:true}),notice=page.locator(".period-navigation-notice");
  await date.fill("");
  await expect(notice).toContainText("请选择有效的查看日期");
  await expect(notice.getByRole("link")).toHaveCount(0);
  await page.getByRole("button",{name:"填入示例"}).click();
  await expect(date).toHaveValue("");
  await date.fill("2101-01-01");
  await expect(notice.getByRole("link")).toHaveCount(0);
  await date.fill("2024-03-01");
  await expect(notice.getByRole("link")).toHaveAttribute("href","/monthly-structure?date=2024-03-01");
});
test("invalid inbound query is not silently turned into today's date by filling sample",async({page})=>{
  await page.goto("/daily-structure?date=2025-02-29&from=weekly");
  await page.getByRole("button",{name:"填入示例"}).click();
  await expect(page.getByLabel("查看日期",{exact:true})).toHaveValue("");
  await expect(page.locator(".period-navigation-notice").getByRole("link")).toHaveCount(0);
});
