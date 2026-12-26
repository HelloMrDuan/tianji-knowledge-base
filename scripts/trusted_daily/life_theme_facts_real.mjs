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
const result={schema:'tianji-life-theme-facts-real-v1',success:false,checks:0,sourceExact:false,staticExact:false,aiBeforeFalse:false,aiAfterFalse:false,allowedPosts:0,upstream200:0,browser200:0,linesMatched:0,factsMatched:0,sectionsMatched:0,yearsMatched:0,layoutsMatched:0,external:0,blocked:0,ws:0,redirects:0,pageErrors:0,screenshots:0};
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
const years=[2026,2027], plan=year=>({scenario_id:'life',input:{birth_value:value,birth_zone:zone,target_year:year,traditional_role:role}});
const selected=[['bazi','five_elements'],['romance','natal_marriage_structure'],['romance','dayun_liunian_linkage']];
const section=(p,theme,id)=>p.locator('[data-life-theme="'+theme+'"] [data-life-theme-section="'+id+'"]');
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
   if(records.length>=years.length||request.method()!=='POST'||u.search||u.pathname!==E||!match(request.postDataJSON(),plan(years[records.length]))){result.blocked++;return await route.abort();}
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
     await wait('real_report_'+i,async()=>records.length===i+1&&records[i].delivered&&records[i].browser&&await panel.isVisible());
     const envelope=records[i].body,life=envelope.result.life_presentation;
     c('contract',envelope.deterministic===true&&envelope.scenario_id==='life'&&envelope.status==='production_limited'&&envelope.public_release===false&&life.variant==='life-presentation-v1'&&life.interpretation_allowed===false&&life.ai_enabled===false&&life.unified.target_year===year&&life.unified.four_source_consistent===true);
     for(const [theme,id] of selected){
       const obj=life.themes[theme].sections.find(s=>s.id===id),s=section(p,theme,id),lines=obj.lines||[],facts=obj.facts||[];
       c('source_has_extra',theme==='bazi'?lines.length>2:facts.length>3);
       c('closed',await s.locator('details[open]').count()===0);
       const summary=s.locator('summary');const extra=Math.max(0,lines.length-2)+Math.max(0,facts.length-3);
       c('count',norm(await summary.innerText())==='查看其余 '+extra+' 项（共 '+(lines.length+facts.length)+' 项）');
       c('preview',await s.locator('[data-life-theme-line]:visible').count()===Math.min(2,lines.length)&&await s.locator('[data-life-theme-fact]:visible').count()===Math.min(3,facts.length));
       c('tap_target',(await summary.boundingBox()).height>=44);
       await summary.focus();await p.keyboard.press('Enter');c('keyboard_open',await s.locator('details[open]').count()===1);
       c('expanded_count',await s.locator('[data-life-theme-line]:visible').count()===lines.length&&await s.locator('[data-life-theme-fact]:visible').count()===facts.length);
       for(const [k,line] of lines.entries()){
          c('line_exact',typeof line==='string'&&norm(await s.locator('[data-life-theme-line="'+k+'"]').innerText())===norm(line));result.linesMatched++;
       }
       for(const [k,fact] of facts.entries()){
          c('fact_exact',norm(await s.locator('[data-life-theme-fact="'+k+'"]').innerText())===norm(fact.label+'：'+fact.value));result.factsMatched++;
       }
       result.sectionsMatched++;
     }
     c('research_not_expanded',await section(p,'bazi','fuyi_research').locator('details').count()===0);
     c('single_post_before_modes',records.length===i+1);
     const toggle=p.getByTestId('dual-layer-toggle');
     if(i===0){
       for(const theme of ['night','paper']){
         if(await p.locator('html').getAttribute('data-theme')!==theme)await p.getByRole('button',{name:/切换为(米白宣纸|深青夜景)主题/}).click();
         c('theme',await p.locator('html').getAttribute('data-theme')===theme);
         for(const mode of ['大众解读','专业详解']){
           await toggle.getByRole('tab',{name:mode,exact:true}).click();
           for(const w of [360,390,1280]){
             await p.setViewportSize({width:w,height:844});await paint(p);
             c('layout',await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
             c('real_detail_visible',await section(p,'romance','dayun_liunian_linkage').locator('[data-life-theme-fact="3"]').isVisible());
             result.layoutsMatched++;
           }
         }
       }
     }
     await toggle.getByRole('tab',{name:'大众解读',exact:true}).click();
     await p.setViewportSize({width:390,height:844});await paint(p);
     await section(p,'romance','dayun_liunian_linkage').screenshot({path:join(out,'year-'+i+'.png'),animations:'disabled'});result.screenshots++;
     c('no_mode_post',records.length===i+1);result.yearsMatched++;
     if(i===0){
       const tabs=p.getByRole('tablist',{name:'总览分屏'});
       await tabs.getByRole('tab',{name:/事业财运/}).click();c('other_screen',await panel.count()===0);
       await tabs.getByRole('tab',{name:/命盘概况/}).click();c('back_screen',await panel.isVisible());
       c('no_tab_post',records.length===1);
       await p.getByLabel('切换年份',{exact:true}).getByRole('button',{name:'2027 年 →',exact:true}).click();
     }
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
 await ai('after');check('expected_two_posts',result.allowedPosts===2&&result.upstream200===2&&result.browser200===2);
 check('theme_checks',result.yearsMatched===2&&result.linesMatched>=6&&result.factsMatched>=8&&result.sectionsMatched>=4&&result.layoutsMatched===12&&result.screenshots===2);
 check('zero_guards',['external','blocked','ws','redirects','pageErrors'].every(k=>result[k]===0));result.success=true;
}catch(e){result.failure=phase;result.failureType=e?.name==='TimeoutError'?'timeout':'verification_or_runtime';}
finally{try{await ctx?.close();}catch{result.success=false;}try{await browser?.close();}catch{result.success=false;}}
if(initialized)await writeFile(join(out,'summary.json'),JSON.stringify(result,null,2)+'\n',{mode:0o600,flag:'wx'});
console.log('LIFE_THEME_FACTS_REAL_SUMMARY',JSON.stringify(result));if(!result.success)process.exitCode=1;
