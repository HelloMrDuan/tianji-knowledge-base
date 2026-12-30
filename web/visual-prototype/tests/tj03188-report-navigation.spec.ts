/** Real Chromium + existing public contract replays only. No live prediction
 * or provider calls. The report directory navigates existing rendered UI. */
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { assertPublicModeClean } from "../src/public/plainSummary";

const fixture=(name:string)=>JSON.parse(readFileSync(`tests/fixtures/${name}.json`,"utf8"));
const cases = [
  { id:"daily", path:"/daily-structure", chapter:"今日桃花结构" },
  { id:"weekly", path:"/weekly-structure", chapter:"七日结构" },
  { id:"monthly", path:"/monthly-structure", chapter:"月度日历结构" },
  { id:"yearly", path:"/yearly-structure", chapter:"本次结构关系" },
] as const;
const aiOff={api_version:"v1",ai_enabled:false,vendor_available:false,vendors:[],message:"AI 解读尚未启用"};
const navigation=(page:Page)=>page.getByRole("navigation",{name:"本报告章节导航"});
const reportMode=(page:Page)=>page.getByTestId("dual-layer-toggle");
async function stub(page:Page, scenario:unknown, domain?:unknown) {
  const unhandled:string[]=[]; const posts:string[]=[];
  await page.route("**/api/**",async route=>{
    const url=new URL(route.request().url()).pathname;
    if(url.endsWith("/ai/status"))return route.fulfill({status:200,json:aiOff});
    if(url.endsWith("/scenarios/public")){posts.push(url);return route.fulfill({status:200,json:scenario});}
    if(url.endsWith("/public/execute")&&domain){posts.push(url);return route.fulfill({status:200,json:domain});}
    unhandled.push(url); await route.abort();
  });return {posts,unhandled};
}
async function assertTargetVisible(page:Page, locator:ReturnType<Page["locator"]>) {
  await expect(locator).toBeVisible();
  await expect.poll(()=>locator.evaluate(el=>Math.round(el.getBoundingClientRect().top))).toBeGreaterThanOrEqual(60);
  await expect.poll(()=>locator.evaluate(el=>Math.round(el.getBoundingClientRect().top))).toBeLessThan(page.viewportSize()!.height-100);
  const rect=await navigation(page).boundingBox();
  expect(rect).not.toBeNull();
  expect(rect!.y).toBeGreaterThanOrEqual(0);
  expect(rect!.y+rect!.height).toBeLessThan(page.viewportSize()!.height-60);
}
async function drill(page:Page, chapter:string) {
  const nav=navigation(page);await expect(nav).toHaveCount(1);
  const button=nav.getByRole("button",{name:/报告目录/});
  await expect(button).toHaveAttribute("aria-expanded","false");
  await button.focus();await page.keyboard.press("Enter");
  await expect(button).toHaveAttribute("aria-expanded","true");
  const menu=nav.locator("ol");
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("button",{name:new RegExp(chapter)})).toBeVisible();
  const listRect=await nav.locator(".report-navigator-list").boundingBox();
  expect(listRect!.y+listRect!.height).toBeLessThanOrEqual(page.viewportSize()!.height-60);
  await page.keyboard.press("Escape");await expect(button).toHaveAttribute("aria-expanded","false");await expect(button).toBeFocused();
  await button.click();await menu.getByRole("button",{name:new RegExp(chapter)}).click();
  await expect(button).toHaveAttribute("aria-expanded","false");
  await assertTargetVisible(page,page.locator(`[data-report-section="${chapter}"]`).first());
  await expect(reportMode(page)).toHaveAttribute("data-mode","public");
  const evidence=nav.getByRole("button",{name:"跳转到典籍或依据",exact:true});
  if(await evidence.count()){
    await evidence.click();const target=page.locator("[data-report-kind=evidence]").first();
    await expect(target.locator(":scope > details")).toHaveJSProperty("open",true);
    await assertTargetVisible(page,target);
    await expect(target.locator(".when-open")).toBeVisible();
    await expect(reportMode(page)).toHaveAttribute("data-mode","public");
  }
  await nav.getByRole("button",{name:"跳转到核心解读"}).click();
  await assertTargetVisible(page,page.getByTestId("core-interpretation"));
  expect(assertPublicModeClean(await page.locator('.dual-layer').first().innerText())).toEqual([]);
  await expect(reportMode(page)).toHaveAttribute("data-mode","public");
}

