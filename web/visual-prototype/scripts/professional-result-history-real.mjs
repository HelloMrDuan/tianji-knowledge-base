// Operator-run on an authorized trusted machine ONLY, against a separately
// started isolated static build and real local sealed API. No mocks or startup.
// Synthetic form inputs; the only stdout is a fixed-schema status/check summary.
// Real chart contents and screenshots remain on the trusted machine.
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { basename, isAbsolute, join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { get as httpGet } from 'node:http';

const base=process.env.PROFESSIONAL_BASE_URL;
const out=process.env.PROFESSIONAL_OUTPUT_DIR;
const moduleDir=resolve(process.env.PLAYWRIGHT_MODULE_DIR||process.cwd());
const expectedSha=process.env.PROFESSIONAL_EXPECTED_SHA;
const selection=process.env.PROFESSIONAL_HISTORY_DOMAINS||'fengshui';
const domains=['yijing','liuren','ziwei','qimen','fengshui'];
const selected=selection==='all'?domains:[selection];
const E='/api/v1/public/execute';
const summary={schema:1,success:false,expected_sha:null,observed_sha:null,static_index_sha256:null,static_assets_sha256:null,static_assets_count:0,status_before:null,status_after:null,selected_domains:[],expected_posts:0,chart_posts:0,unexpected_posts:0,ai_interpret_blocked:0,external_blocked:0,websocket_blocked:0,page_errors:0,screenshots:0,checks:{},domains:{}};
let phase='configuration',outReady=false,browser,context;
process.umask(0o077);
class VerificationFailure extends Error{constructor(id){super('verification_failure');this.id=id;}}
function check(v,id){if(v!==true)throw new VerificationFailure(id);summary.checks[id]=true;}
const equal=(a,b,id)=>check(a===b,id);
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
function stable(v){if(Array.isArray(v))return v.map(stable);if(object(v))return Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])]));return v;}
const same=(a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b));
const sha=v=>createHash('sha256').update(v).digest('hex');
async function waitBool(fn,id,timeout=15000){const until=Date.now()+timeout;while(Date.now()<until){try{if(await fn()){summary.checks[id]=true;return;}}catch{}await new Promise(r=>setTimeout(r,100));}throw new VerificationFailure(id);}
async function snapshot(p,id){await p.screenshot({path:join(out,id+'.png'),fullPage:false,animations:'disabled',timeout:15000});summary.screenshots++;}
async function localGet(path){
  const u=new URL(path,base);check(u.origin===base,'local_fetch_origin');
  // node:http is direct to the checked numeric loopback, without proxy or
  // automatic redirects. Limit the response size to avoid accidental logging.
  return new Promise((resolvePromise,reject)=>{
    const req=httpGet(u,{headers:{'Cache-Control':'no-store'}},r=>{
      const chunks=[];let bytes=0;
      r.on('data',chunk=>{bytes+=chunk.length;if(bytes>32*1024*1024){req.destroy();reject(new VerificationFailure('local_get_size_limit'));}else chunks.push(chunk);});
      r.on('end',()=>{const data=Buffer.concat(chunks);resolvePromise({status:r.statusCode,arrayBuffer:()=>data,json:()=>JSON.parse(data.toString('utf8'))});});
      r.on('error',reject);
    });
    req.on('error',reject);req.setTimeout(15000,()=>req.destroy(new VerificationFailure('local_get_timeout')));
  });
}
async function status(which){const r=await localGet('/api/v1/ai/status');summary[which]=r.status;equal(r.status,200,which+'_http_200');const data=await r.json();equal(data.ai_enabled,false,which+'_disabled');}
function git(...args){return execFileSync('git',args,{cwd:moduleDir,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();}
async function staticProof(){
  // The operator builds at the pinned clean checkout before starting the server.
  // Verify the actual served entry and every main module/CSS reference byte for
  // byte against dist. A dev server, wrong checkout or stale build is rejected.
  const dist=join(moduleDir,'dist'),index=await readFile(join(dist,'index.html'));
  const html=index.toString('utf8');
  check(!html.includes('/@vite/client')&&!html.includes('/@react-refresh'),'not_vite_dev_html');
  const assets=[...new Set([...html.matchAll(/(?:src|href)=["'](\/assets\/[^"']+)["']/g)].map(m=>m[1]))].sort();
  check(assets.some(a=>a.endsWith('.js'))&&assets.some(a=>a.endsWith('.css')),'static_module_and_css');
  const response=await localGet('/');equal(response.status,200,'static_root_200');
  check(Buffer.from(await response.arrayBuffer()).equals(index),'served_index_matches_dist');
  summary.static_index_sha256=sha(index);
  const digests=[];
  for(const path of assets){
    check(/^\/assets\/[A-Za-z0-9_.-]+$/.test(path),'static_asset_safe_path');
    const local=await readFile(join(dist,path.slice(1)));const r=await localGet(path);
    equal(r.status,200,'static_asset_200');check(Buffer.from(await r.arrayBuffer()).equals(local),'served_asset_matches_dist');
    digests.push([path,sha(local)]);
  }
  summary.static_assets_count=assets.length;
  summary.static_assets_sha256=sha(JSON.stringify(digests));
}
const form=p=>p.locator('.entry-result');
const detail=p=>p.locator('.template-state .dual-core');
const button=(p,name)=>p.getByRole('button',{name,exact:true});
function facts(id,c){
  // The existing professional-real-linked.mjs's audited visible facts.
  if(id==='yijing')return [c.original?.name];
  if(id==='liuren')return [c.method,c.transmissions?.[0]];
  if(id==='ziwei')return [c.life_palace,c.body_palace];
  if(id==='qimen')return [c.dun,`第${c.bureau}局`];
  return [String(c.degrees)+'°',c.mountain];
}
function hexText(hex){return !hex||typeof hex.name!=='string'?'—':`${hex.name} · 第${hex.number}卦 · 下卦${hex.lower} / 上卦${hex.upper}`;}
function headline(id,chart){
  // Match the actual public detail page core heading, not arbitrary full-page
  // substring matches or prediction claims. Missing optional fields retain
  // the reviewed placeholder; only contracted facts above are mandatory.
  if(id==='yijing')return `本卦 ${hexText(chart.original)}`;
  if(id==='liuren')return `月将 ${chart.month_general?.name||'—'}（${chart.month_general?.branch||'—'}） · 取传 ${chart.method||'—'} · 初传 ${chart.transmissions?.[0]||'—'} · 中传 ${chart.transmissions?.[1]||'—'} · 末传 ${chart.transmissions?.[2]||'—'}`;
  if(id==='ziwei')return `命宫 ${chart.life_palace||'—'} · 身宫 ${chart.body_palace||'—'} · ${chart.bureau?`${chart.bureau.element}${chart.bureau.number}局`:'—'}`;
  if(id==='qimen')return `${chart.dun||'—'}第${chart.bureau||'—'}局 · 值符 ${(chart.chief_star?.names||[]).join(' / ')||'—'} · 值使 ${chart.chief_door?.name||'—'}`;
  return `${chart.degrees??'—'}° · ${chart.mountain||'—'}（${chart.mountain_element||'—'}） · 对向 ${chart.opposite||'—'}`;
}
const normalized=s=>s.replace(/\s+/g,' ').trim();
async function homeFacts(p,id,chart,tag){
  const values=facts(id,chart);
  check(values.every(v=>typeof v==='string'&&v.trim()!==''),tag+'_fact_contract');
  await waitBool(async()=>{
    if(!await form(p).isVisible())return false;
    const visible=await form(p).locator('.dual-core').innerText();
    return values.every(v=>visible.includes(v));
  },tag+'_home_facts');
}
async function detailFacts(p,id,chart,tag,previous=null){
  const title=headline(id,chart),old=previous&&headline(id,previous);
  await waitBool(async()=>await detail(p).isVisible()&&normalized(await detail(p).locator('h2').innerText())===normalized(title),tag+'_exact_visible_heading');
  if(old!==null&&old!==title)check(normalized(await detail(p).locator('h2').innerText())!==normalized(old),tag+'_old_heading_absent');
  if(id==='fengshui'&&previous&&previous.degrees!==chart.degrees){
    check(!(await detail(p).locator('h2').innerText()).includes(String(previous.degrees)+'°'),tag+'_old_angle_absent');
  }
  return title;
}
function expectedInput(id,second){
  if(id==='yijing')return second?{bits:'000000',changing_lines:[2]}:{bits:'111111',changing_lines:[1]};
  if(id==='fengshui')return {degrees:second?90:180};
  if(id==='ziwei')return {value:second?'1996-05-18T12:30:00+08:00':'1996-05-18T09:30:00+08:00',year_boundary:'lunar-new-year'};
  return {value:second?'2026-10-03T12:30:00+08:00':'2026-10-03T09:30:00+08:00'};
}
async function edit(p,id,second){
  await button(p,'填入示例').click();
  if(id==='fengshui'){await p.locator('#field-bearing').fill(second?'90':'180');return;}
  if(!second)return;
  if(id==='yijing'){await p.locator('#field-hexagram').selectOption('坤');await p.locator('#field-line').selectOption('二爻');return;}
  if(id==='ziwei'){await p.locator('#field-calendar').selectOption('农历');await p.locator('#field-date').fill('1996-04-02');}
  await p.locator('#field-time').fill('12:30');
}
async function verifyCase(id){
  const result={success:false,http:[],posts:0,home_detail_pairs:0,history_jumps:0,visible_heading_differs:false};summary.domains[id]=result;
  context=await browser.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:1440,height:1000},serviceWorkers:'block',acceptDownloads:false});
  const start=summary.chart_posts;
  await context.route('**/*',route=>{
    const r=route.request(),u=new URL(r.url());
    if(u.protocol==='data:'||u.protocol==='blob:')return route.continue();
    if(u.origin!==base){summary.external_blocked++;return route.abort();}
    if(u.pathname==='/api/v1/ai/interpret'){summary.ai_interpret_blocked++;return route.abort();}
    if(r.method()==='POST'){if(u.pathname===E){summary.chart_posts++;result.posts++;}else{summary.unexpected_posts++;return route.abort();}}
    else if(!['GET','HEAD'].includes(r.method())){summary.unexpected_posts++;return route.abort();}
    return route.continue();
  });
  check(typeof context.routeWebSocket==='function',id+'_websocket_guard_available');
  await context.routeWebSocket('**/*',ws=>{summary.websocket_blocked++;ws.close();});
  const p=await context.newPage();p.on('pageerror',()=>summary.page_errors++);
  const cdp=await context.newCDPSession(p);
  const current=async()=>{const h=await cdp.send('Page.getNavigationHistory');return h.entries[h.currentIndex];};
  const isResponse=r=>{const u=new URL(r.url());return u.origin===base&&u.pathname===E&&r.request().method()==='POST';};
  async function request(action,tag,expected){
    const before=result.posts;const pending=p.waitForResponse(isResponse,{timeout:60000});pending.catch(()=>{});
    await action();const response=await pending;result.http.push(response.status());
    equal(response.status(),200,tag+'_http_200');
    const req=response.request().postDataJSON(),body=await response.json();
    check(object(req)&&object(req.input)&&object(body)&&object(body.chart),tag+'_contract');
    equal(req.domain,id,tag+'_request_domain');equal(req.mode,'production',tag+'_production');equal(req.explain,false,tag+'_explain_false');
    check(same(req.input,expected),tag+'_exact_normalized_input');
    equal(body.domain,id,tag+'_response_domain');equal(body.deterministic,true,tag+'_deterministic_true');
    if(id==='fengshui')equal(body.chart.degrees,expected.degrees,tag+'_returned_exact_angle');
    equal(result.posts,before+1,tag+'_one_post');
    return {req,chart:body.chart};
  }
  async function open(second){
    const tag=id+(second?'_b':'_a'),expected=expectedInput(id,second),before=result.posts;
    await edit(p,id,second);equal(result.posts,before,tag+'_edit_no_post');
    const a=await request(()=>button(p,'确认资料').click(),tag+'_home',expected);
    await homeFacts(p,id,a.chart,tag);
    const link=form(p).getByRole('link',{name:'查看完整结果页',exact:true});
    const url=new URL(await link.getAttribute('href'),base);equal(url.origin,base,tag+'_link_origin');equal(url.pathname,'/'+id+'/result',tag+'_link_route');
    check(same(Object.fromEntries(url.searchParams),Object.fromEntries(Object.entries(expected).map(([k,v])=>[k,Array.isArray(v)?v.join(','):String(v)]))),tag+'_link_query_matches_post');
    await form(p).locator('.dual-core').scrollIntoViewIfNeeded();await snapshot(p,tag+'_home');
    const b=await request(()=>link.click(),tag+'_detail',expected);
    check(same(b.req,a.req),tag+'_same_request_envelope');
    check(same(facts(id,a.chart),facts(id,b.chart)),tag+'_same_facts');
    equal(p.url(),url.href,tag+'_detail_actual_url');
    await detailFacts(p,id,b.chart,tag+'_detail');
    const history=await current();equal(history.url,url.href,tag+'_native_history_entry');
    equal(result.posts,before+2,tag+'_two_posts');
    await detail(p).scrollIntoViewIfNeeded();await snapshot(p,tag+'_detail');
    result.home_detail_pairs++;
    return {expected,req:b.req,chart:b.chart,history};
  }
  try{
    phase=id+'_first';await p.goto(base+'/'+id,{waitUntil:'domcontentloaded'});equal(new URL(p.url()).pathname,'/'+id,id+'_home_route');
    const a=await open(false);
    phase=id+'_second';await p.getByRole('link',{name:'重新录入',exact:true}).click();
    equal(new URL(p.url()).pathname,'/'+id,id+'_reenter_route');
    const b=await open(true);
    check(!same(a.expected,b.expected),id+'_two_distinct_inputs');
    const h=await cdp.send('Page.getNavigationHistory');
    const ai=h.entries.findIndex(x=>x.id===a.history.id),bi=h.entries.findIndex(x=>x.id===b.history.id);
    check(ai>=0&&bi===h.currentIndex&&bi-ai>=2&&h.entries.slice(ai+1,bi).some(x=>new URL(x.url).pathname==='/'+id),id+'_native_history_intermediate_form');
    result.visible_heading_differs=headline(id,a.chart)!==headline(id,b.chart);
    if(id==='fengshui')check(result.visible_heading_differs,id+'_required_angle_difference');
    // The entries originated entirely from real UI clicks, no pushState or
    // fabricated URLs. Native entry selection models a browser history menu.
    async function jump(target,previous,tag){
      phase=tag;
      const got=await request(async()=>{await cdp.send('Page.navigateToHistoryEntry',{entryId:target.history.id});await p.waitForURL(target.history.url);},tag,target.expected);
      check(same(got.req,target.req),tag+'_same_historical_request_envelope');
      check(same(facts(id,got.chart),facts(id,target.chart)),tag+'_same_historical_facts');
      equal(p.url(),target.history.url,tag+'_history_actual_url');
      await detailFacts(p,id,got.chart,tag,previous.chart);
      await detail(p).scrollIntoViewIfNeeded();await snapshot(p,tag);
      result.history_jumps++;
    }
    await jump(a,b,id+'_history_a');
    equal(result.posts,5,id+'_history_a_once_total');
    await jump(b,a,id+'_history_b');
    // Check for unexpected delayed duplicate POSTs without relying solely on
    // matching the first response. No extra network traffic is manufactured.
    await p.waitForTimeout(300);
    equal(result.posts,6,id+'_exact_six_total_posts');
    equal(summary.chart_posts-start,6,id+'_exact_browser_guard_posts');
    equal(result.http.length,6,id+'_six_responses');
    check(result.http.every(s=>s===200),id+'_six_http_200');
    equal(result.home_detail_pairs,2,id+'_two_home_detail_pairs');equal(result.history_jumps,2,id+'_two_history_jumps');
    result.success=true;
  }finally{await context.close();context=undefined;}
}
try{
  check(typeof base==='string'&&/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(base)&&Number(new URL(base).port)<=65535,'explicit_loopback');
  check(typeof expectedSha==='string'&&/^[a-f0-9]{40}$/.test(expectedSha),'expected_sha_required');
  summary.expected_sha=expectedSha;
  check(selection==='all'||domains.includes(selection),'allowed_domain_selection');summary.selected_domains=selected;summary.expected_posts=selected.length*6;
  check(typeof out==='string'&&isAbsolute(out)&&resolve(out)!=='/'&&basename(out)!=='','absolute_evidence_directory');
  summary.observed_sha=git('rev-parse','HEAD');equal(summary.observed_sha,expectedSha,'source_sha_matches');
  equal(git('status','--porcelain','--untracked-files=no'),'','clean_tracked_source');
  await mkdir(out,{recursive:true,mode:0o700});check((await readdir(out)).length===0,'fresh_evidence_directory');outReady=true;
  phase='ai_preflight';await status('status_before');
  phase='static_build';await staticProof();
  phase='browser';
  const require=createRequire(join(moduleDir,'package.json'));const {chromium}=require('playwright');
  browser=await chromium.launch({executablePath:process.env.PROTOTYPE_CHROMIUM||undefined,headless:true,args:['--no-sandbox','--disable-background-networking','--no-proxy-server','--mute-audio']});
  for(const id of selected)await verifyCase(id);
  phase='final_guard';equal(summary.chart_posts,summary.expected_posts,'exact_global_posts');
  equal(summary.unexpected_posts,0,'no_unexpected_posts');equal(summary.ai_interpret_blocked,0,'no_ai_interpret_attempt');equal(summary.external_blocked,0,'no_external_request_attempt');equal(summary.websocket_blocked,0,'no_websocket_attempt');equal(summary.page_errors,0,'no_uncaught_page_errors');
  equal(summary.screenshots,selected.length*6,'exact_screenshot_count');
  await status('status_after');summary.success=true;
}catch(err){summary.failure_phase=phase;summary.failure_type=err?.name==='TimeoutError'?'timeout':'assertion_or_runtime';if(err instanceof VerificationFailure)summary.failure_check=err.id;}
finally{try{await context?.close();}catch{}try{await browser?.close();}catch{}}
if(outReady){try{await writeFile(join(out,'summary.json'),JSON.stringify(summary,null,2)+'\n',{mode:0o600,flag:'wx'});}catch{summary.success=false;summary.failure_phase='write_summary';}}
console.log('PROFESSIONAL_RESULT_HISTORY_REAL_SUMMARY',JSON.stringify(summary));
if(!summary.success)process.exitCode=1;
