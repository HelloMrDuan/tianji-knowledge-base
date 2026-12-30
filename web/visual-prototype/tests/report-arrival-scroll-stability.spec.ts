/** Controlled browser simulation of a scroll rollback on the first report arrival.
 * This covers the observed symptom, not a claim about the browser's root cause. */
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
const response = JSON.parse(readFileSync('tests/fixtures/dual-layer-fortune-weekly.json','utf8'));
async function open(page:Page, cancel:boolean, delayFrames=1, deeper=false) {
  await page.addInitScript(({cancel,delayFrames,deeper})=>{
    const old=Element.prototype.scrollIntoView;
    let n=0;
    Element.prototype.scrollIntoView=function(...args){
      old.apply(this,args);
      if(this.getAttribute('data-testid')==='core-interpretation') {
        n++; (window as any).__reportArrivalCalls=n;
        if(n===1) {
          let frames=delayFrames;
          const rollback=()=>{
            if(--frames>0){requestAnimationFrame(rollback);return;}
          window.scrollTo({top:deeper?document.body.scrollHeight:28,behavior:'instant'});
          if(cancel) window.dispatchEvent(new Event('wheel'));
          (window as any).__reportRollbackDone=true;
          };
          requestAnimationFrame(rollback);
        }
      }
    };
  },{cancel,delayFrames,deeper});
  await page.route('**/api/v1/ai/status',r=>r.fulfill({json:{ai_enabled:false}}));
  await page.route('**/api/v1/scenarios/public',r=>r.fulfill({json:response}));
  await page.setViewportSize({width:360,height:800});
  await page.goto('/weekly-structure');
  await page.getByLabel('出生日期',{exact:true}).fill('2000-01-07');
  await page.getByLabel('出生时间',{exact:true}).fill('12:00');
  await page.getByLabel('本周参考日期').fill(response.result.week.anchor_date||response.result.week.end_date);
  await page.locator('.period-submit').click();
  const core=page.getByTestId('core-interpretation'); await expect(core).toBeFocused();
  return core;
}
test('new report corrects a first-frame scroll rollback without moving focus again', async({page})=>{
  const core=await open(page,false);
  await expect.poll(()=>core.locator('h2').evaluate(e=>{
    const r=e.getBoundingClientRect(), nav=document.querySelector('.report-navigator')?.getBoundingClientRect();
    const bottom=document.querySelector('.mobile-bottom-nav')?.getBoundingClientRect();
    return r.top>=Math.max(0,nav?.bottom??0)&&r.bottom<=Math.min(innerHeight,bottom?.top??innerHeight);
  })).toBe(true);
  await expect(core).toBeFocused();
  expect(await page.evaluate(()=>(window as any).__reportArrivalCalls)).toBeGreaterThanOrEqual(2);
});
test('reader wheel cancels the bounded automatic correction', async({page})=>{
  await open(page,true);
  await page.evaluate(()=>new Promise<void>(resolve=>{let n=5;const next=()=>--n>0?requestAnimationFrame(next):resolve();requestAnimationFrame(next);}));
  expect(await page.evaluate(()=>(window as any).__reportArrivalCalls)).toBe(1);
  expect(await page.evaluate(()=>scrollY)).toBeLessThan(100);
});

test('late initial scroll rollback is corrected without moving reader focus', async({page})=>{
  const core=await open(page,false,8);
  await expect.poll(()=>page.evaluate(()=>(window as any).__reportRollbackDone)).toBe(true);
  await expect.poll(()=>core.locator('h2').evaluate(e=>{
    const r=e.getBoundingClientRect(), nav=document.querySelector('.report-navigator')?.getBoundingClientRect();
    const bottom=document.querySelector('.mobile-bottom-nav')?.getBoundingClientRect();
    return r.top>=Math.max(0,nav?.bottom??0)&&r.bottom<=Math.min(innerHeight,bottom?.top??innerHeight);
  })).toBe(true);
  await expect(core).toBeFocused();
  expect(await page.evaluate(()=>(window as any).__reportArrivalCalls)).toBeGreaterThanOrEqual(2);
});
test('reader interaction cancels correction even during the later settling frames', async({page})=>{
  await open(page,true,8);
  await expect.poll(()=>page.evaluate(()=>(window as any).__reportRollbackDone)).toBe(true);
  await page.waitForTimeout(450);
  expect(await page.evaluate(()=>(window as any).__reportArrivalCalls)).toBe(1);
  expect(await page.evaluate(()=>scrollY)).toBeLessThan(100);
});

test('a deeper scroll after initial arrival is not pulled back to the core', async({page})=>{
  await open(page,false,8,true);
  await expect.poll(()=>page.evaluate(()=>(window as any).__reportRollbackDone)).toBe(true);
  await page.waitForTimeout(450);
  expect(await page.evaluate(()=>(window as any).__reportArrivalCalls)).toBe(1);
  expect(await page.evaluate(()=>scrollY+innerHeight>=document.body.scrollHeight-2)).toBe(true);
});
