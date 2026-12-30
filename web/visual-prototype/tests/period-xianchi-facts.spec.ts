import {test, expect, type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {readPeriodXianchi,readMonthXianchi,periodXianchiBasisText} from '../src/public/periodXianchiFacts';
const fixture=(mode:'weekly'|'monthly')=>JSON.parse(readFileSync(`tests/fixtures/dual-layer-fortune-${mode}.json`,'utf8'));
const periodOf=(response:any)=>response.result[response.scenario_id==='weekly'?'week':'month'];
async function fill(page:Page,mode:'weekly'|'monthly',value:string){
  await page.goto(`/${mode}-structure`);
  await page.getByLabel('出生日期',{exact:true}).fill('2000-01-07');await page.getByLabel('出生时间',{exact:true}).fill('12:00');
  await page.getByLabel(mode==='weekly'?'本周参考日期':'查看月份').fill(value);
}
async function submit(page:Page){await page.locator('.period-submit').click();await expect(page.locator('.period-calendar')).toBeVisible();}
const card=(page:Page,date:string)=>page.locator(`.period-calendar [data-period-date="${date}"]`);

test('period calendar preserves positive and negative Xianchi facts and never labels a missing basis as no hit',async({page})=>{
  let response=fixture('weekly');let requests=0;
  await page.route('**/api/v1/ai/status',r=>r.fulfill({json:{ai_enabled:false}}));
  await page.route('**/api/v1/scenarios/public',r=>{requests++;return r.fulfill({json:response});});
  await page.setViewportSize({width:390,height:844});await fill(page,'weekly',response.result.week.anchor_date);await submit(page);
  const rows=periodOf(response).days,positive=rows.find((d:any)=>d.xianchi_hit_count>0),negative=rows.find((d:any)=>d.xianchi_hit_count===0);
  expect(positive.date).toBe('2026-10-02');await expect(card(page,positive.date)).toHaveClass(/xianchi-hit/);
  await expect(card(page,negative.date)).toContainText('咸池年支目标 子（未命中）');
  await expect(page.locator('.period-result-head')).toContainText('咸池结构命中日 1 天');
  response=fixture('weekly');delete periodOf(response).days.find((d:any)=>d.date===positive.date).xianchi_activation.year_branch_basis;
  await submit(page);
  await expect(card(page,positive.date)).toContainText('咸池年支目标 —（资料未齐，暂不可核）');
  await expect(card(page,positive.date)).toContainText('咸池日支目标 酉（命中）');
  await expect(card(page,positive.date)).not.toHaveClass(/xianchi-hit/);
  await expect(page.locator('.period-result-head')).toContainText('咸池结构命中日 暂不可核对');
  await expect(page.locator('[data-report-section="咸池结构命中日期"]')).toHaveCount(0);
  response=fixture('weekly');response.result.summary.xianchi_hit_dates=[];await submit(page);
  await expect(card(page,positive.date)).toHaveClass(/xianchi-hit/);
  await expect(page.locator('.period-result-head')).toContainText('咸池结构命中日 暂不可核对');
  response=fixture('weekly');await submit(page);
  await expect(page.locator('.period-result-head')).toContainText('咸池结构命中日 1 天');
  await expect(page.locator('[data-report-section="咸池结构命中日期"]')).toContainText(positive.date);
  expect(requests).toBe(4);
});


test('period Xianchi returned facts validate independent bases, exact positive date identities and zero versus unknown',()=>{
  for(const mode of ['weekly','monthly'] as const){
    const original=fixture(mode),days=periodOf(original).days,hits=original.result.summary.xianchi_hit_dates;
    const good=readPeriodXianchi(days,hits,true);expect(good.hitDates).toEqual(hits);expect(good.byDate.size).toBe(days.length);
    for(const d of days)expect(good.byDate.get(d.date)?.count).toBe(d.xianchi_hit_count);
    expect(readPeriodXianchi(days,hits,false).hitDates).toBeNull();
    for(const wrong of [null,undefined,{},[],[...hits,hits[0]],[{...hits[0],ganzhi:'甲子'},...hits.slice(1)],[{...hits[0],hit_count:2},...hits.slice(1)],[{...hits[0],date:days[0].date},...hits.slice(1)]])expect(readPeriodXianchi(days,wrong,true).hitDates).toBeNull();
    const first=days[0];
    for(const bad of [null,{}, {...first,stem:'甲',ganzhi:'损坏'}, {...first,xianchi_hit_count:-1}, {...first,xianchi_hit_count:'0'}, {...first,xianchi_hit_count:2}, {...first,xianchi_activation:undefined}, {...first,xianchi_activation:{...first.xianchi_activation,year_branch_basis:{...first.xianchi_activation.year_branch_basis,matched:true}}}, {...first,xianchi_activation:{...first.xianchi_activation,year_branch_basis:{target_branch:'甲',matched:false}}}]){
      const changed=[bad,...days.slice(1)];expect(readPeriodXianchi(changed,hits,true).hitDates).toBeNull();
    }
    expect(readPeriodXianchi([first,...days],hits,true).hitDates).toBeNull();
    const shifted=structuredClone(days);shifted[0].xianchi_activation.year_branch_basis={target_branch:'丑',matched:shifted[0].branch==='丑'};const conflict=readPeriodXianchi(shifted,hits,true);expect(conflict.hitDates).toBeNull();expect([...conflict.byDate.values()].every(x=>x.year.matched===null&&x.count===null)).toBe(true);
    // Synthetic shortened date list isolates the complete-zero-return branch;
    // the real weekly/monthly fixture checks above use all actual dates.
    const noHits=days.filter((d:any)=>d.xianchi_hit_count===0);expect(readPeriodXianchi(noHits,[],true).hitDates).toEqual([]);expect(readPeriodXianchi(noHits,undefined,true).hitDates).toBeNull();
  }
  const m={ganzhi:'甲子',stem:'甲',branch:'子'};
  const facts=readMonthXianchi(m,{year_target_branch:'子',year_target_hit:true,day_target_branch:'酉',day_target_hit:false});
  expect(periodXianchiBasisText(facts.year)).toBe('子（命中）');expect(periodXianchiBasisText(facts.day)).toBe('酉（未命中）');
  const bad=readMonthXianchi(m,{year_target_branch:'子',year_target_hit:false,day_target_branch:'酉'});expect(bad.year.matched).toBeNull();expect(bad.day.matched).toBeNull();expect(readMonthXianchi({...m,ganzhi:'乙酉'},{}).year.matched).toBeNull();
});

test('monthly calendar verifies all calendar days and distinguishes missing solar-month Xianchi fields',async({page})=>{
  let response=fixture('monthly');let requests=0;
  await page.route('**/api/v1/ai/status',r=>r.fulfill({json:{ai_enabled:false}}));
  await page.route('**/api/v1/scenarios/public',r=>{requests++;return r.fulfill({json:response});});
  await page.setViewportSize({width:390,height:844});await fill(page,'monthly',response.result.month.target_month);await submit(page);
  await expect(page.locator('.period-result-head')).toContainText('咸池结构命中日 6 天');await expect(page.locator('.period-calendar article.xianchi-hit')).toHaveCount(6);
  // Synthetic flow-month contract exercises the defensive rendering only;
  // historical fixture contains no flow_month_linkage and the live test below
  // verifies actual backend month facts separately.
  response=fixture('monthly');response.result.flow_month_linkage={status:'resolved',months:[{flow_month:{ganzhi:'甲子',stem:'甲',branch:'子',flow_year_ganzhi:'丙午'},xianchi_month:{year_target_branch:'子',year_target_hit:true,day_target_branch:'酉'}}]};
  response.result.month.days.splice(2,1);await submit(page);
  await expect(page.locator('.period-result-head')).toContainText('咸池结构命中日 暂不可核对');
  await expect(page.locator('.period-calendar')).toContainText('本周期返回 30/31 日');
  // Open the real professional tab; the section id is its body, not its summary.
  await page.getByRole('tab',{name:'专业详解',exact:true}).click();
  await expect(page.locator('.period-liuyue')).toContainText('咸池年支目标 子（命中）');await expect(page.locator('.period-liuyue')).toContainText('咸池日支目标 —（资料未齐，暂不可核）');
  expect(requests).toBe(2);
});

test('live weekly and monthly Xianchi calendar and flow-month facts match actual backend',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  for(const [mode,value,expected] of [['weekly','2026-09-30',1],['monthly','2026-10',6]] as const){
    await fill(page,mode,value);const observed=page.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/scenarios/public')&&r.request().method()==='POST');await submit(page);const rsp=await observed;expect(rsp.status()).toBe(200);const body=await rsp.json();const period=body.result[mode==='weekly'?'week':'month'],hits=body.result.summary.xianchi_hit_dates;
    expect(hits.length).toBe(expected);const checked=readPeriodXianchi(period.days,hits,true);expect(checked.hitDates).toEqual(hits);
    const quick=page.getByRole('region',{name:mode==='weekly'?'本周日期速览':'本月日期速览'}),links=quick.locator('a[data-period-quick-date]');
    await expect(links).toHaveCount(period.days.length);
    expect(await links.evaluateAll(es=>es.map(e=>e.getAttribute('data-period-quick-date')))).toEqual(period.days.map((d:any)=>d.date));
    for(const [i,day] of period.days.entries()){const link=links.nth(i);await expect(link).toContainText(day.ganzhi);await expect(link).toHaveAttribute('data-period-quick-state',hits.some((hit:{date:string})=>hit.date===day.date)?'hit':'none');await expect(link).toHaveAttribute('href',`/daily-structure?date=${day.date}&from=${mode}`);}
    await expect(page.locator('.period-calendar article.xianchi-hit')).toHaveCount(hits.length);await expect(page.locator('.period-result-head')).toContainText(`咸池结构命中日 ${hits.length} 天`);
    for(const day of period.days){const row=card(page,day.date);for(const key of ['year','day'] as const){const item=day.xianchi_activation[`${key}_branch_basis`];expect(typeof item.matched).toBe('boolean');await expect(row).toContainText(`咸池${key==='year'?'年支':'日支'}目标 ${item.target_branch}（${item.matched?'命中':'未命中'}）`);}}
    if(mode==='monthly'){
      const monthFacts=body.result.flow_month_linkage;expect(monthFacts.status).toBe('resolved');expect(monthFacts.months.length).toBeGreaterThan(0);
      if(!await page.locator('.period-liuyue').isVisible())await page.getByRole('tab',{name:'专业详解',exact:true}).click();
      const rendered=page.locator('.period-liuyue-months > article');await expect(rendered).toHaveCount(monthFacts.months.length);
      for(let i=0;i<monthFacts.months.length;i++){const row=monthFacts.months[i].xianchi_month;for(const key of ['year','day'] as const){expect(typeof row[`${key}_target_hit`]).toBe('boolean');await expect(rendered.nth(i)).toContainText(`咸池${key==='year'?'年支':'日支'}目标 ${row[`${key}_target_branch`]}（${row[`${key}_target_hit`]?'命中':'未命中'}）`);}}
    }
  }
});
