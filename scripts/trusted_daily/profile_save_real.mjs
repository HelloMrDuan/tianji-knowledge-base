// A real local backend and static build are mandatory. Never emit raw replies.
// The only response manipulation is delaying delivery of one authentic 200 per independent browser session.
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { isAbsolute, resolve, join } from 'node:path';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { get as httpGet } from 'node:http';

const base=process.env.PROFILE_BASE_URL, out=process.env.PROFILE_OUTPUT_DIR;
const source=process.env.PROFILE_SOURCE_DIR, expected=process.env.PROFILE_EXPECTED_SHA;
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
const storage='tianji.profile.birth.v1';
const variants=['unchanged-foreign','edited-foreign','edited-normal','edited-foreign-restore','edited-explicit-same'];
const scenarios=['daily','yearly'];
const profileKeys=['calendarType','year','month','day','isLeapMonth','time','timeUnknown','region','_saveRevision'].sort();
function profileFields(x,year,day){
 return !!x&&equal(sorted(x),profileKeys)&&x.calendarType==='solar'&&x.year===year&&x.month===1&&x.day===day&&x.time==='12:00'&&x.region==='中国大陆'&&x.isLeapMonth===false&&x.timeUnknown===false&&typeof x._saveRevision==='string'&&/^[0-9a-f]{32}$/.test(x._saveRevision);
}
function differentRevision(a,b){return !!a&&!!b&&a._saveRevision!==b._saveRevision;}
async function runCase(scenario,variant){
 const label=scenario+'_'+variant,edited=variant!=='unchanged-foreign',foreign=variant!=='edited-normal';
 const birth_value=(edited?'2000-01-08':'2000-01-07')+'T12:00:00+08:00',birth_zone='Asia/Shanghai';
 const input=scenario==='daily'?{birth_value,target_date:'2026-12-03',birth_zone}:{birth_value,target_year:2026,birth_zone};
 let release,record;const hold=new Promise(r=>{release=r;});const cr={label,success:false,old_elapsed_ms:null};result.scenarios.push(cr);
 const c=(id,v)=>check(label+'_'+id,v);
 try{
  ctx=await browser.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:1440,height:1000},serviceWorkers:'block',acceptDownloads:false});
  await ctx.routeWebSocket('**/*',ws=>{result.ws++;ws.close();});
  await ctx.route('**/*',async route=>{const req=route.request(),u=new URL(req.url());try{
   if(['blob:','data:'].includes(u.protocol))return await route.continue();
   if(u.origin!==base){result.external++;return await route.abort();}
   if(u.pathname==='/api/v1/ai/interpret'){result.ai++;return await route.abort();}
   if(['GET','HEAD'].includes(req.method())){const resp=await route.fetch({maxRedirects:0,maxRetries:0,timeout:20000});if(resp.status()>=300&&resp.status()<400&&resp.headers().location){result.redirect++;return await route.abort();}return await route.fulfill({response:resp});}
   result.posts++;
   if(record||req.method()!=='POST'||u.search||u.pathname!==E||!match(req.postDataJSON(),{scenario_id:scenario,input})){result.unexpected++;return await route.abort();}
   record={started:Date.now(),req,body:null,status:null,delivered:false};result.upstream++;
   const resp=await route.fetch({maxRedirects:0,maxRetries:0,timeout:20000});record.status=resp.status();result.http.push(record.status);
   if(resp.status()>=300&&resp.status()<400&&resp.headers().location){result.redirect++;return await route.abort();}
   record.body=await resp.json();await hold;await route.fulfill({response:resp});record.delivered=true;
  }catch{result.unexpected++;try{await route.abort();}catch{}}});
  const settings=await ctx.newPage(),page=await ctx.newPage();
  for(const p of [settings,page])p.on('pageerror',()=>result.page_errors++);
  page.on('response',resp=>{if(record?.req===resp.request())result.browser_http.push([label,resp.status()]);});
  const read=()=>settings.evaluate(key=>JSON.parse(localStorage.getItem(key)||'null'),storage);
  active=label+'_sample';await settings.goto(base+'/bazi-profile',{waitUntil:'domcontentloaded'});await settings.getByRole('button',{name:'填入示例',exact:true}).click();await settings.getByRole('button',{name:'保存资料',exact:true}).click();
  await wait(label+'_initial_saved',async()=>profileFields(await read(),2000,7));const initial=await read();c('no_eager_post',!record);
  await page.goto(base+'/'+scenario+'-structure',{waitUntil:'domcontentloaded'});c('initial_form',await page.getByLabel('出生日期',{exact:true}).inputValue()==='2000-01-07');
  if(edited)await page.getByLabel('出生日期',{exact:true}).fill('2000-01-08');
  if(scenario==='daily')await page.getByLabel('查看日期',{exact:true}).fill('2026-12-03');else await page.getByLabel('目标年份',{exact:true}).fill('2026');
  await page.locator('form button[type="submit"]').click();
  await wait(label+'_real_response_held',()=>!!record?.body&&!record.delivered);
  const target=record.body.result?.[scenario==='daily'?'target_day':'target_year'];
  c('real_contract',record.status===200&&record.body.status==='production_limited'&&record.body.public_release===false&&record.body.scenario_id===scenario&&typeof target?.ganzhi==='string'&&(scenario==='daily'?target.date==='2026-12-03':target.year===2026));
  if(variant==='edited-explicit-same'){
   await settings.getByRole('button',{name:'保存资料',exact:true}).click();
   await wait(label+'_same_value_explicit_save',async()=>{const saved=await read();return profileFields(saved,2000,7)&&differentRevision(initial,saved);});
  }else if(foreign){
   await settings.locator('.birth-date-row select').first().selectOption('2001');
   await settings.getByRole('button',{name:'保存资料',exact:true}).click();
   await wait(label+'_explicit_save',async()=>{const saved=await read();return profileFields(saved,2001,7)&&differentRevision(initial,saved);});
   if(variant==='edited-foreign-restore'){
    const intermediate=await read();
    await settings.locator('.birth-date-row select').first().selectOption('2000');
    await settings.getByRole('button',{name:'保存资料',exact:true}).click();
    await wait(label+'_explicit_restore',async()=>{const saved=await read();return profileFields(saved,2000,7)&&differentRevision(initial,saved)&&differentRevision(intermediate,saved);});
   }
  }
  const current=await read();c('held_form_unchanged',await page.getByLabel('出生日期',{exact:true}).inputValue()===(edited?'2000-01-08':'2000-01-07'));
  c('held_storage_ownership',foreign?differentRevision(initial,current):equal(initial,current));cr.old_elapsed_ms=Date.now()-record.started;c('held_before_release',!record.delivered&&cr.old_elapsed_ms<27000);release();
  await wait(label+'_delivery',()=>record.delivered);await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const heading=page.locator('.'+scenario+'-result-head h2');
  await wait(label+'_old_report_visible',async()=>await heading.isVisible()&&norm(await heading.innerText()).includes(target.ganzhi));
  c('old_form_retained',await page.getByLabel('出生日期',{exact:true}).inputValue()===(edited?'2000-01-08':'2000-01-07'));
  const after=await read();c('saved_profile_ownership',foreign?equal(after,current):profileFields(after,2000,8)&&differentRevision(initial,after));
  c('browser_http_200',result.browser_http.some(x=>x[0]===label&&x[1]===200));
  await heading.scrollIntoViewIfNeeded();await page.screenshot({path:join(out,label+'.png'),animations:'disabled'});result.screenshots++;cr.success=true;
 }finally{release();try{await ctx?.close();}catch{}ctx=null;}
}
try{
 check('loopback',typeof base==='string'&&/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(base)&&Number(new URL(base).port)<=65535);
 check('paths',typeof source==='string'&&isAbsolute(source)&&typeof out==='string'&&isAbsolute(out)&&out!=='/');
 check('expected_sha',/^[a-f0-9]{40}$/.test(expected??''));active='source_git';result.sha=git('rev-parse','HEAD');
 check('exact_source',result.sha===expected&&git('status','--porcelain','--untracked-files=no')==='');
 await mkdir(out,{mode:0o700});check('fresh_directory',(await readdir(out)).length===0);initialized=true;await ai('before');await staticProof();
 const require=createRequire(join(web,'package.json'));const {chromium}=require('playwright');active='launch_chromium';browser=await chromium.launch({executablePath:process.env.PROTOTYPE_CHROMIUM,headless:true,args:['--no-sandbox','--disable-background-networking','--no-proxy-server','--mute-audio']});
 for(const scenario of scenarios)for(const variant of variants)await runCase(scenario,variant);
 await ai('after');check('exact_post_count',result.posts===10&&result.upstream===10);check('all_real_200',equal(result.http,Array(10).fill(200)));check('all_browser_200',equal(result.browser_http,scenarios.flatMap(s=>variants.map(v=>[s+'_'+v,200]))));check('all_cases',result.scenarios.length===10&&result.scenarios.every(s=>s.success===true));check('zero_guards',['external','unexpected','ai','ws','redirect','page_errors'].every(k=>result[k]===0));check('local_screenshots',result.screenshots===10);check('unique_check_ids',new Set(result.checks).size===result.checks.length);result.success=true;
}catch(e){result.failure=active;result.failure_type=e?.name==='TimeoutError'?'timeout':'check_or_runtime';}
finally{try{await ctx?.close();}catch{}try{await browser?.close();}catch{}}
if(initialized)await writeFile(join(out,'summary.json'),JSON.stringify(result,null,2)+'\n',{mode:0o600,flag:'wx'});
console.log('PROFILE_REAL_SUMMARY',JSON.stringify(result));if(!result.success)process.exitCode=1;
