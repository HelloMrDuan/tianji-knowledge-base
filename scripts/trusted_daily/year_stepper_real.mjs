// A real local backend and static build are mandatory. Never emit raw replies.
// The only response manipulation is delaying delivery of one authentic 200 per independent browser session.
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { isAbsolute, resolve, join } from 'node:path';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { get as httpGet } from 'node:http';

const base=process.env.YEAR_BASE_URL, out=process.env.YEAR_OUTPUT_DIR;
const source=process.env.YEAR_SOURCE_DIR, expected=process.env.YEAR_EXPECTED_SHA;
const web=resolve(process.env.PLAYWRIGHT_MODULE_DIR||process.cwd());
const E='/api/v1/scenarios/public', D='/api/v1/public/execute', S='/api/v1/ai/status';
const result={success:false,checks:[],sha:null,posts:0,upstream:0,http:[],browser_http:[],external:0,unexpected:0,ai:0,ws:0,redirect:0,page_errors:0,screenshots:0,scenarios:[]};
let active='setup',browser,ctx,initialized=false;
process.umask(0o077);
function check(id,v){active=id;if(v!==true)throw new Error('verification');result.checks.push(id);}
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const sorted=o=>Object.keys(o).sort();
const match=(a,b)=>a&&equal(sorted(a),sorted(b))&&Object.entries(b).every(([k,v])=>typeof v==='object'?match(a[k],v):a[k]===v);
const norm=s=>s.replace(/\s+/g,' ').trim();
const sha=b=>createHash('sha256').update(b).digest('hex');
const git=(...args)=>execFileSync('git',args,{cwd:source,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
async function get(path){const u=new URL(path,base);if(u.origin!==base)throw new Error('origin');return new Promise((ok,no)=>{const req=httpGet(u,r=>{let size=0;const parts=[];r.on('data',b=>{size+=b.length;if(size>32*1024*1024)req.destroy(new Error('size'));else parts.push(b);});r.on('end',()=>ok({status:r.statusCode,body:Buffer.concat(parts)}));r.on('error',no);});req.on('error',no);req.setTimeout(15000,()=>req.destroy(new Error('timeout')));});}
async function ai(tag){const r=await get(S);check(tag+'_ai_http',r.status===200);check(tag+'_ai_disabled',JSON.parse(r.body.toString()).ai_enabled===false);}
async function staticProof(){const local=await readFile(join(web,'dist/index.html')),html=local.toString('utf8');const actual=await get('/');check('static_root',actual.status===200&&actual.body.equals(local)&&!html.includes('/@vite/client'));const paths=[...new Set([...html.matchAll(/(?:src|href)=["'](\/assets\/[^"']+)["']/g)].map(m=>m[1]))];check('static_js_css',paths.some(x=>x.endsWith('.js'))&&paths.some(x=>x.endsWith('.css')));for(const p of paths){const r=await get(p);check('static_asset_'+paths.indexOf(p),r.status===200&&r.body.equals(await readFile(join(web,'dist',p.slice(1)))));}result.static_index_sha256=sha(local);}
async function wait(id,pred,timeout=20000){const end=Date.now()+timeout;while(Date.now()<end){if(await pred()){check(id,true);return;}await new Promise(r=>setTimeout(r,50));}check(id,false);}
const birth_value='2000-01-07T12:00:00+08:00',birth_zone='Asia/Shanghai';
const yearly=target_year=>({scenario_id:'yearly',input:{birth_value,target_year,birth_zone}});
async function runCase(label,years,holdIndex){
 let release;const hold=new Promise(r=>{release=r;});const records=[];const caseResult={label,years:[],http:[],browser_http:[],old_elapsed_ms:null};result.scenarios.push(caseResult);
 const c=(id,v)=>check(label+'_'+id,v);
 try{
  active=label+'_context';ctx=await browser.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:1440,height:1000},serviceWorkers:'block',acceptDownloads:false});
  await ctx.routeWebSocket('**/*',ws=>{result.ws++;ws.close();});
  await ctx.route('**/*',async route=>{const req=route.request(),u=new URL(req.url());try{
   if(['blob:','data:'].includes(u.protocol))return await route.continue();
   if(u.origin!==base){result.external++;return await route.abort();}
   if(u.pathname==='/api/v1/ai/interpret'){result.ai++;return await route.abort();}
   if(['GET','HEAD'].includes(req.method())){const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:20000});if(r.status()>=300&&r.status()<400&&r.headers().location){result.redirect++;return await route.abort();}return await route.fulfill({response:r});}
   const idx=records.length;result.posts++;if(req.method()!=='POST'||u.search||u.pathname!==E||idx>=years.length||!match(req.postDataJSON(),yearly(years[idx]))){result.unexpected++;return await route.abort();}
   const item={req,started:Date.now(),delivered:false,body:null,status:null};records.push(item);caseResult.years.push(years[idx]);result.upstream++;
   const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:20000});item.status=r.status();result.http.push(item.status);caseResult.http.push([idx,item.status]);if(item.status>=300&&item.status<400&&r.headers().location){result.redirect++;return await route.abort();}
   item.body=await r.json();if(idx===holdIndex)await hold;await route.fulfill({response:r});item.delivered=true;
  }catch{result.unexpected++;try{await route.abort();}catch{}}});
  const page=await ctx.newPage();page.on('pageerror',()=>result.page_errors++);page.on('response',r=>{const i=records.findIndex(x=>x.req===r.request());if(i>=0){caseResult.browser_http.push([i,r.status()]);result.browser_http.push([label,i,r.status()]);}});
  const paint=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const year=page.getByLabel('目标年份'),next=page.getByRole('button',{name:'下一年',exact:true}),heading=page.locator('.yearly-result-head h2');
  async function ready(i,deliver=true){await wait(label+'_request_'+i+(deliver?'_delivered':'_held'),()=>!!records[i]?.body&&(!deliver||records[i].delivered));const record=records[i];c('request_'+i+'_status_'+(deliver?'delivered':'held'),record.status===200&&record.body.scenario_id==='yearly'&&record.body.status==='production_limited'&&record.body.public_release===false&&record.body.result?.target_year?.year===years[i]&&typeof record.body.result.target_year.ganzhi==='string');if(deliver)await paint();return record;}
  async function visible(i,tag){const a=records[i].body.result.target_year;await wait(label+'_'+tag+'_heading',async()=>await heading.isVisible()&&norm(await heading.innerText()).includes(years[i]+' '+a.ganzhi));c(tag+'_selected',await year.inputValue()===String(years[i]));c(tag+'_seal',(await page.locator('.yearly-seal strong').innerText())===a.ganzhi);c(tag+'_shared_storage',await page.evaluate(()=>localStorage.getItem('tianji.scenario.target-year.v1'))===String(years[i]));c(tag+'_no_error',await page.locator('.yearly-entry .question-error').count()===0);}
  active=label+'_open';await page.goto(base+'/yearly-structure',{waitUntil:'domcontentloaded'});await page.getByRole('button',{name:'填入示例',exact:true}).click();c('sample_date',await page.getByLabel('出生日期').inputValue()==='2000-01-07');c('sample_time',await page.getByLabel('出生时间').inputValue()==='12:00');await year.fill(String(years[0]));c('no_eager_post',records.length===0);await page.locator('.yearly-submit').click();
  if(holdIndex===1){await ready(0);await visible(0,'initial');await next.click();}
  await ready(holdIndex,false);c('old_real_response_held',!records[holdIndex].delivered);await next.click();const newest=years.length-1;await ready(newest);await visible(newest,'newer');c('newer_before_old',!records[holdIndex].delivered);
  caseResult.old_elapsed_ms=Date.now()-records[holdIndex].started;c('old_within_deadline',caseResult.old_elapsed_ms<27000);release();await ready(holdIndex);await paint();await visible(newest,'after_stale');
  await heading.scrollIntoViewIfNeeded();await page.screenshot({path:join(out,label+'.png'),animations:'disabled'});result.screenshots++;
  active=label+'_shared_next_page';await page.goto(base+'/life-overview',{waitUntil:'domcontentloaded'});await wait(label+'_other_page_year',async()=>await page.getByLabel('观察年份').inputValue()===String(years[newest]));
  c('exact_sequence',equal(caseResult.years,years));c('all_real_statuses',equal(caseResult.http.sort((a,b)=>a[0]-b[0]),years.map((_,i)=>[i,200])));c('all_browser_statuses',equal(caseResult.browser_http.sort((a,b)=>a[0]-b[0]),years.map((_,i)=>[i,200])));caseResult.success=true;
 }finally{release();try{await ctx?.close();}catch{}ctx=null;}
}
try{
 check('loopback',typeof base==='string'&&/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(base)&&Number(new URL(base).port)<=65535);
 check('paths',typeof source==='string'&&isAbsolute(source)&&typeof out==='string'&&isAbsolute(out)&&out!=='/');check('expected_sha',/^[a-f0-9]{40}$/.test(expected??''));active='source_git';result.sha=git('rev-parse','HEAD');check('exact_source',result.sha===expected&&git('status','--porcelain','--untracked-files=no')==='');check('product_blob',git('hash-object','web/visual-prototype/src/public/YearlyStructurePage.tsx')==='71a07ef5a8df12e923735038074290360e94c45b');
 await mkdir(out,{mode:0o700});check('fresh_directory',(await readdir(out)).length===0);initialized=true;await ai('before');await staticProof();const require=createRequire(join(web,'package.json'));const {chromium}=require('playwright');active='launch_chromium';browser=await chromium.launch({executablePath:process.env.PROTOTYPE_CHROMIUM,headless:true,args:['--no-sandbox','--disable-background-networking','--no-proxy-server','--mute-audio']});
 await runCase('completed_then_rapid',[2026,2027,2028],1);await runCase('first_request_pending',[2026,2027],0);await ai('after');check('exact_post_count',result.posts===5&&result.upstream===5);check('all_real_200',equal(result.http,[200,200,200,200,200]));check('zero_guards',['external','unexpected','ai','ws','redirect','page_errors'].every(k=>result[k]===0));check('local_screenshots',result.screenshots===2);check('unique_check_ids',new Set(result.checks).size===result.checks.length);result.success=true;
}catch(e){result.failure=active;result.failure_type=e?.name==='TimeoutError'?'timeout':'check_or_runtime';}
finally{try{await ctx?.close();}catch{}try{await browser?.close();}catch{}}
if(initialized)await writeFile(join(out,'summary.json'),JSON.stringify(result,null,2)+'\n',{mode:0o600,flag:'wx'});
console.log('YEAR_REAL_SUMMARY',JSON.stringify(result));if(!result.success)process.exitCode=1;
