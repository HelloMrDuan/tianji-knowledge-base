import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
const read=(name:string)=>JSON.parse(readFileSync(new URL("./fixtures/"+name+".json",import.meta.url),"utf8"));
const domain=()=>read("tj0133-strength-presented-strong-domain"), scenario=()=>read("tj0133-strength-presented-strong-scenario");
async function open(page:import("@playwright/test").Page){
 await page.goto("/bazi-profile");await page.getByRole("button",{name:"填入示例",exact:true}).click();await page.getByRole("button",{name:"生成基础档案",exact:true}).click();await page.getByRole("table",{name:"四柱基础速览"}).waitFor();
}
test("matrix transcribes each exact returned position, excludes day and uses no further API",async({page})=>{
 const d=domain();let n=0;
 await page.route("**/api/v1/public/execute",r=>{n++;return r.fulfill({json:d});});
 await page.route("**/api/v1/scenarios/public",r=>{n++;return r.fulfill({json:scenario()});});
 await page.route("**/api/v1/ai/status",r=>r.fulfill({json:{ai_enabled:false}}));
 await open(page);const panel=page.getByTestId("bazi-hidden-visibility"),summary=panel.locator("summary");await summary.focus();await page.keyboard.press("Enter");
 const rows=panel.locator("tbody tr"),facts=d.chart.strength_factors.hidden_to_visible.positions;await expect(rows).toHaveCount(facts.length);
 for(const [i,r] of facts.entries()){
  const row=rows.nth(i);await expect(row).toHaveAttribute("data-hidden-pillar",r.hidden_pillar);await expect(row).toHaveAttribute("data-hidden-stem",r.hidden_stem);
  for(const pillar of ["year","month","day","hour"]){const cell=row.locator('[data-visible-pillar="'+pillar+'"]');await expect(cell).toHaveAttribute("data-state",pillar==="day"?"excluded":r.visible_pillars.includes(pillar)?"present":"not-listed");}
 }
 await summary.focus();await page.keyboard.press("Enter");await expect(panel).not.toHaveAttribute("open","");expect(n).toBe(2);
});
test("missing, malformed and mismatched rows refuse display; explicit empty list is not missing",async({page})=>{
 let d=domain();
 await page.route("**/api/v1/public/execute",r=>r.fulfill({json:d}));
 await page.route("**/api/v1/scenarios/public",r=>r.fulfill({json:scenario()}));
 await page.route("**/api/v1/ai/status",r=>r.fulfill({json:{ai_enabled:false}}));
 for(const mutate of [
  (d:any)=>delete d.chart.strength_factors.hidden_to_visible,
  (d:any)=>d.chart.strength_factors.hidden_to_visible.day_stem_excluded=false,
  (d:any)=>d.chart.strength_factors.hidden_to_visible.siling_proven=true,
  (d:any)=>d.chart.strength_factors.hidden_to_visible.positions[0].branch="子",
  (d:any)=>d.chart.strength_factors.hidden_to_visible.positions[0].visible_pillars=["day"],
  (d:any)=>d.chart.strength_factors.hidden_to_visible.positions[0].visible_pillars=["year"],
  (d:any)=>d.chart.strength_factors.hidden_to_visible.positions.push(d.chart.strength_factors.hidden_to_visible.positions[0])
 ]){
  d=domain();mutate(d);await open(page);await expect(page.getByTestId("bazi-hidden-visibility")).toHaveCount(0);await expect(page.locator(".bazi-hidden-missing")).toContainText("不补算关系");
 }
 d=domain();d.chart.strength_factors.hidden_to_visible.positions=[];await open(page);const panel=page.getByTestId("bazi-hidden-visibility");await expect(panel.locator("summary")).toContainText("0 处");await panel.locator("summary").click();await expect(panel.getByRole("status")).toContainText("未列任何位置");
});
