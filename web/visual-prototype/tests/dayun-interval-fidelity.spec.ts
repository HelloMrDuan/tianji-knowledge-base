/** Actual guarded test backend only; no fixture replay or provider calls. */
import { test, expect, type Page, type Locator } from '@playwright/test';
const BIRTH={year:'1971',month:'4',day:'3',time:'18:36',date:'1971-04-03'};
function responseFor(page:Page,id:string){return page.waitForResponse(r=>r.request().method()==='POST'&&r.url().includes('/api/v1/scenarios/public')&&r.request().postDataJSON()?.scenario_id===id);}
async function checkInterval(el:Locator,value:any){
 expect(typeof value?.max_inclusive).toBe('boolean');
 await expect(el).toContainText(value.earliest);
 await expect(el).toContainText(value.latest);
 await expect(el).toContainText(value.max_inclusive?'（含上限）':'（不含上限）');
}
async function fillScenario(page:Page,kind:'career'|'life'){
 await page.goto(kind==='career'?'/career-wealth-structure':'/life-overview');
 await page.getByRole('button',{name:'填入示例',exact:true}).click();
 await page.getByLabel('出生日期',{exact:true}).fill(BIRTH.date);
 await page.getByLabel('出生时间',{exact:true}).fill(BIRTH.time);
 await page.locator(`#${kind}-dayun-role`).selectOption('female');
 const response=responseFor(page,kind);
 await page.getByRole('button',{name:kind==='career'?'查看事业财运结构':'生成我的人生总览'}).click();
 const r=await response;expect(r.status()).toBe(200);return (await r.json()).result;
}
test('real bazi timeline preserves closed Sanming and open Shenfeng duration/entry flags',async({page})=>{
 await page.goto('/bazi-profile');const selects=page.locator('form.bazi-input-card select');
 for (const [idx,value] of [BIRTH.year,BIRTH.month,BIRTH.day,'18','36'].entries()) await selects.nth(idx).selectOption(value);
 await page.locator('#bazi-dayun-role').selectOption('female');const response=responseFor(page,'bazi-profile');
 await page.getByRole('button',{name:'生成基础档案'}).click();const r=await response;expect(r.status()).toBe(200);
 const data=(await r.json()).result.dayun_presentation;expect(data.methods.sanming.entries[0].start_interval.max_inclusive).toBe(true);
 const section=page.locator('.bazi-dayun-presentation');await expect(section).toBeVisible();
 for(const key of ['sanming','shenfeng'] as const){
  if(key==='shenfeng') await section.getByRole('tab',{name:'神峰通考口径'}).click();
  const view=data.methods[key], d=view.duration.interval_days;expect(typeof d.max_inclusive).toBe('boolean');
  await expect(section).toContainText(`${d.min_days}–${d.max_days} 日（${d.max_inclusive?'含上限':'不含上限'}）`);
  const entry=section.locator('.dayun-timeline li button').first();await checkInterval(entry,view.entries[0].start_interval);await entry.click();
  await checkInterval(section.locator('.dayun-detail'),view.entries[0].start_interval);
 }
});
test('real career 8-period list and selected detail retain actual interval, not false empty state',async({page})=>{
 const result=await fillScenario(page,'career');const section=result.career_presentation.sections.find((x:any)=>x.id==='dayun_timeline');const entries=section.content.methods.sanming.entries;expect(entries).toHaveLength(8);expect(entries[0].start_interval.max_inclusive).toBe(true);
 const list=page.locator('.career-plain-periods');await expect(list).toBeVisible();
 for(const index of [0,1,7]){
  const e=list.locator('li button').nth(index);await checkInterval(e,entries[index].start_interval);await expect(e).not.toContainText('交运区间未提供');
  await e.click();await checkInterval(page.locator('.career-plain-period-detail'),entries[index].start_interval);
 }
});
test('real life stage detail and first-period summary preserve backend upper bound',async({page})=>{
 const result=await fillScenario(page,'life');const stages=result.life_presentation.stages;expect(stages).toHaveLength(8);expect(stages[0].start_interval.max_inclusive).toBe(true);
 // The overview panel and the independent full timeline are intentionally on different screens.
 await page.getByRole('tab',{name:'① 命盘概况',exact:true}).click();
 const list=page.locator('.life-presentation-stages');await expect(list).toBeVisible();
 await expect(list.locator('li button')).toHaveCount(8);
 for(const index of [0,1,2,3,4,5,6,7]){
  await list.locator('li button').nth(index).click();
  await checkInterval(page.locator('.life-presentation-stage-detail'),stages[index].start_interval);
 }
 await page.getByRole('tab',{name:'③ 大运流年',exact:true}).click();
 await checkInterval(page.locator('.bazi-dayun-presentation'),result.dayun_presentation.methods.sanming.entries[0].start_interval);
 const request=responseFor(page,'bazi-profile');
 await page.getByRole('button',{name:'查看完整 8 运时间线',exact:true}).click();
 const r=await request;expect(r.status()).toBe(200);
 const full=(await r.json()).result.dayun_presentation;
 const timeline=page.locator('.slice-dayun-entries li');await expect(timeline).toHaveCount(8);
 const entries=full.methods.sanming.entries;
 for(const index of [0,1,2,3,4,5,6,7]) await checkInterval(timeline.nth(index),entries[index].start_interval);
 const switcher=page.locator('.slice-dayun-switch');
 await switcher.getByRole('tab',{name:'神峰口径',exact:true}).click();
 const other=full.methods.shenfeng.entries;
 await checkInterval(timeline.first(),other[0].start_interval);
 await checkInterval(page.locator('.bazi-dayun-presentation'),result.dayun_presentation.methods.shenfeng.entries[0].start_interval);
});
