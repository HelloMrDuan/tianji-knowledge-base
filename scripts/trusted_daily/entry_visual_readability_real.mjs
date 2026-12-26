// Exact real static app, local trusted backend health only; NO calculation,
// no storage edits, no personal profile, no external requests or providers.
import { mkdir, readdir, readFile, writeFile, stat, realpath } from 'node:fs/promises';
import { isAbsolute, resolve, join } from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { get as httpGet } from 'node:http';
const base=process.env.AUDIT_BASE_URL,out=process.env.AUDIT_OUTPUT_DIR,source=process.env.AUDIT_SOURCE_DIR,expected=process.env.AUDIT_EXPECTED_SHA;
const web=resolve(process.env.PLAYWRIGHT_MODULE_DIR||process.cwd()),chromiumPath=process.env.PROTOTYPE_CHROMIUM,S='/api/v1/ai/status';
const result={schema:'tianji-entry-visual-readability-real-v1',success:false,checks:0,sourceExact:false,staticExact:false,aiBeforeFalse:false,aiAfterFalse:false,layouts:0,baziFirstField:0,baziDesktop:0,contrastChecks:0,minimumContrast:null,targets:0,posts:0,external:0,blocked:0,ws:0,redirects:0,pageErrors:0,screenshots:0};
let phase='setup',browser,ctx,initialized=false;process.umask(0o077);
function check(id,v){phase=id;if(v!==true)throw new Error('verification');result.checks++;}
const git=(...args)=>execFileSync('git',args,{cwd:source,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
async function get(path){const u=new URL(path,base);if(u.origin!==base)throw new Error('origin');return new Promise((ok,no)=>{const req=httpGet(u,r=>{let n=0;const p=[];r.on('data',b=>{n+=b.length;if(n>32*1024*1024)req.destroy(new Error('size'));else p.push(b);});r.on('end',()=>ok({status:r.statusCode,body:Buffer.concat(p)}));r.on('error',no);});req.on('error',no);req.setTimeout(15000,()=>req.destroy(new Error('timeout')));});}
async function ai(tag){const r=await get(S);check(tag+'_ai_disabled',r.status===200&&JSON.parse(r.body.toString()).ai_enabled===false);result[tag==='before'?'aiBeforeFalse':'aiAfterFalse']=true;}
async function staticProof(){const local=await readFile(join(web,'dist/index.html')),html=local.toString('utf8'),actual=await get('/');check('static_root',actual.status===200&&actual.body.equals(local)&&!html.includes('/@vite/client')&&!html.includes('/@react-refresh'));const paths=[...new Set([...html.matchAll(/(?:src|href)=["'](\/assets\/[^"']+)["']/g)].map(m=>m[1]))];check('static_assets',paths.some(x=>x.endsWith('.js'))&&paths.some(x=>x.endsWith('.css')));for(const p of paths){check('safe_asset_path',/^\/assets\/[A-Za-z0-9_.-]+$/.test(p));const r=await get(p);check('static_asset_exact',r.status===200&&r.body.equals(await readFile(join(web,'dist',p.slice(1)))));}result.staticExact=true;}
async function paint(p){await p.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});}
async function fontContrast(loc,pseudo=null){return loc.evaluate((el,pseudo)=>{const parse=s=>s.match(/[\d.]+/g).map(Number),stack=[];for(let p=el;p;p=p.parentElement)stack.push(parse(getComputedStyle(p).backgroundColor));let bg=[255,255,255];for(const row of stack.reverse())bg=bg.map((v,i)=>v*(1-(row[3]??1))+row[i]*(row[3]??1));const style=getComputedStyle(el,pseudo),raw=parse(style.color),alpha=(raw[3]??1)*Number(style.opacity),fg=bg.map((v,i)=>v*(1-alpha)+raw[i]*alpha);const lum=a=>a.slice(0,3).map(v=>(v/=255)<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((v,c,i)=>v+c*[.2126,.7152,.0722][i],0);const a=lum(bg),b=lum(fg);return {font:parseFloat(style.fontSize),ratio:(Math.max(a,b)+.05)/(Math.min(a,b)+.05)};},pseudo);}
async function run(theme,width){
 const height=width===360?800:width===390?844:900,label=theme+'_'+width,c=(id,v)=>check(label+'_'+id,v);
 ctx=await browser.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width,height},serviceWorkers:'block',acceptDownloads:false});
 await ctx.addInitScript(t=>localStorage.setItem('tianji.theme',t),theme);
 c('ws_guard',typeof ctx.routeWebSocket==='function');await ctx.routeWebSocket('**/*',s=>{result.ws++;s.close();});
 await ctx.route('**/*',async route=>{const req=route.request(),u=new URL(req.url());try{
   if(['data:','blob:'].includes(u.protocol))return await route.continue();
   if(u.origin!==base){result.external++;return await route.abort();}
   if(req.method()==='POST')result.posts++;
   if(!['GET','HEAD'].includes(req.method())||(u.pathname.startsWith('/api/')&&u.pathname!==S)){result.blocked++;return await route.abort();}
   const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:20000});if(r.status()>=300&&r.status()<400&&r.headers().location){result.redirects++;return await route.abort();}
   return await route.fulfill({response:r});
 }catch{result.blocked++;try{await route.abort();}catch{}}});
 const p=await ctx.newPage();p.on('pageerror',()=>result.pageErrors++);
 const open=async path=>{await p.goto(base+path,{waitUntil:'domcontentloaded'});await p.locator('main h1').first().waitFor({timeout:15000});await paint(p);c('theme',await p.locator('html').getAttribute('data-theme')===theme);c('geometry',await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));result.layouts++;};
 const target=async (id,e)=>{const r=await e.boundingBox();c(id,!!r&&r.width>=44&&r.height>=44);result.targets++;};
 const contrast=async(id,loc,pseudo=null)=>{const r=await fontContrast(loc,pseudo);c(id,Number.isFinite(r.ratio)&&r.ratio>=4.5&&r.font>=13);result.minimumContrast=Math.min(result.minimumContrast??r.ratio,r.ratio);result.contrastChecks++;};
 try{
  await open('/bazi-profile');
  const field=p.locator('.birth-date-row select').first();await target('birth_selector',field);
  const box=await field.boundingBox();if(width<=390){const n=await p.locator('.mobile-bottom-nav').boundingBox();c('full_first_field',box.y+box.height<=n.y&&await field.evaluate(e=>{const r=e.getBoundingClientRect();return e===document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)}));result.baziFirstField++;}
  else{const f=await p.locator('.bazi-input-card').boundingBox(),a=await p.locator('.bazi-boundary-card').boundingBox();c('desktop_columns',f.y===a.y&&f.x<a.x);result.baziDesktop++;}
  c('intro',await p.locator('.bazi-profile-hero p').isVisible()&&(await p.locator('.bazi-profile-hero p').innerText()).includes('不会提前生成断语'));
  c('scope',await p.locator('.bazi-scope-card').isVisible()&&(await p.locator('.bazi-scope-card').innerText()).includes('现在真实可用'));
  for(const name of ['填入示例','保存资料','清除本机资料','清除全部本机资料'])await target('profile_action',p.getByRole('button',{name,exact:true}));
  c('no_stored_birth',await p.evaluate(()=>localStorage.getItem('tianji.profile.birth.v1')===null));
  if(theme==='night'&&width===360){await p.screenshot({path:join(out,'bazi-visible.png'),animations:'disabled'});result.screenshots++;}
  await open('/dream-culture');
  const privacy=p.locator('.dream-culture-form-bottom > span'),boundary=p.locator('.dream-culture-aside p');
  c('privacy_retained',(await privacy.innerText()).includes('内容仅用于本次查阅，不在本站保存'));c('boundary_retained',await boundary.count()===2&&(await boundary.last().innerText()).includes('并非对个人未来的判断'));
  for(const loc of [privacy,...await boundary.all(),p.locator('.dream-culture-form label'),p.locator('.dream-culture-example span')])await contrast('dream_contrast',loc);
  await contrast('dream_placeholder',p.locator('.dream-culture-form textarea'),'::placeholder');
  await target('dream_example',p.getByRole('button',{name:'填入多场景示例'}));
  if(theme==='night'&&width===390){await p.locator('.dream-culture-layout').screenshot({path:join(out,'dream-readability.png'),animations:'disabled'});result.screenshots++;}
  await open('/yearly-structure');
  const loc=p.getByLabel('所属大运',{exact:true});for(const name of ['三命通会','神峰通考'])await target('yearly_method',loc.getByRole('tab',{name,exact:true}));for(const name of ['男','女'])await target('yearly_role',loc.getByRole('button',{name,exact:true}));
  c('role_scope',(await loc.innerText()).includes('口径只用于本次请求，不保存'));
  if(theme==='night'&&width===390){await loc.screenshot({path:join(out,'dayun-controls.png'),animations:'disabled'});result.screenshots++;}
  c('no_profile',await p.evaluate(()=>localStorage.getItem('tianji.profile.birth.v1')===null));
 }finally{await ctx.close();ctx=null;}
}
try{
 check('loopback',typeof base==='string'&&/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(base)&&Number(new URL(base).port)<=65535);
 check('paths',typeof source==='string'&&isAbsolute(source)&&typeof out==='string'&&isAbsolute(out)&&resolve(out)===out&&out!=='/');
 check('expected_source',typeof expected==='string'&&/^[a-f0-9]{40}$/.test(expected));check('source_exact',git('rev-parse','HEAD')===expected&&git('status','--porcelain','--untracked-files=no')==='');result.sourceExact=true;
 check('chromium',typeof chromiumPath==='string'&&isAbsolute(chromiumPath)&&(await stat(chromiumPath)).isFile());
 await mkdir(out,{mode:0o700});check('fresh_output',(await readdir(out)).length===0&&await realpath(out)===out);initialized=true;
 await ai('before');await staticProof();const {chromium}=createRequire(join(web,'package.json'))('playwright');browser=await chromium.launch({executablePath:chromiumPath,headless:true,args:['--no-sandbox','--disable-background-networking','--no-proxy-server','--mute-audio']});
 for(const theme of ['night','paper'])for(const width of [360,390,1280])await run(theme,width);
 await ai('after');check('expected_counts',result.layouts===18&&result.baziFirstField===4&&result.baziDesktop===2&&result.contrastChecks===36&&result.targets===60&&result.screenshots===3);
 check('zero_guards',['posts','external','blocked','ws','redirects','pageErrors'].every(k=>result[k]===0));result.minimumContrast=Math.round(result.minimumContrast*100)/100;result.success=true;
}catch(e){result.failure=phase;result.failureType=e?.name==='TimeoutError'?'timeout':'verification_or_runtime';}
finally{try{await ctx?.close();}catch{result.success=false;}try{await browser?.close();}catch{result.success=false;}}
if(initialized)await writeFile(join(out,'summary.json'),JSON.stringify(result,null,2)+'\n',{mode:0o600,flag:'wx'});
console.log('ENTRY_VISUAL_READABILITY_REAL_SUMMARY',JSON.stringify(result));if(!result.success)process.exitCode=1;
