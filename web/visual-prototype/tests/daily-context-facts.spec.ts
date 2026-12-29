/** The public saved fixture is from the existing daily report test. Linkage
 * mutations below are controlled contract fixtures, not live measurements. */
import { test,expect,type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { readDailyStemPair,readDailyPairHits,readDailyDayunRows,readDailyPairBasis,readDailyXianchi,stemPairText,branchPairText } from "../src/public/dailyLinkageFacts";
const fixture=()=>JSON.parse(readFileSync("tests/fixtures/dual-layer-fortune-daily.json","utf8"));
const date="2026-12-03";
const day=fixture().result.target_day;
const publicBasis=()=>{const f=fixture();return readDailyPairBasis(f.result.day_branch_interactions,f.evidence);};
const basis=publicBasis();
const stemFact=(a:string,b:string,element:string|null=null)=>({day_stem:a,flow_stem:b,same_stem:a===b,five_combination:{matched:element!==null,stems:[a,b],traditional_result_element:element,transformation_effectiveness_assessed:false,rule_id:null}});
// This exact disputed value is preserved by the existing reviewed backend and
// archived weekly response. The cross-layer fixture adapts only its identity
// field names (day/flow in place of flow/natal), not its evidence or result.
const weeklyArchive=JSON.parse(readFileSync("tests/fixtures/dual-layer-fortune-weekly.json","utf8"));
const archivedDispute=weeklyArchive.result.week.days.find((r:any)=>r.date==="2026-09-30").branch_interactions.hits.find((r:any)=>r.relation_type==="six_harmony"&&r.flow_branch==="未"&&r.natal_branch==="午");
const hit={relation_type:"six_harmony",rule_id:fixture().result.day_branch_interactions.rule_ids[0],day_branch:"未",flow_branch:"午",branches:["未","午"],evidence_ids:["E08"],traditional_result_element:archivedDispute.traditional_result_element,transformation_effectiveness_assessed:false};
test("daily context facts distinguish returned no-hit, unknown, wrong pair and malformed facts",()=>{
  expect(stemPairText(stemFact("辛","丙","水"),"辛","丙")).toContain("辛 ↔ 丙：五合结构：辛丙合");
  expect(stemPairText(stemFact("辛","己"),"辛","己")).toBe("辛 ↔ 己：无五合、无同干");
  expect(stemPairText(stemFact("辛","辛"),"辛","辛")).toBe("辛 ↔ 辛：同干");
  for(const malformed of [undefined,null,{}, {...stemFact("辛","己"),same_stem:true}, {...stemFact("辛","己"),five_combination:{matched:false}},
    {...stemFact("辛","丙","水"),five_combination:{...stemFact("辛","丙","水").five_combination,transformation_effectiveness_assessed:true}}]){
    expect(readDailyStemPair(malformed,"辛","己")).toBeNull();
  }
  expect(branchPairText([],"未","午",basis)).toBe("未 ↔ 午：无命中配对");
  expect(archivedDispute.traditional_result_element).toBe("火/土(有争议)");
  expect(branchPairText([hit],"未","午",basis)).toContain("未 ↔ 午：六合（传统配属：火/土(有争议)；成化与否未评估）");
  expect(branchPairText([{...hit,day_branch:"子",flow_branch:"丑",branches:["子","丑"],traditional_result_element:"土"}],"子","丑",basis)).toContain("子 ↔ 丑：六合（传统配属化土；成化与否未评估）");
  expect(readDailyPairHits([{...hit,traditional_result_element:"土"}],"未","午",basis)).toBeNull();
  expect(readDailyPairHits([{...hit,day_branch:"子",flow_branch:"丑",branches:["子","丑"]}],"子","丑",basis)).toBeNull();
  for(const malformed of [undefined,null,{},[{}],[{...hit,branches:["午","未"]}],[{...hit,flow_branch:"子"}],
    [{...hit,rule_id:"unknown"}],[{...hit,rule_id:"bazi.phase2.branch_six_harmonies"}],[{...hit,rule_id:"R02"}],[{...hit,evidence_ids:[]}],[{...hit,evidence_ids:["E01"]}],[{...hit,evidence_ids:["E08","E08"]}],[{...hit,transformation_effectiveness_assessed:true}],[hit,hit]]){
    expect(readDailyPairHits(malformed,"未","午",basis)).toBeNull();
  }
  expect(basis?.rules).toEqual({six_harmony:"R01",harm:"R02",clash:"R03"});
  expect(readDailyPairHits([hit],"未","午",null)).toBeNull();
  const f=fixture();const block=f.result.day_branch_interactions;
  for(const wrong of [{...block,rule_ids:["R01","R02","R02"]},{...block,rule_ids:["private.rule","R02","R03"]},{...block,evidence_ids:["E99"]}])expect(readDailyPairBasis(wrong,f.evidence)).toBeNull();
  const shifted={...block,rule_ids:["R09","R11","R18"]};const shiftedBasis=readDailyPairBasis(shifted,f.evidence);
  expect(readDailyPairHits([{...hit,rule_id:"R09"}],"未","午",shiftedBasis)).toHaveLength(1);expect(readDailyPairHits([hit],"未","午",shiftedBasis)).toBeNull();
  const real=fixture().result.xianchi;
  expect(readDailyXianchi(day,real,date)).toMatchObject({known:2,total:0,rows:[{matched:false,target:"子"},{matched:false,target:"酉"}]});
  const positive=structuredClone(real);positive.targets.year_branch=day.branch;positive.target_day_activation.year_branch_basis={target_branch:day.branch,target_day_branch:day.branch,matched:true};
  expect(readDailyXianchi(day,positive,date)).toMatchObject({known:2,total:1,rows:[{matched:true},{matched:false}]});
  const missing=structuredClone(real);delete missing.target_day_activation.year_branch_basis;
  expect(readDailyXianchi(day,missing,date)).toMatchObject({known:1,total:0,rows:[{matched:null},{matched:false}]});
  const wrong=structuredClone(real);wrong.target_day_activation.day_branch_basis.matched=true;
  expect(readDailyXianchi(day,wrong,date)).toMatchObject({known:1,total:0,rows:[{matched:false},{matched:null}]});
  const mismatched=structuredClone(real);mismatched.target_day_activation.year_branch_basis.target_day_branch="子";
  expect(readDailyXianchi(day,mismatched,date).known).toBe(1);
  expect(readDailyXianchi({...day,date:"2026-12-04"},real,date).known).toBe(0);
  // The public API is roleless; this synthetic listed branch tests defensive rendering only.
  const rows=["乙丑","乙卯","乙巳","乙未","丁丑","丁卯","丁巳","丁未"].map((ganzhi,i)=>({period_index:i+1,ganzhi,stem:ganzhi[0],branch:ganzhi[1],stem_pair:stemFact("辛",ganzhi[0]),branch_pair_hits:[]}));
  const listed={status:"listed",current_period:"not_determined",periods:rows};
  expect(readDailyDayunRows(day,listed,basis)?.length).toBe(8);
  expect(readDailyDayunRows(day,listed,basis)?.every(row=>!row.hasHit)).toBe(true);
  expect(readDailyDayunRows(day,{...listed,periods:rows.slice(0,7)},basis)).toBeNull();
  expect(readDailyDayunRows(day,{...listed,current_period:1},basis)).toBeNull();
  expect(readDailyDayunRows(day,{...listed,periods:[...rows.slice(0,7),{...rows[7],branch_pair_hits:undefined}]},basis)).toBeNull();
});
function controlled(){
  const f=fixture(),r=f.result;
  r.flow_year_linkage={flow_year:{ganzhi:"丙午",stem:"丙",branch:"午",stem_ten_god:"食神"},stem_pair:stemFact("辛","丙","水"),branch_pair_hits:[]};
  r.flow_month_linkage={status:"resolved",flow_month:{ganzhi:"己亥",stem:"己",branch:"亥"},stem_pair:stemFact("辛","己"),branch_pair_hits:[]};
  r.hour_layer={status:"computed",hour_ganzhi:"乙未",hour_branch:"未",target_hour:14,hour_stem_ten_god:"劫财",branch_pair_hits:{day:[],flow_year:[hit],flow_month:[]}};
  r.dayun_linkage={status:"traditional_role_not_given",note:"未给传统口径，大运对照未列。"};
  return f;
}
async function fill(page:Page){
  await page.goto("/daily-structure");
  await page.getByLabel("出生日期").fill("2000-01-07");await page.getByLabel("出生时间").fill("12:00");await page.getByLabel("查看日期").fill(date);
  await page.getByLabel("目标时辰（可选）").selectOption("14");
}
async function submit(page:Page){await page.getByRole("button",{name:"查看这一天的结构"}).click();await expect(page.locator(".daily-result")).toBeVisible();}
async function openLinkage(page:Page){
  const details=page.locator("section[aria-label='流年 · 流月 · 大运 · 时辰对照'] > details");
  const summary=details.locator(":scope > summary");
  await expect(summary).toHaveCount(1);
  if(await details.getAttribute("open")===null)await summary.click();
  await expect(details).toHaveAttribute("open","");
}
test("daily contextual report shows actual pair labels and no-hit separately from damaged returns",async({page})=>{
  let response=controlled(),requests=0;const unhandled:string[]=[];
  await page.route("**/api/**",async route=>{
    const path=new URL(route.request().url()).pathname;
    if(path.endsWith("/ai/status"))return route.fulfill({status:200,json:{api_version:"v1",ai_enabled:false,vendor_available:false,vendors:[],message:"AI 解读尚未启用"}});
    if(path.endsWith("/scenarios/public")){requests++;return route.fulfill({status:200,json:response});}
    unhandled.push(path);await route.abort();
  });
  await page.setViewportSize({width:390,height:844});await fill(page);await submit(page);await openLinkage(page);
  const year=page.locator('article[aria-label="流年对照"]'),month=page.locator('article[aria-label="流月对照"]'),hour=page.locator('article[aria-label="时辰对照"]');
  await expect(year).toContainText("辛 ↔ 丙：五合结构");
  await expect(year).toContainText("亥 ↔ 午：无命中配对");
  await expect(month).toContainText("辛 ↔ 己：无五合、无同干");
  await expect(hour).toContainText("未 ↔ 午：六合（传统配属：火/土(有争议)；成化与否未评估）");
  await expect(hour).toContainText("未 ↔ 亥：无命中配对");
  const xianchi=page.locator(".daily-xianchi-grid");
  await expect(xianchi.getByText("未命中",{exact:true})).toHaveCount(2);
  response=controlled();
  delete response.result.flow_year_linkage.branch_pair_hits;
  delete response.result.flow_month_linkage.stem_pair;
  delete response.result.hour_layer.branch_pair_hits.flow_month;
  delete response.result.xianchi.target_day_activation.year_branch_basis;
  response.result.dayun_linkage={status:"listed",current_period:"not_determined",periods:[]};
  await submit(page);await openLinkage(page);
  await expect(year).toContainText("日支与流年支：对照资料未返回或不完整，暂不可核对。");
  await expect(month).toContainText("日干与月干：对照资料未返回或不完整，暂不可核对。");
  await expect(hour).toContainText("时支与流月支：对照资料未返回或不完整，暂不可核对。");
  await expect(page.locator('article[aria-label="大运对照"]')).toContainText("暂不可核对，不认作八运均未命中");
  await expect(xianchi.locator("[data-xianchi-basis=year_branch_basis]")).toContainText("资料未齐 · 暂不可核");
  await expect(xianchi.locator("[data-xianchi-basis=day_branch_basis]")).toContainText("未命中");
  await expect(page.getByTestId("core-interpretation")).toContainText("仅 1/2 个基准资料可核对");
  expect(requests).toBe(2);expect(unhandled).toEqual([]);
});
test("live daily context identities and facts agree with actual backend without enabling role-gated dayun",async({page})=>{
  await page.setViewportSize({width:390,height:844});await fill(page);
  const observed=page.waitForResponse(r=>new URL(r.url()).pathname.endsWith("/scenarios/public")&&r.request().method()==="POST");
  await submit(page);const rsp=await observed;expect(rsp.status()).toBe(200);
  const result=(await rsp.json()).result;expect(result.target_day.date).toBe(date);
  const year=result.flow_year_linkage,month=result.flow_month_linkage,hour=result.hour_layer,day=result.target_day;
  expect(month.status).toBe("resolved");expect(hour.status).toBe("computed");
  expect(result.dayun_linkage.status).toBe("traditional_role_not_given");
  // The actual hour 14 is 未, and the returned flow-year branch is 午.
  // Real live output must preserve the backend dispute, never collapse it to 土.
  expect(hour.hour_branch).toBe("未");expect(year.flow_year.branch).toBe("午");
  expect(hour.branch_pair_hits.flow_year).toEqual(expect.arrayContaining([expect.objectContaining({relation_type:"six_harmony",traditional_result_element:"火/土(有争议)",transformation_effectiveness_assessed:false})]));
  await openLinkage(page);
  const y=page.locator('article[aria-label="流年对照"]'),m=page.locator('article[aria-label="流月对照"]'),h=page.locator('article[aria-label="时辰对照"]');
  for(const [el,label,block,left,right] of [[y,"日支与流年支",year.branch_pair_hits,day.branch,year.flow_year.branch],[m,"日支与月支",month.branch_pair_hits,day.branch,month.flow_month.branch],[h,"时支与日支",hour.branch_pair_hits.day,hour.hour_branch,day.branch],[h,"时支与流年支",hour.branch_pair_hits.flow_year,hour.hour_branch,year.flow_year.branch],[h,"时支与流月支",hour.branch_pair_hits.flow_month,hour.hour_branch,month.flow_month.branch]] as const){
    expect(Array.isArray(block)).toBe(true);
    const paragraph=el.locator("p").filter({hasText:label+"："});await expect(paragraph).toHaveText(new RegExp(label+"："+left+" ↔ "+right+"："));
    for(const item of block){const labels:Record<string,string>={six_harmony:"六合",harm:"六害",clash:"六冲"};await expect(paragraph).toContainText(labels[item.relation_type]);}
    if(block.length===0)await expect(paragraph).toContainText("无命中配对");
    await expect(paragraph).not.toContainText("暂不可核对");
  }
  await expect(h).toContainText("传统配属：火/土(有争议)；成化与否未评估");
  for(const [el,label,block,left,right] of [[y,"日干与流年干",year.stem_pair,day.stem,year.flow_year.stem],[m,"日干与月干",month.stem_pair,day.stem,month.flow_month.stem]] as const){
    const p=el.locator("p").filter({hasText:label+"："});await expect(p).toContainText(left+" ↔ "+right);
    await expect(p).toContainText(block.same_stem?"同干":block.five_combination.matched?"五合结构":"无五合、无同干");
  }
  for(const key of ["year_branch_basis","day_branch_basis"]){
    const item=result.xianchi.target_day_activation[key],row=page.locator(`[data-xianchi-basis=${key}]`);
    expect(typeof item.matched).toBe("boolean");await expect(row.locator("strong")).toHaveText(item.target_branch);
    await expect(row.locator("em")).toHaveText(item.matched?"结构命中":"未命中");
  }
  await expect(page.locator('article[aria-label="大运对照"]')).toContainText("未给传统口径");
  await expect(page.locator('[aria-label="大运八运逐项对照"]')).toHaveCount(0);
  await page.getByLabel("查看日期").fill("2026-12-04");
  const next=page.waitForResponse(res=>new URL(res.url()).pathname.endsWith("/scenarios/public")&&res.request().method()==="POST");
  await submit(page);const nextRes=await next;expect(nextRes.status()).toBe(200);
  const nextResult=(await nextRes.json()).result;expect(nextResult.target_day.date).toBe("2026-12-04");
  const bases=nextResult.xianchi.target_day_activation;expect(Object.values(bases).some((item:any)=>item.matched===true)).toBe(true);
  for(const key of ["year_branch_basis","day_branch_basis"]){const item=bases[key];await expect(page.locator(`[data-xianchi-basis=${key}] em`)).toHaveText(item.matched?"结构命中":"未命中");}
});
