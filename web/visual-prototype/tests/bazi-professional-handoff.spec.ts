import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
const fixture=(name:string)=>JSON.parse(readFileSync(new URL('./fixtures/'+name+'.json',import.meta.url),'utf8'));
const domain=fixture('tj0133-strength-presented-strong-domain'),scenario=fixture('tj0133-strength-presented-strong-scenario');

for(const theme of ['night','paper'])for(const width of [360,390,1280]){
 test(`professional Bazi one shared route ${theme}/${width}`,async({page})=>{
 const posts:any[]=[];let external=0;
 const saved=theme==='paper'; // actual user-initiated local profile save, never fabricated storage
 await page.addInitScript(t=>localStorage.setItem('tianji.theme',t),theme);
 await page.route('**/*',r=>{const u=new URL(r.request().url());if(!['127.0.0.1','localhost'].includes(u.hostname)&&!['data:','blob:'].includes(u.protocol)){external++;return r.abort();}if(u.pathname.startsWith('/api/'))return r.abort();return r.continue();});
 await page.route('**/api/v1/ai/status',r=>r.fulfill({json:{ai_enabled:false}}));
 await page.route('**/api/v1/public/execute',r=>{posts.push(r.request().postDataJSON());return r.fulfill({json:domain});});
 await page.route('**/api/v1/scenarios/public',r=>{posts.push(r.request().postDataJSON());return r.fulfill({json:scenario});});
 await page.setViewportSize({width,height:width===360?800:width===390?844:900});
 if(saved){await page.goto('/bazi-profile');await page.getByRole('button',{name:'填入示例',exact:true}).click();await page.getByRole('button',{name:'保存资料',exact:true}).click();}else await page.goto('/bazi');
 const profile=await page.evaluate(()=>localStorage.getItem('tianji.profile.birth.v1'));expect(!!profile).toBe(saved);expect(posts).toHaveLength(0);
 await page.goto('/bazi');
 await expect(page.locator('html')).toHaveAttribute('data-theme',theme);
 const panel=page.locator('.bazi-professional-handoff'),cta=page.getByRole('link',{name:'进入真实八字排盘',exact:true});
 await expect(panel).toContainText('同一套已接入的真实排盘');
 await expect(panel).toContainText('进入页面不会自动计算');
 await expect(panel).toContainText('未裁定结论不提前生成');
 await expect(page.locator('.entry-workspace form, .entry-workspace input, .entry-workspace textarea, .entry-workspace select')).toHaveCount(0);
 await expect(page.getByRole('button',{name:'确认资料',exact:true})).toHaveCount(0);
 await expect(page.locator('main')).not.toContainText('真实计算与解读服务尚未接入');
 await expect(page.locator('.entry-diagram')).toContainText('四柱结构示意');
 await expect(page.locator('.entry-reading')).toContainText('先看结构，再循来由');
 await expect(cta).toHaveAttribute('href','/bazi-profile');
 const box=(await cta.boundingBox())!,nav=await page.locator('.mobile-bottom-nav').boundingBox();expect(box.width).toBeGreaterThanOrEqual(44);expect(box.height).toBeGreaterThanOrEqual(44);expect(box.y).toBeGreaterThanOrEqual(0);expect(box.y+box.height).toBeLessThanOrEqual(nav?.y??900);
 expect(await cta.evaluate(e=>{const r=e.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return !!hit&&e.contains(hit);})).toBe(true);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 if(process.env.BAZI_HANDOFF_CAPTURE)await page.screenshot({path:process.env.BAZI_HANDOFF_CAPTURE+'/after-entry-'+theme+'-'+width+'.png',animations:'disabled'});
 await cta.focus();await expect(cta).toBeFocused();
 expect(await cta.evaluate(e=>parseFloat(getComputedStyle(e).outlineWidth))).toBeGreaterThanOrEqual(2);
 await page.keyboard.press('Enter');await expect(page).toHaveURL(/\/bazi-profile$/);
 expect(await page.evaluate(()=>location.search+location.hash)).toBe('');
 expect(posts).toHaveLength(0);expect(await page.evaluate(()=>localStorage.getItem('tianji.profile.birth.v1'))).toBe(profile);
 const year=page.locator('.birth-date-row select').first();await expect(year).toHaveValue(saved?'2000':'');
 if(!saved)await page.getByRole('button',{name:'填入示例',exact:true}).click();
 await expect(page.locator('#bazi-dayun-role')).toHaveValue('');
 await page.getByRole('button',{name:'生成基础档案',exact:true}).click();
 const table=page.getByRole('table',{name:'四柱基础速览'});await expect(table).toBeVisible();
 if(process.env.BAZI_HANDOFF_CAPTURE&&width===390)await table.screenshot({path:process.env.BAZI_HANDOFF_CAPTURE+'/after-chart-'+theme+'.png',animations:'disabled'});
 expect(posts).toHaveLength(2);expect(posts[0].input.value).toBe('2000-01-07T12:00:00+08:00');expect(posts[1].input.value).toBe(posts[0].input.value);expect(posts[1].input.zone).toBe(posts[0].input.zone);
 for(const [i,p] of domain.chart.pillars.entries())await expect(table.locator('thead th').nth(i+1).locator('b')).toHaveText(p.ganzhi);
 expect(external).toBe(0);
 });
}
