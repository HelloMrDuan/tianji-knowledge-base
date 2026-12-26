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
const result={schema:'tianji-dayun-return-real-v1',success:false,checks:0,sourceExact:false,staticExact:false,aiBeforeFalse:false,aiAfterFalse:false,allowedPosts:0,upstream200:0,browser200:0,restored:0,rowsMatched:0,layoutsMatched:0,mismatchRefused:0,newTabEmpty:0,external:0,blocked:0,ws:0,redirects:0,pageErrors:0,screenshots:0};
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
// Public Q1 synthetic birth already used by the reviewed dayun fixture.
// Each successful return performs exactly one flow-year and one direct
// dayun request, then restores the returned data without new calculations.
const value='1958-08-15T19:30:00+08:00',zone='Asia/Shanghai',role='male';
const scenes=[
 {id:'located',year:2027,method:'sanming',period:7,width:390},
 {id:'ambiguous',year:1966,method:'shenfeng',period:1,width:360},
 {id:'mismatch',year:2027,method:'sanming',period:7,width:390}
];
const names={sanming:'三命通会',shenfeng:'神峰通考'};
// The independent dayun endpoint is publicly callable, but its release
// classification is deliberately limited (execute_dayun_scenario).
function dayunContract(envelope, selectedRole){
 const p=envelope?.result?.dayun_presentation;
 return envelope?.deterministic===true&&envelope.scenario_id==='dayun'&&
   envelope.status==='production_limited'&&envelope.public_release===false&&
   envelope.result.release_scope==='dayun_presentation_only'&&
   Object.keys(envelope.result).sort().join(',')==='dayun_presentation,release_scope'&&
   Array.isArray(envelope.rule_matches)&&envelope.rule_matches.length===0&&
   envelope.evidence!==null&&typeof envelope.evidence==='object'&&!Array.isArray(envelope.evidence)&&
   Object.keys(envelope.evidence).length===0&&p?.status==='presented'&&
   ['male','female'].includes(selectedRole)&&p.role?.traditional_role===selectedRole&&
   p.role.selection==='explicit_historical_category_not_inferred_identity';
}
// Explicit synthetic contract-only mode. No browser, backend or real-acceptance receipt.
if(process.argv.slice(2).join(' ')==='--check-public-contract'){
 const fixture={scenario_id:'dayun',status:'production_limited',public_release:false,
   deterministic:true,result:{release_scope:'dayun_presentation_only',dayun_presentation:{
   status:'presented',role:{traditional_role:'male',selection:'explicit_historical_category_not_inferred_identity'}}},
   rule_matches:[],evidence:{}};
 const positive=dayunContract(fixture,'male')===true;
 const negatives=[
   x=>{x.status='production';x.public_release=true;},
   x=>{x.status='production';},x=>{x.public_release=true;},
   x=>{x.result.release_scope='unrestricted';},x=>{x.result.chart={};},
   x=>{x.rule_matches=[{}];},x=>{x.evidence={E01:{}};},x=>{x.evidence=[];},
   x=>{x.result.dayun_presentation.status='unresolved';},
   x=>{x.result.dayun_presentation.role.traditional_role='female';},
   x=>{x.result.dayun_presentation.role.selection='inferred';},
   x=>{delete x.result.dayun_presentation;},x=>{x.deterministic=false;}
 ];
 const rejected=negatives.filter(mutate=>{const copy=structuredClone(fixture);mutate(copy);return dayunContract(copy,'male')!==true;}).length;
 const success=positive&&rejected===negatives.length;
 console.log('DAYUN_RETURN_PUBLIC_CONTRACT',JSON.stringify({mode:'synthetic_contract_only',success,positive:positive?1:0,negativeRejected:rejected,posts:0}));
 process.exit(success?0:1);
}

