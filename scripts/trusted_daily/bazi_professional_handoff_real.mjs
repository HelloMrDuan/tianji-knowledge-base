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
const result={schema:'tianji-bazi-professional-handoff-real-v1',success:false,checks:0,sourceExact:false,staticExact:false,aiBeforeFalse:false,aiAfterFalse:false,allowedPosts:0,upstream200:0,browser200:0,pillarsMatched:0,handoffs:0,savedProfiles:0,blankProfiles:0,targets:0,layoutsMatched:0,external:0,blocked:0,ws:0,redirects:0,pageErrors:0,screenshots:0,scenes:0};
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
const value='2000-01-07T12:00:00+08:00',zone='Asia/Shanghai',strength_variant='ditiansui-root-visibility-v1';
const plan=[{path:D,body:{domain:'bazi',variant:'ziping-structural-v1',input:{value,zone,strength_variant},explain:false,mode:'production'}},{path:E,body:{scenario_id:'bazi-profile',input:{value,zone,strength_variant,target_year:2026}}}];
async function run(theme,width){
 const actualCalculation=theme==='paper'&&width===390,saved=theme==='paper';
 const records=[],tag=theme+'_'+width,c=(id,v)=>check(tag+'_'+id,v);
 ctx=await browser.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width,height:width===360?800:width===390?844:900},serviceWorkers:'block',acceptDownloads:false});
 await ctx.addInitScript(t=>{localStorage.setItem('tianji.theme',t);localStorage.setItem('tianji.scenario.target-year.v1','2026');},theme);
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
   if(!actualCalculation||!planned||request.method()!=='POST'||u.search||u.pathname!==planned.path||!match(request.postDataJSON(),planned.body)){result.blocked++;return await route.abort();}
   const row={request,status:null,body:null,delivered:false,browser:false};records.push(row);result.allowedPosts++;
   const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:25000});row.status=r.status();
   if(r.status()>=300&&r.status()<400&&r.headers().location){result.redirects++;return await route.abort();}
   if(row.status===200){row.body=await r.json();result.upstream200++;}
   await route.fulfill({response:r});row.delivered=true;
 }catch{result.blocked++;try{await route.abort();}catch{}}});
 const p=await ctx.newPage();p.on('pageerror',()=>result.pageErrors++);p.on('response',r=>{const row=records.find(x=>x.request===r.request());if(row&&!row.browser){row.browser=r.status()===200;if(row.browser)result.browser200++;}});
 try{
  if(saved){await p.goto(base+'/bazi-profile',{waitUntil:'domcontentloaded'});await p.getByRole('button',{name:'填入示例',exact:true}).click();await p.getByRole('button',{name:'保存资料',exact:true}).click();}
  else await p.goto(base+'/bazi',{waitUntil:'domcontentloaded'});
  const storage=()=>p.evaluate(()=>localStorage.getItem('tianji.profile.birth.v1'));
  const prior=await storage();c('profile_initial',saved?JSON.parse(prior).year===2000:prior===null);
  await p.goto(base+'/bazi',{waitUntil:'domcontentloaded'});await paint(p);
  c('theme',await p.locator('html').getAttribute('data-theme')===theme);
  const panel=p.locator('.bazi-professional-handoff'),cta=p.getByRole('link',{name:'进入真实八字排盘',exact:true});
  c('shared_engine',(await panel.innerText()).includes('同一套已接入的真实排盘')&&(await panel.innerText()).includes('进入页面不会自动计算')&&(await panel.innerText()).includes('未裁定结论不提前生成'));
  c('no_duplicate_input',await p.locator('.entry-workspace form,.entry-workspace input,.entry-workspace select,.entry-workspace textarea').count()===0&&await p.getByLabel('输入资料摘要').count()===0);
  c('no_false_unconnected',!(await panel.innerText()).includes('尚未接入'));
  c('diagram_and_reading',(await p.locator('.entry-diagram').innerText()).includes('四柱结构示意')&&(await p.locator('.entry-reading').innerText()).includes('先看结构，再循来由'));
  c('direct_href',await cta.getAttribute('href')==='/bazi-profile');
  const box=await cta.boundingBox(),nav=await p.locator('.mobile-bottom-nav').boundingBox();
  c('first_screen',!!box&&box.width>=44&&box.height>=44&&box.y>=0&&box.y+box.height<=(nav?.y??900)&&await cta.evaluate(e=>{const r=e.getBoundingClientRect(),top=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return !!top&&e.contains(top);}));result.targets++;
  c('geometry',await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));result.layoutsMatched++;
  c('no_early_post',records.length===0&&await storage()===prior);
  if(theme==='night'&&width===390){await p.screenshot({path:join(out,'direct-entry.png'),animations:'disabled'});result.screenshots++;}
  await cta.focus();c('keyboard_focus',await cta.evaluate(e=>e===document.activeElement&&parseFloat(getComputedStyle(e).outlineWidth)>=2));await p.keyboard.press('Enter');
  await wait(tag+'_handoff',async()=>p.url()===base+'/bazi-profile'&&await p.locator('.birth-date-row select').first().isVisible());
  c('no_personal_url',await p.evaluate(()=>!location.search&&!location.hash));
  c('no_automatic',records.length===0&&await p.getByRole('table',{name:'四柱基础速览'}).count()===0);
  c('same_profile',await storage()===prior);const year=await p.locator('.birth-date-row select').first().inputValue();c('correct_fields',year===(saved?'2000':''));
  result.handoffs++;if(saved)result.savedProfiles++;else result.blankProfiles++;
  if(actualCalculation){
   c('fixed_input',JSON.stringify(await Promise.all([0,1,2,3,4].map(i=>p.locator('form.bazi-input-card select').nth(i).inputValue())))===JSON.stringify(['2000','1','7','12','0']));
   c('role_not_saved',await p.locator('#bazi-dayun-role').inputValue()==='');
   await p.getByRole('button',{name:'生成基础档案',exact:true}).click();
   const quick=p.getByRole('table',{name:'四柱基础速览'}),full=p.locator('.bazi-pillars');
   await wait('actual_report',async()=>records.length===2&&records.every(r=>r.delivered&&r.browser&&r.status===200)&&await quick.isVisible()&&await full.isVisible());
   const domain=records[0].body,scenario=records[1].body;
   c('actual_domain',domain.domain==='bazi'&&domain.deterministic===true&&domain.mode==='production'&&domain.chart?.pillars?.length===4);
   c('actual_scenario',scenario.scenario_id==='bazi-profile'&&scenario.deterministic===true&&scenario.status==='production'&&scenario.public_release===true);
   const cards=full.locator('article');c('four_cards',await cards.count()===4);
   for(const [i,pillar] of domain.chart.pillars.entries()){c('exact_pillar',norm(await quick.locator('thead th').nth(i+1).locator('b').innerText())===pillar.ganzhi&&norm(await cards.nth(i).locator(':scope > strong').innerText())===pillar.ganzhi);result.pillarsMatched++;}
   await quick.screenshot({path:join(out,'real-profile-chart.png'),animations:'disabled'});result.screenshots++;
   c('only_two',records.length===2);
  }else c('zero_posts_other_layout',records.length===0);
 } finally {await ctx.close();ctx=null;}
}
try{
 check('loopback',typeof base==='string'&&/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(base)&&Number(new URL(base).port)<=65535);
 check('paths',typeof source==='string'&&isAbsolute(source)&&typeof out==='string'&&isAbsolute(out)&&resolve(out)===out&&out!=='/');
 check('expected_source',typeof expected==='string'&&/^[a-f0-9]{40}$/.test(expected));check('source_exact',git('rev-parse','HEAD')===expected&&git('status','--porcelain','--untracked-files=no')==='');result.sourceExact=true;
 check('chromium',typeof chromiumPath==='string'&&isAbsolute(chromiumPath)&&(await stat(chromiumPath)).isFile());
 await mkdir(out,{mode:0o700});check('fresh_output',(await readdir(out)).length===0&&await realpath(out)===out);initialized=true;
 await ai('before');await staticProof();const {chromium}=createRequire(join(web,'package.json'))('playwright');browser=await chromium.launch({executablePath:chromiumPath,headless:true,args:['--no-sandbox','--disable-background-networking','--no-proxy-server','--mute-audio']});
 for(const theme of ['night','paper'])for(const width of [360,390,1280])await run(theme,width);
 await ai('after');check('expected_counts',result.allowedPosts===2&&result.upstream200===2&&result.browser200===2&&result.handoffs===6&&result.targets===6&&result.layoutsMatched===6&&result.savedProfiles===3&&result.blankProfiles===3&&result.pillarsMatched===4&&result.screenshots===2);
 check('zero_guards',['external','blocked','ws','redirects','pageErrors'].every(k=>result[k]===0));result.success=true;
}catch(e){result.failure=phase;result.failureType=e?.name==='TimeoutError'?'timeout':'verification_or_runtime';}
finally{try{await ctx?.close();}catch{result.success=false;}try{await browser?.close();}catch{result.success=false;}}
if(initialized)await writeFile(join(out,'summary.json'),JSON.stringify(result,null,2)+'\n',{mode:0o600,flag:'wx'});
console.log('BAZI_PROFESSIONAL_HANDOFF_REAL_SUMMARY',JSON.stringify(result));if(!result.success)process.exitCode=1;
