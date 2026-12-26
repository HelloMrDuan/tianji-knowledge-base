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
const result={schema:'tianji-daily-observation-real-v1',success:false,checks:0,sourceExact:false,staticExact:false,aiBeforeFalse:false,aiAfterFalse:false,allowedPosts:0,upstream200:0,browser200:0,instantsMatched:0,rowsMatched:0,hitsMatched:0,nohitMatched:0,evidenceMatched:0,layoutsMatched:0,abstained:0,external:0,blocked:0,ws:0,redirects:0,pageErrors:0,screenshots:0};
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
// Existing public golden boundary examples + a fixed non-personal
// sample birth. Every expected relationship/quotation is read from
// the authentic returned report, not recomputed by the frontend.
const value='2000-01-07T12:00:00+08:00',zone='Asia/Shanghai';
const scenes=[
 {date:'2026-02-04',hour:2,year:'乙巳',month:'己丑',day:'己酉',status:'computed'},
 {date:'2026-02-04',hour:5,year:'丙午',month:'庚寅',day:'己酉',status:'computed'},
 {date:'2026-02-04',hour:null,year:'丙午',month:'庚寅',day:'己酉',status:'not_provided'},
 {date:'2026-02-04',hour:23,year:'丙午',month:'庚寅',day:'己酉',status:'uncertain_zi_hour'},
 {date:'2026-03-05',hour:20,year:'丙午',month:'庚寅',day:'戊寅',status:'computed'},
 {date:'2026-03-05',hour:22,year:'丙午',month:'辛卯',day:'戊寅',status:'computed'},
];
const plan=scene=>({scenario_id:'daily',input:{birth_value:value,birth_zone:zone,target_date:scene.date,...(scene.hour==null?{}:{target_hour:scene.hour})}});
const names={year:'年柱',month:'月柱',day:'日柱',hour:'时柱'},relations={six_harmony:'六合',harm:'六害',clash:'六冲'};
async function run(){
 const records=[];
 ctx=await browser.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:390,height:844},serviceWorkers:'block',acceptDownloads:false});
 check('ws_guard',typeof ctx.routeWebSocket==='function');await ctx.routeWebSocket('**/*',socket=>{result.ws++;socket.close();});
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
   if(records.length>=scenes.length||request.method()!=='POST'||u.search||u.pathname!==E||!match(request.postDataJSON(),plan(scenes[records.length]))){result.blocked++;return await route.abort();}
   const row={request,status:null,body:null,delivered:false,browser:false};records.push(row);result.allowedPosts++;
   const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:25000});row.status=r.status();
   if(r.status()>=300&&r.status()<400&&r.headers().location){result.redirects++;return await route.abort();}
   if(row.status===200){row.body=await r.json();result.upstream200++;}
   await route.fulfill({response:r});row.delivered=true;
 }catch{result.blocked++;try{await route.abort();}catch{}}});
 const p=await ctx.newPage();p.on('pageerror',()=>result.pageErrors++);p.on('response',r=>{const row=records.find(x=>x.request===r.request());if(row&&!row.browser){row.browser=r.status()===200;if(row.browser)result.browser200++;}});
 try{
   phase='open';await p.goto(base+'/daily-structure',{waitUntil:'domcontentloaded'});
   const obs=p.getByLabel('本次观察时刻',{exact:true}),panel=p.getByLabel('时支与原局四柱',{exact:true}),toggle=p.getByTestId('dual-layer-toggle');
   await p.getByLabel('出生日期',{exact:true}).fill('2000-01-07');await p.getByLabel('出生时间',{exact:true}).fill('12:00');
   const hourControl=p.locator('label').filter({has:p.getByText('目标时辰（可选）',{exact:true})}).locator('select');
   check('hour_control',await hourControl.count()===1);
   for(const [i,scene] of scenes.entries()){
     const c=(id,v)=>check('scene_'+i+'_'+id,v);
     await p.getByLabel('查看日期',{exact:true}).fill(scene.date);
     await hourControl.selectOption(scene.hour==null?'':String(scene.hour));
     c('draft_no_report',await obs.count()===0&&records.length===i);
     await p.locator('.daily-submit').click();
     await wait('real_report_'+i,async()=>records.length===i+1&&records[i].delivered&&records[i].browser&&await obs.isVisible());
     const envelope=records[i].body,d=envelope.result,fy=d.flow_year_linkage.flow_year,fm=d.flow_month_linkage,h=d.hour_layer;
     c('contract',envelope.deterministic===true&&envelope.scenario_id==='daily'&&envelope.status==='production_limited'&&envelope.public_release===false&&d.target_day.date===scene.date&&d.target_day.ganzhi===scene.day&&fy.ganzhi===scene.year&&fm.status==='resolved'&&fm.flow_month.ganzhi===scene.month&&h.status===scene.status);
     const stamp=scene.date+'T'+String(scene.hour??12).padStart(2,'0')+':00:00+08:00';
     c('source_instant',fy.observation_instant===stamp);
     c('exact_instant',await obs.locator('time').getAttribute('datetime')===stamp&&norm(await obs.locator('time').innerText())===stamp);
     c('year_month',norm(await obs.locator('[data-observation-layer="year"]').innerText())===fy.ganzhi&&norm(await obs.locator('[data-observation-layer="month"]').innerText())===fm.flow_month.ganzhi);
     c('sampling_boundary',norm(await obs.innerText()).includes('日干支按目标日北京时间中午参考取样'));
     c('hour_value',norm(await obs.locator('[data-observation-layer="hour"]').innerText())===(h.status==='computed'?h.hour_ganzhi:h.status==='uncertain_zi_hour'?'暂不可判':'未列'));result.instantsMatched++;
     if(i===0||i===1){await obs.screenshot({path:join(out,'observation-'+i+'.png'),animations:'disabled'});result.screenshots++;}
     await toggle.getByRole('tab',{name:'专业详解',exact:true}).click();
     if(h.status==='computed'){
       const block=h.natal_branch_structure;
       c('four_source_pairs',block.evaluated_pairs===4&&block.interpretation_allowed===false&&block.flow_branch===h.hour_branch&&block.natal_branches_checked.length===4);
       c('four_display_rows',await panel.locator('[data-hour-pillar]').count()===4);
       for(const pos of block.natal_branches_checked){
         const row=panel.locator('[data-hour-pillar="'+pos.pillar+'"]');
         c('axis_fact',await row.count()===1&&norm(await row.locator('>b').innerText()).includes(names[pos.pillar]+' · 时支 '+h.hour_branch+' ↔ 原局地支 '+pos.branch));
         const hits=block.hits.filter(x=>x.natal_pillar===pos.pillar);
         c('hit_count',await row.locator('[data-hour-relation]').count()===hits.length);
         if(!hits.length){c('qualified_nohit',norm(await row.locator('.daily-hour-nohit').innerText()).includes('未命中已审配对'));result.nohitMatched++;}
         for(const hit of hits){
           const rel=row.locator('[data-hour-relation="'+hit.relation_type+'"]');
           c('relation_exact',await rel.count()===1&&norm(await rel.locator('>p').first().innerText())===relations[hit.relation_type]);result.hitsMatched++;
           const refs=[...new Set(hit.evidence_ids)].flatMap(id=>{const e=envelope.evidence[id],title=e?.classic_title||e?.title||e?.source_title;return typeof title==='string'&&title.trim()&&typeof e?.original_text==='string'&&e.original_text.trim()?[{title,quote:e.original_text,excerpt:e.original_text_excerpt===true||e.classic_title_excerpt===true}]:[];});
           if(refs.length){
             const summary=rel.locator('summary');c('tap_target',(await summary.boundingBox()).height>=44);await summary.focus();await p.keyboard.press('Enter');c('evidence_count',await rel.locator('blockquote').count()===refs.length);
             for(const [k,ref] of refs.entries()){const q=rel.locator('blockquote').nth(k);c('source_quote',norm(await q.locator('b').innerText()).includes(norm(ref.title))&&norm(await q.locator('p').innerText())===norm(ref.quote+(ref.excerpt?'（节选）':'')));}
             result.evidenceMatched++;
           }else c('missing_quote',norm(await rel.innerText()).includes('未返回可核验的原典短引'));
         }
         result.rowsMatched++;
       }
       if(i===0){await panel.screenshot({path:join(out,'hour-natal.png'),animations:'disabled'});result.screenshots++;}
     }else{
       c('abstain',await panel.count()===0&&(h.status==='not_provided'?norm(await obs.innerText()).includes('未指定时辰'):norm(await obs.innerText()).includes('子时日子归属未裁定')));result.abstained++;
     }
     if(i===0){
       for(const theme of ['night','paper']){
         if(await p.locator('html').getAttribute('data-theme')!==theme)await p.getByRole('button',{name:/切换为(米白宣纸|深青夜景)主题/}).click();
         c('theme',await p.locator('html').getAttribute('data-theme')===theme);
         for(const mode of ['大众解读','专业详解']){
           await toggle.getByRole('tab',{name:mode,exact:true}).click();
           for(const w of [360,390,1280]){await p.setViewportSize({width:w,height:844});await paint(p);c('layout',await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));c('same_time',norm(await obs.locator('time').innerText())===stamp);result.layoutsMatched++;}
         }
       }
     }
     await toggle.getByRole('tab',{name:'大众解读',exact:true}).click();
     c('no_extra_post',records.length===i+1);
   }
 }finally{try{await ctx.close();}catch{result.blocked++;}ctx=null;}
}
try{
 check('loopback',typeof base==='string'&&/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(base)&&Number(new URL(base).port)<=65535);
 check('paths',typeof source==='string'&&isAbsolute(source)&&typeof out==='string'&&isAbsolute(out)&&resolve(out)===out&&out!=='/');
 check('expected_source',typeof expected==='string'&&/^[a-f0-9]{40}$/.test(expected));check('source_exact',git('rev-parse','HEAD')===expected&&git('status','--porcelain','--untracked-files=no')==='');result.sourceExact=true;
 check('chromium',typeof chromiumPath==='string'&&isAbsolute(chromiumPath)&&(await stat(chromiumPath)).isFile());
 await mkdir(out,{mode:0o700});check('fresh_output',(await readdir(out)).length===0&&await realpath(out)===out);initialized=true;
 await ai('before');await staticProof();const {chromium}=createRequire(join(web,'package.json'))('playwright');browser=await chromium.launch({executablePath:chromiumPath,headless:true,args:['--no-sandbox','--disable-background-networking','--no-proxy-server','--mute-audio']});
 await run();
 await ai('after');check('expected_six_posts',result.allowedPosts===6&&result.upstream200===6&&result.browser200===6);
 check('observation_checks',result.instantsMatched===6&&result.rowsMatched===16&&result.hitsMatched>=1&&result.nohitMatched>=1&&result.evidenceMatched>=1&&result.abstained===2&&result.layoutsMatched===12&&result.screenshots===3);
 check('zero_guards',['external','blocked','ws','redirects','pageErrors'].every(k=>result[k]===0));result.success=true;
}catch(e){result.failure=phase;result.failureType=e?.name==='TimeoutError'?'timeout':'verification_or_runtime';}
finally{try{await ctx?.close();}catch{result.success=false;}try{await browser?.close();}catch{result.success=false;}}
if(initialized)await writeFile(join(out,'summary.json'),JSON.stringify(result,null,2)+'\n',{mode:0o600,flag:'wx'});
console.log('DAILY_OBSERVATION_REAL_SUMMARY',JSON.stringify(result));if(!result.success)process.exitCode=1;