for(const item of cases){
  test(`${item.id}: directory jumps to the real chapter and evidence without recalculation`,async({page})=>{
    await page.setViewportSize({width:390,height:844});
    const data=fixture(`dual-layer-fortune-${item.id}`);
    const calls=await stub(page,data);
    await page.goto(item.path);await expect(navigation(page)).toHaveCount(0);
    const sample=page.getByRole("button",{name:"填入示例",exact:true});
    if(await sample.count())await sample.click();
    const date=page.locator('input[type=date]').first();if(!(await date.inputValue()))await date.fill('2000-01-07');
    const time=page.locator('input[type=time]').first();if(!(await time.inputValue()))await time.fill('12:00');
    if(item.id==='monthly')await page.getByLabel('查看月份').fill(data.result.month.target_month);
    if(item.id==='weekly')await page.getByLabel('本周参考日期').fill(data.result.week.anchor_date);
    if(item.id==='daily')await page.getByLabel("查看日期").fill(data.result.target_day.date);
    if(item.id==='yearly')await page.getByLabel("目标年份").fill(String(data.result.target_year.year));
    await page.locator('form button[type=submit]').first().click();
    await expect(page.getByTestId("core-interpretation")).toBeVisible();
    const requests=calls.posts.length;
    await expect(page.getByRole("button",{name:"打印当前解读或另存 PDF"})).toBeVisible();
    await drill(page,item.chapter);
    expect(calls.posts.length).toBe(requests);expect(calls.unhandled).toEqual([]);
    expect(assertPublicModeClean(await page.locator('.dual-layer').first().innerText())).toEqual([]);
  });
}

test("bazi: the evidence deep in a closed audit accordion can be read without switching to pro",async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await stub(page,fixture("tj0427-bazi-profile-scenario"),fixture("tj0427-bazi-profile-domain"));
  await page.goto('/bazi-profile');await expect(navigation(page)).toHaveCount(0);
  const selects=page.locator('form.bazi-input-card select');
  for(const [i,v] of ['2024','2','11','16','27'].entries())await selects.nth(i).selectOption(v);
  await page.getByRole('button',{name:'生成基础档案'}).click();
  await expect(page.getByTestId('core-interpretation')).toBeVisible();
  await expect(page.locator('.bazi-audit-details')).toHaveJSProperty('open',false);
  await drill(page,"命盘概览与四柱");
  await expect(page.locator('.bazi-audit-details')).toHaveJSProperty('open',true);
  await expect(page.locator('.bazi-trace')).toHaveCount(0);
  expect(assertPublicModeClean(await page.locator('.dual-layer').first().innerText())).toEqual([]);
  await reportMode(page).getByRole('tab',{name:'专业详解'}).click();
  await expect(reportMode(page)).toHaveAttribute('data-mode','pro');
  await reportMode(page).getByRole('tab',{name:'大众解读'}).click();
  await expect(page.locator('.bazi-audit-details')).toHaveJSProperty('open',false);
  await expect(page.locator('.bazi-trace')).toHaveCount(0);
});

test("paper/360: chapter index is visible and bounded; visual mode remains paper",async({page})=>{
  await page.setViewportSize({width:360,height:800});
  await page.addInitScript(()=>localStorage.setItem("tianji.theme","paper"));
  await stub(page,fixture('dual-layer-fortune-monthly'));
  await page.goto('/monthly-structure');
  await page.locator('input[type=date]').first().fill('2000-01-07');
  await page.locator('input[type=time]').first().fill('12:00');
  await page.locator('input[type=month]').first().fill('2026-10');
  await page.locator('form button[type=submit]').first().click();
  await expect(page.locator('html')).toHaveAttribute('data-theme','paper');
  await drill(page,'月度日历结构');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
});

