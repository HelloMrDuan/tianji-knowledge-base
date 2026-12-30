/** Actual backend-only annual identity witness. No route fulfillment or synthetic result. */
import { test, expect } from "@playwright/test";

const reports = [
  {path:"/career-wealth-structure", id:"career", root:".career-result", head:".career-result-head", submit:"查看事业财运结构"},
  {path:"/romance-structure", id:"romance", root:".romance-result", head:".romance-result-head", submit:"查看桃花结构"},
  {path:"/life-overview", id:"life", root:".life-result", head:".life-result-head", submit:/生成人生总览|生成我的人生总览|查看人生总览/},
] as const;

for (const report of reports) test(`live annual response identity: ${report.id} binds two distinct years and displayed Ganzhi to the actual returned facts`, async ({page}, info) => {
  const posts: unknown[] = [];
  page.on("request", req => {
    if (new URL(req.url()).pathname.endsWith("/scenarios/public") && req.method()==="POST") {
      posts.push(req.postDataJSON());
    }
  });
  await page.setViewportSize({width:390,height:844});
  await page.goto(report.path);
  await page.getByRole("button",{name:"填入示例",exact:true}).click();
  const seenGanzhi: string[] = [];
  for (const year of [2026,2027]) {
    await page.getByLabel("观察年份").fill(String(year));
    const observed=page.waitForResponse(r=>new URL(r.url()).pathname.endsWith("/scenarios/public") && r.request().method()==="POST");
    await page.getByRole("button",{name:report.submit}).click();
    const response=await observed;
    expect(response.status()).toBe(200);
    expect(response.request().postDataJSON()).toMatchObject({scenario_id:report.id,input:{target_year:year}});
    const body=await response.json();
    const result=body.result;
    expect(body.scenario_id).toBe(report.id);
    const fact=report.id==="life"?result.yearly.target_year:result.target_year;
    expect(fact.year).toBe(year);
    expect(fact.ganzhi).toMatch(/^[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]$/);
    if (report.id==="life") {
      expect(result.target_year).toBe(year);
      expect(result.romance.target_year.year).toBe(year);
      expect(result.career.target_year.year).toBe(year);
      expect(result.romance.target_year.ganzhi).toBe(fact.ganzhi);
      expect(result.career.target_year.ganzhi).toBe(fact.ganzhi);
    }
    await expect(page.locator(report.root)).toBeVisible();
    await expect(page.getByRole("alert")).toHaveCount(0);
    await expect(page.locator(report.head)).toContainText(new RegExp(String(year)+"\\s*"+fact.ganzhi));
    expect(await page.evaluate(()=>localStorage.getItem("tianji.scenario.target-year.v1"))).toBe(String(year));
    seenGanzhi.push(fact.ganzhi);
    await page.screenshot({path:info.outputPath(report.id+"-"+year+".png"),animations:"disabled"});
  }
  expect(posts).toHaveLength(2);
  expect(seenGanzhi[0]).not.toBe(seenGanzhi[1]);
});
