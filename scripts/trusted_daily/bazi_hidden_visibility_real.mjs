// Exact public frontend + real Bazi endpoints only; synthetic dates, no raw exports.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve, isAbsolute } from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
const base=process.env.AUDIT_BASE_URL,out=process.env.AUDIT_OUTPUT_DIR,source=process.env.AUDIT_SOURCE_DIR,expected=process.env.AUDIT_EXPECTED_SHA,
 web=resolve(process.env.PLAYWRIGHT_MODULE_DIR||process.cwd()),executablePath=process.env.PROTOTYPE_CHROMIUM,baseline=process.env.AUDIT_BASELINE==='1';
const E='/api/v1/public/execute',S='/api/v1/scenarios/public',A='/api/v1/ai/status';
const receipt={schema:'bazi-hidden-visibility-real-v1',success:false,baseline,checks:0,sourceExact:false,staticExact:false,posts:0,upstream200:0,browser200:0,rows:0,positions:0,dayExcluded:0,layouts:0,external:0,blocked:0,sockets:0,pageErrors:0,redirects:0,screenshots:0};
let phase='setup',browser,ctx,initialized=false;const keys=['year','month','day','hour'];
function check(id,ok){phase=id;if(!ok)throw new Error('check');receipt.checks++;}
const git=(...args)=>execFileSync('git',args,{cwd:source,encoding:'utf8'}).trim();
async function get(path){const r=await fetch(base+path,{redirect:'error'});check('http_get',r.status===200);return Buffer.from(await r.arrayBuffer());}
async function run(entry,day){
 const start=receipt.posts,value='2000-01-'+String(day).padStart(2,'0')+'T12:00:00+08:00';let chart,scenario,browserSeen=0,expectedPaths=[];
 ctx=await browser.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:390,height:844},serviceWorkers:'block'});
 await ctx.routeWebSocket('**/*',ws=>{receipt.sockets++;ws.close();});
 await ctx.route('**/*',async route=>{const req=route.request(),u=new URL(req.url()),meth=req.method();try{
   if(['data:','blob:'].includes(u.protocol))return await route.continue();
   if(u.origin!==base){receipt.external++;return await route.abort();}
   if(meth==='GET'||meth==='HEAD'){
    if(u.pathname.startsWith('/api/')&&u.pathname!==A){receipt.blocked++;return await route.abort();}
   }else{
    const b=req.postDataJSON();
    if(meth!=='POST'||u.search||![E,S].includes(u.pathname)||expectedPaths.includes(u.pathname)||
       b.input?.value!==value||b.input.strength_variant!=='ditiansui-root-visibility-v1'||b.input.zone!=='Asia/Shanghai'||
       (u.pathname===E?(b.domain!=='bazi'||b.variant!=='ziping-structural-v1'||b.mode!=='production'||b.explain!==false||Object.keys(b.input).length!==3):
        (b.scenario_id!=='bazi-profile'||!Number.isInteger(b.input.target_year)||Object.keys(b.input).length!==4))){receipt.blocked++;return await route.abort();}
    expectedPaths.push(u.pathname);receipt.posts++;
   }
   const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:45000});
   if(r.status()>=300&&r.status()<400&&r.headers().location){receipt.redirects++;return await route.abort();}
   if(meth==='POST'){if(r.status()!==200){receipt.blocked++;}else{receipt.upstream200++;const b=await r.json();if(u.pathname===E)chart=b;else scenario=b;}}
   await route.fulfill({response:r});
 }catch{receipt.blocked++;try{await route.abort();}catch{}}});
 const p=await ctx.newPage();p.on('pageerror',()=>receipt.pageErrors++);
 p.on('response',r=>{if([E,S].includes(new URL(r.url()).pathname)&&r.status()===200){browserSeen++;receipt.browser200++;}});
 if(entry==='professional'){await p.goto(base+'/bazi');await p.getByRole('link',{name:'进入真实八字排盘',exact:true}).click();}
 else await p.goto(base+'/bazi-profile');
 await p.getByRole('button',{name:'填入示例',exact:true}).click();if(day!==7)await p.locator('.birth-date-row select').nth(2).selectOption(String(day));
 await p.getByRole('button',{name:'生成基础档案',exact:true}).click();
 const table=p.getByRole('table',{name:'四柱基础速览'});await table.waitFor();
 const end=Date.now()+45000;while((!chart||!scenario||browserSeen!==2)&&Date.now()<end)await new Promise(r=>setTimeout(r,100));
 check('real_envelope',chart?.domain==='bazi'&&chart?.mode==='production'&&chart?.deterministic===true&&chart?.explanation_status==='disabled'&&scenario?.scenario_id==='bazi-profile'&&scenario?.status==='production'&&scenario?.deterministic===true&&browserSeen===2);
 const facts=chart.chart.strength_factors?.hidden_to_visible;
 check('real_fact',chart.chart.strength_factors.factor_variant==='ditiansui-root-visibility-v1'&&facts?.day_stem_excluded===true&&facts?.siling_proven===false&&Array.isArray(facts.positions));
 check('same_scenario_positions',JSON.stringify(scenario.result.strength_factors.hidden_to_visible)===JSON.stringify(facts));
 if(baseline){
  check('old_no_matrix',await p.getByTestId('bazi-hidden-visibility').count()===0);
  const detail=p.locator('.bazi-strength-observations details').first();await detail.locator(':scope > summary').click();
  check('old_count_only',await detail.getByText('藏干在其他天干同字显现：',{exact:false}).isVisible()&& (await detail.innerText()).includes(facts.positions.length+' 处'));
  await detail.scrollIntoViewIfNeeded();await p.screenshot({path:join(out,entry+'.png'),animations:'disabled'});receipt.screenshots++;
 }else{
  const panel=p.getByTestId('bazi-hidden-visibility');await panel.waitFor();
  check('count_title',(await panel.locator('summary').innerText()).includes(facts.positions.length+' 处'));
  const summary=panel.locator('summary');await summary.focus();await p.keyboard.press('Enter');check('keyboard_open',await panel.evaluate(el=>el.open));
  const rows=panel.locator('tbody tr');check('rows_exact',await rows.count()===facts.positions.length);
  for(const [i,r] of facts.positions.entries()){
   const row=rows.nth(i);check('row_exact',await row.getAttribute('data-hidden-pillar')===r.hidden_pillar&&await row.getAttribute('data-hidden-stem')===r.hidden_stem&&(await row.locator('th').innerText()).includes(r.branch+'藏'+r.hidden_stem));receipt.rows++;
   for(const key of keys){const cell=row.locator('[data-visible-pillar="'+key+'"]'),state=key==='day'?'excluded':r.visible_pillars.includes(key)?'present':'not-listed';
    check('cell_exact',await cell.getAttribute('data-state')===state&&await cell.innerText()===(state==='excluded'?'不参与':state==='present'?'显'+r.hidden_stem:'未列'));
    if(state==='excluded')receipt.dayExcluded++;if(state==='present')receipt.positions++;
   }
  }
  for(const theme of ['night','paper']){
   if(await p.locator('html').getAttribute('data-theme')!==theme)await p.getByRole('button',{name:/切换为(米白宣纸|深青夜景)主题/}).click();
   for(const width of [360,390,1280]){await p.setViewportSize({width,height:844});check('layout',await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));receipt.layouts++;}
   if(theme==='night'){await p.setViewportSize({width:390,height:844});await panel.scrollIntoViewIfNeeded();await p.screenshot({path:join(out,entry+'.png'),animations:'disabled'});receipt.screenshots++;}
  }
  await summary.focus();await p.keyboard.press('Enter');check('keyboard_close',!(await panel.evaluate(el=>el.open)));check('no_extra_request',receipt.posts===start+2);
 }
 check('route_same',new URL(p.url()).pathname==='/bazi-profile'&&new URL(p.url()).search==='');await ctx.close();ctx=null;
}
try{
 check('loopback',/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(base));check('paths',isAbsolute(out)&&isAbsolute(source)&&isAbsolute(executablePath)&&/^[a-f0-9]{40}$/.test(expected));
 check('source_exact',git('rev-parse','HEAD')===expected&&git('status','--porcelain','--untracked-files=no')==='');receipt.sourceExact=true;
 await mkdir(out,{mode:0o700});initialized=true;check('AI_before',JSON.parse((await get(A)).toString()).ai_enabled===false);
 const actual=await get('/'),local=await readFile(join(web,'dist/index.html'));check('static',actual.equals(local));for(const match of local.toString().matchAll(/(?:src|href)=["'](\/assets\/[^"']+)["']/g))check('asset_exact',(await get(match[1])).equals(await readFile(join(web,'dist',match[1].slice(1)))));receipt.staticExact=true;
 const {chromium}=createRequire(join(web,'package.json'))('playwright');browser=await chromium.launch({executablePath,headless:true,args:['--no-sandbox','--disable-background-networking','--no-proxy-server']});
 await run('professional',7);await run('life',8);
 check('AI_after',JSON.parse((await get(A)).toString()).ai_enabled===false);
 check('counts',receipt.posts===4&&receipt.upstream200===4&&receipt.browser200===4&&receipt.screenshots===2&&(baseline?receipt.rows===0:receipt.rows>0&&receipt.dayExcluded===receipt.rows&&receipt.positions>0&&receipt.layouts===12));
 check('zero_guards',['external','blocked','sockets','pageErrors','redirects'].every(k=>receipt[k]===0));receipt.success=true;
}catch(e){receipt.failure=phase;receipt.failureType=e?.name==='TimeoutError'?'timeout':'verification';console.error(receipt.failureType,phase);}
finally{await ctx?.close();await browser?.close();}
if(initialized)await writeFile(join(out,'summary.json'),JSON.stringify(receipt,null,2)+'\n',{mode:0o600,flag:'wx'});
console.log(JSON.stringify(receipt));if(!receipt.success)process.exitCode=1;
