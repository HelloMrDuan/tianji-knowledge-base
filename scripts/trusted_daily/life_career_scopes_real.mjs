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
const result={schema:'tianji-life-career-scopes-real-v1',success:false,checks:0,sourceExact:false,staticExact:false,aiBeforeFalse:false,aiAfterFalse:false,allowedPosts:0,upstream200:0,browser200:0,scopeGroups:0,rowsMatched:0,membersMatched:0,rolesMatched:0,yearsMatched:0,layoutsMatched:0,external:0,blocked:0,ws:0,redirects:0,pageErrors:0,screenshots:0};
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
// Public synthetic F2 chart inputs, no individual data. Only compare
// returned public text/facts, never infer from the birth data.
const value='2024-02-11T16:27:00+08:00',zone='Asia/Shanghai',role='male';
const years=[2026,2027,2027], plan=(year,i)=>({scenario_id:'life',input:{birth_value:value,birth_zone:zone,target_year:year,...(i<2?{traditional_role:role}:{})}});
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
   if(records.length>=years.length||request.method()!=='POST'||u.search||u.pathname!==E||!match(request.postDataJSON(),plan(years[records.length],records.length))){result.blocked++;return await route.abort();}
   const row={request,status:null,body:null,delivered:false,browser:false};records.push(row);result.allowedPosts++;
   const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:25000});row.status=r.status();
   if(r.status()>=300&&r.status()<400&&r.headers().location){result.redirects++;return await route.abort();}
   if(row.status===200){row.body=await r.json();result.upstream200++;}
   await route.fulfill({response:r});row.delivered=true;
 }catch{result.blocked++;try{await route.abort();}catch{}}});
 const p=await ctx.newPage();p.on('pageerror',()=>result.pageErrors++);p.on('response',r=>{const row=records.find(x=>x.request===r.request());if(row&&!row.browser){row.browser=r.status()===200;if(row.browser)result.browser200++;}});
 try{
   phase='open';await p.goto(base+'/life-overview',{waitUntil:'domcontentloaded'});
   const panel=p.getByLabel('人生总览呈现',{exact:true});
   check('no_early_report',await panel.count()===0);
   await p.getByLabel('出生日期',{exact:true}).fill('2024-02-11');await p.getByLabel('出生时间',{exact:true}).fill('16:27');await p.getByLabel('观察年份',{exact:true}).fill('2026');await p.locator('#life-dayun-role').selectOption(role);
   check('no_early_post',records.length===0);await p.locator('.life-submit').click();
   for(const [i,year] of years.entries()){
     const c=(id,v)=>check('year_'+i+'_'+id,v);
     await wait('real_report_'+i,async()=>records.length===i+1&&records[i].delivered&&records[i].browser&&(await panel.isVisible()||await p.getByRole('region',{name:'跨层结构关系查阅',exact:true}).isVisible()));
     const envelope=records[i].body,life=envelope.result.life_presentation;
     c('contract',envelope.deterministic===true&&envelope.scenario_id==='life'&&envelope.status==='production_limited'&&envelope.public_release===false&&life.variant==='life-presentation-v1'&&life.interpretation_allowed===false&&life.ai_enabled===false&&life.unified.target_year===year&&life.unified.four_source_consistent===true);
     const roleless=i===2;
     c('role',life.unified.traditional_role===(roleless?null:role));result.rolesMatched++;
     const theme=life.themes.career,section=theme.sections.find(s=>s.id==='natal_luck_linkage');
     c('same_career',theme.variant==='career-presentation-v1'&&theme.public_enabled===true&&theme.ai_enabled===false&&theme.day_master===life.unified.day_master.stem&&theme.target_year===year);
     await p.getByRole('tablist',{name:'总览分屏'}).getByRole('tab',{name:/事业财运/}).click();
     const scopePanel=p.getByRole('region',{name:'跨层结构关系查阅',exact:true});
     c('panel',await scopePanel.isVisible());
     if(roleless){
       c('unassembled',section.status==='not_assembled'&&!section.content.scopes&&await scopePanel.innerText().then(t=>t.includes('本次未装配跨层结构')));
       c('no_fabricated_rows',await scopePanel.locator('[data-cross-layer-row]').count()===0);
     }else{
       c('assembled',section.status==='assembled'&&section.content.overall_effect===null&&section.content.rules_registered.length===0);
       for(const key of ['flow_x_natal','dayun_x_flow','dayun_x_flow_x_natal']){
         const g=section.content.scopes[key], box=scopePanel.locator('[data-cross-layer-scope="'+key+'"]');
         c('group_contract',Number.isInteger(g.total)&&g.total>=g.carried&&g.carried===g.rows.length&&g.carried<=12);
         c('counts',norm(await box.locator('summary').innerText()).includes('返回 '+g.carried+'/'+g.total+' 条'));
         c('closed',await box.getAttribute('open')===null);await box.locator('summary').click();
         c('row_count',await box.locator('[data-cross-layer-row]').count()===g.carried);result.scopeGroups++;
         for(const [j,row] of g.rows.entries()){
           const item=box.locator('[data-cross-layer-row]').nth(j);c('row_kind',await item.getAttribute('data-cross-layer-kind')===row.kind&&row.effect.verdict===null);result.rowsMatched++;
           for(const member of row.detail.member_sides||[row.side_a,row.side_b]){c('member',norm(await item.innerText()).includes(member.stem+member.branch+'（'+member.stem_ten_god+'）'));result.membersMatched++;}
         }
       }
     }
     const toggle=p.getByTestId('dual-layer-toggle');
     if(i===0)for(const t of ['night','paper']){
         if(await p.locator('html').getAttribute('data-theme')!==t)await p.getByRole('button',{name:/切换为(米白宣纸|深青夜景)主题/}).click();
         for(const mode of ['大众解读','专业详解']){
           await toggle.getByRole('tab',{name:mode,exact:true}).click();
           for(const w of [360,390,1280]){await p.setViewportSize({width:w,height:844});await paint(p);c('layout',await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)&&await scopePanel.isVisible());result.layoutsMatched++;}
         }
     }
     await toggle.getByRole('tab',{name:'大众解读',exact:true}).click();
     await p.setViewportSize({width:390,height:844});await paint(p);await scopePanel.screenshot({path:join(out,'year-'+i+'.png'),animations:'disabled'});result.screenshots++;
     c('no_extra_post',records.length===i+1);result.yearsMatched++;
     if(i===0){await p.getByLabel('切换年份',{exact:true}).getByRole('button',{name:'2027 年 →',exact:true}).click();}
     else if(i===1){await p.locator('#life-dayun-role').selectOption('');await p.locator('.life-submit').click();}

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
 await ai('after');check('expected_three_posts',result.allowedPosts===3&&result.upstream200===3&&result.browser200===3);
 check('theme_checks',result.yearsMatched===3&&result.rolesMatched===3&&result.scopeGroups===6&&result.rowsMatched>0&&result.membersMatched>=2*result.rowsMatched&&result.layoutsMatched===12&&result.screenshots===3);
 check('zero_guards',['external','blocked','ws','redirects','pageErrors'].every(k=>result[k]===0));result.success=true;
}catch(e){result.failure=phase;result.failureType=e?.name==='TimeoutError'?'timeout':'verification_or_runtime';}
finally{try{await ctx?.close();}catch{result.success=false;}try{await browser?.close();}catch{result.success=false;}}
if(initialized)await writeFile(join(out,'summary.json'),JSON.stringify(result,null,2)+'\n',{mode:0o600,flag:'wx'});
console.log('LIFE_CAREER_SCOPES_REAL_SUMMARY',JSON.stringify(result));if(!result.success)process.exitCode=1;
