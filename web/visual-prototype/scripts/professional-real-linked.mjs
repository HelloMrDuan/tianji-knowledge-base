// Original trusted-machine only. Real UI + real local sealed API, no API mocks.
// The input data are synthetic; screenshots/raw chart results stay on that machine.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join, isAbsolute } from 'node:path';
import { chromium } from 'playwright';
const base=process.env.PROFESSIONAL_BASE_URL;
const out=process.env.PROFESSIONAL_OUTPUT_DIR;
assert.ok(base && /^http:\/\/127\.0\.0\.1:\d+$/.test(base),'explicit isolated loopback required');
assert.ok(out && isAbsolute(out),'explicit absolute isolated evidence directory required');
await mkdir(out,{recursive:true,mode:0o700});
const browser=await chromium.launch({executablePath:process.env.PROTOTYPE_CHROMIUM||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
const cases=[
 {id:'yijing',invalid:{bits:'000',changing_lines:[7]},edit:async p=>{await p.locator('#field-hexagram').selectOption('坤');await p.locator('#field-line').selectOption('二爻');},facts:c=>[c.original?.name]},
 {id:'liuren',invalid:{value:'invalid'},edit:async p=>p.locator('#field-time').fill('12:30'),facts:c=>[c.method,c.transmissions?.[0]]},
 {id:'ziwei',invalid:{value:'invalid',year_boundary:'lunar-new-year'},edit:async p=>{await p.locator('#field-calendar').selectOption('农历');await p.locator('#field-date').fill('1996-04-02');await p.locator('#field-time').fill('12:30');},facts:c=>[c.life_palace,c.body_palace]},
 {id:'qimen',invalid:{value:'invalid'},edit:async p=>p.locator('#field-time').fill('12:30'),facts:c=>[c.dun,`第${c.bureau}局`]},
 {id:'fengshui',invalid:{degrees:'invalid'},edit:async p=>p.locator('#field-bearing').fill('90'),facts:c=>[String(c.degrees)+'°',c.mountain]},
];
let passed=0,rejected=0,failed=0,external=0,uiReject=0,normalized=0,fengshuiUiReject=0;
for(const item of cases){
 const context=await browser.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:1280,height:900},serviceWorkers:'block'});
 // Prevent external navigation and asset fetching, never synthesize local API data.
 await context.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===base||u.protocol==='data:'||u.protocol==='blob:')return route.continue();external++;return route.abort();});
 const page=await context.newPage();const requests=[];const pageErrors=[];
 page.on('pageerror',e=>pageErrors.push(e.name));
 page.on('request',r=>{if(r.method()==='POST'&&new URL(r.url()).pathname==='/api/v1/public/execute')requests.push(r.postDataJSON());});
 const expectResponse=()=>page.waitForResponse(r=>new URL(r.url()).pathname==='/api/v1/public/execute'&&r.request().method()==='POST'&&r.request().postDataJSON()?.domain===item.id,{timeout:60000});
 const read=async wait=>{const response=await wait;assert.equal(response.status(),200,'real server returned non-200');const body=await response.json();assert.equal(body.domain,item.id);assert.equal(body.deterministic,true);assert.ok(body.chart&&typeof body.chart==='object','missing chart');return {req:response.request().postDataJSON(),chart:body.chart};};
 const checkFacts=async (locator,chart)=>{await locator.waitFor({state:'visible',timeout:30000});for(let i=0;i<20;i++){const visible=await locator.innerText();const facts=item.facts(chart);if(facts.every(f=>typeof f==='string'&&f.trim()&&visible.includes(f)))return;await page.waitForTimeout(100);}throw Error('core UI facts do not match returned chart');};
 try{
   await page.goto(base+'/'+item.id,{waitUntil:'domcontentloaded'});
   await page.getByRole('button',{name:'填入示例'}).click();await item.edit(page);
   assert.equal(requests.length,0,'unsubmitted input triggered POST');
   const first=expectResponse();await page.getByRole('button',{name:'确认资料'}).click();
   const a=await read(first);
   assert.equal(a.req.explain,false);assert.equal(a.req.mode,'production');
   if(item.id==='ziwei'){assert.equal(a.req.input.value,'1996-05-18T12:30:00+08:00');assert.equal(a.req.input.year_boundary,'lunar-new-year');}
   if(item.id==='fengshui')assert.equal(a.req.input.degrees,90);
   const home=page.locator('.entry-result');await checkFacts(home,a.chart);
   const link=home.getByRole('link',{name:'查看完整结果页'});const url=new URL(await link.getAttribute('href'),base);
   assert.equal(url.pathname,'/'+item.id+'/result');
   assert.deepEqual(Object.fromEntries(url.searchParams),Object.fromEntries(Object.entries(a.req.input).map(([k,v])=>[k,Array.isArray(v)?v.join(','):String(v)])));
   await page.screenshot({path:join(out,item.id+'-home.png'),fullPage:true});
   const second=expectResponse();await link.click();const b=await read(second);
   assert.equal(new URL(page.url()).pathname,'/'+item.id+'/result');
   assert.deepEqual(b.req,a.req,'detail POST changed normalized input/variant/mode/explain');
   assert.deepEqual(item.facts(b.chart),item.facts(a.chart),'detail calculation differs');
   await checkFacts(page.locator('.template-result'),b.chart);
   assert.equal(requests.length,2,'home/detail POST count mismatch');
   assert.equal(pageErrors.length,0,'uncaught browser error');
   await page.screenshot({path:join(out,item.id+'-detail.png'),fullPage:true});
   passed++;console.log('REAL_LINK_PASS',item.id,'HTTP200x2','same_request','same_visible_facts');
   // Independently exercise the actual selected variant against invalid data.
   const bad=await context.request.post(base+'/api/v1/public/execute',{data:{...a.req,input:item.invalid}});
   assert.equal(bad.status(),422,'invalid input not explicitly rejected');
   const denied=await bad.json();assert.ok(denied.detail,'missing refusal reason');
   assert.ok(!denied.chart,'invalid data returned chart');
   rejected++;console.log('REAL_REJECT_PASS',item.id,'HTTP422');
   // The reviewed engine explicitly wraps compass degrees modulo 360.
   // Check both canonical and equivalent input, while preserving the UI's strict interval.
   if(item.id==='fengshui'){
     const zero=await context.request.post(base+'/api/v1/public/execute',{data:{...a.req,input:{degrees:0}}});
     const wrap=await context.request.post(base+'/api/v1/public/execute',{data:{...a.req,input:{degrees:360}}});
     assert.equal(zero.status(),200);assert.equal(wrap.status(),200);
     const z=(await zero.json()).chart,w=(await wrap.json()).chart;
     assert.equal(z.degrees,0);assert.equal(w.degrees,0);
     assert.deepEqual(item.facts(z),item.facts(w));
     normalized++;console.log('REAL_NORMALIZATION_PASS','fengshui','360_equivalent_0');
     await page.goto(base+'/fengshui',{waitUntil:'domcontentloaded'});
     await page.getByRole('button',{name:'填入示例'}).click();
     const bearing=page.locator('#field-bearing');
     await bearing.fill('360');
     // The real number input has max=359.99, so Chromium prevents submission
     // before React's submit handler. Observe the actual invalid event and message.
     await bearing.evaluate(el=>{el.addEventListener('invalid',()=>el.dataset.realInvalid='yes',{once:true});});
     const before=requests.length;await page.getByRole('button',{name:'确认资料'}).click();
     const validity=await bearing.evaluate(el=>({type:el.type,max:el.max,rangeOverflow:el.validity.rangeOverflow,valid:el.validity.valid,message:el.validationMessage,invalidEvent:el.dataset.realInvalid}));
     assert.equal(validity.type,'number');assert.equal(validity.max,'359.99');
     assert.equal(validity.rangeOverflow,true);assert.equal(validity.valid,false);
     assert.equal(validity.invalidEvent,'yes');assert.ok(validity.message.trim(),'missing native validation message');
     assert.equal(requests.length,before,'out-of-range form sent request');
     assert.equal(await page.locator('.entry-result').count(),0);
     fengshuiUiReject++;console.log('LOCAL_REJECT_PASS','fengshui','360_native_validation_no_request');
   }
   // For a concrete local unsupported choice, verify refusal before transport.
   if(item.id==='ziwei'){
     await page.goto(base+'/ziwei',{waitUntil:'domcontentloaded'});
     await page.getByRole('button',{name:'填入示例'}).click();
     await page.locator('#field-calendar').selectOption('农历');
     await page.locator('#field-leapMonth').selectOption('闰月');
     const before=requests.length;await page.getByRole('button',{name:'确认资料'}).click();
     await page.locator('.entry-error').waitFor({state:'visible'});
     assert.ok((await page.locator('.entry-error').innerText()).includes('闰月出生'));
     assert.equal(requests.length,before,'unsupported form sent request');
     assert.equal(await page.locator('.entry-result').count(),0);
     uiReject++;console.log('LOCAL_REJECT_PASS','ziwei','no_request');
   }
 }catch(err){failed++;console.log('REAL_FAILURE',item.id,err.name,String(err.message).slice(0,150));}
 finally{await context.close();}
}
await browser.close();
console.log('PROFESSIONAL_REAL_SUMMARY',JSON.stringify({linked:passed,expected_linked:5,backend_rejections:rejected,expected_rejections:5,local_rejections:uiReject,expected_local_rejections:1,fengshui_normalization:normalized,fengshui_ui_rejections:fengshuiUiReject,failed,external_blocked:external}));
if(failed||passed!==5||rejected!==5||uiReject!==1||normalized!==1||fengshuiUiReject!==1)process.exitCode=1;
