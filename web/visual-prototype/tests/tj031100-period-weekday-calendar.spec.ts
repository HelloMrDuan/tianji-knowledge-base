import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { layoutPeriodCalendar, weekdayNames } from '../src/public/periodCalendar';
const fixture=(name:string)=>JSON.parse(readFileSync(new URL('./fixtures/dual-layer-fortune-'+name+'.json',import.meta.url),'utf8'));
const recordedMonth=fixture('monthly'),recordedWeek=fixture('weekly');
// Only the civil dates in this synthetic layout fixture change; the
// accompanying fact strings are deliberately synthetic placeholders, not
// a reinterpreted recording or assertion of a true metaphysics result.
const syntheticLeap=()=>{const d=fixture('monthly');d.result.month={target_month:'2024-02',day_count:29,days:Array.from({length:29},(_,i)=>({date:'2024-02-'+String(i+1).padStart(2,'0'),ganzhi:'夹具',stem_ten_god:'夹具',structure_group_label:'夹具',xianchi_hit_count:0,branch_interactions:{hits:[]}}))};d.result.summary={structure_group_counts:{},xianchi_hit_dates:[]};return d;};
const weekday=(date:string)=>weekdayNames[(new Date(date+'T00:00:00Z').getUTCDay()+6)%7];
async function launch(page:Page,response:any){
 const posts:any[]=[];await page.route('**/api/v1/ai/status',r=>r.fulfill({json:{ai_enabled:false}}));await page.route('**/api/v1/scenarios/public',r=>{posts.push(r.request().postDataJSON());return r.fulfill({json:response});});
 const mode=response.scenario_id;await page.goto('/'+mode+'-structure');
 await page.getByLabel('出生日期',{exact:true}).fill('2000-01-07');await page.getByLabel('出生时间',{exact:true}).fill('12:00');
 if(mode==='monthly')await page.getByLabel('查看月份').fill(response.result.month.target_month);else await page.getByLabel('本周参考日期').fill(response.result.week.anchor_date||response.result.week.end_date);
 await page.locator('.period-submit').click();await expect(page.locator('.period-calendar')).toBeVisible();
 return posts;
}
for(const [name,response] of [['month-recorded',recordedMonth],['week-recorded',recordedWeek],['leap-synthetic',syntheticLeap()]] as const){
 test(name+' civil weekdays, natural groups, actual card facts and links',async({page})=>{
  const posts=await launch(page,response),period=response.result[response.scenario_id==='monthly'?'month':'week'];
  const grid=page.locator('.period-days'),cards=grid.locator('article'),rows=period.days;
  await expect(cards).toHaveCount(rows.length);
  expect((await cards.evaluateAll(es=>es.map(e=>e.getAttribute('data-period-date'))))).toEqual(rows.map((x:any)=>x.date));
  for(const item of rows){
   const card=grid.locator('[data-period-date="'+item.date+'"]');
   await expect(card).toHaveAttribute('data-weekday',weekday(item.date));
   await expect(card.locator('.period-card-date')).toContainText(weekday(item.date));
   await expect(card.locator('strong')).toHaveText(item.ganzhi);
   await expect(card.locator('>span').first()).toHaveText(item.stem_ten_god);
   await expect(card.locator('em')).toHaveText(item.structure_group_label||'—');
   if(item.xianchi_hit_count>0)await expect(card).toContainText('咸池 '+item.xianchi_hit_count);
   if(item.branch_interactions?.hits?.length>0)await expect(card).toContainText('冲合害 '+item.branch_interactions.hits.length);
   if(item.xianchi_activation){await expect(card).toContainText('咸池年支目标 '+item.xianchi_activation.year_branch_basis.target_branch);await expect(card).toContainText('咸池日支目标 '+item.xianchi_activation.day_branch_basis.target_branch);}
   await expect(card.getByRole('link',{name:'查看 '+item.date+' 日结构',exact:true})).toHaveAttribute('href','/daily-structure?date='+item.date+'&from='+response.scenario_id);
  }
  const weeks=grid.locator('.period-week-row'),first=weeks.first(),last=weeks.last();
  expect(await weeks.count()).toBe(response.scenario_id==='weekly'?1:5);
  const firstBlanks=(new Date(rows[0].date+'T00:00:00Z').getUTCDay()+6)%7;
  const lastBlanks=6-(new Date(rows[rows.length-1].date+'T00:00:00Z').getUTCDay()+6)%7;
  await expect(first.locator('.period-calendar-blank')).toHaveCount(firstBlanks);
  await expect(last.locator('.period-calendar-blank')).toHaveCount(lastBlanks);
  await expect(grid.locator('.period-calendar-blank a')).toHaveCount(0);
  for(const theme of ['night','paper']){
   if(await page.locator('html').getAttribute('data-theme')!==theme)await page.getByRole('button',{name:/切换为(米白宣纸|深青夜景)主题/}).click();
   for(const w of [360,390,1280]){
    await page.setViewportSize({width:w,height:844});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    if(w===1280){
     await expect(grid.locator('.period-weekday-heading')).toBeVisible();
     expect(await grid.locator('.period-week-grid').first().evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length)).toBe(7);
     const a=await cards.first().boundingBox(),b=await grid.locator('.period-weekday-heading span').nth(firstBlanks).boundingBox();expect(Math.abs(a!.x-b!.x)).toBeLessThan(1);
    }else{
     await expect(grid.locator('.period-weekday-heading')).not.toBeVisible();await expect(first.locator('h3')).toBeVisible();
     expect(await first.locator('.period-week-grid').evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length)).toBe(2);
     await expect(first.locator('.period-calendar-blank:visible')).toHaveCount(0);
    }
    expect((await cards.first().locator('a').boundingBox())!.height).toBeGreaterThanOrEqual(44);
   }
  }
  expect(posts).toHaveLength(1);expect(posts[0].scenario_id).toBe(response.scenario_id);
  const capture=process.env.PERIOD_WEEKDAY_CAPTURE;
  if(name==='month-recorded'&&capture){
   if(await page.locator('html').getAttribute('data-theme')!=='night')await page.getByRole('button',{name:'切换为深青夜景主题'}).click();
   for(const w of [390,1280]){await page.setViewportSize({width:w,height:844});await first.screenshot({path:capture+'/calendar-after-'+w+'.png',animations:'disabled'});}
  }
  const target=rows[0].date;await cards.first().locator('a').click();await expect(page.getByLabel('查看日期')).toHaveValue(target);
  expect(posts).toHaveLength(1);expect(page.url()).not.toContain('2000-01-07');
  await page.getByRole('link',{name:response.scenario_id==='monthly'?'返回这一月':'返回这一周',exact:true}).click();
  await expect(page.getByLabel(response.scenario_id==='monthly'?'查看月份':'本周参考日期')).toHaveValue(response.scenario_id==='monthly'?target.slice(0,7):target);
  expect(posts).toHaveLength(1);
 });
}

