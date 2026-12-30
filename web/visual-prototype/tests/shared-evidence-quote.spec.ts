/** Recorded API fixture replay, not live provider/backend inference.
 * Verify the actual rendered original excerpt (not normalized matching).
 */
import { expect, test, type Page, type Locator } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here=path.dirname(fileURLToPath(import.meta.url));
const load=(n:string)=>JSON.parse(readFileSync(path.join(here,"fixtures",n),"utf8"));
const rawText=(r:any)=>r.original_text+((r.original_text_excerpt===true||r.classic_title_excerpt===true)?"（节选）":"");
async function checkQuote(q:Locator,raw:string){
  await expect(q).toBeVisible();
  expect(await q.textContent()).toBe(raw);
  // A DOM textContent match alone lets CSS collapse spaces and newlines.
  expect(await q.innerText()).toBe(raw);
  expect(await q.evaluate(e=>getComputedStyle(e).whiteSpace)).toBe("pre-wrap");
}
async function checkViewport(page:Page,q:Locator){
  for(const width of [360,390,1280]){
    await page.setViewportSize({width,height:900});
    await expect(q).toBeVisible();
    const overflow=await q.evaluate(e=>({quote:e.scrollWidth-e.clientWidth,page:document.documentElement.scrollWidth-innerWidth}));
    expect(overflow.quote).toBeLessThanOrEqual(1);
    expect(overflow.page).toBeLessThanOrEqual(1);
  }
}
async function aiOff(page:Page){
  await page.route("**/api/v1/ai/status",r=>r.fulfill({json:{api_version:"v1",ai_enabled:false,vendor_available:false,vendors:[]}}));
}
async function openEvidence(page:Page,id:string){
  const panel=page.locator("#"+id);
  await panel.locator("xpath=..").locator(":scope > summary").click();
  await expect(panel).toBeVisible();
  return panel;
}
for(const row of [
  {id:"daily",url:"/daily-structure",panel:"daily-evidence"},
  {id:"weekly",url:"/weekly-structure",panel:"period-evidence",anchor:"本周参考日期",value:"2026-10-04"},
  {id:"monthly",url:"/monthly-structure",panel:"period-evidence",anchor:"查看月份",value:"2026-10"},
  {id:"yearly",url:"/yearly-structure",panel:"yearly-evidence"},
]){
  test(row.id+" preserves exact recorded source excerpt and multiline synthetic control",async({page})=>{
    const fixture=load("dual-layer-fortune-"+row.id+".json");
    const spaced=Object.values(fixture.evidence).filter((r:any)=>typeof r.original_text==="string"&&/\s{2,}|\n/.test(r.original_text)) as any[];
    expect(spaced.length).toBeGreaterThan(0);
    const synthetic={classic_title:"合成排版校验（非典籍）",original_text:"第一行  两空格\n第二行"+"甲".repeat(95),evidence_level:"C"};
    fixture.evidence["layout-probe"]=synthetic;
    await aiOff(page);
    await page.route("**/api/v1/scenarios/public",r=>{
      if(row.id==="daily")expect(r.request().postDataJSON().input.target_date).toBe(fixture.result.target_day.date);
      if(row.id==="yearly")expect(r.request().postDataJSON().input.target_year).toBe(fixture.result.target_year.year);
      return r.fulfill({json:fixture});
    });
    await page.goto(row.url);
    if(row.anchor){
      await page.getByLabel("出生日期").fill("2000-01-07");
      await page.getByLabel("出生时间").fill("12:00");
      await page.getByLabel(row.anchor).fill(row.value!);
    }else await page.getByRole("button",{name:"填入示例"}).click();
    if(row.id==="daily")await page.getByLabel("查看日期").fill(fixture.result.target_day.date);
    if(row.id==="yearly")await page.getByLabel("目标年份").fill(String(fixture.result.target_year.year));
    await page.locator('form button[type="submit"]').click();
    const panel=await openEvidence(page,row.panel);
    for(const source of spaced){
      const expected=rawText(source);
      const all=panel.locator(".live-evidence blockquote"); const texts=await all.allTextContents(); const idx=texts.indexOf(rawText(source)); expect(idx).toBeGreaterThanOrEqual(0); const q=all.nth(idx);
      await checkQuote(q,expected);
    }
    const probe=panel.locator(".live-evidence").filter({hasText:synthetic.classic_title}).locator("blockquote");
    await checkQuote(probe,synthetic.original_text);
    await checkViewport(page,probe);
  });
}
test("Bazi preserves original excerpt in evidence list",async({page})=>{
  const d=load("tj0133-strength-presented-strong-domain.json"),s=load("tj0133-strength-presented-strong-scenario.json");
  await aiOff(page);
  await page.route("**/api/v1/public/execute",r=>r.fulfill({json:d}));
  await page.route("**/api/v1/scenarios/public",r=>r.fulfill({json:s}));
  await page.goto("/bazi-profile");
  const selects=page.locator("form.bazi-input-card select");
  for(const [i,value] of ["2024","2","11","16","27"].entries()) await selects.nth(i).selectOption(value);
  await page.getByRole("button",{name:"生成基础档案",exact:true}).click();
  await expect(page.locator(".bazi-live-result")).toBeVisible();
  await page.getByTestId("dual-layer-toggle").getByRole("tab",{name:"专业详解"}).click();
  const panel=page.locator("#bazi-audit-evidence");
  await expect(panel).toBeVisible();
  const spaced=Object.values(d.evidence).filter((r:any)=>typeof r.original_text==="string"&&/\s{2,}|\n/.test(r.original_text)) as any[];
  expect(spaced.length).toBeGreaterThan(0);
  for(const source of spaced){
    const raw=rawText(source);
    const all=panel.locator(".live-evidence blockquote"); const texts=await all.allTextContents(); const idx=texts.indexOf(rawText(source)); expect(idx).toBeGreaterThanOrEqual(0); const q=all.nth(idx);
    await checkQuote(q,raw);
  }
  await checkViewport(page,panel.locator(".live-evidence blockquote").first());
});
