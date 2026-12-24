// Run ONLY against an operator-started, isolated, real assembled service. No mocks.
// Run from web/visual-prototype (or set PLAYWRIGHT_MODULE_DIR to that package).
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { basename, isAbsolute, join, resolve } from 'node:path';
import { createRequire } from 'node:module';

const base=process.env.PRIVACY_BASE_URL;
const out=process.env.PRIVACY_OUTPUT_DIR;
const moduleDir=process.env.PLAYWRIGHT_MODULE_DIR || process.cwd();
const fixture={year:'1984',month:'1',day:'4',hour:'12',minute:'30',region:'英国',zone:'Europe/London',iso:'1984-01-04T12:30:00+00:00'};
const PROFILE='tianji.profile.birth.v1', MODE='tianji.dual-layer-mode', SENTINEL='privacy.acceptance.unregistered';
const values={status_before:null,status_after:null,chart_http:[],scenario_http:[],chart_posts:0,scenario_posts:0,unexpected_posts:0,ai_interpret_blocked:0,external_blocked:0,websocket_blocked:0,page_errors:0,screenshots:0,checks:{},success:false};
let browser,context,phase='configuration',outReady=false;
process.umask(0o077);
class VerificationFailure extends Error{constructor(id){super('verification_failure');this.id=id;}}
function check(value,id){if(value!==true)throw new VerificationFailure(id);values.checks[id]=true;}
function equal(a,b,id){check(a===b,id);}
function object(v){return v!==null && typeof v==='object' && !Array.isArray(v);}
async function waitBool(fn,id,timeout=15000){const deadline=Date.now()+timeout;while(Date.now()<deadline){try{if(await fn()){values.checks[id]=true;return;}}catch{} await new Promise(r=>setTimeout(r,150));}throw new VerificationFailure(id);}
async function snapshot(page,name){await page.screenshot({path:join(out,name+'.png'),fullPage:false,timeout:15000,animations:'disabled'});values.screenshots++;}
async function status(which){const r=await fetch(base+'/api/v1/ai/status',{redirect:'error',signal:AbortSignal.timeout(10000),cache:'no-store'});values[which]=r.status;equal(r.status,200,which+'_http_200');const body=await r.json();equal(body.ai_enabled,false,which+'_disabled');}
function recordPage(p){p.on('pageerror',()=>values.page_errors++);}
async function newPage(){let p=await context.newPage();recordPage(p);return p;}
function form(p){return {date:p.locator('.birth-date-row select'),time:p.locator('.birth-time-row .time-selects select'),region:p.locator('.birth-region-row select'),result:p.locator('.bazi-live-result'),empty:p.locator('.bazi-empty')};}
function button(p,name){return p.getByRole('button',{name,exact:true});}
function mode(p,name){return p.getByRole('tab',{name,exact:true});}
async function openBazi(p){await p.goto(base+'/bazi-profile',{waitUntil:'domcontentloaded'});await form(p).date.first().waitFor({state:'visible'});equal(new URL(p.url()).pathname,'/bazi-profile','bazi_route');}
async function inputValues(p){const f=form(p);return Promise.all([f.date.nth(0).inputValue(),f.date.nth(1).inputValue(),f.date.nth(2).inputValue(),f.time.nth(0).inputValue(),f.time.nth(1).inputValue(),f.region.inputValue()]);}
async function savedProfile(p){return p.evaluate(k=>{try{return JSON.parse(localStorage.getItem(k)||'null');}catch{return null;}},PROFILE);}
function matchesSaved(v){return object(v)&&v.calendarType==='solar'&&v.year===1984&&v.month===1&&v.day===4&&v.time==='12:30'&&v.region===fixture.region&&v.timeUnknown===false;}
async function assertSavedForm(p,id){await waitBool(async()=>JSON.stringify(await inputValues(p))===JSON.stringify([fixture.year,fixture.month,fixture.day,fixture.hour,fixture.minute,fixture.region]),id+'_form');check(matchesSaved(await savedProfile(p)),id+'_stored');}
async function clearCheck(p,id){const f=form(p);await waitBool(async()=>{const v=await inputValues(p);return v[0]===''&&v[1]===''&&v[2]===''&&v[3]==='-1'&&v[4]==='-1'&&v[5]==='中国大陆'&&await f.result.count()===0&&await f.empty.isVisible();},id+'_empty_and_no_result');check(await p.evaluate(({profile,mode,sentinel})=>localStorage.getItem(profile)===null&&localStorage.getItem(mode)===null&&localStorage.getItem(sentinel)==='retain',{profile:PROFILE,mode:MODE,sentinel:SENTINEL}),id+'_storage_and_sentinel');}
function isExecute(r){return new URL(r.url()).origin===base&&new URL(r.url()).pathname==='/api/v1/public/execute'&&r.request().method()==='POST';}
function isScenario(r){return new URL(r.url()).origin===base&&new URL(r.url()).pathname==='/api/v1/scenarios/public'&&r.request().method()==='POST';}
function assertInput(q,id){check(object(q)&&object(q.input),id+'_envelope');equal(q.input.value,fixture.iso,id+'_iso');equal(q.input.zone,fixture.zone,id+'_zone');}
async function generate(p,id){
 const exec=p.waitForResponse(isExecute,{timeout:35000});
 const scenario=p.waitForResponse(isScenario,{timeout:65000});
 // Attach rejection handlers immediately; if the first call fails, the second may never be sent.
 const joined=Promise.all([exec,scenario]);joined.catch(()=>{});
 await button(p,'生成基础档案').click();
 const [r,s]=await joined;
 values.chart_http.push(r.status());values.scenario_http.push(s.status());
 equal(r.status(),200,id+'_execute_http');equal(s.status(),200,id+'_scenario_http');
 const request=r.request().postDataJSON();assertInput(request,id+'_execute_input');equal(request.domain,'bazi',id+'_domain');equal(request.mode,'production',id+'_production');equal(request.explain,false,id+'_explain_disabled');
 const sr=s.request().postDataJSON();assertInput(sr,id+'_scenario_input');equal(sr.scenario_id,'bazi-profile',id+'_scenario_id');
 const body=await r.json(), sb=await s.json();
 check(body.domain==='bazi'&&body.deterministic===true&&object(body.chart),id+'_real_chart_contract');
 check(sb.scenario_id==='bazi-profile'&&sb.status==='production'&&sb.public_release===true&&sb.deterministic===true&&object(sb.result),id+'_real_scenario_contract');
 const pillars=body.chart.pillars;
 check(Array.isArray(pillars)&&pillars.length===4&&pillars.every(v=>object(v)&&typeof v.ganzhi==='string'&&v.ganzhi.length===2),id+'_four_pillars');
 const fact=pillars.map(v=>v.ganzhi);
 await waitBool(async()=>await form(p).result.isVisible()&&(await p.locator('.bazi-pillars article > strong').allTextContents()).map(v=>v.trim()).join('|')===fact.join('|'),id+'_visible_chart_matches');
 await waitBool(async()=>await button(p,'生成基础档案').isEnabled(),id+'_request_finished');
 return fact; // kept in memory only; never serialized or printed.
}
try{
 check(typeof base==='string'&&/^http:\/\/127\.0\.0\.1:[1-9][0-9]{1,4}$/.test(base)&&Number(new URL(base).port)<=65535,'explicit_loopback');
 check(typeof out==='string'&&isAbsolute(out)&&resolve(out)!=='/'&&basename(out)!=='','absolute_evidence_directory');
 await mkdir(out,{recursive:true,mode:0o700});
 check((await readdir(out)).length===0,'fresh_evidence_directory');outReady=true;
 phase='ai_preflight';await status('status_before');
 phase='browser';const require=createRequire(join(resolve(moduleDir),'package.json'));const {chromium}=require('playwright');
 browser=await chromium.launch({executablePath:process.env.PROTOTYPE_CHROMIUM||undefined,headless:true,args:['--no-sandbox','--disable-background-networking','--mute-audio']});
 context=await browser.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:1440,height:1000},serviceWorkers:'block',acceptDownloads:false});
 await context.route('**/*',route=>{const request=route.request();const u=new URL(request.url());if(u.protocol==='data:'||u.protocol==='blob:')return route.continue();if(u.origin!==base){values.external_blocked++;return route.abort();}if(u.pathname==='/api/v1/ai/interpret'){values.ai_interpret_blocked++;return route.abort();}if(request.method()==='POST'){if(u.pathname==='/api/v1/public/execute')values.chart_posts++;else if(u.pathname==='/api/v1/scenarios/public')values.scenario_posts++;else {values.unexpected_posts++;return route.abort();}}return route.continue();});
 if(typeof context.routeWebSocket==='function')await context.routeWebSocket('**/*',ws=>{values.websocket_blocked++;ws.close();});
 else throw new VerificationFailure('websocket_route_missing');
 phase='synthetic_save';const a=await newPage();await openBazi(a);
 await waitBool(async()=>await form(a).empty.isVisible()&&await form(a).result.count()===0,'initial_empty');
 const f=form(a);await f.date.nth(0).selectOption(fixture.year);await f.date.nth(1).selectOption(fixture.month);await f.date.nth(2).selectOption(fixture.day);await f.time.nth(0).selectOption(fixture.hour);await f.time.nth(1).selectOption(fixture.minute);await f.region.selectOption(fixture.region);
 await button(a,'保存资料').click();await waitBool(async()=>matchesSaved(await savedProfile(a)),'save_profile_via_ui');await assertSavedForm(a,'first_saved');
 equal(values.chart_posts,0,'save_no_chart');equal(values.scenario_posts,0,'save_no_scenario');
 await a.evaluate(k=>localStorage.setItem(k,'retain'),SENTINEL);
 phase='first_real_chart';const aFact=await generate(a,'first');await mode(a,'专业详解').click();await waitBool(async()=>await mode(a,'专业详解').getAttribute('aria-selected')==='true','first_pro_mode');await a.locator('.bazi-pillars').scrollIntoViewIfNeeded();await snapshot(a,'01-first-real-chart');
 phase='second_real_chart';const b=await newPage();await openBazi(b);await assertSavedForm(b,'opened_tab');const bFact=await generate(b,'second');check(aFact.join('|')===bFact.join('|'),'independent_real_charts_match');await waitBool(async()=>await mode(b,'专业详解').getAttribute('aria-selected')==='true','second_inherited_pro_mode');await b.locator('.bazi-pillars').scrollIntoViewIfNeeded();await snapshot(b,'02-opened-real-chart');
 // Explicitly labeled demo only for visible preference UI after all real results are cleared.
 const demo=await newPage();await demo.goto(base+'/liuyao/result',{waitUntil:'domcontentloaded'});await waitBool(async()=>await mode(demo,'专业详解').getAttribute('aria-selected')==='true','demo_inherited_pro_mode');
 phase='cancel_preserves';await button(a,'清除全部本机资料').click();const dialog=a.locator('.bazi-clear-all-confirm');await dialog.waitFor({state:'visible'});check((await dialog.innerText()).includes('出生资料档案')&&(await dialog.innerText()).includes('解读模式偏好'),'clear_lists_profile_and_mode');await snapshot(a,'03-confirmation');await dialog.getByRole('button',{name:'取消',exact:true}).click();await assertSavedForm(a,'cancel_preserves_profile');check(await form(a).result.isVisible()&&await form(b).result.isVisible(),'cancel_preserves_both_real_results');check(await a.evaluate(k=>localStorage.getItem(k)==='pro',MODE),'cancel_preserves_mode');
 phase='confirmed_clear';await button(a,'清除全部本机资料').click();await dialog.getByRole('button',{name:'确认清除',exact:true}).click();await waitBool(async()=>{const text=await a.locator('.bazi-clear-all-note').innerText();return text.includes('出生资料档案')&&text.includes('解读模式偏好');},'receipt_lists_profile_and_mode');await clearCheck(a,'same_tab');await clearCheck(b,'opened_chart_tab');await waitBool(async()=>await mode(demo,'大众解读').getAttribute('aria-selected')==='true','opened_demo_default');check(await demo.evaluate(k=>localStorage.getItem(k)===null,MODE),'opened_demo_mode_absent');await snapshot(a,'04-cleared-same-tab');await snapshot(b,'05-cleared-opened-tab');await snapshot(demo,'06-cleared-opened-mode');
 phase='fresh_and_reload';const fresh=await newPage();await openBazi(fresh);await clearCheck(fresh,'fresh_tab');await snapshot(fresh,'07-cleared-fresh-tab');await fresh.goto(base+'/liuyao/result',{waitUntil:'domcontentloaded'});await waitBool(async()=>await mode(fresh,'大众解读').getAttribute('aria-selected')==='true','fresh_demo_default');check(await fresh.evaluate(k=>localStorage.getItem(k)===null,MODE),'fresh_demo_mode_absent');await a.reload({waitUntil:'domcontentloaded'});await clearCheck(a,'reloaded_same_tab');await snapshot(fresh,'08-cleared-fresh-mode');
 phase='final_guard';equal(values.chart_posts,2,'only_two_real_chart_posts');equal(values.scenario_posts,2,'only_two_real_scenario_posts');equal(values.unexpected_posts,0,'no_unexpected_posts');equal(values.ai_interpret_blocked,0,'no_ai_interpret_attempt');equal(values.page_errors,0,'no_uncaught_page_errors');equal(values.websocket_blocked,0,'no_websocket_attempt');equal(values.external_blocked,0,'no_external_request_attempt');await status('status_after');values.success=true;
}catch(err){values.failure_phase=phase;values.failure_type=err?.name==='TimeoutError'?'timeout':'assertion_or_runtime';if(err instanceof VerificationFailure)values.failure_check=err.id;// Never log raw UI/API/exception details.
 if(outReady&&context){try{const p=context.pages().at(0);if(p&&!p.isClosed())await snapshot(p,'99-failure-'+phase);}catch{}}
}finally{try{await context?.close();}catch{}try{await browser?.close();}catch{}}
if(outReady){try{await writeFile(join(out,'summary.json'),JSON.stringify(values,null,2)+'\n',{mode:0o600,flag:'wx'});}catch{values.success=false;values.failure_phase='write_summary';}}
console.log('TIANJI_REAL_PRIVACY_SUMMARY',JSON.stringify(values));
if(!values.success)process.exitCode=1;
