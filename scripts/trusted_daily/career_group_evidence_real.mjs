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
const result={schema:'tianji-career-group-evidence-real-v1',success:false,checks:0,sourceExact:false,staticExact:false,aiBeforeFalse:false,aiAfterFalse:false,allowedPosts:0,upstream200:0,browser200:0,groupsMatched:0,quotesMatched:0,viewsMatched:0,themesMatched:0,external:0,blocked:0,ws:0,redirects:0,pageErrors:0,screenshots:0,scenes:0};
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
const plan={scenario_id:'career',input:{birth_value:value,birth_zone:zone,target_year:2026}},ids=['wealth','authority','output','resource','peers'];
async function run(){
 const records=[],c=(id,v)=>check('career_'+id,v);
 ctx=await browser.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:390,height:844},serviceWorkers:'block',acceptDownloads:false});
 await ctx.addInitScript(()=>{localStorage.setItem('tianji.theme','night');});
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
   phase='career_open';await p.goto(base+'/career-wealth-structure',{waitUntil:'domcontentloaded'});await p.getByRole('button',{name:'填入示例',exact:true}).click();
   await p.getByLabel('观察年份',{exact:true}).fill('2026');c('no_early_post',records.length===0);
   await p.getByRole('button',{name:'查看事业财运结构',exact:true}).click();
   const panel=p.locator('.career-groups');await wait('career_real_report',async()=>records.length===1&&records[0].delivered&&records[0].browser&&await panel.isVisible());
   const envelope=records[0].body,data=envelope.result;c('real_contract',envelope.deterministic===true&&envelope.scenario_id==='career'&&envelope.status==='production_limited'&&envelope.public_release===false&&Array.isArray(data.interpretation_cards)&&data.interpretation_cards.length===5);
   c('five_groups',await panel.locator(':scope > article').count()===5);
   for(const theme of ['night','paper']){
     if(theme==='paper')await p.locator('.theme-toggle').click();
     c('theme',await p.locator('html').getAttribute('data-theme')===theme);
     for(const view of ['事业视角','财运视角']){
       await p.getByRole('tab',{name:view,exact:true}).click();c('view_order',await panel.locator(':scope > article').first().getAttribute('data-career-group')===(view==='事业视角'?'authority':'wealth'));
       for(const id of ids){
         const card=panel.locator('[data-career-group="'+id+'"]'),group=data.structure_groups[id],info=data.interpretation_cards.find(i=>i.group_id===id);
         c('reviewed_card',info.interpretation_level==='reviewed_structural_relation_only'&&info.personal_prediction===false);
         const visible=norm(await card.locator('.career-interpretation').innerText());c('group_facts',visible.includes(norm(info.traditional_structure_definition))&&visible.includes(norm(info.observation))&&norm(await card.locator('.career-counts').innerText()).includes(String(group.visible_count))&&norm(await card.locator('.career-counts').innerText()).includes(String(group.hidden_count)));
         const idsBound=[...new Set(info.evidence_ids.filter(id=>typeof id==='string'&&id.trim()))],quotes=idsBound.flatMap(id=>{const e=envelope.evidence[id],title=e?.classic_title||e?.title||e?.source_title;return e?.evidence_level==='C'&&typeof title==='string'&&title.trim()&&typeof e.original_text==='string'&&e.original_text.trim()?[{title,quote:e.original_text,excerpt:e.original_text_excerpt===true||e.classic_title_excerpt===true}]:[];});
         const d=card.locator('.career-group-citations');
         if(quotes.length){
           c('closed_default',await d.evaluate(e=>!e.open));const summary=d.locator('summary');c('tap_target',(await summary.boundingBox()).height>=44);
           await summary.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));await summary.click();c('opened',await d.evaluate(e=>e.open));c('quote_count',await d.locator('blockquote').count()===quotes.length);
           for(let j=0;j<quotes.length;j++){const item=quotes[j],b=d.locator('blockquote').nth(j);c('bound_title',norm(await b.locator('strong').innerText())===norm(item.title+' · C级'));c('bound_text',norm(await b.locator('p').innerText())===norm(item.quote+(item.excerpt?'（节选）':'')));result.quotesMatched++;}
           if(idsBound.length>quotes.length)c('partial_label',norm(await d.innerText()).includes('另有 '+(idsBound.length-quotes.length)+' 条未返回可核验公开 C 级短引'));
           if(view==='财运视角'&&id==='wealth'){await p.setViewportSize({width:390,height:844});await card.evaluate(e=>e.scrollIntoView({block:'start',behavior:'instant'}));await paint(p);await p.screenshot({path:join(out,theme+'-wealth.png'),animations:'disabled'});result.screenshots++;}
           await summary.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));await summary.click();
         }else c('no_invented_quote',await d.count()===0&&norm(await card.innerText()).includes('未返回本组可核验的公开 C 级短引'));
         c('no_additional_post',records.length===1);result.groupsMatched++;
       }
       result.viewsMatched++;
     }
     for(const w of [360,390,1280]){await p.setViewportSize({width:w,height:844});await paint(p);c('overflow_'+w,await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
     await p.setViewportSize({width:390,height:844});result.themesMatched++;
   }
   c('public_mode',await p.getByTestId('dual-layer-toggle').getAttribute('data-mode')==='public');c('global_evidence_retained',await p.locator('#career-evidence').count()===1);
   c('exact_post',records.length===1);result.scenes++;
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
 await ai('after');check('expected_one_post',result.allowedPosts===1&&result.upstream200===1&&result.browser200===1);
 check('group_checks',result.scenes===1&&result.groupsMatched===20&&result.quotesMatched>0&&result.viewsMatched===4&&result.themesMatched===2&&result.screenshots===2);
 check('zero_guards',['external','blocked','ws','redirects','pageErrors'].every(k=>result[k]===0));result.success=true;
}catch(e){result.failure=phase;result.failureType=e?.name==='TimeoutError'?'timeout':'verification_or_runtime';}
finally{try{await ctx?.close();}catch{result.success=false;}try{await browser?.close();}catch{result.success=false;}}
if(initialized)await writeFile(join(out,'summary.json'),JSON.stringify(result,null,2)+'\n',{mode:0o600,flag:'wx'});
console.log('CAREER_GROUP_EVIDENCE_REAL_SUMMARY',JSON.stringify(result));if(!result.success)process.exitCode=1;
