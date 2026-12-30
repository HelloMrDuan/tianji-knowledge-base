/** Rendering contract: replay a recorded daily result with deliberately invalid
 * dates. The backend is not run; this is an input/output identity guard. */
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
const fixture = () => JSON.parse(readFileSync("tests/fixtures/dual-layer-fortune-daily.json", "utf8"));
const targetDate = "2026-12-03";

test("daily report rejects mismatched or missing returned dates without publishing another day's result", async ({page}) => {
  const original=fixture(); expect(original.result.target_day.date).toBe(targetDate);
  let response=fixture();const inputs:any[]=[];const unhandled:string[]=[];
  await page.route("**/api/**", route=>{
    const path=new URL(route.request().url()).pathname;
    if(path.endsWith("/ai/status"))return route.fulfill({status:200,json:{api_version:"v1",ai_enabled:false,vendor_available:false,vendors:[],message:"AI 解读尚未启用"}});
    if(path.endsWith("/scenarios/public")){inputs.push(route.request().postDataJSON());return route.fulfill({status:200,json:response});}
    unhandled.push(path);return route.abort();
  });
  await page.setViewportSize({width:390,height:844});await page.goto("/daily-structure");
  await page.getByLabel("出生日期").fill("2000-01-07");await page.getByLabel("出生时间").fill("12:00");await page.getByLabel("查看日期").fill(targetDate);
  const report=page.locator(".daily-result"),error=page.getByRole("alert");
  const submit=async()=>{const reply=page.waitForResponse(r=>new URL(r.url()).pathname.endsWith("/scenarios/public")&&r.request().method()==="POST");await page.locator('form button[type="submit"]').click();expect((await reply).status()).toBe(200);};
  await submit();await expect(report).toBeVisible();await expect(report.locator(".daily-result-head")).toContainText(targetDate);
  const readSaved=()=>page.evaluate(()=>localStorage.getItem("tianji.profile.birth.v1"));
  const saved=await readSaved();expect(saved).not.toBeNull();
  await page.getByLabel("出生日期").fill("2000-01-08");
  for(const bad of ["2026-12-04",undefined,"2026-12-03T00:00:00Z",null]){
    response=fixture();if(bad===undefined)delete response.result.target_day.date;else response.result.target_day.date=bad;
    await submit();await expect(error).toContainText("返回日期与本次查看日期不一致或缺失");
    await expect(report).toHaveCount(0);await expect(page.getByTestId("core-interpretation")).toHaveCount(0);
    await expect(page.getByLabel("查看日期")).toHaveValue(targetDate);
    expect(await readSaved()).toBe(saved);
  }
  await page.getByLabel("出生日期").fill("2000-01-07");
  response=fixture();await submit();await expect(report).toBeVisible();await expect(error).toHaveCount(0);
  expect(inputs).toHaveLength(6);for(const input of inputs){expect(input.scenario_id).toBe("daily");expect(input.input.target_date).toBe(targetDate);}
  expect(unhandled).toEqual([]);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
