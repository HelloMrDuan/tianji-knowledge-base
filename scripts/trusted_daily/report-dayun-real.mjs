// Trusted-machine operator only. Real local backend responses; no model/provider,
// no generated data, no server startup, no production. Only release timing varies.
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { isAbsolute, resolve, join } from 'node:path';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { get as httpGet } from 'node:http';

const base=process.env.DAYUN_BASE_URL, out=process.env.DAYUN_OUTPUT_DIR;
const expectedSha=process.env.DAYUN_EXPECTED_SHA;
const moduleDir=resolve(process.env.PLAYWRIGHT_MODULE_DIR||process.cwd());
const E='/api/v1/scenarios/public', statusPath='/api/v1/ai/status';
const domains=['career','life'];
const files={
  'src/public/CareerWealthStructurePage.tsx':'510a87c2f7669c09ee850601194818b46958ffb8',
  'src/public/LifeOverviewPage.tsx':'d83904ebcd011e4cf5f2218fbc6dc4207916599e',
};
const summary={schema:1,success:false,expected_sha:null,observed_sha:null,static_index_sha256:null,static_assets_sha256:null,static_assets_count:0,status_before:null,status_after:null,expected_posts:8,scenario_posts:0,real_upstream_posts:0,unexpected_writes:0,ai_interpret_blocked:0,external_blocked:0,websocket_blocked:0,redirect_blocked:0,page_errors:0,screenshots:0,checks:{},domains:{}};
let phase='configuration', outReady=false, browser, context;
process.umask(0o077);
class VerificationFailure extends Error{constructor(id){super('verification_failure');this.id=id;}}
function check(value,id){if(value!==true)throw new VerificationFailure(id);summary.checks[id]=true;}
const eq=(a,b,id)=>check(a===b,id);
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const sha=v=>createHash('sha256').update(v).digest('hex');
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const normalized=s=>s.replace(/\s+/g,' ').trim();
const git=(...args)=>execFileSync('git',args,{cwd:moduleDir,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
async function localGet(path){
  const u=new URL(path,base);eq(u.origin,base,'local_origin');
  return new Promise((res,rej)=>{
    const req=httpGet(u,{headers:{'Cache-Control':'no-store'}},r=>{
      const chunks=[];let bytes=0;
      r.on('data',c=>{bytes+=c.length;if(bytes>32*1024*1024){req.destroy();rej(new VerificationFailure('local_get_size_limit'));}else chunks.push(c);});
      r.on('end',()=>res({status:r.statusCode,body:Buffer.concat(chunks)}));r.on('error',rej);
    });
    req.on('error',rej);req.setTimeout(15000,()=>req.destroy(new VerificationFailure('local_get_timeout')));
  });
}
async function status(which){
  const r=await localGet(statusPath);summary[which]=r.status;eq(r.status,200,which+'_http_200');
  eq(JSON.parse(r.body.toString()).ai_enabled,false,which+'_ai_disabled');
}
async function staticProof(){
  const dist=join(moduleDir,'dist'),index=await readFile(join(dist,'index.html'));
  const html=index.toString('utf8');check(!html.includes('/@vite/client')&&!html.includes('/@react-refresh'),'not_dev_html');
  const assets=[...new Set([...html.matchAll(/(?:src|href)=["'](\/assets\/[^"']+)["']/g)].map(m=>m[1]))].sort();
  check(assets.some(a=>a.endsWith('.js'))&&assets.some(a=>a.endsWith('.css')),'static_module_and_css');
  const root=await localGet('/');eq(root.status,200,'static_index_200');check(root.body.equals(index),'served_index_matches_dist');
  summary.static_index_sha256=sha(index);
  const digests=[];
  for(const path of assets){check(/^\/assets\/[A-Za-z0-9_.-]+$/.test(path),'safe_asset_path');const local=await readFile(join(dist,path.slice(1))),r=await localGet(path);eq(r.status,200,'static_asset_200');check(r.body.equals(local),'static_asset_matches_dist');digests.push([path,sha(local)]);}
  summary.static_assets_count=assets.length;summary.static_assets_sha256=sha(JSON.stringify(digests));
}
async function waitBool(fn,id,timeout=20000){
  const end=Date.now()+timeout;
  while(Date.now()<end){if(await fn()){summary.checks[id]=true;return;}await new Promise(r=>setTimeout(r,50));}
  throw new VerificationFailure(id);
}
async function paint(p){await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(r)))));}
async function screenshot(p,id){await p.screenshot({path:join(out,id+'.png'),fullPage:false,animations:'disabled',timeout:15000});summary.screenshots++;}
const textField=v=>typeof v==='string'&&v.trim()!=='';
// bazi_dayun_public.py _is_valid_method / is_public_dayun_presentation:
// the public method uses "converted", never the UI-fixture sentinel "resolved".
function fullSanmingContract(presentation,role){
  const view=presentation?.methods?.sanming;
  return object(presentation)&&presentation.status==='presented'&&
    (role==='male'||role==='female')&&object(presentation.role)&&
    presentation.role.traditional_role===role&&
    presentation.role.selection==='explicit_historical_category_not_inferred_identity'&&
    object(view)&&view.method==='sanming'&&view.status==='converted'&&
    Array.isArray(view.entries)&&view.entries.length===8;
}
async function checkPublicContract(){
  const fixture=JSON.parse(await readFile(new URL('../../web/visual-prototype/tests/fixtures/tj0173-q1-scenario.json',import.meta.url),'utf8')).result.dayun_presentation;
  const cases=[
    [true,fixture,'male'],
    [false,fixture,'female'],
    [false,{...fixture,status:'unresolved'},'male'],
    [false,{...fixture,role:{...fixture.role,selection:'inferred'}},'male'],
    [false,{...fixture,methods:{...fixture.methods,sanming:{...fixture.methods.sanming,status:'resolved'}}},'male'],
    [false,{...fixture,methods:{...fixture.methods,sanming:{...fixture.methods.sanming,status:'unresolved'}}},'male'],
    [false,{...fixture,methods:{...fixture.methods,sanming:{...fixture.methods.sanming,entries:fixture.methods.sanming.entries.slice(0,7)}}},'male'],
    [false,{...fixture,methods:{...fixture.methods,sanming:{...fixture.methods.sanming,method:'shenfeng'}}},'male'],
  ];
  const checks=cases.filter(([expected,presentation,role])=>fullSanmingContract(presentation,role)===expected).length;
  console.log('DAYUN_PUBLIC_CONTRACT_SELF_TEST',JSON.stringify({checks,expected:cases.length,success:checks===cases.length}));
  if(checks!==cases.length)process.exitCode=1;
}
function verifyEnvelope(body,scenario,tag){
  check(object(body)&&object(body.result)&&object(body.evidence)&&['warnings','limitations','rule_matches','trace'].every(k=>Array.isArray(body[k])),tag+'_envelope');
  eq(body.scenario_id,scenario,tag+'_scenario');eq(body.deterministic,true,tag+'_deterministic');
  if(scenario==='bazi-profile'){eq(body.status,'production',tag+'_production');eq(body.public_release,true,tag+'_published');}
  else {eq(body.status,'production_limited',tag+'_limited');eq(body.public_release,false,tag+'_not_unrestricted');eq(body.result.release_scope,scenario==='career'?'career_wealth_structure_only':'deterministic_aggregate_only',tag+'_scope');}
}
async function verifyCase(id){
  const r={success:false,http:[],browser_http:[],posts:0,main_checks:0,old_release_elapsed_ms:null,stale_discarded:false,fresh_rows:0,matched_rows:0,matched_interval_rows:0,matched_other_state_rows:0};
  summary.domains[id]=r;const records=[];let errorId=null;let releaseOld;
  const hold=new Promise(resolve=>{releaseOld=resolve;});let holdActive=false;
  const role=id==='career'?'male':'female';
  const expectedMain={birth_value:'2000-01-07T12:00:00+08:00',birth_zone:'Asia/Shanghai',target_year:2026,traditional_role:role};
  const expectedLazy={value:expectedMain.birth_value,zone:expectedMain.birth_zone,strength_variant:'ditiansui-root-visibility-v1',traditional_role:role};
  const expectedSequence=[id,'bazi-profile',id,'bazi-profile'];
  context=await browser.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:1440,height:1000},serviceWorkers:'block',acceptDownloads:false});
  await context.route('**/*',async route=>{
    const q=route.request(),u=new URL(q.url());
    try{
      if(['data:','blob:'].includes(u.protocol))return await route.continue();
      if(u.origin!==base){summary.external_blocked++;return await route.abort();}
      if(u.pathname==='/api/v1/ai/interpret'){summary.ai_interpret_blocked++;return await route.abort();}
      if(['GET','HEAD'].includes(q.method())){
        // Avoid implicit redirect chains leaving loopback; responses unchanged.
        const response=await route.fetch({maxRedirects:0,maxRetries:0,timeout:20000});
        if(response.status()>=300&&response.status()<400&&response.headers().location){summary.redirect_blocked++;return await route.abort();}
        return await route.fulfill({response});
      }
      if(q.method()!=='POST'||u.pathname!==E||u.search){summary.unexpected_writes++;return await route.abort();}
      const idx=r.posts++;summary.scenario_posts++;
      const data=q.postDataJSON(),scenario=expectedSequence[idx],tag=id+'_post_'+(idx+1);
      if(!scenario||!object(data)||data.scenario_id!==scenario||!object(data.input)){summary.unexpected_writes++;return await route.abort();}
      const expected=scenario===id?expectedMain:expectedLazy;
      if(Object.keys(data).sort().join(',')!=='input,scenario_id'||Object.keys(data.input).sort().join(',')!==Object.keys(expected).sort().join(',')||!Object.entries(expected).every(([k,v])=>data.input[k]===v)){
        errorId=tag+'_unexpected_input';return await route.abort();
      }
      summary.checks[tag+'_exact_input']=true;
      const item={request:q,scenario,status:null,body:null,delivered:false,startedAt:Date.now()};records.push(item);
      summary.real_upstream_posts++;
      const response=await route.fetch({maxRedirects:0,maxRetries:0,timeout:20000});
      item.status=response.status();r.http.push(item.status);
      if(item.status>=300&&item.status<400&&response.headers().location){summary.redirect_blocked++;return await route.abort();}
      // No fake response, no edited headers/body. On non-200, let UI receive
      // the authentic rejection and record failure without changing input.
      if(item.status===200)item.body=await response.json();
      if(idx===1){holdActive=true;await hold;holdActive=false;}
      await route.fulfill({response});item.delivered=true;
    }catch{errorId=errorId||id+'_route_failure';try{await route.abort();}catch{}}
  });
  check(typeof context.routeWebSocket==='function',id+'_ws_guard_available');
  await context.routeWebSocket('**/*',ws=>{summary.websocket_blocked++;ws.close();});
  const p=await context.newPage();p.on('pageerror',()=>summary.page_errors++);
  const button=name=>p.getByRole('button',{name,exact:true});
  const submit=button(id==='career'?'查看事业财运结构':'生成我的人生总览');
  const lazy=button('查看完整 8 运时间线'),busy=button('正在加载完整大运…');
  const result=p.locator(id==='career'?'.career-result':'.life-result');
  const section=()=>p.getByRole('region',{name:id==='career'?'大运时间线':'大运流年',exact:true});
  const rows=()=>section().locator('.slice-dayun-entries li');
  const err=()=>section().locator('.slice-dayun-error');
  async function ready(index,delivered){
    const tag=id+'_post_'+(index+1);
    await waitBool(()=>{if(errorId)throw new VerificationFailure(errorId);const got=records[index];return !!got&&got.status!==null&&(got.status!==200||got.body!==null)&&(index!==1||delivered||holdActive||got.delivered)&&(!delivered||got.delivered);},tag+(delivered?'_delivered':'_upstream_returned'));
    const item=records[index];eq(item.status,200,tag+'_upstream_200');verifyEnvelope(item.body,item.scenario,tag);return item;
  }
  async function browserResponse(index,action){
    const tag=id+'_post_'+(index+1);
    const got=p.waitForResponse(resp=>{const item=records[index];return !!item&&resp.request()===item.request;},{timeout:30000});got.catch(()=>{});
    await action();const rr=await got;r.browser_http.push(rr.status());eq(rr.status(),200,tag+'_browser_200');
    const item=await ready(index,true);
    check(same(await rr.json(),item.body),tag+'_browser_unchanged_json');
    await paint(p);return item;
  }
  async function mainFacts(item,tag){
    const payload=item.body.result;
    const profile=id==='career'?payload.natal:payload.profile;
    const year=id==='career'?payload.target_year:payload.yearly?.target_year;
    check(object(profile)&&textField(profile.day_master?.stem)&&textField(year?.ganzhi),tag+'_main_fact_contract');
    const heading=result.locator(id==='career'?'.career-result-head h2':'.life-result-head h2');
    if(id==='career'){
      await waitBool(async()=>await heading.isVisible()&&normalized(await heading.innerText())===normalized('日主 '+profile.day_master.stem+' · 2026 '+year.ganzhi),tag+'_main_heading_matches');
    }else{
      check(Array.isArray(profile.pillars)&&profile.pillars.length===4&&profile.pillars.every(e=>textField(e.ganzhi)),tag+'_four_pillar_contract');
      await waitBool(async()=>await heading.isVisible()&&normalized(await heading.innerText())===normalized(profile.pillars.map(e=>e.ganzhi).join(' · ')),tag+'_main_heading_matches');
      const detail=normalized(await result.locator('.life-result-head p').innerText());
      check(detail.includes(profile.day_master.stem)&&detail.includes(year.ganzhi),tag+'_main_year_daymaster_match');
    }
    r.main_checks++;
  }
  async function openDayun(){if(id==='life')await p.getByRole('tab',{name:'③ 大运流年',exact:true}).click();await section().waitFor({state:'visible'});}
  try{
    phase=id+'_first';await p.goto(base+(id==='career'?'/career-wealth-structure':'/life-overview'),{waitUntil:'domcontentloaded'});
    await button('填入示例').click();
    eq(await p.getByLabel('出生日期').inputValue(),'2000-01-07',id+'_sample_date');
    eq(await p.getByLabel('出生时间').inputValue(),'12:00',id+'_sample_time');
    await p.getByLabel('观察年份').fill('2026');await p.locator('#'+id+'-dayun-role').selectOption(role);
    eq(r.posts,0,id+'_no_post_before_submit');
    const first=await browserResponse(0,()=>submit.click());await result.waitFor({state:'visible'});await mainFacts(first,id+'_first_main');await openDayun();
    eq(r.posts,1,id+'_no_eager_lazy_first');
    phase=id+'_hold_old';await lazy.click();
    await waitBool(async()=>await busy.isVisible()&&!await busy.isEnabled(),id+'_old_loading_visible');
    await ready(1,false);
    check(holdActive&&!records[1].delivered,id+'_old_real_response_held');
    eq(r.posts,2,id+'_old_single_lazy_post');
    phase=id+'_recalculate';const second=await browserResponse(2,()=>submit.click());await result.waitFor({state:'visible'});await mainFacts(second,id+'_second_main');await openDayun();
    check(holdActive&&!records[1].delivered,id+'_second_real_main_before_old_delivery');
    eq(r.posts,3,id+'_second_main_no_eager_lazy');
    phase=id+'_release_old';r.old_release_elapsed_ms=Date.now()-records[1].startedAt;check(r.old_release_elapsed_ms<27000,id+'_within_client_30s_deadline');await browserResponse(1,()=>releaseOld());
    await waitBool(async()=>await lazy.isVisible()&&await lazy.isEnabled(),id+'_fresh_button_enabled_after_old_real_200',3000);
    eq(await rows().count(),0,id+'_old_rows_not_rendered');
    eq(await err().count(),0,id+'_old_error_not_rendered');await mainFacts(second,id+'_after_stale_main');
    r.stale_discarded=true;await lazy.scrollIntoViewIfNeeded();await screenshot(p,id+'_old_discarded');
    phase=id+'_fresh_lazy';const fresh=await browserResponse(3,()=>lazy.click());
    const presentation=fresh.body.result.dayun_presentation,view=presentation?.methods?.sanming;
    check(fullSanmingContract(presentation,role),id+'_full_sanming_contract');
    // Default is 三命口径. Do not derive dates, alter judgment, or demand a
    // current-period outcome; compare only facts from the real API itself.
    await waitBool(async()=>await rows().count()===8,id+'_eight_visible_rows');
    r.fresh_rows=await rows().count();
    for(let i=0;i<8;i++){
      const entry=view.entries[i],row=rows().nth(i);
      check(entry.period_index===i+1&&textField(entry.ganzhi)&&textField(entry.ten_god_relative_to_natal_day_stem),id+'_entry_contract_'+(i+1));
      eq(normalized(await row.locator('strong').innerText()),'第 '+entry.period_index+' 运 '+entry.ganzhi,id+'_entry_title_'+(i+1));
      check(normalized(await row.innerText()).includes('（'+entry.ten_god_relative_to_natal_day_stem+'）'),id+'_entry_ten_god_'+(i+1));
      if(entry.state==='interval'){
        check(textField(entry.start_interval?.earliest)&&textField(entry.start_interval?.latest),id+'_interval_contract_'+(i+1));
        check(normalized(await row.innerText()).includes(normalized('交运区间：'+entry.start_interval.earliest+' 至 '+entry.start_interval.latest+'（不含上限）')),id+'_interval_fact_'+(i+1));r.matched_interval_rows++;
      }else if(entry.state==='not_provided'||entry.state==='unresolved'){
        const msg=entry.state==='not_provided'?'交运区间未提供':'交运时间暂不可判';
        check((await row.innerText()).includes(msg),id+'_row_boundary_'+(i+1));r.matched_other_state_rows++;
      }else throw new VerificationFailure(id+'_entry_state');
      r.matched_rows++;
    }
    eq(await err().count(),0,id+'_fresh_no_error');await rows().first().scrollIntoViewIfNeeded();await screenshot(p,id+'_fresh_eight');
    await p.waitForTimeout(300);eq(r.posts,4,id+'_exact_four_posts');eq(r.http.length,4,id+'_exact_four_upstream_responses');eq(r.browser_http.length,4,id+'_four_browser_responses');
    check(r.http.every(x=>x===200)&&r.browser_http.every(x=>x===200),id+'_all_real_200');eq(r.matched_rows,8,id+'_all_eight_verified');eq(r.main_checks,3,id+'_three_main_fact_checks');check(!errorId,id+'_no_route_error');r.success=true;
  }finally{releaseOld();await context.close();context=undefined;}
}
if(process.argv.length===3&&process.argv[2]==='--check-public-contract'){
  try{await checkPublicContract();}catch{console.log('DAYUN_PUBLIC_CONTRACT_SELF_TEST',JSON.stringify({success:false}));process.exitCode=1;}
  process.exit(process.exitCode||0);
}
try{
  check(typeof base==='string'&&/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(base)&&Number(new URL(base).port)<=65535,'explicit_loopback');
  check(typeof expectedSha==='string'&&/^[a-f0-9]{40}$/.test(expectedSha),'expected_sha_required');summary.expected_sha=expectedSha;
  check(typeof out==='string'&&isAbsolute(out)&&resolve(out)!=='/','absolute_evidence_directory');
  summary.observed_sha=git('rev-parse','HEAD');eq(summary.observed_sha,expectedSha,'source_sha_matches');eq(git('status','--porcelain','--untracked-files=no'),'','clean_tracked_source');
  for(const [file,blob] of Object.entries(files))eq(git('hash-object',file),blob,file.includes('Career')?'career_candidate_blob':'life_candidate_blob');
  await mkdir(out,{recursive:true,mode:0o700});check((await readdir(out)).length===0,'fresh_evidence_directory');outReady=true;
  phase='ai_preflight';await status('status_before');phase='static_build';await staticProof();
  phase='browser';const require=createRequire(join(moduleDir,'package.json'));const {chromium}=require('playwright');
  browser=await chromium.launch({executablePath:process.env.PROTOTYPE_CHROMIUM||undefined,headless:true,args:['--no-sandbox','--disable-background-networking','--no-proxy-server','--mute-audio']});
  for(const domain of domains)await verifyCase(domain);
  phase='final_guard';eq(summary.scenario_posts,8,'eight_browser_posts');eq(summary.real_upstream_posts,8,'eight_real_upstream_posts');
  for(const key of ['unexpected_writes','ai_interpret_blocked','external_blocked','websocket_blocked','redirect_blocked','page_errors'])eq(summary[key],0,'zero_'+key);
  eq(summary.screenshots,4,'four_local_screenshots');await status('status_after');summary.success=true;
}catch(err){summary.failure_phase=phase;summary.failure_type=err?.name==='TimeoutError'?'timeout':'assertion_or_runtime';if(err instanceof VerificationFailure)summary.failure_check=err.id;}
finally{try{await context?.close();}catch{}try{await browser?.close();}catch{}}
if(outReady){try{await writeFile(join(out,'summary.json'),JSON.stringify(summary,null,2)+'\n',{mode:0o600,flag:'wx'});}catch{summary.success=false;summary.failure_phase='write_summary';}}
console.log('DAYUN_REAL_SUMMARY',JSON.stringify(summary));
if(!summary.success)process.exitCode=1;
