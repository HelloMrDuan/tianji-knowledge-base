import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

const fixtures = JSON.parse(readFileSync(new URL("./fixtures/tj031109-romance-reviewed-public.json", import.meta.url), "utf8"));
// Explicitly synthetic characters for layout only, not claimed as a classic.
const quote = "甲  乙\n丙\n丁" + "甲".repeat(96);
for(const theme of ["night","paper"]) test("annual bound short quote preserves verbatim whitespace in "+theme, async ({page})=>{
  const body=structuredClone(fixtures.hit);
  const row=body.result.annual_branch_relations.relations.find((r:any)=>r.relation_type==="harm");
  row.evidence_ids=["TEST-LAYOUT-ONLY"];
  body.evidence["TEST-LAYOUT-ONLY"]={classic_title:"测试专用引用（非原典）",original_text:quote,evidence_level:"C"};
  await page.addInitScript(t=>localStorage.setItem("tianji.theme",t),theme);
  await page.route("**/api/v1/ai/status",r=>r.fulfill({status:200,json:{ai_enabled:false}}));
  await page.route("**/api/v1/scenarios/public",r=>r.fulfill({status:200,json:body}));
  await page.goto("/romance-structure");
  await page.getByRole("button",{name:"填入示例",exact:true}).click();
  await page.getByLabel("观察年份",{exact:true}).fill("2026");
  await page.getByRole("button",{name:"查看桃花结构",exact:true}).click();
  const card=page.getByLabel("流年与原局四柱查阅",{exact:true}).locator('[data-annual-pillar="month"]');
  await expect(card).toBeVisible();
  await card.getByText("查看对应古籍短引（1）",{exact:true}).click();
  const q=card.locator("blockquote p");
  await expect(q).toBeVisible();
  expect(await q.textContent()).toBe(quote);
  expect(await q.innerText()).toBe(quote);
  expect(await q.evaluate(e=>getComputedStyle(e).whiteSpace)).toBe("pre-wrap");
  for(const width of [360,390,1280]){
    await page.setViewportSize({width,height:844});
    expect(await q.evaluate(e=>e.scrollWidth<=e.clientWidth)).toBe(true);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    expect(await q.innerText()).toBe(quote);
  }
});
