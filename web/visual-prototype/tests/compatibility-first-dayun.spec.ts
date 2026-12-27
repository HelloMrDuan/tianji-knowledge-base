import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const fixtures = JSON.parse(readFileSync(fileURLToPath(new URL("./fixtures/tj031105-compatibility-natal.json", import.meta.url)), "utf8"));
type Method = "sanming" | "shenfeng";
function view(method: Method, ganzhi: string, earliest: string, latest: string, max_inclusive: boolean, forward: boolean) {
  return {
    method, status: "converted", direction: {value: forward ? "forward" : "backward", label: forward ? "顺行" : "逆行"},
    entries: [
      {period_index: 1, ganzhi, ten_god_relative_to_natal_day_stem: "正财", state: "interval", start_interval: {earliest, latest, max_inclusive}},
      {period_index: 2, ganzhi:"甲子", ten_god_relative_to_natal_day_stem:"比肩", state:"not_provided", start_interval:null},
    ],
  };
}
function fixture() {
  const response = structuredClone(fixtures.ab);
  const section = response.result.compatibility_presentation.sections.find((s: any) => s.id === "dayun");
  section.facts = {
    periods_opened: "first_only", periods_2_to_8: "not_opened_in_this_scene: D7 undecided",
    person_a: { status:"presented", methods: {
      sanming:view("sanming","丙子","2000-05-16T12:00:00+08:00","2000-05-26T12:00:00+08:00",true,false),
      shenfeng:view("shenfeng","丙子","2000-05-06T12:00:00+08:00","2000-09-03T12:00:00+08:00",false,false),
    }},
    person_b: { status:"presented", methods: {
      sanming:view("sanming","戊寅","2001-03-07T12:00:00+08:00","2001-03-17T12:00:00+08:00",false,true),
      shenfeng:view("shenfeng","戊寅","2001-01-26T12:00:00+08:00","2001-05-26T12:00:00+08:00",false,true),
    }},
  };
  return {response,facts:section.facts};
}
async function setup(page:Page, response:any, theme="paper") {
  const requests:unknown[] = [], unexpected:string[]=[];
  await page.addInitScript(t=>localStorage.setItem("tianji.theme",t),theme);
  await page.route("**/api/**",route=>{
    const path=new URL(route.request().url()).pathname;
    if(path==="/api/v1/scenarios/public"){requests.push(route.request().postDataJSON());return route.fulfill({json:response});}
    if(path==="/api/v1/ai/status")return route.fulfill({json:{ai_enabled:false}});
    unexpected.push(path);return route.abort();
  });
  await page.goto("/compatibility-structure");
  await page.getByRole("button",{name:"填入双人示例"}).click();
  await page.getByRole("button",{name:"生成双人结构"}).click();
  await expect(page.locator(".compat-result")).toBeVisible();
  return {requests,unexpected};
}
test("both exact first periods, same method, no phantom current/year/month; bound inclusion and real drill-down",async({page})=>{
  test.setTimeout(60000);
  const {response,facts}=fixture();
  const {requests,unexpected}=await setup(page,response);
  const panel=page.getByTestId("compat-first-dayun-overview");
  await expect(panel).toBeVisible();
  await expect(page.locator(".compat-result .qb-timeline")).toHaveCount(0);
  await expect(panel).not.toContainText("当前大运");
  await expect(panel).toContainText("首运");
  const row=(id:string)=>panel.locator('[data-dayun-person="'+id+'"]');
  for(const id of ["a","b"]){
    const v=facts["person_"+id].methods.sanming;
    await expect(row(id)).toContainText("第 1 运 "+v.entries[0].ganzhi);
    await expect(row(id)).toContainText(v.direction.label);
    await expect(row(id)).toContainText(v.entries[0].start_interval.earliest);
    await expect(row(id)).toContainText(v.entries[0].start_interval.latest);
    await expect(row(id)).toContainText(v.entries[0].start_interval.max_inclusive?"（含上限）":"（不含上限）");
    await expect(row(id)).not.toContainText("甲子");
  }
  await panel.getByRole("button",{name:"神峰口径"}).click();
  await expect(panel.getByRole("button",{name:"神峰口径"})).toHaveAttribute("aria-pressed","true");
  await expect(row("a")).toContainText(facts.person_a.methods.shenfeng.entries[0].start_interval.earliest);
  await expect(row("b")).toContainText(facts.person_b.methods.shenfeng.entries[0].start_interval.earliest);
  await panel.getByRole("button",{name:"查看双方首运详解"}).click();
  const detail=page.getByLabel("双方大运 · 只看首运",{exact:true});
  await expect(detail.locator("details").first()).toHaveJSProperty("open",true);
  await expect(detail.getByRole("tab",{name:"神峰口径"})).toHaveAttribute("aria-selected","true");
  await expect(detail).toContainText(facts.person_b.methods.shenfeng.entries[0].start_interval.earliest);
  await detail.getByRole("tab",{name:"三命口径"}).click();
  await expect(panel.getByRole("button",{name:"三命口径"})).toHaveAttribute("aria-pressed","true");
  await expect(detail).toContainText("（含上限）");
  await expect(detail).toContainText("（不含上限）");
  await expect(page.getByRole("table",{name:"双方四柱逐柱对照",exact:true})).toBeVisible();
  expect(requests).toHaveLength(1);
  expect(unexpected).toEqual([]);
});
test("role missing, unreturned, unresolved and malformed interval remain per-person explicit and do not impersonate current facts",async({page})=>{
  test.setTimeout(60000);
  const {response,facts}=fixture();
  facts.person_a={status:"not_available"};
  facts.person_b.methods.sanming.entries[0].start_interval.max_inclusive=undefined;
  facts.person_b.methods.shenfeng.status="unresolved";
  await setup(page,response);
  const panel=page.getByTestId("compat-first-dayun-overview");
  const a=panel.locator('[data-dayun-person="a"]'),b=panel.locator('[data-dayun-person="b"]');
  await expect(a).toContainText("未选择传统大运口径");
  await expect(a.locator("[data-dayun-ganzhi]")).toHaveCount(0);
  await expect(b).toContainText("交运区间未能核验");
  await expect(b).not.toContainText("2001-03-07");
  await panel.getByRole("button",{name:"神峰口径"}).click();
  await expect(b).toContainText("交运时间暂不可判");
  await expect(b.locator("[data-dayun-ganzhi]")).toHaveCount(0);
  await expect(a).toContainText("未选择传统大运口径");
  // Duplicate #1 or no dayun facts must never show a made-up period.
  await page.reload();
  const next=fixture();
  next.facts.person_a.methods.sanming.entries.push(next.facts.person_a.methods.sanming.entries[0]);
  next.facts.person_b={status:"not_provided"};
  await page.route("**/api/v1/scenarios/public",r=>r.fulfill({json:next.response}));
  await page.getByRole("button",{name:"填入双人示例"}).click();
  await page.getByRole("button",{name:"生成双人结构"}).click();
  await expect(panel).toBeVisible();
  await expect(a).toContainText("首运未能核验");
  await expect(b).toContainText("未提供");
  await expect(panel.locator("[data-dayun-ganzhi]")).toHaveCount(0);
});
for(const theme of ["night","paper"]){
 test("responsive, names wrap, method controls hit targets ("+theme+")",async({page})=>{
  test.setTimeout(60000);
  const {response}=fixture();const {requests}=await setup(page,response,theme);
  const panel=page.getByTestId("compat-first-dayun-overview");
  for(const width of [360,390,1280]){
   await page.setViewportSize({width,height:844});
   const bounds=await panel.boundingBox();expect(bounds).not.toBeNull();
   expect(bounds!.x).toBeGreaterThanOrEqual(0);expect(bounds!.x+bounds!.width).toBeLessThanOrEqual(width);
   expect(await panel.evaluate(e=>e.scrollWidth<=e.clientWidth)).toBe(true);
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
   for(const button of await panel.getByRole("button").all())expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  expect(requests).toHaveLength(1);
 });
}
