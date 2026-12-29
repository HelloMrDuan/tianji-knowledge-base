/** Replays the checked public daily result; the edited cases are deliberate
 * malformed/controlled responses, not claims about live calculations. */
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { readDailyBranchRows, readAnnualBranchRows } from "../src/public/yearlyBranchRows";
const fixture=()=>JSON.parse(readFileSync("tests/fixtures/dual-layer-fortune-daily.json","utf8"));
const date="2026-12-03";
function positive() {
  const f=fixture(),r=f.result,b=r.day_branch_interactions;
  r.natal.pillars[0].ganzhi="庚寅";r.natal.pillars[0].stem.value="庚";r.natal.pillars[0].branch.value="寅";
  b.natal_branches_checked[0].branch="寅";
  b.hits=[{relation_type:"six_harmony",natal_pillar:"year",flow_branch:"亥",natal_branch:"寅",branches:["亥","寅"],rule_id:b.rule_ids[0],evidence_ids:["E08"],transformation_effectiveness_assessed:false}];
  b.counts.six_harmony=1;
  return f;
}
const read=(f:ReturnType<typeof fixture>)=>readDailyBranchRows(f.result.target_day,f.result.natal,f.result.day_branch_interactions,date);
test("daily four-pillar facts validate identity, completeness and every returned hit without recomputing",()=>{
  const real=fixture(),zero=read(real);expect(zero?.rows.map(x=>[x.pillar,x.branch,x.hits.length])).toEqual([["year","卯",0],["month","丑",0],["day","子",0],["hour","午",0]]);
  expect(zero?.total).toBe(0);
  const p=positive();expect(read(p)?.rows.map(x=>x.hits.length)).toEqual([1,0,0,0]);expect(read(p)?.total).toBe(1);
  expect(readAnnualBranchRows({...real.result.target_day,year:2026},real.result.natal,real.result.day_branch_interactions,2026)).toEqual(zero);
  const mutants=[
    (f:any)=>{delete f.result.day_branch_interactions.hits},
    (f:any)=>{f.result.day_branch_interactions.hits=null},
    (f:any)=>{f.result.day_branch_interactions.evaluated_pairs=3},
    (f:any)=>{f.result.day_branch_interactions.natal_branches_checked.pop()},
    (f:any)=>{f.result.day_branch_interactions.natal_branches_checked[1].pillar="year"},
    (f:any)=>{f.result.day_branch_interactions.natal_branches_checked[0].branch="卯"},
    (f:any)=>{f.result.target_day.date="2026-12-04"},
    (f:any)=>{f.result.day_branch_interactions.flow_branch="子"},
    (f:any)=>{f.result.day_branch_interactions.counts.six_harmony=0},
    (f:any)=>{f.result.day_branch_interactions.hits[0].natal_pillar="month"},
    (f:any)=>{f.result.day_branch_interactions.hits.push({...f.result.day_branch_interactions.hits[0]})},
    (f:any)=>{f.result.day_branch_interactions.hits[0].transformation_effectiveness_assessed=true},
    (f:any)=>{f.result.day_branch_interactions.hits[0].branches=["寅","亥"]},
    (f:any)=>{delete f.result.day_branch_interactions}
  ];
  for(const mutate of mutants){const f=positive();mutate(f);expect(read(f)).toBeNull();}
});
async function install(page:Page, state:{response:any;requests:number;unhandled:string[]}) {
  await page.route("**/api/**",async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path.endsWith("/ai/status"))return route.fulfill({status:200,json:{api_version:"v1",ai_enabled:false,vendor_available:false,vendors:[],message:"AI 解读尚未启用"}});
    if(path.endsWith("/scenarios/public")){state.requests++;return route.fulfill({status:200,json:state.response});}
    state.unhandled.push(path);await route.abort();
  });
}
async function submit(page:Page){await page.getByRole("button",{name:"查看这一天的结构"}).click();await expect(page.locator(".daily-result")).toBeVisible();}
test("daily report shows four actual returned pillars, separates incomplete from no-hit and preserves original evidence",async({page})=>{
  const state={response:fixture(),requests:0,unhandled:[] as string[]};await install(page,state);
  await page.setViewportSize({width:390,height:844});await page.goto("/daily-structure");
  await page.getByLabel("出生日期").fill("2000-01-07");await page.getByLabel("出生时间").fill("12:00");await page.getByLabel("查看日期").fill(date);
  await submit(page);
  const quick=page.getByRole("region",{name:"今日四柱关系速览"}),core=page.getByTestId("core-interpretation");
  await expect(quick.locator("[data-daily-quick-pillar]")).toHaveCount(4);await expect(quick).toContainText("命中 0 条");await expect(quick.getByText("本组未命中",{exact:true})).toHaveCount(4);
  expect(await quick.locator("li b").allTextContents()).toEqual(["年柱 · 卯","月柱 · 丑","日柱 · 子","时柱 · 午"]);
  await page.locator('section[aria-label="当日干支与地支对照"] > details > summary').click();
  const details=page.getByRole("region",{name:"日地支与原局关系"});
  await expect(details.locator("[data-daily-pillar]")).toHaveCount(4);
  await expect(details.getByText("本组未命中本版审核的六合、六害或六冲。",{exact:true})).toHaveCount(4);
  state.response=positive();await submit(page);
  await expect(quick).toContainText("命中 1 条");await expect(quick.getByText("六合",{exact:true})).toHaveCount(1);
  await page.locator('section[aria-label="当日干支与地支对照"] > details > summary').click();
  const year=details.locator("[data-daily-pillar=year]");await expect(year).toContainText("亥 ↔ 寅");
  await year.getByText("对应原典依据（1）",{exact:true}).click();
  await expect(year.locator("blockquote p")).toHaveText(state.response.evidence.E08.original_text);
  await expect(details.getByText("本组未命中本版审核的六合、六害或六冲。",{exact:true})).toHaveCount(3);
  for(const theme of ["night","paper"]){
    if(await page.locator("html").getAttribute("data-theme")!==theme)await page.getByRole("button",{name:/切换为(米白宣纸|深青夜景)主题/}).click();
    for(const width of [360,390,1280]){
      await page.setViewportSize({width,height:844});
      await expect(quick).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
    }
  }
  const broken=positive();delete broken.result.day_branch_interactions.hits;state.response=broken;await submit(page);
  await expect(quick).toHaveCount(0);await expect(core).toContainText("暂不可核对，不认作未命中");
  await page.locator('section[aria-label="当日干支与地支对照"] > details > summary').click();await expect(details).toContainText("暂不可核对；不认作未命中");await expect(details.locator("[data-daily-pillar]")).toHaveCount(0);
  expect(state.requests).toBe(3);expect(state.unhandled).toEqual([]);
});