test("static six-yao visual example keeps its sample label and navigates only existing sections",async({page})=>{
  await page.setViewportSize({width:1440,height:1000});
  await page.goto('/liuyao/result');await expect(page.getByText('静态视觉示例：时间与干支为展示资料，未进行真实排盘。')).toBeVisible();
  await expect(navigation(page)).toBeVisible();
  await navigation(page).getByRole('button',{name:/报告目录/}).click();
  const buttons=navigation(page).locator('ol button');
  expect(await buttons.count()).toBeGreaterThanOrEqual(2);
  expect((await buttons.allTextContents()).some(t=>t.includes('核心解读'))).toBe(true);
  await navigation(page).getByRole('button',{name:'跳转到核心解读'}).click();
  await assertTargetVisible(page,page.getByTestId('core-interpretation'));
});

// The print dialog is native; intercept only its invocation. Real Chromium
// print CSS, current screen state and PDF generation are checked separately.
test("real-result print action isolates the current visible report and preserves privacy on close", async({page}, testInfo) => {
  await page.setViewportSize({width:390,height:844});
  await page.addInitScript(() => {
    (window as any).__printCalls = 0;
    window.print = () => { (window as any).__printCalls += 1; };
  });
  const calls = await stub(page,fixture("tj0427-bazi-profile-scenario"),fixture("tj0427-bazi-profile-domain"));
  await page.goto('/bazi-profile');
  const button = page.getByRole('button',{name:'打印当前解读或另存 PDF'});
  await expect(button).toHaveCount(0);
  const selects = page.locator('form.bazi-input-card select');
  for(const [i,v] of ['2024','2','11','16','27'].entries())await selects.nth(i).selectOption(v);
  await page.getByRole('button',{name:'生成基础档案'}).click();
  await expect(button).toBeVisible();
  await expect(page.locator('.bazi-audit-details')).toHaveJSProperty('open',false);
  const count=calls.posts.length;
  const localBefore=await page.evaluate(()=>JSON.stringify(Object.entries(localStorage).sort()));
  // Refusing the privacy warning must not mark or print anything.
  page.once('dialog',async dialog=>{expect(dialog.message()).toContain('页眉页脚');await dialog.dismiss();});
  await button.click();
  expect(await page.evaluate(()=>(window as any).__printCalls)).toBe(0);
  await expect(page.locator('[data-tj-print-root]')).toHaveCount(0);
  page.once('dialog',async dialog=>{await dialog.accept();});
  await button.click();
  expect(await page.evaluate(()=>(window as any).__printCalls)).toBe(1);
  await expect(page.locator('[data-tj-print-root]')).toHaveCount(1);
  await expect(page.locator('form.bazi-input-card')).toBeVisible();
  await page.emulateMedia({media:'print'});
  await expect(page.getByTestId('core-interpretation')).toBeVisible();
  await expect(page.locator('form.bazi-input-card')).not.toBeVisible();
  await expect(page.getByTestId('report-navigator')).not.toBeVisible();
  await expect(page.getByTestId('dual-layer-toggle')).not.toBeVisible();
  await expect(page.locator('.dual-professional-hint').first()).not.toBeVisible();
  await expect(page.locator('.bazi-audit-details')).toHaveJSProperty('open',false);
  await expect(page.locator('.bazi-audit-details > :not(summary)').first()).not.toBeVisible();
  await expect(page.locator('.bazi-trace')).toHaveCount(0);
  // Browser-generated file contains only the scoped DOM with print styling.
  await page.pdf({path:testInfo.outputPath('public-report.pdf'),format:'A4',printBackground:true,displayHeaderFooter:false});
  await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
  await page.emulateMedia({media:'screen'});
  await expect(page.locator('[data-tj-print-root], [data-tj-print-path], [data-tj-print-hidden]')).toHaveCount(0);
  await expect(button).toBeVisible();
  await expect(page.locator('form.bazi-input-card')).toBeVisible();
  expect(calls.posts.length).toBe(count);expect(calls.unhandled).toEqual([]);
  expect(await page.evaluate(()=>JSON.stringify(Object.entries(localStorage).sort()))).toBe(localBefore);
  // Professional mode is user-selected; only opened disclosures print.
  await reportMode(page).getByRole('tab',{name:'专业详解'}).click();
  await expect(page.locator('.bazi-audit-details')).toHaveJSProperty('open',true);
  await expect(page.locator('.bazi-trace')).toHaveJSProperty('open',false);
  await page.locator('.bazi-trace > summary').click();
  await expect(page.locator('.bazi-trace')).toHaveJSProperty('open',true);
  page.once('dialog',dialog=>dialog.accept());
  await button.click();
  await page.emulateMedia({media:'print'});
  await expect(page.locator('[data-tj-print-root]')).toHaveAttribute('data-mode','pro');
  await expect(page.locator('.bazi-trace > :not(summary)').first()).toBeVisible();
  await page.pdf({path:testInfo.outputPath('professional-report.pdf'),format:'A4',displayHeaderFooter:false,printBackground:true});
  await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
  await page.emulateMedia({media:'screen'});
  await expect(page.locator('[data-tj-print-root],[data-tj-print-path],[data-tj-print-hidden]')).toHaveCount(0);
  await expect(reportMode(page)).toHaveAttribute('data-mode','pro');
  expect(calls.posts.length).toBe(count);expect(calls.unhandled).toEqual([]);
});
test("static six-yao demonstration does not offer real-result printing",async({page})=>{
  await page.goto('/liuyao/result');
  await expect(navigation(page)).toBeVisible();
  await expect(page.getByRole('button',{name:'打印当前解读或另存 PDF'})).toHaveCount(0);
});

