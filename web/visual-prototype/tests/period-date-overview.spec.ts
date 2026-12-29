/** Controlled recorded response; compact navigation is not a new fortune calculation. */
import {expect,test} from '@playwright/test';
import {readFileSync} from 'node:fs';
const fixture=(mode:string)=>JSON.parse(readFileSync(`tests/fixtures/dual-layer-fortune-${mode}.json`,'utf8'));
for(const mode of ['weekly','monthly'] as const)test(`${mode} date overview puts all returned dates on the mobile first screen and preserves detailed calendar`,async({page},info)=>{
 let response=fixture(mode);const input=mode==='weekly'?'anchor_date':'target_month',field=mode==='weekly'?'本周参考日期':'查看月份';const period=response.result[mode==='weekly'?'week':'month'];const dates=period.days;const posted:any[]=[];const blocked:string[]=[];
 await page.route('**/api/**',r=>{const path=new URL(r.request().url()).pathname;if(path.endsWith('/ai/status'))return r.fulfill({json:{api_version:'v1',ai_enabled:false,vendor_available:false,vendors:[],message:'AI 解读尚未启用'}});if(path.endsWith('/scenarios/public')){posted.push(r.request().postDataJSON());return r.fulfill({json:response});}blocked.push(path);return r.abort();});
 await page.setViewportSize({width:390,height:844});await page.goto(`/${mode}-structure`);await page.getByLabel('出生日期').fill('2000-01-07');await page.getByLabel('出生时间').fill('12:00');await page.getByLabel(field).fill(period[input]);await page.locator('.period-submit').click();
 const core=page.getByTestId('core-interpretation');await expect(core).toBeFocused();await page.screenshot({path:info.outputPath('natural-first-screen.png'),animations:'disabled'});
 const quick=page.getByRole('region',{name:mode==='weekly'?'本周日期速览':'本月日期速览'}),links=quick.locator('a[data-period-quick-date]');await expect(links).toHaveCount(dates.length);
 expect(await links.evaluateAll(es=>es.map(e=>e.getAttribute('data-period-quick-date')))).toEqual(dates.map((x:any)=>x.date));
 await expect(page.locator('.period-calendar [data-period-date]')).toHaveCount(dates.length);
 for(const [i,row] of dates.entries()){const cell=links.nth(i);await expect(cell).toHaveAttribute('href',`/daily-structure?date=${row.date}&from=${mode}`);await expect(cell).toHaveAttribute('data-period-quick-state',row.xianchi_hit_count>0?'hit':'none');await expect(cell).toContainText(row.ganzhi);}
 for(const theme of ['night','paper']){
  if(await page.locator('html').getAttribute('data-theme')!==theme)await page.locator('.theme-toggle').click();
  for(const width of [360,390,1280]){
   await page.setViewportSize({width,height:844});const rects=await links.evaluateAll(es=>es.map(e=>{const r=e.getBoundingClientRect();return {width:r.width,height:r.height}}));expect(rects.every(r=>r.width>=24&&r.height>=44)).toBe(true);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
   await expect(quick.locator('.period-overview-grid').first()).toBeVisible();expect(await quick.locator('.period-overview-grid').first().evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length)).toBe(7);
   const measured=await links.evaluateAll(es=>{const lum=(s:string)=>{const a=s.match(/\d+(?:\.\d+)?/g)!.slice(0,3).map(v=>+v/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4);return .2126*a[0]+.7152*a[1]+.0722*a[2]};return es.map(e=>{const bg=lum(getComputedStyle(e).backgroundColor);const text=[...e.querySelectorAll('span,small,b')].map(x=>{const f=lum(getComputedStyle(x).color);return (Math.max(bg,f)+.05)/(Math.min(bg,f)+.05)});return {contrast:Math.min(...text),overflow:e.scrollWidth-e.clientWidth}})});
   expect(Math.min(...measured.map(x=>x.contrast))).toBeGreaterThanOrEqual(4.5);expect(Math.max(...measured.map(x=>x.overflow))).toBeLessThanOrEqual(1);
  }
 }
 await page.setViewportSize({width:390,height:844});await page.getByRole('button',{name:'跳转到核心解读'}).click();await expect(core).toBeFocused();
 await expect.poll(()=>core.evaluate(e=>{const nav=e.closest('.dual-layer')?.querySelector('.report-navigator')?.getBoundingClientRect(),title=e.querySelector('h2')!.getBoundingClientRect(),last=[...e.querySelectorAll('a[data-period-quick-date]')].at(-1)!.getBoundingClientRect(),bn=document.querySelector('.mobile-bottom-nav')?.getBoundingClientRect();return title.top>=Math.max(0,nav?.bottom??0)&&last.bottom<=Math.min(innerHeight,bn?.top??innerHeight);})).toBe(true);
 await page.screenshot({path:info.outputPath('compact-overview.png'),animations:'disabled'});
 await page.emulateMedia({media:'print'});await expect(quick).toBeHidden();await expect(page.locator('.period-calendar [data-period-date]').first()).toBeVisible();await page.emulateMedia({media:'screen'});
 const original=dates[0].date;await links.first().click();await expect(page.getByLabel('查看日期')).toHaveValue(original);expect(posted).toHaveLength(1);expect(page.url()).not.toContain('2000-01-07');
 await page.goBack();await expect(page.getByLabel(field)).toBeVisible();expect(posted).toHaveLength(1);expect(blocked).toEqual([]);
});

test('partial or invalid period rows cannot fabricate compact dates; unknown hit state stays explicit',async({page})=>{
 let response=fixture('monthly');let requests=0;await page.route('**/api/v1/ai/status',r=>r.fulfill({json:{ai_enabled:false}}));await page.route('**/api/v1/scenarios/public',r=>{requests++;return r.fulfill({json:response})});await page.setViewportSize({width:390,height:844});await page.goto('/monthly-structure');await page.getByLabel('出生日期').fill('2000-01-07');await page.getByLabel('出生时间').fill('12:00');await page.getByLabel('查看月份').fill('2026-10');const quick=page.getByRole('region',{name:'本月日期速览'});
 const hit=response.result.month.days.find((x:any)=>x.xianchi_hit_count>0);delete hit.xianchi_activation.year_branch_basis;await page.locator('.period-submit').click();await expect(quick.locator(`[data-period-quick-date="${hit.date}"]`)).toHaveAttribute('data-period-quick-state','unknown');await expect(quick.locator(`[data-period-quick-date="${hit.date}"]`)).toContainText('?');await expect(quick.locator(`[data-period-quick-date="${hit.date}"]`)).not.toHaveClass(/is-hit/);
 response=fixture('monthly');response.result.month.days.splice(2,1);await page.locator('.period-submit').click();await expect(quick.locator('a[data-period-quick-date]')).toHaveCount(0);await expect(quick).toContainText('仅返回 30/31 日');await expect(page.locator('.period-calendar [data-period-date]')).toHaveCount(30);
 response=fixture('monthly');response.result.month.days[1].date=response.result.month.days[0].date;await page.locator('.period-submit').click();await expect(quick.locator('a[data-period-quick-date]')).toHaveCount(0);await expect(quick).toContainText('日期资料不一致');await expect(page.locator('.period-calendar [data-period-date]')).toHaveCount(0);expect(requests).toBe(3);
});
