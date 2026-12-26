// Trusted local static frontend + authentic reviewed backend only. No provider,
// no stubbed response, no gameplay with timeouts, no production or personal data.
import { mkdir, readdir, readFile, writeFile, stat, realpath } from 'node:fs/promises';
import { isAbsolute, resolve, join } from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { get as httpGet } from 'node:http';

const base=process.env.AUDIT_BASE_URL, out=process.env.AUDIT_OUTPUT_DIR;
const source=process.env.AUDIT_SOURCE_DIR, expected=process.env.AUDIT_EXPECTED_SHA;
const web=resolve(process.env.PLAYWRIGHT_MODULE_DIR||process.cwd()), chromiumPath=process.env.PROTOTYPE_CHROMIUM;
const D='/api/v1/public/execute', E='/api/v1/scenarios/public', S='/api/v1/ai/status';
const result={schema:'tianji-period-weekday-calendar-real-v1',success:false,checks:0,sourceExact:false,staticExact:false,aiBeforeFalse:false,aiAfterFalse:false,allowedPosts:0,upstream200:0,browser200:0,dateMatches:0,weekMatches:0,layoutMatches:0,returnMatches:0,external:0,blocked:0,ws:0,redirects:0,pageErrors:0,screenshots:0,scenes:0};
let phase='setup',browser,ctx,initialized=false;process.umask(0o077);
function check(id,v){phase=id;if(v!==true)throw new Error('verification');result.checks++;}
const match=(a,b)=>a&&typeof a==='object'&&Object.keys(a).sort().join(',')===Object.keys(b).sort().join(',')&&Object.entries(b).every(([k,v])=>v&&typeof v==='object'?match(a[k],v):a[k]===v);
const norm=s=>String(s??'').replace(/\s+/g,' ').trim();
const git=(...args)=>execFileSync('git',args,{cwd:source,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
async function get(path){const u=new URL(path,base);if(u.origin!==base)throw new Error('origin');return new Promise((ok,no)=>{const req=httpGet(u,r=>{let n=0;const p=[];r.on('data',b=>{n+=b.length;if(n>32*1024*1024)req.destroy(new Error('size'));else p.push(b);});r.on('end',()=>ok({status:r.statusCode,body:Buffer.concat(p)}));r.on('error',no);});req.on('error',no);req.setTimeout(15000,()=>req.destroy(new Error('timeout')));});}
async function ai(tag){const r=await get(S),falseValue=r.status===200&&JSON.parse(r.body.toString()).ai_enabled===false;check(tag+'_ai_disabled',falseValue);result[tag==='before'?'aiBeforeFalse':'aiAfterFalse']=true;}
async function staticProof(){const local=await readFile(join(web,'dist/index.html')),html=local.toString('utf8'),actual=await get('/');check('static_root',actual.status===200&&actual.body.equals(local)&&!html.includes('/@vite/client')&&!html.includes('/@react-refresh'));const paths=[...new Set([...html.matchAll(/(?:src|href)=["'](\/assets\/[^"']+)["']/g)].map(m=>m[1]))];check('static_assets',paths.some(x=>x.endsWith('.js'))&&paths.some(x=>x.endsWith('.css')));for(const p of paths){check('safe_asset_path',/^\/assets\/[A-Za-z0-9_.-]+$/.test(p));const r=await get(p);check('static_asset_exact',r.status===200&&r.body.equals(await readFile(join(web,'dist',p.slice(1)))));}result.staticExact=true;}
async function wait(id,pred,timeout=20000){const end=Date.now()+timeout;while(Date.now()<end){if(await pred()){check(id,true);return;}await new Promise(r=>setTimeout(r,50));}check(id,false);}
async function paint(p){await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(r)))));}
const value='2000-01-07T12:00:00+08:00',zone='Asia/Shanghai';
// The first month starts on Thursday, the second is a leap February,
// and the natural week crosses a Gregorian month boundary.
const scenes=[
 {id:'weekly',first:'2026-10-04',date:'2026-09-28',days:7,weeks:1,width:360},
 {id:'monthly',first:'2026-10',date:'2026-10-01',days:31,weeks:5,width:390},
 {id:'monthly',first:'2024-02',date:'2024-02-29',days:29,weeks:5,width:390}
];
const names=['周一','周二','周三','周四','周五','周六','周日'];
const wd=date=>(new Date(date+'T00:00:00Z').getUTCDay()+6)%7;
const body=(scenario_id,input)=>({scenario_id,input:{birth_value:value,birth_zone:zone,...input}});
async function run(scene){
 const tag=scene.id,c=(id,v)=>check(tag+'_'+id,v),records=[],weekly=tag==='weekly';
 const periodInput=v=>weekly?{anchor_date:v}:{target_month:v.slice(0,7)};
 const plan=[body(tag,periodInput(scene.first))];
 ctx=await browser.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:scene.width,height:844},serviceWorkers:'block',acceptDownloads:false});
 c('ws_guard',typeof ctx.routeWebSocket==='function');await ctx.routeWebSocket('**/*',socket=>{result.ws++;socket.close();});
 await ctx.route('**/*',async route=>{const request=route.request(),u=new URL(request.url());try{
   if(['blob:','data:'].includes(u.protocol))return await route.continue();
   if(u.origin!==base){result.external++;return await route.abort();}
   if(u.pathname==='/api/v1/ai/interpret'){result.blocked++;return await route.abort();}
   if(['GET','HEAD'].includes(request.method())){
     if(u.pathname.startsWith('/api/')&&u.pathname!==S){result.blocked++;return await route.abort();}
     const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:20000});
     if(r.status()>=300&&r.status()<400&&r.headers().location){result.redirects++;return await route.abort();}
     return await route.fulfill({response:r});
   }
   const planned=plan[records.length];
   if(!planned||request.method()!=='POST'||u.search||u.pathname!==E||!match(request.postDataJSON(),planned)){result.blocked++;return await route.abort();}
   const row={request,status:null,body:null,delivered:false,browser:false};records.push(row);result.allowedPosts++;
   const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:25000});row.status=r.status();
   if(r.status()>=300&&r.status()<400&&r.headers().location){result.redirects++;return await route.abort();}
   if(row.status===200){row.body=await r.json();result.upstream200++;}
   await route.fulfill({response:r});row.delivered=true;
 }catch{result.blocked++;try{await route.abort();}catch{}}});
 const p=await ctx.newPage();p.on('pageerror',()=>result.pageErrors++);p.on('response',r=>{const row=records.find(x=>x.request===r.request());if(row&&!row.browser){row.browser=r.status()===200;if(row.browser)result.browser200++;}});
 const core=p.getByTestId('core-interpretation');
 async function submit(n){await p.locator('form button[type=submit]').first().click();await wait(tag+'_real_'+n,async()=>records.length===n&&records[n-1].delivered&&records[n-1].browser&&await core.isVisible());const b=records[n-1].body;c('contract_'+n,b.deterministic===true&&b.scenario_id===plan[n-1].scenario_id&&b.status==='production_limited'&&b.public_release===false);return b.result;}

 try{
   phase=tag+'_open';await p.goto(base+'/'+tag+'-structure',{waitUntil:'domcontentloaded'});await p.getByLabel('出生日期',{exact:true}).fill('2000-01-07');await p.getByLabel('出生时间',{exact:true}).fill('12:00');await p.getByLabel(weekly?'本周参考日期':'查看月份',{exact:true}).fill(scene.first);
   c('no_early_post',records.length===0);
   const first=await submit(1),period=weekly?first.week:first.month,rows=period.days;
   c('real_period_count',rows.length===scene.days);
   const grid=p.locator('.period-days'),cards=grid.locator('article'),weeks=grid.locator('.period-week-row');
   c('all_dates',await cards.count()===rows.length&&JSON.stringify(await cards.evaluateAll(es=>es.map(e=>e.getAttribute('data-period-date'))))===JSON.stringify(rows.map(d=>d.date)));
   c('week_count',await weeks.count()===scene.weeks);result.weekMatches+=scene.weeks;
   for(const row of rows){
     const card=grid.locator('[data-period-date="'+row.date+'"]');
     c('date_identity',await card.count()===1&&await card.getAttribute('data-weekday')===names[wd(row.date)]&&norm(await card.locator('.period-card-date').innerText()).includes(names[wd(row.date)]));
     c('source_facts',norm(await card.locator('strong').innerText())===norm(row.ganzhi)&&norm(await card.locator('>span').first().innerText())===norm(row.stem_ten_god)&&norm(await card.locator('em').innerText())===norm(row.structure_group_label||'—'));
     const link=card.getByRole('link',{name:'查看 '+row.date+' 日结构',exact:true});
     c('one_exact_link',await link.count()===1&&await link.getAttribute('href')==='/daily-structure?date='+row.date+'&from='+tag);
     if(row.xianchi_hit_count>0)c('xianchi_hit_count',norm(await card.innerText()).includes('咸池 '+row.xianchi_hit_count));
     if(row.branch_interactions?.hits?.length>0)c('branch_hit_count',norm(await card.innerText()).includes('冲合害 '+row.branch_interactions.hits.length));
     if(row.xianchi_activation){const x=row.xianchi_activation;c('activation_targets',norm(await card.innerText()).includes('咸池年支目标 '+x.year_branch_basis.target_branch)&&norm(await card.innerText()).includes('咸池日支目标 '+x.day_branch_basis.target_branch));}
     result.dateMatches++;
   }
   c('first_blanks',await weeks.first().locator('.period-calendar-blank').count()===wd(rows[0].date));
   c('last_blanks',await weeks.last().locator('.period-calendar-blank').count()===6-wd(rows[rows.length-1].date));
   c('blank_no_link',await grid.locator('.period-calendar-blank a').count()===0);
   for(const theme of ['night','paper']){
     if(await p.locator('html').getAttribute('data-theme')!==theme)await p.getByRole('button',{name:/切换为(米白宣纸|深青夜景)主题/}).click();
     c('theme',await p.locator('html').getAttribute('data-theme')===theme);
     for(const w of [360,390,1280]){
       await p.setViewportSize({width:w,height:844});await paint(p);
       c('overflow_'+w,await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
       c('column_count',await weeks.first().locator('.period-week-grid').evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length)===(w===1280?7:2));
       if(w===1280){
         const a=await cards.first().boundingBox(),b=await grid.locator('.period-weekday-heading span').nth(wd(rows[0].date)).boundingBox();
         c('civil_alignment',!!a&&!!b&&Math.abs(a.x-b.x)<1);
       }else{
         c('week_heading',await weeks.first().locator('h3').isVisible()&&await weeks.first().locator('.period-calendar-blank:visible').count()===0);
       }
       c('tap_target',(await cards.first().locator('a').boundingBox()).height>=44);result.layoutMatches++;
     }
   }
   await p.setViewportSize({width:scene.width,height:844});await weeks.first().screenshot({path:join(out,tag+'-'+scene.first+'-calendar.png'),animations:'disabled'});result.screenshots++;
   const link=p.getByRole('link',{name:'查看 '+scene.date+' 日结构',exact:true});
   await link.click();await wait(tag+'_daily_input',async()=>await p.getByLabel('查看日期',{exact:true}).inputValue()===scene.date);
   c('no_automatic_post',records.length===1);
   c('profile_preserved',await p.getByLabel('出生日期',{exact:true}).inputValue()==='2000-01-07'&&await p.getByLabel('出生时间',{exact:true}).inputValue()==='12:00'&&!p.url().includes('2000-01-07'));
   const back=p.getByRole('link',{name:weekly?'返回这一周':'返回这一月',exact:true});
   c('exact_return_link',await back.getAttribute('href')==='/'+tag+'-structure?date='+scene.date);await back.click();
   await wait(tag+'_period_input',async()=>await p.getByLabel(weekly?'本周参考日期':'查看月份',{exact:true}).inputValue()===(weekly?scene.date:scene.date.slice(0,7)));
   c('return_no_auto_post',records.length===1);result.returnMatches++;result.scenes++;

 }finally{try{await ctx.close();}catch{result.blocked++;}ctx=null;}
}
try{
 check('loopback',typeof base==='string'&&/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(base)&&Number(new URL(base).port)<=65535);
 check('paths',typeof source==='string'&&isAbsolute(source)&&typeof out==='string'&&isAbsolute(out)&&resolve(out)===out&&out!=='/');
 check('expected_source',typeof expected==='string'&&/^[a-f0-9]{40}$/.test(expected));check('source_exact',git('rev-parse','HEAD')===expected&&git('status','--porcelain','--untracked-files=no')==='');result.sourceExact=true;
 check('chromium',typeof chromiumPath==='string'&&isAbsolute(chromiumPath)&&(await stat(chromiumPath)).isFile());
 await mkdir(out,{mode:0o700});check('fresh_output',(await readdir(out)).length===0&&await realpath(out)===out);initialized=true;
 await ai('before');await staticProof();const {chromium}=createRequire(join(web,'package.json'))('playwright');browser=await chromium.launch({executablePath:chromiumPath,headless:true,args:['--no-sandbox','--disable-background-networking','--no-proxy-server','--mute-audio']});
 for(const scene of scenes)await run(scene);
 await ai('after');check('expected_three_posts',result.allowedPosts===3&&result.upstream200===3&&result.browser200===3);
 check('three_scene_checks',result.scenes===3&&result.dateMatches===67&&result.weekMatches===11&&result.layoutMatches===18&&result.returnMatches===3&&result.screenshots===3);
 check('zero_guards',['external','blocked','ws','redirects','pageErrors'].every(k=>result[k]===0));result.success=true;
}catch(e){result.failure=phase;result.failureType=e?.name==='TimeoutError'?'timeout':'verification_or_runtime';}
finally{try{await ctx?.close();}catch{result.success=false;}try{await browser?.close();}catch{result.success=false;}}
if(initialized)await writeFile(join(out,'summary.json'),JSON.stringify(result,null,2)+'\n',{mode:0o600,flag:'wx'});
console.log('PERIOD_WEEKDAY_CALENDAR_REAL_SUMMARY',JSON.stringify(result));if(!result.success)process.exitCode=1;