test('partial date rows are not invented; invalid duplicate/out-of-period date rows fail closed',async({page})=>{
 const partial=fixture('monthly');partial.result.month.days.splice(2,1);
 await launch(page,partial);await expect(page.locator('.period-calendar')).toContainText('本周期返回 30/31 日');
 await expect(page.locator('[data-period-date]')).toHaveCount(30);await expect(page.locator('[data-period-date="2026-10-03"]')).toHaveCount(0);
 await page.unroute('**/api/v1/scenarios/public');
 const duplicate=fixture('monthly');duplicate.result.month.days[1].date=duplicate.result.month.days[0].date;
 let response=duplicate;
 await page.route('**/api/v1/scenarios/public',r=>r.fulfill({json:response}));
 for(const bad of [duplicate,(()=>{const d=fixture('monthly');d.result.month.days[0].date='2026-10-32';return d;})(),(()=>{const d=fixture('monthly');d.result.month.days[0].date='2026-09-30';return d;})()]){
  response=bad;await page.locator('.period-submit').click();await expect(page.locator('.period-calendar')).toContainText('无法安全排列日历');await expect(page.locator('[data-period-date]')).toHaveCount(0);
 }
 expect(layoutPeriodCalendar('weekly',{start_date:'2026-10-01',end_date:'2026-10-07'},[])).toBeNull();
});
