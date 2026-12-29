/** Controlled replay: do not label a different year's returned facts as the requested year. */
import {expect,test} from '@playwright/test';
import {readFileSync} from 'node:fs';
const fixture=()=>JSON.parse(readFileSync('tests/fixtures/dual-layer-fortune-yearly.json','utf8'));

test('yearly report refuses a mismatched or missing returned year before displaying facts or saving birth edits',async({page},info)=>{
 let reply=fixture();const year=reply.result.target_year.year;expect(year).toBe(2026);const posted:any[]=[];const unhandled:string[]=[];
 await page.route('**/api/**',r=>{const p=new URL(r.request().url()).pathname;if(p.endsWith('/ai/status'))return r.fulfill({json:{api_version:'v1',ai_enabled:false,vendor_available:false,vendors:[],message:'AI 解读尚未启用'}});if(p.endsWith('/scenarios/public')){posted.push(r.request().postDataJSON());return r.fulfill({json:reply});}unhandled.push(p);return r.abort()});
 await page.setViewportSize({width:390,height:844});await page.goto('/yearly-structure');await page.getByLabel('出生日期').fill('2000-01-07');await page.getByLabel('出生时间').fill('12:00');await page.getByLabel('目标年份').fill(String(year));
 const report=page.locator('.yearly-result');const error=page.getByRole('alert');const submit=async()=>{const response=page.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/scenarios/public')&&r.request().method()==='POST');await page.locator('form button[type=submit]').click();expect((await response).status()).toBe(200);};
 await submit();await expect(report).toBeVisible();const read=()=>page.evaluate(()=>localStorage.getItem('tianji.profile.birth.v1'));const saved=await read();expect(saved).not.toBeNull();
 await page.getByLabel('出生日期').fill('2000-01-08');await page.getByLabel('目标年份').fill('2027');await submit();await page.screenshot({path:info.outputPath('returned-wrong-year.png'),animations:'disabled'});
 await expect(error).toContainText('返回年份与本次查看的年份不一致或缺失');await expect(report).toHaveCount(0);expect(await read()).toBe(saved);await expect(page.getByLabel('目标年份')).toHaveValue('2027');
 await page.getByLabel('目标年份').fill('2026');
 for(const invalid of [2027,undefined,'2026',null]){reply=fixture();reply.result.target_year.year=invalid;await submit();await expect(error).toContainText('返回年份与本次查看的年份不一致或缺失');await expect(report).toHaveCount(0);expect(await read()).toBe(saved);}
 reply=fixture();await page.getByLabel('出生日期').fill('2000-01-07');await submit();await expect(report).toBeVisible();await expect(error).toHaveCount(0);expect(posted.map(p=>p.input.target_year)).toEqual([2026,2027,2026,2026,2026,2026,2026]);expect(unhandled).toEqual([]);
});
