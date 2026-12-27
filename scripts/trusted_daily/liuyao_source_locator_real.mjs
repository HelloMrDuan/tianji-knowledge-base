// Real public six-line API, built static site, loopback only. No raw response export.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, join, isAbsolute } from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
const base=process.env.AUDIT_BASE_URL, out=process.env.AUDIT_OUTPUT_DIR, source=process.env.AUDIT_SOURCE_DIR,
 web=resolve(process.env.PLAYWRIGHT_MODULE_DIR||process.cwd()), expected=process.env.AUDIT_EXPECTED_SHA,
 executablePath=process.env.PROTOTYPE_CHROMIUM, baseline=process.env.AUDIT_BASELINE==='1';
const E='/api/v1/public/execute', S='/api/v1/ai/status';
const receipt={schema:'liuyao-source-locator-real-v1',success:false,baseline,checks:0,sourceExact:false,staticExact:false,posts:0,http200:0,browser200:0,links:0,exactExcerpts:0,returns:0,layouts:0,external:0,blocked:0,sockets:0,pageErrors:0,redirects:0,screenshots:0};
let phase='setup', browser, ctx, initialized=false;
function check(id,ok){phase=id;if(!ok)throw new Error(id);receipt.checks++;}
const git=(...args)=>execFileSync('git',args,{cwd:source,encoding:'utf8'}).trim();
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const value='2000-01-07T12:00:00+08:00',labels=['初爻','二爻','三爻','四爻','五爻','上爻'];
async function get(path){const r=await fetch(base+path,{redirect:'error'});check('http_get',r.status===200);return Buffer.from(await r.arrayBuffer());}
async function run(kind,values){
 const start=receipt.posts, href='/liuyao/result?'+new URLSearchParams({value,yao_values:values.join(',')});
 let body, seen=0;
 ctx=await browser.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:390,height:844},serviceWorkers:'block'});
 await ctx.routeWebSocket('**/*',ws=>{receipt.sockets++;ws.close();});
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());
  try{
   if(['data:','blob:'].includes(u.protocol))return await route.continue();
   if(u.origin!==base){receipt.external++;return await route.abort();}
   const meth=req.method();
   if(meth==='GET'||meth==='HEAD'){
    if(u.pathname.startsWith('/api/')&&u.pathname!==S){receipt.blocked++;return await route.abort();}
   }else{
    const b=req.postDataJSON();
    if(meth!=='POST'||u.pathname!==E||u.search||receipt.posts!==start||
      b.domain!=='liuyao'||b.variant!=='jingfang-eight-palaces-v1'||b.explain!==false||b.mode!=='production'||
      !same(b.input,{value,yao_values:values})){receipt.blocked++;return await route.abort();}
    receipt.posts++;
   }
   const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:30000});
   if(r.status()>=300&&r.status()<400&&r.headers().location){receipt.redirects++;return await route.abort();}
   if(meth==='POST'){if(r.status()===200){receipt.http200++;body=await r.json();}else receipt.blocked++;}
   await route.fulfill({response:r});
  }catch{receipt.blocked++;try{await route.abort();}catch{}}
 });
 const p=await ctx.newPage();p.on('pageerror',()=>receipt.pageErrors++);
 p.on('response',r=>{if(new URL(r.url()).pathname===E&&r.status()===200){receipt.browser200++;seen++;}});
 if(kind==='ask'){
  await p.goto(base+'/ask');await p.locator('.question-workspace textarea').fill('公开合成事项');
  await p.getByLabel('起卦日期',{exact:true}).fill('2000-01-07');await p.getByLabel('起卦时间',{exact:true}).fill('12:00');
  for(let i=0;i<6;i++)await p.getByLabel(labels[i]+'结果',{exact:true}).selectOption(String(values[i]));
  await p.getByRole('button',{name:'开始推演'}).click();
 }else if(kind==='home'){
  await p.goto(base+'/liuyao');await p.locator('#field-date').fill('2000-01-07');await p.locator('#field-time').fill('12:00');
  for(let i=0;i<6;i++)await p.locator('#line-'+i).selectOption(String(values[i]));
  await p.getByRole('button',{name:'确认资料'}).click();
 }else await p.goto(base+href);
 const report=p.locator('.liuyao-live-report');await report.waitFor();
 check('actual_response',body&&seen===1&&body.domain==='liuyao'&&body.deterministic===true&&body.mode==='production'&&body.explanation_status==='disabled');
 const c=body.chart.zhouyi_classic, moves=values.flatMap((v,i)=>[6,9].includes(v)?[i+1]:[]);
 check('actual_bound_excerpts',c?.scope==='verbatim_classical_excerpts_only'&&c.source_level==='L0-public-domain-classic'&&c.personal_prediction===false&&c.original.number===body.chart.original.number&&c.changed.number===body.chart.changed.number&&same(c.original.moving_line_texts.map(r=>r.line),moves));
 const links=[['original-judgment',c.original.judgment],['original-image',c.original.image],['changed-judgment',c.changed.judgment],...c.original.moving_line_texts.map(r=>['line-'+r.line,r.text])];
 if(baseline){
  check('old_no_direct_locator',await report.locator('[data-source-link]').count()===0);
  const details=report.locator('#question-classical-report').locator('..');
  check('old_detail_collapsed',!(await details.evaluate(el=>el.open)));
  await details.locator('summary').click();
  check('old_manual_read',await report.locator('.question-classic-grid article').first().getByText(c.original.judgment,{exact:true}).isVisible());
  await p.screenshot({path:join(out,kind+'.png')});receipt.screenshots++;
 }else{
  check('same_link_count',await report.locator('[data-source-link]').count()===links.length);
  const originalUrl=p.url(), originalInputs=await report.locator('.live-result-head').innerText();
  for(const [key,quote] of links){
   const btn=report.locator('[data-source-link="'+key+'"]'),target=report.locator('[data-source-target="'+key+'"]');
   check('touch_target',(await btn.boundingBox()).height>=44);
   await btn.focus();await p.keyboard.press('Enter');check('target_visible',await target.isVisible());receipt.links++;
   const actual=await target.evaluate(el=>{const copy=el.cloneNode(true);copy.querySelectorAll('button').forEach(b=>b.remove());return copy.textContent;});
   check('quote_exact',key.startsWith('line-')?actual.endsWith(quote):actual===quote);receipt.exactExcerpts++;
   check('active_focus',await target.evaluate(el=>document.activeElement===el&&el.dataset.sourceActive==='true'));
   check('viewport_target',await target.evaluate(el=>{const r=el.getBoundingClientRect();return r.top<innerHeight&&r.bottom>0;}));
   if(key==="original-judgment"){await p.screenshot({path:join(out,kind+'.png'),animations:'disabled'});receipt.screenshots++;}
   await target.getByRole('button',{name:'返回本次排盘'}).click();check('returned_origin',await btn.evaluate(el=>document.activeElement===el));
   check('unchanged_route_report',p.url()===originalUrl&&(await report.locator('.live-result-head').innerText())===originalInputs);
   receipt.returns++;
  }
  for(const width of [360,390,1280]){await p.setViewportSize({width,height:844});check('layout',await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));receipt.layouts++;}
 }
 check('single_real_post',receipt.posts===start+1);
 await ctx.close();ctx=null;
}
try{
 check('loopback',/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(base));
 check('paths',isAbsolute(out)&&isAbsolute(source)&&isAbsolute(executablePath)&&/^[a-f0-9]{40}$/.test(expected));
 check('source_exact',git('rev-parse','HEAD')===expected&&git('status','--porcelain','--untracked-files=no')==='');receipt.sourceExact=true;
 await mkdir(out,{mode:0o700});initialized=true;
 check('AI before',JSON.parse((await get(S)).toString()).ai_enabled===false);
 const actual=await get('/'),local=await readFile(join(web,'dist/index.html'));check('static',actual.equals(local));
 for(const match of local.toString().matchAll(/(?:src|href)=["'](\/assets\/[^"']+)["']/g))check('asset_exact',(await get(match[1])).equals(await readFile(join(web,'dist',match[1].slice(1)))));receipt.staticExact=true;
 const {chromium}=createRequire(join(web,'package.json'))('playwright');
 browser=await chromium.launch({executablePath,headless:true,args:['--no-sandbox','--disable-background-networking','--no-proxy-server']});
 await run('ask',[9,7,6,8,7,9]);await run('home',[7,7,7,7,7,7]);await run('detail',[9,9,9,9,9,9]);
 check('AI after',JSON.parse((await get(S)).toString()).ai_enabled===false);
 check('exact_http',receipt.posts===3&&receipt.http200===3&&receipt.browser200===3);
 check('zero_guards',['external','blocked','sockets','pageErrors','redirects'].every(k=>receipt[k]===0));
 check('counts',baseline?receipt.links===0:receipt.links===18&&receipt.returns===18&&receipt.exactExcerpts===18&&receipt.layouts===9);
 receipt.success=true;
}catch(e){receipt.failure=phase;receipt.failureType=e?.name==='TimeoutError'?'timeout':'verification';console.error(receipt.failureType, phase);}
finally{await ctx?.close();await browser?.close();}
if(initialized)await writeFile(join(out,'summary.json'),JSON.stringify(receipt,null,2)+'\n',{mode:0o600,flag:'wx'});
console.log(JSON.stringify(receipt));if(!receipt.success)process.exitCode=1;
