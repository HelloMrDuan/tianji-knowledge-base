import {expect,test,type Page} from "@playwright/test";
import {readFileSync} from "node:fs";
const fixture=JSON.parse(readFileSync(new URL("./fixtures/dual-layer-fortune-yearly.json",import.meta.url),"utf8"));

const clone=()=>structuredClone(fixture) as any;
const quick=(page:Page)=>page.getByRole("region",{name:"流年四柱关系速览"});
const full=(page:Page)=>page.locator(".yearly-branch-section");
async function submit(page:Page,response:any,expectRejected=false){
  await page.route("**/api/v1/ai/status",r=>r.fulfill({json:{ai_enabled:false,vendor_available:false,vendors:[]}}));
  await page.route("**/api/v1/scenarios/public",r=>{
    expect(r.request().postDataJSON().scenario_id).toBe("yearly");
    expect(r.request().postDataJSON().input.target_year).toBe(2026);
    return r.fulfill({json:response});
  });
  await page.goto("/yearly-structure");
  await page.getByRole("button",{name:"填入示例"}).click();
  await page.getByLabel("目标年份").fill("2026");
  await page.getByRole("button",{name:"查看 2026 流年结构"}).click();
  if(expectRejected){
    await expect(page.getByRole("alert")).toContainText("返回年份与本次查看的年份不一致或缺失");
    await expect(page.locator(".yearly-result")).toHaveCount(0);
  }else await expect(page.locator(".yearly-result-head")).toContainText("2026 丙午");
}
async function openProfessional(page:Page){
  await page.getByTestId("dual-layer-toggle").getByRole("tab",{name:"专业详解"}).click();
  await expect(full(page)).toBeVisible();
}
test("all four returned comparisons, including two reviewed non-hits, are readable in both layers",async({page})=>{
  await submit(page,clone());
  await expect(quick(page)).toBeVisible();
  await expect(quick(page).locator("[data-quick-pillar]")).toHaveCount(4);
  await expect(quick(page)).toContainText("已核 4 组 · 命中 2 条");
  for(const [pillar,expected] of [["year","本组未命中"],["month","六害"],["day","六冲"],["hour","本组未命中"]]){
    await expect(quick(page).locator(`[data-quick-pillar="${pillar}"]`)).toContainText(expected);
  }
  await expect(full(page)).toBeHidden();
  await openProfessional(page);
  await expect(full(page).locator("[data-yearly-pillar]")).toHaveCount(4);
  await expect(full(page).locator("[data-yearly-pillar=year]")).toContainText("原局地支 卯");
  await expect(full(page).locator("[data-yearly-pillar=hour]")).toContainText("本组未命中本版审核");
  await expect(full(page).locator(".yearly-branch-hit")).toHaveCount(2);
  const refs=full(page).locator("[data-yearly-pillar=month] .yearly-branch-sources");
  await refs.locator("summary").click();
  await expect(refs.locator("blockquote")).toHaveCount(1);
  await expect(refs.locator("blockquote")).toHaveText(fixture.evidence.E08.original_text+(fixture.evidence.E08.original_text_excerpt?"（节选）":""));
  await expect(full(page).locator("[data-yearly-pillar=day] .yearly-branch-sources")).toContainText("（2）");
  await expect(page.locator(".yearly-rule:not(.yearly-branch-section) article p").last()).toContainText("已核原局四柱地支");
  await page.getByTestId("dual-layer-toggle").getByRole("tab",{name:"大众解读"}).click();
  await expect(full(page)).toBeHidden();
  await expect(quick(page).locator("[data-quick-pillar]")).toHaveCount(4);
});

