/** Controlled public response replay: verify first-screen fact layout, not live computation. */
import {expect,test} from '@playwright/test';
import {readFileSync} from 'node:fs';
const fixture=()=>JSON.parse(readFileSync('tests/fixtures/dual-layer-fortune-daily.json','utf8'));

test('daily mobile shows all four returned pillar comparisons before long explanations without fabricating missing data',async({page},testInfo)=>{
 let response=fixture();const requests:any[]=[];const unhandled:string[]=[];
 await page.route('**/api/**',r=>{const path=new URL(r.request().url()).pathname;if(path.endsWith('/ai/status'))return r.fulfill({json:{api_version:'v1',ai_enabled:false,vendor_available:false,vendors:[],message:'AI 解读尚未启用'}});if(path.endsWith('/scenarios/public')){requests.push(r.request().postDataJSON());return r.fulfill({json:response})}unhandled.push(path);return r.abort()});
 for(const theme of ['night','paper']){
  await page.setViewportSize({width:390,height:844});await page.goto('/daily-structure');
  if(await page.locator('html').getAttribute('data-theme')!==theme)await page.locator('.theme-toggle').click();
  await page.getByLabel('出生日期').fill('2000-01-07');await page.getByLabel('出生时间').fill('12:00');await page.getByLabel('查看日期').fill('2026-12-03');
  await page.locator('form button[type=submit]').click();const core=page.getByTestId('core-interpretation');await expect(core).toBeFocused();
  const quick=page.getByRole('region',{name:'今日四柱关系速览'});await expect(quick.locator('[data-daily-quick-pillar]')).toHaveCount(4);
  const rows=quick.locator('[data-daily-quick-pillar]');await expect(rows.locator('b')).toHaveText(['年柱 · 卯','月柱 · 丑','日柱 · 子','时柱 · 午']);await expect(rows.getByText('本组未命中',{exact:true})).toHaveCount(4);
  const measure=()=>core.evaluate((el)=>{const title=el.querySelector('h2')!.getBoundingClientRect();const quick=el.querySelector('.daily-branch-quick')!;const cells=[...quick.querySelectorAll('[data-daily-quick-pillar]')].map(x=>x.getBoundingClientRect());const nav=el.closest('.dual-layer')?.querySelector('.report-navigator')?.getBoundingClientRect();const bottom=document.querySelector('.mobile-bottom-nav')?.getBoundingClientRect();const exp=[...el.querySelectorAll('.dual-core-body > p')].find(p=>p.textContent?.startsWith('当日天干'));const cap=bottom&&bottom.height?Math.min(innerHeight,bottom.top):innerHeight;return {titleTop:title.top,navBottom:nav?.bottom??0,cap,bottomOfCells:Math.max(...cells.map(c=>c.bottom)),firstCell:cells[0].top,firstExplanation:exp!.getBoundingClientRect().top,overflow:document.documentElement.scrollWidth-innerWidth}});
  // No manual scrolling: capture the natural report-arrival view.
  const m=await measure();console.log('DAILY_FACT_LAYOUT',theme,JSON.stringify(m));await page.screenshot({path:testInfo.outputPath(`natural-${theme}.png`),animations:'disabled'});
  await expect.poll(async()=>{const m=await measure();return m.titleTop>=m.navBottom&&m.bottomOfCells<=m.cap&&m.firstCell<m.firstExplanation&&m.overflow<=1}).toBe(true);
  await expect(core).toContainText('只表示关系命中');await expect(core).toContainText('不等于桃花或感情事件一定发生');
 }
 response=fixture();delete response.result.day_branch_interactions;
 await page.locator('form button[type=submit]').click();const core=page.getByTestId('core-interpretation');await expect(core).toBeVisible();await expect(page.getByRole('region',{name:'今日四柱关系速览'})).toHaveCount(0);await expect(core).toContainText('暂不可核对，不认作未命中');
 expect(requests).toHaveLength(3);for(const r of requests)expect(r.input.target_date).toBe('2026-12-03');expect(unhandled).toEqual([]);
});
