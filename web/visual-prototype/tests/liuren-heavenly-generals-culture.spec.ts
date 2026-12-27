import {test,expect} from "@playwright/test";

const route="**/api/v1/liuren/heavenly-generals-culture";
const response=(term:string)=>({
  status:"reviewed_culture_lookup",term,scope:"仅传统文化查阅，不排天将。",ai_enabled:false,
  editions:[0,1].map(i=>({
    edition:i?"梦溪笔谈（国图明刻本）":"六壬指南（国图1925校勘本）",grade:"C",count:i?11:12,leader:"貴人",
    front:["甲","乙","丙","丁","戊"],back:i?["甲","乙","丙","丁","戊"]:["甲","乙","丙","丁","戊","己"],
    match:term==="天空"?(i?"empty_position":"listed"):term==="玄武"?(i?"not_attested":"listed"):"listed",
    evidence:term==="玄武"&&i?[]:[{text:"測試例",locator:i?"PDF 5":"PDF 17；卷一七",grade:"C"}],
    context:Array.from({length:i?3:1},()=>({text:"測試例",locator:i?"PDF 5":"PDF 17；卷一七",grade:"C"})),note:"合成测试回执，不代表真实古籍。"
  }))
});
test("historical lookup distinguishes edition counts and empty position, separate from chart",async({page})=>{
  let calls=0;
  await page.setViewportSize({width:390,height:844});
  await page.route(route,async r=>{calls++;const term=r.request().postDataJSON().term;await r.fulfill({json:response(term)});});
  await page.goto("/liuren");
  const panel=page.locator("#liuren-heavenly-culture");
  await expect(panel.getByRole("heading",{name:"天将古籍名目对照"})).toBeVisible();
  expect(calls).toBe(0);
  await panel.getByRole("button",{name:"查阅古籍"}).click();
  await expect(panel.getByText("空位，非神将")).toBeVisible();
  await expect(panel.getByText("12神将名目",{exact:false})).toBeVisible();
  await expect(panel.getByText("11神将名目",{exact:false})).toBeVisible();
  await panel.getByLabel("查阅名目").selectOption("玄武");
  await expect(panel.getByText("空位，非神将")).toHaveCount(0);
  await panel.getByRole("button",{name:"查阅古籍"}).click();
  await expect(panel.getByText("本选段未见此名")).toBeVisible();
  expect(calls).toBe(2);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
test("missing or malformed source response doesn't display a fallback",async({page})=>{
  await page.route(route,async r=>await r.fulfill({status:503,body:"unavailable"}));
  await page.goto("/liuren");
  const panel=page.locator("#liuren-heavenly-culture");
  await panel.getByRole("button",{name:"查阅古籍"}).click();
  await expect(panel.getByRole("alert")).toBeVisible();
  await expect(panel.getByText("C级证据",{exact:false})).toHaveCount(0);
  await page.unroute(route);
  await page.route(route,async r=>await r.fulfill({json:{...response("天空"),ai_enabled:true}}));
  await panel.getByRole("button",{name:"查阅古籍"}).click();
  await expect(panel.getByRole("alert")).toBeVisible();
});
