/** Controlled historical replay, not a new backend calculation. */
import {expect,test} from '@playwright/test';
import {readFileSync} from 'node:fs';
const fixture=(mode:string)=>JSON.parse(readFileSync(`tests/fixtures/dual-layer-fortune-${mode}.json`,'utf8'));
for(const mode of ['weekly','monthly'] as const)test(`${mode} rejects another period or missing identity before display or profile save`, async({page},info)=>{
 const key=mode==='weekly'?'week':'month';const field=mode==='weekly'?'本周参考日期':'查看月份';const input=mode==='weekly'?'anchor_date':'target_month';const record=fixture(mode);const date=record.result[key][input];
 const different=mode==='weekly'?'2026-10-11':'2026-11';let reply=record;const posted:any[]=[];const unhandled:string[]=[];
 await page.route('**/api/**',r=>{const p=new URL(r.request().url()).pathname;if(p.endsWith('/ai/status'))return r.fulfill({json:{api_version:'v1',ai_enabled:false,vendor_available:false,vendors:[],message:'AI 解读尚未启用'}});if(p.endsWith('/scenarios/public')){posted.push(r.request().postDataJSON());return r.fulfill({json:reply});}unhandled.push(p);return r.abort()});
 await page.setViewportSize({width:390,height:844});await page.goto(`/${mode}-structure`);await page.getByLabel('出生日期').fill('2000-01-07');await page.getByLabel('出生时间').fill('12:00');await page.getByLabel(field).fill(date);
 const report=page.locator('.period-result');const error=page.getByRole('alert');const submit=async()=>{const p=page.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/scenarios/public')&&r.request().method()==='POST');await page.locator('.period-submit').click();expect((await p).status()).toBe(200);};
 await submit();await expect(report).toBeVisible();const readSaved=()=>page.evaluate(()=>localStorage.getItem('tianji.profile.birth.v1'));const saved=await readSaved();expect(saved).not.toBeNull();
 await page.getByLabel('出生日期').fill('2000-01-08');await page.getByLabel(field).fill(different);await submit();await page.screenshot({path:info.outputPath('different-period-return.png'),animations:'disabled'});
 await expect(error).toContainText('返回周期与本次查看的日期或月份不一致或缺失');await expect(report).toHaveCount(0);expect(await readSaved()).toBe(saved);await expect(page.getByLabel(field)).toHaveValue(different);
 await page.getByLabel(field).fill(date);
 const variants=mode==='weekly'?[{anchor_date:'2026-10-03'},{anchor_date:undefined},{start_date:'2026-10-05',end_date:'2026-10-11'},{start_date:'2026-09-29',end_date:'2026-10-04'},{end_date:null}]:[{target_month:'2026-11'},{target_month:undefined},{target_month:'2026-10-01'},{target_month:null}];
 for(const variant of variants){reply=fixture(mode);Object.assign(reply.result[key],variant);await submit();await expect(error).toContainText('返回周期与本次查看的日期或月份不一致或缺失');await expect(report).toHaveCount(0);expect(await readSaved()).toBe(saved);await expect(page.getByLabel(field)).toHaveValue(date);}
 reply=fixture(mode);await page.getByLabel('出生日期').fill('2000-01-07');await submit();await expect(report).toBeVisible();await expect(error).toHaveCount(0);expect(posted[1].input[input]).toBe(different);expect(posted[0].input[input]).toBe(date);for(const p of posted.slice(2))expect(p.input[input]).toBe(date);expect(unhandled).toEqual([]);
});