test("compact mobile directory keeps chapter, core, evidence and print on one readable touch row",async({page})=>{
  await page.setViewportSize({width:360,height:800});
  const calls=await stub(page,fixture('dual-layer-fortune-monthly'));
  await page.goto('/monthly-structure');
  await page.locator('input[type=date]').first().fill('2000-01-07');
  await page.locator('input[type=time]').first().fill('12:00');
  await page.locator('input[type=month]').first().fill('2026-10');
  await page.locator('form button[type=submit]').first().click();
  const nav=navigation(page), core=page.getByTestId('core-interpretation');
  await expect(core).toBeVisible();
  const requests=calls.posts.length;
  for(const width of [360,390,430,600,320]){
    await page.setViewportSize({width,height:800});
    const buttons=nav.locator('.report-navigator-bar > button');
    await expect(buttons).toHaveCount(4);
    const row=await buttons.evaluateAll(nodes=>nodes.map(e=>{
      const x=e.getBoundingClientRect();
      return {top:Math.round(x.top),left:x.left,right:x.right,width:x.width,height:x.height};
    }));
    const box=await nav.boundingBox();expect(box).not.toBeNull();
    for(const b of row){
      expect(b.height).toBeGreaterThanOrEqual(44);
      if(width>=360)expect(b.width).toBeGreaterThanOrEqual(44);
      expect(b.left).toBeGreaterThanOrEqual(box!.x-1);
      expect(b.right).toBeLessThanOrEqual(box!.x+box!.width+1);
    }
    if(width>=360){expect(new Set(row.map(b=>b.top)).size).toBe(1);expect(box!.height).toBeLessThanOrEqual(64);}
    await nav.getByRole('button',{name:'跳转到核心解读'}).click();
    await expect(core).toBeFocused();
    await expect.poll(async()=>{
      const heading=await core.locator('h2').boundingBox(),n=await nav.boundingBox();
      return !!heading && !!n && heading.y>=n.y+n.height-1 && heading.y+heading.height<740;
    }).toBe(true);
    await expect(nav.getByRole('button',{name:/报告目录/})).toContainText(/\d+\s*节/);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  }
  await page.setViewportSize({width:360,height:800});
  await drill(page,'月度日历结构');
  expect(calls.posts.length).toBe(requests);expect(calls.unhandled).toEqual([]);
});
