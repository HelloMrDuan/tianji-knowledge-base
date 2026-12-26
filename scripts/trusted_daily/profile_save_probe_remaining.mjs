// A real local backend and static build are mandatory. Never emit raw replies.
// The only response manipulation is delaying delivery of one authentic 200 per independent browser session.
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { isAbsolute, resolve, join } from 'node:path';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { get as httpGet } from 'node:http';

const base=process.env.AUDIT_BASE_URL, out=process.env.AUDIT_OUTPUT_DIR;
const source=process.env.AUDIT_SOURCE_DIR, expected=process.env.AUDIT_EXPECTED_SHA;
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
const conflictCases=[
 {label:'weekly',path:'/weekly-structure',scenario:'weekly',result:'.period-result',extra:{anchor_date:'2026-10-04'},control:['本周参考日期','2026-10-04']},
 {label:'monthly',path:'/monthly-structure',scenario:'monthly',result:'.period-result',extra:{target_month:'2026-10'},control:['查看月份','2026-10']},
 {label:'romance',path:'/romance-structure',scenario:'romance',result:'.romance-result',extra:{target_year:2026},control:['观察年份','2026']},
 {label:'career',path:'/career-wealth-structure',scenario:'career',result:'.career-result',extra:{target_year:2026},control:['观察年份','2026']},
 {label:'life',path:'/life-overview',scenario:'life',result:'.life-result',extra:{target_year:2026},control:['观察年份','2026']},
 {label:'bazi',path:'/bazi-profile',scenario:'bazi',result:'.bazi-live-result'},
 {label:'compatibility-edited',path:'/compatibility-structure',scenario:'compatibility',result:'.compat-result'},
 {label:'compatibility-unchanged',path:'/compatibility-structure',scenario:'compatibility',result:'.compat-result',unchanged:true},
];
const cases=[...conflictCases,...conflictCases.filter(x=>!x.unchanged).map(x=>({...x,label:x.label+'-normal',normal:true}))];
async function runCase(entry){
 const {label,scenario}=entry,edited=!entry.unchanged,birth_value=(edited?'2000-01-08':'2000-01-07')+'T12:00:00+08:00',birth_zone='Asia/Shanghai';
 const input={birth_value,birth_zone,...entry.extra};
 const baziInput={value:birth_value,zone:birth_zone,strength_variant:'ditiansui-root-visibility-v1'};
 const requests=scenario==='bazi'?[{path:D,body:{domain:'bazi',variant:'ziping-structural-v1',input:baziInput,explain:false,mode:'production'}},{path:E,body:{scenario_id:'bazi-profile',input:{...baziInput,target_year:2026}}}]:[{path:E,body:{scenario_id:scenario,input:scenario==='compatibility'?{person_a_birth_value:birth_value,person_a_zone:birth_zone,person_b_birth_value:'2000-02-01T12:00:00+08:00',person_b_zone:birth_zone}:input}}];
 let release;const hold=new Promise(r=>{release=r;});const records=[];const cr={label,success:false,outcome:null};result.scenarios.push(cr);const c=(id,v)=>check(label+'_'+id,v);
 try{
  ctx=await browser.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:1440,height:1000},serviceWorkers:'block',acceptDownloads:false});
  await ctx.routeWebSocket('**/*',ws=>{result.ws++;ws.close();});
  await ctx.route('**/*',async route=>{const req=route.request(),u=new URL(req.url());try{
   if(['blob:','data:'].includes(u.protocol))return await route.continue();if(u.origin!==base){result.external++;return await route.abort();}if(u.pathname==='/api/v1/ai/interpret'){result.ai++;return await route.abort();}
   if(['GET','HEAD'].includes(req.method())){const resp=await route.fetch({maxRedirects:0,maxRetries:0,timeout:20000});if(resp.status()>=300&&resp.status()<400&&resp.headers().location){result.redirect++;return await route.abort();}return await route.fulfill({response:resp});}
   const idx=records.length,contract=requests[idx];result.posts++;if(!contract||req.method()!=='POST'||u.search||u.pathname!==contract.path||!match(req.postDataJSON(),contract.body)){result.unexpected++;return await route.abort();}
   const row={req,body:null,status:null,delivered:false,started:Date.now()};records.push(row);result.upstream++;
   const resp=await route.fetch({maxRedirects:0,maxRetries:0,timeout:25000});row.status=resp.status();result.http.push(row.status);if(resp.status()>=300&&resp.status()<400&&resp.headers().location){result.redirect++;return await route.abort();}
   row.body=await resp.json();if(idx===0)await hold;await route.fulfill({response:resp});row.delivered=true;
  }catch{result.unexpected++;try{await route.abort();}catch{}}});
  const settings=await ctx.newPage(),page=await ctx.newPage();for(const p of [settings,page])p.on('pageerror',()=>result.page_errors++);
  page.on('response',resp=>{const i=records.findIndex(x=>x.req===resp.request());if(i>=0)result.browser_http.push([label,i,resp.status()]);});
  const read=()=>settings.evaluate(key=>JSON.parse(localStorage.getItem(key)||'null'),storage);
  const isProfile=(x,y,d)=>!!x&&x.year===y&&x.month===1&&x.day===d&&x.time==='12:00'&&x.region==='中国大陆';
  active=label+'_initial_save';await settings.goto(base+'/bazi-profile',{waitUntil:'domcontentloaded'});await settings.getByRole('button',{name:'填入示例',exact:true}).click();await settings.getByRole('button',{name:'保存资料',exact:true}).click();await wait(label+'_initial_saved',async()=>isProfile(await read(),2000,7));c('no_eager_post',records.length===0);
  // Synthetic target-year preference only; no birth profile is injected.
  if(scenario==='bazi')await settings.evaluate(()=>localStorage.setItem('tianji.scenario.target-year.v1','2026'));
  await page.goto(base+entry.path,{waitUntil:'domcontentloaded'});
  if(scenario==='bazi'){const dates=page.locator('.birth-date-row select');c('initial_year',await dates.nth(0).inputValue()==='2000');await dates.nth(2).selectOption('8');}
  else if(scenario==='compatibility'){const dates=page.getByLabel('出生日期',{exact:true});const times=page.getByLabel('出生时间',{exact:true});c('initial_form',await dates.nth(0).inputValue()==='2000-01-07');if(edited)await dates.nth(0).fill('2000-01-08');await dates.nth(1).fill('2000-02-01');await times.nth(1).fill('12:00');}
  else{const date=page.getByLabel('出生日期',{exact:true});c('initial_form',await date.inputValue()==='2000-01-07');if(edited)await date.fill('2000-01-08');if(entry.control)await page.getByLabel(entry.control[0],{exact:true}).fill(entry.control[1]);}
  await page.locator('form button[type="submit"]').first().click();
  await wait(label+'_old_response_held',()=>!!records[0]?.body&&!records[0].delivered);
  c('old_real_contract',records[0].status===200&&(scenario==='bazi'?records[0].body.domain==='bazi':records[0].body.scenario_id===scenario&&records[0].body.status==='production_limited'));
  if(!entry.normal){await settings.locator('.birth-date-row select').first().selectOption('2001');await settings.getByRole('button',{name:'保存资料',exact:true}).click();await wait(label+'_explicit_new_save',async()=>isProfile(await read(),2001,7));}
  const snapshot=await read();
  cr.delay_ms=Date.now()-records[0].started;c('held_before_release',!records[0].delivered&&cr.delay_ms<27000);release();
  await wait(label+'_all_delivered',()=>records.length===requests.length&&records.every(x=>x.delivered&&x.status===200));
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const report=page.locator(entry.result);await wait(label+'_report_visible',()=>report.isVisible());
  const after=await read();cr.outcome=equal(after,snapshot)?'preserved':isProfile(after,2000,edited?8:7)?'overwritten':'unexpected';
  c('expected_storage',entry.normal?cr.outcome==='overwritten':cr.outcome==='preserved');if(entry.normal)cr.outcome='saved-without-conflict';c('browser_http',result.browser_http.filter(x=>x[0]===label&&x[2]===200).length===requests.length);
  await report.scrollIntoViewIfNeeded();await page.screenshot({path:join(out,label+'.png'),animations:'disabled'});result.screenshots++;cr.success=true;
 }finally{release();try{await ctx?.close();}catch{}ctx=null;}
}
try{
 check('loopback',typeof base==='string'&&/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(base)&&Number(new URL(base).port)<=65535);
 check('paths',typeof source==='string'&&isAbsolute(source)&&typeof out==='string'&&isAbsolute(out)&&out!=='/');check('expected_sha',/^[a-f0-9]{40}$/.test(expected??''));active='source_git';result.sha=git('rev-parse','HEAD');check('exact_source',result.sha===expected&&git('status','--porcelain','--untracked-files=no')==='');
 await mkdir(out,{mode:0o700});check('fresh_directory',(await readdir(out)).length===0);initialized=true;await ai('before');await staticProof();
 const require=createRequire(join(web,'package.json'));const {chromium}=require('playwright');active='launch_chromium';browser=await chromium.launch({executablePath:process.env.PROTOTYPE_CHROMIUM,headless:true,args:['--no-sandbox','--disable-background-networking','--no-proxy-server','--mute-audio']});
 for(const entry of cases)await runCase(entry);
 await ai('after');check('exact_post_count',result.posts===17&&result.upstream===17);check('all_real_200',equal(result.http,Array(17).fill(200)));check('zero_guards',['external','unexpected','ai','ws','redirect','page_errors'].every(k=>result[k]===0));check('local_screenshots',result.screenshots===15);check('unique_check_ids',new Set(result.checks).size===result.checks.length);result.success=true;
}catch(e){result.failure=active;result.failure_type=e?.name==='TimeoutError'?'timeout':'check_or_runtime';}
finally{try{await ctx?.close();}catch{}try{await browser?.close();}catch{}}
if(initialized)await writeFile(join(out,'summary.json'),JSON.stringify(result,null,2)+'\n',{mode:0o600,flag:'wx'});
console.log('PROFILE_AUDIT_SUMMARY',JSON.stringify(result));if(!result.success)process.exitCode=1;