async function run(scene){
 const records=[],tag=scene.id,c=(id,v)=>check(tag+'_'+id,v);
 const plan=[{scenario_id:'yearly',input:{birth_value:value,birth_zone:zone,target_year:scene.year}},{scenario_id:'dayun',input:{birth_value:value,birth_zone:zone,traditional_role:role}}];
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
   if(records.length>=plan.length||request.method()!=='POST'||u.search||u.pathname!==E||!match(request.postDataJSON(),plan[records.length])){result.blocked++;return await route.abort();}
   const row={request,status:null,body:null,delivered:false,browser:false};records.push(row);result.allowedPosts++;
   const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:25000});row.status=r.status();
   if(r.status()>=300&&r.status()<400&&r.headers().location){result.redirects++;return await route.abort();}
   if(row.status===200){row.body=await r.json();result.upstream200++;}
   await route.fulfill({response:r});row.delivered=true;
 }catch{result.blocked++;try{await route.abort();}catch{}}});
 const p=await ctx.newPage();p.on('pageerror',()=>result.pageErrors++);p.on('response',r=>{const row=records.find(x=>x.request===r.request());if(row&&!row.browser){row.browser=r.status()===200;if(row.browser)result.browser200++;}});
 const stored=page=>page.evaluate(()=>localStorage.getItem('tianji.profile.birth.v1'));
 try{
   phase=tag+'_open';await p.goto(base+'/yearly-structure',{waitUntil:'domcontentloaded'});
   await p.getByLabel('出生日期',{exact:true}).fill('1958-08-15');await p.getByLabel('出生时间',{exact:true}).fill('19:30');await p.getByLabel('目标年份',{exact:true}).fill(String(scene.year));c('no_early_post',records.length===0);
   await p.locator('form button[type=submit]').first().click();
   const loc=p.getByLabel('所属大运',{exact:true});
   await wait(tag+'_yearly',async()=>records.length===1&&records[0].delivered&&records[0].browser&&await loc.isVisible());
   const yearly=records[0].body;
   c('year_contract',yearly.deterministic===true&&yearly.scenario_id==='yearly'&&yearly.status==='production_limited'&&yearly.public_release===false&&yearly.result.target_year.year===scene.year);
   c('role_not_defaulted',norm(await loc.innerText()).includes('尚未查看大运'));
   await loc.getByRole('button',{name:'男',exact:true}).click();
   await wait(tag+'_dayun',async()=>records.length===2&&records[1].delivered&&records[1].browser&&!await loc.getByRole('button',{name:'男',exact:true}).isDisabled());
   const envelope=records[1].body,presentation=envelope.result.dayun_presentation;
   c('dayun_contract',dayunContract(envelope,role));
   await loc.getByRole('tab',{name:names[scene.method],exact:true}).click();
   const view=presentation.methods[scene.method],entry=view.entries.find(x=>x.period_index===scene.period);
   c('source_entry',view.status==='converted'&&view.entries.length===8&&entry?.state==='interval'&&typeof entry.start_interval.earliest==='string'&&typeof entry.start_interval.latest==='string');
   c('same_chart',yearly.result.natal.pillars.every(x=>view.natal.pillars[x.name]===x.ganzhi)&&view.natal.pillars.day_master===yearly.result.natal.day_master.stem);
   const link=loc.getByRole('link',{name:scene.method==='shenfeng'?'查看第 '+scene.period+' 运':'返回所属大运',exact:true});
   c('link_exact',await link.count()===1&&await link.getAttribute('href')==='/bazi-profile');
   const prior=await stored(p);c('birth_profile_saved',JSON.parse(prior).year===1958);
   if(tag==='mismatch'){
     const other=await ctx.newPage();other.on('pageerror',()=>result.pageErrors++);await other.goto(base+'/bazi-profile',{waitUntil:'domcontentloaded'});
     c('isolated_new_tab',await other.locator('.bazi-dayun-presentation').count()===0);
     await other.getByRole('button',{name:'填入示例',exact:true}).click();await other.getByRole('button',{name:'保存资料',exact:true}).click();
     const newer=await stored(other);c('newer_saved',JSON.parse(newer).year===2000);
     await link.click();c('same_page',p.url()===base+'/yearly-structure');c('refused',norm(await loc.getByRole('status').innerText()).includes('不能恢复'));c('still_newer',await stored(p)===newer);
     await loc.getByRole('status').screenshot({path:join(out,'mismatch-refused.png'),animations:'disabled'});result.screenshots++;
     await loc.getByRole('link',{name:'前往八字基础档案',exact:true}).click();
     c('no_mismatched_timeline',await p.locator('.bazi-dayun-presentation').count()===0);result.mismatchRefused++;
   }else{
     await link.click();const timeline=p.locator('.bazi-dayun-presentation');
     await wait(tag+'_restored',async()=>p.url()===base+'/bazi-profile'&&await timeline.isVisible());
     c('role_not_preselected',await p.locator('#bazi-dayun-role').inputValue()==='');c('profile_identical',await stored(p)===prior);
     c('method_bound',await timeline.getByRole('tab',{name:new RegExp(names[scene.method])}).getAttribute('aria-selected')==='true');
     const cards=timeline.locator('.dayun-timeline li');c('entry_count',await cards.count()===view.entries.length);
     for(const row of view.entries){const card=timeline.locator('[data-period="'+row.period_index+'"]');c('card_exact',await card.count()===1&&norm(await card.innerText()).includes('第 '+row.period_index+' 运 '+row.ganzhi)&&norm(await card.innerText()).includes(row.ten_god_relative_to_natal_day_stem));result.rowsMatched++;}
     c('selected',await timeline.locator('[data-period="'+scene.period+'"] button').getAttribute('aria-pressed')==='true');
     const detail=timeline.locator('.dayun-detail');c('returned_details',norm(await detail.innerText()).includes('第 '+scene.period+' 运 '+entry.ganzhi)&&norm(await detail.innerText()).includes(entry.start_interval.earliest)&&norm(await detail.innerText()).includes(entry.start_interval.latest));
     for(const w of [360,390,1280]){await p.setViewportSize({width:w,height:844});await paint(p);c('geometry_'+w,await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));result.layoutsMatched++;}
     await p.setViewportSize({width:scene.width,height:844});await detail.screenshot({path:join(out,tag+'-restored.png'),animations:'disabled'});result.screenshots++;result.restored++;
     const other=await ctx.newPage();other.on('pageerror',()=>result.pageErrors++);await other.goto(base+'/bazi-profile',{waitUntil:'domcontentloaded'});c('new_tab_empty',await other.locator('.bazi-dayun-presentation').count()===0&&await other.locator('#bazi-dayun-role').inputValue()==='');result.newTabEmpty++;
   }
   c('fixed_two_posts',records.length===2);c('no_birth_in_url',!p.url().includes('1958-08-15'));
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
 await ai('after');check('expected_six_posts',result.allowedPosts===6&&result.upstream200===6&&result.browser200===6);
 check('return_checks',result.restored===2&&result.rowsMatched===16&&result.layoutsMatched===6&&result.newTabEmpty===2&&result.mismatchRefused===1&&result.screenshots===3);
 check('zero_guards',['external','blocked','ws','redirects','pageErrors'].every(k=>result[k]===0));result.success=true;
}catch(e){result.failure=phase;result.failureType=e?.name==='TimeoutError'?'timeout':'verification_or_runtime';}
finally{try{await ctx?.close();}catch{result.success=false;}try{await browser?.close();}catch{result.success=false;}}
if(initialized)await writeFile(join(out,'summary.json'),JSON.stringify(result,null,2)+'\n',{mode:0o600,flag:'wx'});
console.log('DAYUN_RETURN_REAL_SUMMARY',JSON.stringify(result));if(!result.success)process.exitCode=1;
