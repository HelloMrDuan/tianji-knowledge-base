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
const result={schema:'tianji-romance-position-pairs-real-v1',success:false,checks:0,sourceExact:false,staticExact:false,aiBeforeFalse:false,aiAfterFalse:false,allowedPosts:0,upstream200:0,browser200:0,positionsMatched:0,hitMatched:0,nohitMatched:0,emptyMatched:0,evidenceMatched:0,external:0,blocked:0,ws:0,redirects:0,pageErrors:0,screenshots:0,scenes:0};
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
// Public reviewed Golden cases A/F/G, not actual individual profiles.
const zone='Asia/Shanghai',year=2026;
const scenes=[
 {id:'mixed',value:'1988-01-07T12:00:00+08:00',role:'male',positions:2,hits:1,state:'paired'},
 {id:'empty',value:'1988-12-25T00:00:00+08:00',role:'female',positions:0,hits:0,state:'no_candidates'},
 {id:'unhit',value:'1988-01-07T00:00:00+08:00',role:'female',positions:1,hits:0,state:'no_pair_hits'}
];
const labels={same_stem:'天干相同',same_branch:'地支相同',six_harmony:'六合',harm:'六害',clash:'六冲'},pillarNames={year:'年柱',month:'月柱',day:'日柱',hour:'时柱'};
async function run(scene){
 const tag=scene.id,c=(id,v)=>check(tag+'_'+id,v),records=[];
 const plan={scenario_id:'romance',input:{birth_value:scene.value,birth_zone:zone,target_year:year,traditional_role:scene.role}};
 ctx=await browser.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:390,height:844},serviceWorkers:'block',acceptDownloads:false});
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
   if(records.length!==0||request.method()!=='POST'||u.search||u.pathname!==E||!match(request.postDataJSON(),plan)){result.blocked++;return await route.abort();}
   const row={request,status:null,body:null,delivered:false,browser:false};records.push(row);result.allowedPosts++;
   const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:25000});row.status=r.status();
   if(r.status()>=300&&r.status()<400&&r.headers().location){result.redirects++;return await route.abort();}
   if(row.status===200){row.body=await r.json();result.upstream200++;}
   await route.fulfill({response:r});row.delivered=true;
 }catch{result.blocked++;try{await route.abort();}catch{}}});
 const p=await ctx.newPage();p.on('pageerror',()=>result.pageErrors++);p.on('response',r=>{const row=records.find(x=>x.request===r.request());if(row&&!row.browser){row.browser=r.status()===200;if(row.browser)result.browser200++;}});
 try{
   phase=tag+'_open';await p.goto(base+'/romance-structure',{waitUntil:'domcontentloaded'});
   const section=p.getByLabel('配偶星候选位置与流年干支配对',{exact:true});
   c('no_early_section',await section.count()===0);
   await p.getByLabel('出生日期',{exact:true}).fill(scene.value.slice(0,10));await p.getByLabel('出生时间',{exact:true}).fill(scene.value.slice(11,16));
   await p.getByLabel('观察年份',{exact:true}).fill('2026');await p.getByLabel('传统配偶星口径（可选）').selectOption(scene.role);c('no_early_post',records.length===0);
   await p.getByRole('button',{name:'查看桃花结构',exact:true}).click();
   await wait(tag+'_real_report',async()=>records.length===1&&records[0].delivered&&records[0].browser&&await section.isVisible());
   const envelope=records[0].body,data=envelope.result,block=data.spouse_star_year_pairing;
   c('real_contract',envelope.deterministic===true&&envelope.scenario_id==='romance'&&envelope.status==='production_limited'&&envelope.public_release===false&&block.interpretation_allowed===false&&block.traditional_role===scene.role&&block.role_basis==='user_selected_traditional_lens'&&block.target_year.year===year);
   c('golden_state',block.pairs_checked===scene.positions&&block.pairings.length===scene.hits&&block.pairing_state===scene.state);
   const positions=['visible','hidden'].flatMap(kind=>block.candidate_positions[kind].map(row=>({...row,kind})));
   c('every_position',positions.length===scene.positions&&await section.locator('[data-position-key]').count()===positions.length);
   for(const pos of positions){
     const actual=section.locator('[data-position-kind="'+pos.kind+'"][data-pillar="'+pos.pillar+'"][data-stem="'+pos.stem+'"]');
     c('unique_position',await actual.count()===1);const text=norm(await actual.locator('header').innerText());
     c('position_facts',text.includes(pillarNames[pos.pillar]+(pos.kind==='hidden'?'藏干':'显干')+' '+pos.stem+'（'+pos.ten_god+'）'));
     const rows=block.pairings.filter(row=>row.position_kind===pos.kind&&row.pillar===pos.pillar&&row.stem===pos.stem&&row.ten_god===pos.ten_god);
     c('position_rows',await actual.locator('[data-relation]').count()===rows.length);
     if(!rows.length){c('qualified_nohit',norm(await actual.locator('.romance-position-nohit').innerText()).includes('本位置未命中已审配对'));result.nohitMatched++;}
     for(const row of rows){
       const h=actual.locator('[data-relation="'+row.relation+'"]');c('relation_fact',norm(await h.innerText()).includes(labels[row.relation])&&norm(await h.innerText()).includes(row.relation==='same_stem'?row.stem+' ↔ 流年天干 '+block.target_year.stem:row.branch+' ↔ 流年地支 '+block.target_year.branch));result.hitMatched++;
       const refs=[...new Set(row.evidence_ids)].flatMap(id=>{const e=envelope.evidence[id],title=e?.classic_title||e?.title||e?.source_title;return typeof title==='string'&&title.trim()&&typeof e?.original_text==='string'&&e.original_text.trim()?[{title,quote:e.original_text,excerpt:e.original_text_excerpt===true||e.classic_title_excerpt===true}]:[];});
       c('reviewed_refs',refs.length>0);const details=h.locator('details'),summary=details.locator('summary');c('tap_target',(await summary.boundingBox()).height>=44);await summary.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));await summary.click();
       c('refs_count',await details.locator('blockquote').count()===refs.length);
       for(let j=0;j<refs.length;j++){const ref=refs[j],q=details.locator('blockquote').nth(j);c('actual_quote',norm(await q.locator('b').innerText()).includes(norm(ref.title))&&norm(await q.locator('p').innerText())===norm(ref.quote+(ref.excerpt?'（节选）':'')));}
       await summary.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));await summary.click();result.evidenceMatched++;
     }
     result.positionsMatched++;
   }
   if(!positions.length){c('true_empty',norm(await section.locator('.romance-position-empty').innerText()).includes('未见候选十神位置'));result.emptyMatched++;}
   for(const mode of ['public','pro']){
     if(mode==='pro')await p.getByTestId('dual-layer-toggle').getByRole('tab',{name:'专业详解',exact:true}).click();
     for(const w of [360,390,1280]){await p.setViewportSize({width:w,height:844});await paint(p);c('no_overflow_'+w,await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
     c('same_positions',await section.locator('[data-position-key]').count()===positions.length&&records.length===1);
   }
   await p.setViewportSize({width:390,height:844});await p.getByTestId('dual-layer-toggle').getByRole('tab',{name:'大众解读',exact:true}).click();await section.evaluate(e=>e.scrollIntoView({block:'start',behavior:'instant'}));await paint(p);await p.screenshot({path:join(out,tag+'-positions.png'),animations:'disabled'});result.screenshots++;
   c('one_post',records.length===1);result.scenes++;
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
 check('position_checks',result.scenes===3&&result.positionsMatched===3&&result.hitMatched===1&&result.nohitMatched===2&&result.emptyMatched===1&&result.evidenceMatched===1&&result.screenshots===3);
 check('zero_guards',['external','blocked','ws','redirects','pageErrors'].every(k=>result[k]===0));result.success=true;
}catch(e){result.failure=phase;result.failureType=e?.name==='TimeoutError'?'timeout':'verification_or_runtime';}
finally{try{await ctx?.close();}catch{result.success=false;}try{await browser?.close();}catch{result.success=false;}}
if(initialized)await writeFile(join(out,'summary.json'),JSON.stringify(result,null,2)+'\n',{mode:0o600,flag:'wx'});
console.log('ROMANCE_POSITION_PAIRS_REAL_SUMMARY',JSON.stringify(result));if(!result.success)process.exitCode=1;
