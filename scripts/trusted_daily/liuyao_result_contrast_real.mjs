// Exact static real application + genuine reviewed loopback backend. Fixed
// non-personal public chart input only; no provider; no raw response exports.
import { mkdir, readdir, readFile, writeFile, stat, realpath } from 'node:fs/promises';
import { isAbsolute, resolve, join } from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { get as httpGet } from 'node:http';
const base=process.env.AUDIT_BASE_URL,out=process.env.AUDIT_OUTPUT_DIR,source=process.env.AUDIT_SOURCE_DIR,expected=process.env.AUDIT_EXPECTED_SHA;
const web=resolve(process.env.PLAYWRIGHT_MODULE_DIR||process.cwd()),chromiumPath=process.env.PROTOTYPE_CHROMIUM,S='/api/v1/ai/status',E='/api/v1/public/execute';
const result={schema:'tianji-liuyao-result-contrast-real-v1',success:false,checks:0,sourceExact:false,staticExact:false,aiBeforeFalse:false,aiAfterFalse:false,layouts:0,contrastChecks:0,minimumContrast:null,allowedPosts:0,upstream200:0,browser200:0,sourceMatches:0,noData:0,external:0,blocked:0,ws:0,redirects:0,pageErrors:0,screenshots:0};
let phase='setup',browser,ctx,initialized=false;process.umask(0o077);
function check(id,v){phase=id;if(v!==true)throw new Error('verification');result.checks++;}
const git=(...args)=>execFileSync('git',args,{cwd:source,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
const eq=(a,b)=>a&&typeof a==='object'&&Object.keys(a).sort().join(',')===Object.keys(b).sort().join(',')&&Object.entries(b).every(([k,v])=>v&&typeof v==='object'?eq(a[k],v):a[k]===v);
async function get(path){const u=new URL(path,base);if(u.origin!==base)throw new Error('origin');return new Promise((ok,no)=>{const req=httpGet(u,r=>{let n=0;const p=[];r.on('data',b=>{n+=b.length;if(n>32*1024*1024)req.destroy(new Error('size'));else p.push(b);});r.on('end',()=>ok({status:r.statusCode,body:Buffer.concat(p)}));r.on('error',no);});req.on('error',no);req.setTimeout(15000,()=>req.destroy(new Error('timeout')));});}
async function ai(tag){const r=await get(S);check(tag+'_ai_disabled',r.status===200&&JSON.parse(r.body.toString()).ai_enabled===false);result[tag==='before'?'aiBeforeFalse':'aiAfterFalse']=true;}
async function staticProof(){const local=await readFile(join(web,'dist/index.html')),html=local.toString('utf8'),actual=await get('/');check('static_root',actual.status===200&&actual.body.equals(local)&&!html.includes('/@vite/client')&&!html.includes('/@react-refresh'));const paths=[...new Set([...html.matchAll(/(?:src|href)=["'](\/assets\/[^"']+)["']/g)].map(m=>m[1]))];check('static_assets',paths.some(x=>x.endsWith('.js'))&&paths.some(x=>x.endsWith('.css')));for(const p of paths){check('safe_asset_path',/^\/assets\/[A-Za-z0-9_.-]+$/.test(p));const r=await get(p);check('static_asset_exact',r.status===200&&r.body.equals(await readFile(join(web,'dist',p.slice(1)))));}result.staticExact=true;}
async function wait(id,pred,timeout=20000){const end=Date.now()+timeout;while(Date.now()<end){if(await pred()){check(id,true);return;}await new Promise(r=>setTimeout(r,50));}check(id,false);}
async function paint(p){await p.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});}
const value='2000-01-07T12:00:00+08:00',values=[9,7,7,7,7,7],labels=['初爻','二爻','三爻','四爻','五爻','上爻'];
const payload={domain:'liuyao',variant:'jingfang-eight-palaces-v1',input:{value,yao_values:values},explain:false,mode:'production'};
const href='/liuyao/result?'+new URLSearchParams({value,yao_values:values.join(',')});
const selectors=['.dual-core h2','.dual-core-body p','.dual-professional-title','.dual-professional-summary','.dual-professional-hint','.live-summary-grid strong','.live-summary-grid small','.live-summary-grid span','.live-lines .live-line > span','.live-lines .live-line > strong','.live-section h2','.live-evidence strong','.live-evidence blockquote','.live-evidence>div>span','.live-rule strong','.live-rule p','.live-muted','.dual-professional-body ol li','.dual-professional-body ol li span','.live-limit','.live-warning','.live-result-head p','.question-classical-report header .eyebrow','.question-classical-report header small','.question-classic-grid article>span','.question-classic-grid h4','.question-classic-grid strong','.question-classic-grid blockquote','.question-classic-grid article>small','.question-moving-classics blockquote strong','.question-moving-classics blockquote p','.question-moving-classics>p','.question-classical-limit','.liuyao-input-facts p'];
async function contrast(report){return report.evaluate((el,selectors)=>{const parse=s=>s.match(/[\d.]+/g).map(Number),lum=a=>a.slice(0,3).map(v=>(v/=255)<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((v,c,i)=>v+c*[.2126,.7152,.0722][i],0);return selectors.flatMap(sel=>[...el.querySelectorAll(sel)].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&e.textContent?.trim()}).map(e=>{const stack=[];let p=e;while(p){const c=parse(getComputedStyle(p).backgroundColor);stack.push(c);if((c[3]??1)===1)break;p=p.parentElement;}let bg=[255,255,255];for(const c of stack.reverse()){const a=c[3]??1;bg=bg.map((v,i)=>v*(1-a)+c[i]*a);}const a=lum(bg),b=lum(parse(getComputedStyle(e).color));return {sel,ratio:(Math.max(a,b)+.05)/(Math.min(a,b)+.05)};}));},selectors);}
async function run(kind){
 const tag=kind,c=(id,v)=>check(tag+'_'+id,v);let row=null;
 ctx=await browser.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:390,height:844},serviceWorkers:'block',acceptDownloads:false});
 await ctx.routeWebSocket('**/*',s=>{result.ws++;s.close();});
 await ctx.route('**/*',async route=>{const req=route.request(),u=new URL(req.url());try{
  if(['data:','blob:'].includes(u.protocol))return await route.continue();
  if(u.origin!==base){result.external++;return await route.abort();}
  if(['GET','HEAD'].includes(req.method())){if(u.pathname.startsWith('/api/')&&u.pathname!==S){result.blocked++;return await route.abort();}const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:20000});if(r.status()>=300&&r.status()<400&&r.headers().location){result.redirects++;return await route.abort();}return await route.fulfill({response:r});}
  if(row||req.method()!=='POST'||u.pathname!==E||u.search||!eq(req.postDataJSON(),payload)){result.blocked++;return await route.abort();}
  row={request:req,body:null,browser:false,delivered:false};result.allowedPosts++;const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:30000});if(r.status()===200){row.body=await r.json();result.upstream200++;}else if(r.status()>=300&&r.status()<400&&r.headers().location){result.redirects++;return await route.abort();}await route.fulfill({response:r});row.delivered=true;
 }catch{result.blocked++;try{await route.abort();}catch{}}});
 const p=await ctx.newPage();p.on('pageerror',()=>result.pageErrors++);p.on('response',r=>{if(row&&r.request()===row.request&&r.status()===200&&!row.browser){row.browser=true;result.browser200++;}});
 const report=p.locator('.liuyao-live-report');
 try{
  if(kind==='ask'){
   await p.goto(base+'/ask',{waitUntil:'domcontentloaded'});await p.locator('.question-workspace textarea').fill('公开合成测试事项');await p.getByLabel('起卦日期',{exact:true}).fill('2000-01-07');await p.getByLabel('起卦时间',{exact:true}).fill('12:00');for(let i=0;i<6;i++)await p.getByLabel(labels[i]+'结果',{exact:true}).selectOption(String(values[i]));c('no_eager',!row);await p.getByRole('button',{name:'开始推演'}).click();
  }else if(kind==='professional_home'){
   await p.goto(base+'/liuyao',{waitUntil:'domcontentloaded'});await p.locator('#field-date').fill('2000-01-07');await p.locator('#field-time').fill('12:00');for(let i=0;i<6;i++)await p.locator('#line-'+i).selectOption(String(values[i]));c('no_eager',!row);await p.getByRole('button',{name:'确认资料'}).click();
  }else await p.goto(base+href,{waitUntil:'domcontentloaded'});
  await wait(tag+'_report',async()=>!!row?.body&&row.browser&&row.delivered&&await report.isVisible());
  const data=row.body,core=report.getByTestId('core-interpretation');
  c('deterministic',data.domain==='liuyao'&&data.deterministic===true&&data.mode==='production'&&data.explanation_status==='disabled');
  c('source_chart',typeof data.chart?.original?.name==='string'&&typeof data.chart?.changed?.name==='string'&&data.chart.lines.length===6&&(await core.innerText()).includes(data.chart.original.name)&&(await core.innerText()).includes(data.chart.changed.name));result.sourceMatches++;
  const toggle=report.getByTestId('dual-layer-toggle'),switcher=p.getByRole('button',{name:/切换为(米白宣纸|深青夜景)主题/});
  for(const theme of ['night','paper']){
   if(await p.locator('html').getAttribute('data-theme')!==theme)await switcher.click();c('theme',await p.locator('html').getAttribute('data-theme')===theme);
   for(const mode of ['public','pro']){
    await toggle.getByRole('tab',{name:mode==='public'?'大众解读':'专业详解',exact:true}).click();c('mode',await toggle.getAttribute('data-mode')===mode);
    for(const width of [360,390,1280]){
     await p.setViewportSize({width,height:width===360?800:844});await paint(p);c('geometry',await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));result.layouts++;
     const rows=await contrast(report);c('core_present',rows.filter(x=>x.sel==='.dual-core-body p').length>=3);c('line_present',rows.some(x=>x.sel==='.live-lines .live-line > strong'));if(mode==='pro'&&data.chart.zhouyi_classic?.scope==='verbatim_classical_excerpts_only')c('classical_present',rows.some(x=>x.sel==='.question-classic-grid blockquote'));
     for(const r of rows){c('contrast_'+r.sel,r.ratio>=4.5);result.minimumContrast=Math.min(result.minimumContrast??r.ratio,r.ratio);result.contrastChecks++;}
     c('same_chart',(await core.innerText()).includes(data.chart.original.name)&&(await core.innerText()).includes(data.chart.changed.name));
     if(theme==='night'&&mode==='public'&&width===390){await core.screenshot({path:join(out,tag+'.png'),animations:'disabled'});result.screenshots++;}
    }
   }
  }
  c('one_post',row.browser&&row.delivered);
  if(kind==='professional_detail'){await p.goto(base+'/liuyao/result?value=bad',{waitUntil:'domcontentloaded'});await p.getByRole('alert').waitFor();c('invalid_no_report',await report.count()===0);result.noData++;await p.goto(base+'/liuyao/result',{waitUntil:'domcontentloaded'});await p.getByText('静态视觉示例：时间与干支为展示资料，未进行真实排盘。').waitFor();c('sample_not_report',await report.count()===0);result.noData++;}
 }finally{await ctx.close();ctx=null;}
}
try{
 check('loopback',typeof base==='string'&&/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(base)&&Number(new URL(base).port)<=65535);
 check('paths',typeof source==='string'&&isAbsolute(source)&&typeof out==='string'&&isAbsolute(out)&&resolve(out)===out&&out!=='/');
 check('expected_source',typeof expected==='string'&&/^[a-f0-9]{40}$/.test(expected));check('source_exact',git('rev-parse','HEAD')===expected&&git('status','--porcelain','--untracked-files=no')==='');result.sourceExact=true;
 check('chromium',typeof chromiumPath==='string'&&isAbsolute(chromiumPath)&&(await stat(chromiumPath)).isFile());
 await mkdir(out,{mode:0o700});check('fresh_output',(await readdir(out)).length===0&&await realpath(out)===out);initialized=true;await ai('before');await staticProof();
 const {chromium}=createRequire(join(web,'package.json'))('playwright');browser=await chromium.launch({executablePath:chromiumPath,headless:true,args:['--no-sandbox','--disable-background-networking','--no-proxy-server','--mute-audio']});
 for(const kind of ['ask','professional_home','professional_detail'])await run(kind);
 await ai('after');check('expected_counts',result.layouts===36&&result.sourceMatches===3&&result.allowedPosts===3&&result.upstream200===3&&result.browser200===3&&result.noData===2&&result.screenshots===3&&result.contrastChecks>0);
 check('zero_guards',['external','blocked','ws','redirects','pageErrors'].every(k=>result[k]===0));result.minimumContrast=Math.round(result.minimumContrast*100)/100;result.success=true;
}catch(e){result.failure=phase;result.failureType=e?.name==='TimeoutError'?'timeout':'verification_or_runtime';}
finally{try{await ctx?.close();}catch{result.success=false;}try{await browser?.close();}catch{result.success=false;}}
if(initialized)await writeFile(join(out,'summary.json'),JSON.stringify(result,null,2)+'\n',{mode:0o600,flag:'wx'});
console.log('LIUYAO_RESULT_CONTRAST_REAL_SUMMARY',JSON.stringify(result));if(!result.success)process.exitCode=1;
