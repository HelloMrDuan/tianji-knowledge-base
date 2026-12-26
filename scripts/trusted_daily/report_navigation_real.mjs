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
const result={schema:'tianji-report-navigation-real-v1',success:false,checks:0,sourceExact:false,staticExact:false,aiBeforeFalse:false,aiAfterFalse:false,allowedPosts:0,upstream200:0,browser200:0,evidenceMatched:0,coreMatched:0,chapterMatched:0,modesNoCalculation:0,external:0,blocked:0,ws:0,redirects:0,pageErrors:0,screenshots:0,scenes:0};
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
const value='2000-01-07T12:00:00+08:00',zone='Asia/Shanghai',strength_variant='ditiansui-root-visibility-v1',role='male';
const baziPlan=[{path:D,body:{domain:'bazi',variant:'ziping-structural-v1',input:{value,zone,strength_variant},explain:false,mode:'production'}},{path:E,body:{scenario_id:'bazi-profile',input:{value,zone,strength_variant,target_year:2026,traditional_role:role}}}];
const scenarioPlan=id=>[{path:E,body:{scenario_id:id,input:{birth_value:value,birth_zone:zone,target_year:2026,traditional_role:role}}}];
const scenes=[{id:'bazi',path:'/bazi-profile',result:'.bazi-live-result',plan:baziPlan,chapter:'大运方向与交运区间',width:390},{id:'career',path:'/career-wealth-structure',result:'.career-result',plan:scenarioPlan('career'),chapter:'大运时间线',width:360},{id:'life',path:'/life-overview',result:'.life-result',plan:scenarioPlan('life'),chapter:'大运流年',width:390}];
function citations(records){return records.flatMap(row=>Object.values(row.body?.evidence||{})).flatMap(e=>{const title=e?.classic_title||e?.title||e?.source_title,quote=e?.original_text;return typeof title==='string'&&title.trim()&&typeof quote==='string'&&quote.trim()?[{title:norm(title),quote:norm(quote)}]:[];});}
async function run(scene){
 const tag=scene.id, c=(id,v)=>check(tag+'_'+id,v),records=[];
 ctx=await browser.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:scene.width,height:scene.width===360?800:844},serviceWorkers:'block',acceptDownloads:false});
 await ctx.addInitScript(()=>{localStorage.setItem('tianji.theme','night');localStorage.setItem('tianji.scenario.target-year.v1','2026');});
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
   const planned=scene.plan[records.length];
   if(!planned||request.method()!=='POST'||u.search||u.pathname!==planned.path||!match(request.postDataJSON(),planned.body)){result.blocked++;return await route.abort();}
   const row={request,status:null,body:null,delivered:false,browser:false};records.push(row);result.allowedPosts++;
   const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:25000});row.status=r.status();
   if(r.status()>=300&&r.status()<400&&r.headers().location){result.redirects++;return await route.abort();}
   if(row.status===200){row.body=await r.json();result.upstream200++;}
   await route.fulfill({response:r});row.delivered=true;
 }catch{result.blocked++;try{await route.abort();}catch{}}});
 const p=await ctx.newPage();p.on('pageerror',()=>result.pageErrors++);p.on('response',response=>{const row=records.find(x=>x.request===response.request());if(row&&!row.browser){row.browser=response.status()===200;if(row.browser)result.browser200++;}});
 const nav=p.getByRole('navigation',{name:'本报告章节导航'}), menu=nav.getByRole('button',{name:/报告目录/}), layer=p.locator('.dual-layer').first(), toggle=p.getByTestId('dual-layer-toggle'), core=p.getByTestId('core-interpretation');
 async function visibleTarget(locator,id){await locator.waitFor({state:'visible'});await paint(p);const rect=await locator.boundingBox(),bar=await nav.boundingBox(),viewport=p.viewportSize();c(id,!!rect&&!!bar&&rect.y>=60&&rect.y<viewport.height-100&&bar.y>=0&&bar.y+bar.height<viewport.height-60);}
 async function chapter(label){await menu.click();await wait(tag+'_chapter_menu_open',async()=>await menu.getAttribute('aria-expanded')==='true');let match=nav.locator('ol button').filter({hasText:label});c('chapter_unique',await match.count()===1);await match.click();await visibleTarget(p.locator(`[data-report-section="${label}"]`).first(),'chapter_jump_visible');c('chapter_closed',await menu.getAttribute('aria-expanded')==='false');result.chapterMatched++;}
 try{
   phase=tag+'_open';await p.goto(base+scene.path,{waitUntil:'domcontentloaded'});c('no_directory_before_result',await nav.count()===0);
   await p.getByRole('button',{name:'填入示例',exact:true}).click();
   if(tag==='bazi'){
     const fields=p.locator('form.bazi-input-card select');c('sample',JSON.stringify(await Promise.all([0,1,2,3,4].map(i=>fields.nth(i).inputValue())))===JSON.stringify(['2000','1','7','12','0']));
   }else{c('sample',await p.getByLabel('出生日期',{exact:true}).inputValue()==='2000-01-07'&&await p.getByLabel('出生时间',{exact:true}).inputValue()==='12:00');await p.getByLabel('观察年份',{exact:true}).fill('2026');}
   await p.locator('#'+tag+'-dayun-role').selectOption(role);c('no_early_calculate',records.length===0);
   await p.locator('form button[type=submit]').first().click();await wait(tag+'_real_report',async()=>records.length===scene.plan.length&&records.every(r=>r.delivered&&r.browser&&r.status===200)&&await p.locator(scene.result).isVisible());
   const body=records.at(-1).body;c('real_contract',body.deterministic===true&&body.scenario_id===(tag==='bazi'?'bazi-profile':tag)&&body.status===(tag==='bazi'?'production':'production_limited')&&body.public_release===(tag==='bazi'));
   if(tag==='bazi'){const domain=records[0].body;c('bazi_domain_contract',domain.domain==='bazi'&&domain.deterministic===true&&Array.isArray(domain.chart?.pillars)&&domain.chart.pillars.length===4);const coreText=norm(await core.innerText());c('bazi_core_facts',domain.chart.pillars.every(x=>typeof x.ganzhi==='string'&&coreText.includes(x.ganzhi)));}
   else{const p0=tag==='career'?body.result.natal:body.result.profile,year=tag==='career'?body.result.target_year:body.result.yearly?.target_year;const text=norm(await core.innerText());c('scene_core_facts',typeof p0?.day_master?.stem==='string'&&typeof year?.ganzhi==='string'&&text.includes(p0.day_master.stem)&&text.includes(year.ganzhi));}
   result.coreMatched++;await nav.waitFor({state:'visible'});c('bounded_menu',await nav.count()===1&&await toggle.getAttribute('data-mode')==='public');
   if(tag==='bazi')c('deep_evidence_initial_closed',await p.locator('.bazi-audit-details').evaluate(e=>!e.open));
   // Inspect real returned and publicly rendered citations only. No quote,
   // title, full API envelope, or other runtime text enters summary.json.
   const allowed=citations(records);c('real_public_evidence_available',allowed.length>0);
   const quick=nav.getByRole('button',{name:'跳转到典籍或依据',exact:true});await quick.click();
   const target=p.locator('[data-report-kind="evidence"]').first();await visibleTarget(target,'evidence_jump_visible');
   c('evidence_open',await target.locator(':scope > details').evaluate(e=>e.open));
   c('hint_open',await target.locator('.when-open').isVisible());
   if(tag==='bazi'){c('deep_parent_open',await p.locator('.bazi-audit-details').evaluate(e=>e.open));c('no_public_trace',await p.locator('.bazi-trace').count()===0);}
   if(tag==='career'){const quoteButton=target.locator('.qb-classics button[aria-expanded="false"]').first();if(await quoteButton.count())await quoteButton.click();c('no_public_trace',await p.locator('.career-trace').count()===0);}
   const text=norm(await target.innerText());c('actual_reviewed_quote',allowed.some(e=>text.includes(e.title)&&text.includes(e.quote)));result.evidenceMatched++;
   await p.screenshot({path:join(out,tag+'-reviewed-evidence.png'),animations:'disabled',fullPage:false});result.screenshots++;
   await nav.getByRole('button',{name:'跳转到核心解读',exact:true}).click();await visibleTarget(core,'core_jump_visible');
   if(tag==='life'){await p.getByRole('tab',{name:'③ 大运流年',exact:true}).click();await wait(tag+'_current_screen',async()=>await p.locator('[data-report-section="大运流年"]').isVisible());}
   await chapter(scene.chapter);
   await nav.getByRole('button',{name:'跳转到核心解读',exact:true}).click();await visibleTarget(core,'return_core_visible');
   await toggle.getByRole('tab',{name:'专业详解',exact:true}).click();c('pro_mode',await toggle.getAttribute('data-mode')==='pro');
   await toggle.getByRole('tab',{name:'大众解读',exact:true}).click();await paint(p);c('public_mode',await toggle.getAttribute('data-mode')==='public');
   if(tag==='bazi'){c('public_nested_reset',await p.locator('.bazi-audit-details').evaluate(e=>!e.open)&&await p.locator('.bazi-trace').count()===0);}
   c('no_recomputation',records.length===scene.plan.length);result.modesNoCalculation++;
   for(const width of [360,390]){await p.setViewportSize({width,height:width===360?800:844});await paint(p);c('overflow_'+width,await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await menu.click();await paint(p);const bounds=await nav.boundingBox(),vp=p.viewportSize();c('directory_geometry_'+width,!!bounds&&bounds.y>=0&&bounds.y+bounds.height<=vp.height-60);await menu.click();}
   c('no_extra_post',records.length===scene.plan.length);result.scenes++;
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
 await ai('after');check('expected_four_posts',result.allowedPosts===4&&result.upstream200===4&&result.browser200===4);
 check('three_scene_checks',result.scenes===3&&result.coreMatched===3&&result.evidenceMatched===3&&result.chapterMatched===3&&result.modesNoCalculation===3&&result.screenshots===3);
 check('zero_guards',['external','blocked','ws','redirects','pageErrors'].every(k=>result[k]===0));result.success=true;
}catch(e){result.failure=phase;result.failureType=e?.name==='TimeoutError'?'timeout':'verification_or_runtime';}
finally{try{await ctx?.close();}catch{result.success=false;}try{await browser?.close();}catch{result.success=false;}}
if(initialized)await writeFile(join(out,'summary.json'),JSON.stringify(result,null,2)+'\n',{mode:0o600,flag:'wx'});
console.log('REPORT_NAVIGATION_REAL_SUMMARY',JSON.stringify(result));if(!result.success)process.exitCode=1;