test("verified zero rows are not confused with a missing response; multiple relations stay distinct",async({page})=>{
  const zero=clone();zero.result.annual_branch_interactions.hits=[];zero.result.annual_branch_interactions.counts={six_harmony:0,harm:0,clash:0};
  await submit(page,zero);await expect(quick(page)).toContainText("命中 0 条");
  await openProfessional(page);await expect(full(page).locator(".yearly-branch-no-hit")).toHaveCount(4);
  await expect(full(page).locator(".yearly-branch-incomplete")).toHaveCount(0);
  // A second category on the same returned comparison is a structural
  // presentation fixture, NOT a calculation oracle.
  const multi=clone();const block=multi.result.annual_branch_interactions;
  block.hits.push({...block.hits[0],relation_type:"six_harmony",rule_id:"R03",transformation_effectiveness_assessed:false,evidence_ids:[]});
  block.counts.six_harmony=1;
  await page.unroute("**/api/v1/scenarios/public");await page.unroute("**/api/v1/ai/status");
  await submit(page,multi);await openProfessional(page);
  await expect(full(page).locator("[data-yearly-pillar=month] .yearly-branch-hit")).toHaveCount(2);
  await expect(quick(page).locator("[data-quick-pillar=month]")).toContainText("六害、六合");
  await expect(full(page).locator("[data-yearly-pillar=month] .yearly-branch-evidence-missing")).toHaveCount(1);
});

const badCases:[string,(r:any)=>void][]=[
  ["missing block",r=>delete r.result.annual_branch_interactions],
  ["missing checks",r=>delete r.result.annual_branch_interactions.natal_branches_checked],
  ["count drift",r=>r.result.annual_branch_interactions.counts.clash=0],
  ["three pairs",r=>r.result.annual_branch_interactions.evaluated_pairs=3],
  ["duplicate checked pillar",r=>r.result.annual_branch_interactions.natal_branches_checked[3]=r.result.annual_branch_interactions.natal_branches_checked[2]],
  ["wrong natal branch",r=>r.result.annual_branch_interactions.natal_branches_checked[0].branch="午"],
  ["wrong flow branch",r=>r.result.annual_branch_interactions.flow_branch="子"],
  ["wrong hit pair",r=>r.result.annual_branch_interactions.hits[0].branches=["午","子"]],
  ["missing reviewed rule list",r=>delete r.result.annual_branch_interactions.rule_ids],
  ["foreign hit rule",r=>r.result.annual_branch_interactions.hits[0].rule_id="outside"],
  ["conflicting kind rule",r=>r.result.annual_branch_interactions.hits[1].rule_id=r.result.annual_branch_interactions.hits[0].rule_id],

  ["duplicate hit",r=>r.result.annual_branch_interactions.hits.push(r.result.annual_branch_interactions.hits[0])],
  ["unknown relation",r=>r.result.annual_branch_interactions.hits[0].relation_type="刑"],
  ["wrong target year",r=>r.result.target_year.year=2025],
  ["interpretation allowed",r=>r.result.annual_branch_interactions.interpretation_allowed=true],
];
for(const [name,mutate] of badCases) test(`inconsistent or missing: ${name} must never claim reviewed non-hit`,async({page})=>{
  const bad=clone();mutate(bad);await submit(page,bad,name==="wrong target year");
  const core=page.getByTestId("core-interpretation");
  if(name==="wrong target year"){
    // The envelope itself is now rejected; no core, professional facts or
    // apparent reviewed non-hit can appear for a different returned year.
    await expect(core).toHaveCount(0);await expect(quick(page)).toHaveCount(0);await expect(full(page)).toHaveCount(0);
    return;
  }
  await expect(core).toContainText("暂不可核对，不认作未命中");
  await expect(quick(page)).toHaveCount(0);
  await openProfessional(page);
  await expect(full(page).locator(".yearly-branch-incomplete")).toContainText("暂不可核对");
  await expect(full(page).locator("[data-yearly-pillar], .yearly-branch-hit, .yearly-branch-no-hit")).toHaveCount(0);
  await expect(page.locator(".yearly-rule:not(.yearly-branch-section) article p").last()).toContainText("不报告命中数");
});

test("mobile and desktop readability, source controls and edit invalidation",async({page})=>{
  await submit(page,clone());await openProfessional(page);
  for(const theme of ["night","paper"]){
    await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
    for(const width of [320,360,390,768,1280]){
      await page.setViewportSize({width,height:844});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
      expect(await quick(page).evaluate(e=>e.scrollWidth<=e.clientWidth)).toBeTruthy();
      expect(await full(page).evaluate(e=>e.scrollWidth<=e.clientWidth)).toBeTruthy();
      for(const summary of await full(page).locator(".yearly-branch-sources summary").all()){
        expect((await summary.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
    }
  }
  await page.getByLabel("目标年份").fill("2027");
  await expect(quick(page)).toHaveCount(0);
  await expect(full(page)).toHaveCount(0);
});