test("live daily API and displayed four-pillar facts agree for hit and no-hit days",async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto("/daily-structure");
  await page.getByLabel("出生日期").fill("2000-01-07");
  await page.getByLabel("出生时间").fill("12:00");
  // On the trusted backend the former first date 2026-10-04 was also a zero-hit day.
  // Verified 2026-12-04 has 六合/六冲, 2026-12-05 has 六合/六害, 2026-12-03 has zero.
  const seen:number[]=[];const seenKinds=new Set<string>();
  for(const selected of ["2026-12-04","2026-12-05","2026-12-03"]){
    await page.getByLabel("查看日期").fill(selected);
    const observed=page.waitForResponse(res=>new URL(res.url()).pathname.endsWith("/scenarios/public")&&res.request().method()==="POST");
    await submit(page);
    const response=await observed;expect(response.status()).toBe(200);
    const data=await response.json(), result=data.result, block=result.day_branch_interactions;
    expect(result.target_day.date).toBe(selected);
    expect(block.evaluated_pairs).toBe(4);
    for(const hit of block.hits)seenKinds.add(hit.relation_type);
    const pillars=["year","month","day","hour"],names:Record<string,string>={year:"年柱",month:"月柱",day:"日柱",hour:"时柱"};
    const labels:Record<string,string>={six_harmony:"六合",harm:"六害",clash:"六冲"};
    const quick=page.getByRole("region",{name:"今日四柱关系速览"});
    await expect(quick.locator("[data-daily-quick-pillar]")).toHaveCount(4);
    await expect(quick).toContainText(`命中 ${block.hits.length} 条`);seen.push(block.hits.length);
    await page.locator('section[aria-label="当日干支与地支对照"] > details > summary').click();
    const rows=page.getByRole("region",{name:"日地支与原局关系"});
    await expect(rows.locator("[data-daily-pillar]")).toHaveCount(4);
    for(const pillar of pillars){
      const [checked]=block.natal_branches_checked.filter((x:any)=>x.pillar===pillar);
      const native=result.natal.pillars.find((x:any)=>x.name===pillar);expect(checked.branch).toBe(native.branch.value);
      const hits=block.hits.filter((x:any)=>x.natal_pillar===pillar);
      const q=quick.locator(`[data-daily-quick-pillar=${pillar}]`),row=rows.locator(`[data-daily-pillar=${pillar}]`);
      await expect(q.locator("b")).toHaveText(`${names[pillar]} · ${checked.branch}`);
      await expect(q.locator("span")).toHaveText(hits.length?hits.map((x:any)=>labels[x.relation_type]).join("、"):"本组未命中");
      await expect(row).toContainText(`当日地支 ${block.flow_branch} ↔ 原局地支 ${checked.branch}`);
      await expect(row.locator(".daily-branch-hit")).toHaveCount(hits.length);
      for(const [i,hit] of hits.entries()){
        const rendered=row.locator(".daily-branch-hit").nth(i);
        await expect(rendered.locator("b")).toHaveText(labels[hit.relation_type]);
        const ids=(hit.evidence_ids||[]).filter((id:string)=>typeof data.evidence[id]?.original_text==="string"&&data.evidence[id]?.original_text.trim()&&typeof data.evidence[id]?.classic_title==="string");
        if(ids.length){
          await rendered.locator("details > summary").click();
          for(const [j,id] of ids.entries()){
            const evidence=data.evidence[id];await expect(rendered.locator("blockquote p").nth(j)).toHaveText(evidence.original_text+(evidence.original_text_excerpt||evidence.classic_title_excerpt?"（节选）":""));
          }
        }
      }
    }
  }
  expect(seen).toEqual([2,2,0]);
  expect([...seenKinds].sort()).toEqual(["clash","harm","six_harmony"]);
});
