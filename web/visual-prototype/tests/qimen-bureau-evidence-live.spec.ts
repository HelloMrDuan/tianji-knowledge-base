import { expect,test,type Locator,type Page } from "@playwright/test";

// Trusted assembled backend only. This live spec must not be registered in
// public CI without the real reviewed runtime. No HTTP interception/stubs.
// Independent expected association uses actual rule_match rows and projected C
// sources, not the frontend readQimenBureauEvidence function.
const input="2026-10-03T09:30:00+08:00";
const fields=["dun","bureau","yuan","solar_term","futou_branch"];
const detail=(datetime:string)=>"/qimen/result?value="+encodeURIComponent(datetime);
const panelLabel="本次定局依据";
function response(page:Page){return page.waitForResponse(r=>r.url().includes("/api/v1/public/execute")&&r.request().method()==="POST");}
async function assertLive(panel:Locator,result:any){
  expect(result.domain).toBe("qimen");
  expect(result.variant).toBe("qfdk-exact-term-midnight-v2");
  expect(result.mode).toBe("production");
  expect(result.deterministic).toBe(true);
  expect(result.explanation_status).toBe("disabled");
  expect(result.trace).toHaveLength(5);
  expect(result.rule_matches).toHaveLength(6);
  const selected=result.rule_matches.filter((row:any)=>row.kind==="algorithm_selection");
  const executed=result.rule_matches.filter((row:any)=>row.kind==="executed_calculation");
  expect(executed).toHaveLength(5);expect(selected).toHaveLength(1);
  expect(selected[0].matched).toBe(true);expect(executed[1].rule_id).toBe(selected[0].rule_id);
  expect(executed[1].matched).toBe(true);
  expect(executed[1].evidence_ids).toEqual(selected[0].evidence_ids);
  const expectedC=selected[0].evidence_ids.map((id:string)=>result.evidence[id]).filter((row:any)=>row.evidence_level==="C");
  // Pinned reviewed source snapshot (KNOWLEDGE_CAPABILITY_MAP.md, bureau rule):
  // exactly four C citations. The runtime UI itself is not count-pinned.
  expect(expectedC).toHaveLength(4);
  for(const key of fields){
    expect(result.chart[key]).not.toBeUndefined();
    await expect(panel.locator('[data-qimen-bureau-fact="'+key+'"]')).toHaveText(String(result.chart[key]));
  }
  await panel.locator("summary").click();
  const records=panel.locator("[data-qimen-bureau-citation]");await expect(records).toHaveCount(expectedC.length);
  for(let i=0;i<expectedC.length;i++){
    const row=expectedC[i],record=records.nth(i);
    expect(await record.locator("[data-qimen-bureau-title]").textContent()).toBe(row.classic_title);
    const text=record.locator("[data-qimen-bureau-text]");
    expect(await text.textContent()).toBe(row.original_text);
    expect(await text.innerText()).toBe(row.original_text);
    expect(await text.evaluate(el=>getComputedStyle(el).whiteSpace)).toBe("pre-wrap");
    if(row.classic_title_excerpt)await expect(record).toContainText("书名截取");
    if(row.original_text_excerpt)await expect(record).toContainText("原文截取");
    else await expect(record).toContainText("短引");
  }
  expect(await panel.innerHTML()).not.toMatch(/qimen\.phase2|source_id|source_url|private_id/);
}

test("live Qimen bureau entry and detailed response evidence, plus actual exact solar-term boundary",async({page})=>{
  const errors:string[]=[],aiPosts:string[]=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("request",r=>{if(r.method()==="POST"&&r.url().includes("/api/v1/ai/"))aiPosts.push(r.url())});
  await page.setViewportSize({width:390,height:844});
  await page.goto("/qimen");await page.locator("#field-date").fill(input.slice(0,10));await page.locator("#field-time").fill(input.slice(11,16));
  let ready=response(page);await page.locator('form button[type="submit"]').first().click();
  const r1=await ready;expect(r1.status()).toBe(200);const entry=await r1.json();
  const panel=page.getByRole("region",{name:panelLabel});await assertLive(panel,entry);
  const first=await panel.innerText();
  ready=response(page);await page.getByRole("link",{name:"查看完整结果页",exact:true}).click();
  const r2=await ready;expect(r2.status()).toBe(200);const report=await r2.json();
  expect(r2.request().postDataJSON()).toEqual(r1.request().postDataJSON());
  await assertLive(panel,report);expect(await panel.innerText()).toEqual(first);
  // Exact second boundary is already in the published existing calendar test.
  // Verify the two result pages independently against actual API responses.
  for(const [value,term] of [["2026-06-21T16:24:29+08:00","芒种"],["2026-06-21T16:24:30+08:00","夏至"]]){
    ready=response(page);await page.goto(detail(value));const actual=await ready;expect(actual.status()).toBe(200);const data=await actual.json();
    expect(actual.request().postDataJSON().input.value).toBe(value);
    expect(data.chart.solar_term).toBe(term);await assertLive(panel,data);
  }
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  expect(errors).toEqual([]);expect(aiPosts).toEqual([]);
});
