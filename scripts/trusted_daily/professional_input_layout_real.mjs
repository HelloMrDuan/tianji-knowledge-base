// Original trusted machine: four real input paths with fixed synthetic data; strict loopback and allowlist, no raw response exports.
import { mkdir, readdir, readFile, writeFile, stat, realpath } from 'node:fs/promises';
import { isAbsolute, resolve, join } from 'node:path';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { get as httpGet } from 'node:http';
const base=process.env.TIANJI_ZERO_BASE_URL, out=process.env.TIANJI_ZERO_OUTPUT_DIR;
const web=resolve(process.cwd()), chromiumPath=process.env.PROTOTYPE_CHROMIUM;
const S='/api/v1/ai/status', E='/api/v1/public/execute', C='/api/v1/scenarios/public';
const result={schema:'tianji-professional-input-layout-real-v1',success:false,checks:0,checkIds:[],statuses:[],browserStatuses:[],aiStatuses:[],aiFalse:[],external:0,blocked:0,sockets:0,pageErrors:0,redirects:0,allowedPosts:0,positiveAttempts:0,refusalAttempts:0,cases:0,screenshots:0,layouts:0,geometry:[],targets:0,localRejections:0};
let active='setup',browser,ctx,initialized=false,pending=null;process.umask(0o077);
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const keys=(a,b)=>a&&equal(Object.keys(a).sort(),Object.keys(b).sort())&&Object.keys(b).every(k=>typeof b[k]==='object'&&!Array.isArray(b[k])?keys(a[k],b[k]):equal(a[k],b[k]));
function check(id,v){active=id;if(v!==true)throw new Error('verification');result.checkIds.push(id);}
async function wait(id,pred,timeout=20000){const end=Date.now()+timeout;while(Date.now()<end){if(await pred()){check(id,true);return;}await new Promise(r=>setTimeout(r,50));}check(id,false);}
async function get(path){const u=new URL(path,base);if(u.origin!==base)throw new Error('origin');return new Promise((ok,no)=>{const req=httpGet(u,r=>{let size=0;const parts=[];r.on('data',b=>{size+=b.length;if(size>32*1024*1024)req.destroy(new Error('size'));else parts.push(b);});r.on('end',()=>ok({status:r.statusCode,body:Buffer.concat(parts)}));r.on('error',no);});req.on('error',no);req.setTimeout(15000,()=>req.destroy(new Error('timeout')));});}
async function ai(tag){const r=await get(S),f=JSON.parse(r.body.toString()).ai_enabled===false;result.aiStatuses.push(r.status);result.aiFalse.push(f);check(tag+'_ai_disabled',r.status===200&&f);}
async function staticProof(){const local=await readFile(join(web,'dist/index.html')),html=local.toString('utf8'),actual=await get('/');check('static_root',actual.status===200&&actual.body.equals(local)&&!html.includes('/@vite/client'));const paths=[...new Set([...html.matchAll(/(?:src|href)=["'](\/assets\/[^"']+)["']/g)].map(m=>m[1]))];check('static_js_css',paths.some(x=>x.endsWith('.js'))&&paths.some(x=>x.endsWith('.css')));for(const [i,p] of paths.entries()){const r=await get(p);check('static_asset_'+i,r.status===200&&r.body.equals(await readFile(join(web,'dist',p.slice(1)))));}result.staticIndexSha256=createHash('sha256').update(local).digest('hex');}
const localKey='tianji.profile.birth.v1';
const paths=[{id:'bazi-profile',scope:'.bazi-input-card',first:'[role=tab]',max:1150},{id:'ziwei',scope:'.entry-workspace',first:'#field-calendar',max:1050},{id:'qimen',scope:'.entry-workspace',first:'#field-date',max:880},{id:'liuren',scope:'.entry-workspace',first:'#field-date',max:880}];
const rows=[
 {id:'ziwei',variant:'quanshu-lunar-iztro-mutagen-v1',input:{value:'1996-05-18T09:30:00+08:00',year_boundary:'lunar-new-year'}},
 {id:'qimen',variant:'qfdk-exact-term-midnight-v2',input:{value:'2026-10-03T09:30:00+08:00'}},
 {id:'liuren',variant:'daquan-nine-methods-lodged-stems-v1',input:{value:'2026-10-03T09:30:00+08:00'}}
];
const bodyFor=r=>({domain:r.id,variant:r.variant,input:r.input,explain:false,mode:'production'});
const plans=[];let completed=[];
try{
 check('loopback',typeof base==='string'&&/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(base)&&Number(new URL(base).port)<=65535);check('output',typeof out==='string'&&isAbsolute(out)&&resolve(out)===out&&out!=='/');check('chromium',typeof chromiumPath==='string'&&isAbsolute(chromiumPath)&&(await stat(chromiumPath)).isFile());
 await mkdir(out,{mode:0o700});check('fresh_real_output',(await readdir(out)).length===0&&await realpath(out)===out);initialized=true;await ai('before');await staticProof();
 const {chromium}=createRequire(join(web,'package.json'))('playwright');browser=await chromium.launch({executablePath:chromiumPath,headless:true,args:['--no-sandbox','--disable-background-networking','--no-proxy-server','--mute-audio']});
 ctx=await browser.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:390,height:844},serviceWorkers:'block',acceptDownloads:false});
 await ctx.routeWebSocket('**/*',ws=>{result.sockets++;ws.close();});await ctx.route('**/*',async route=>{const req=route.request(),u=new URL(req.url());try{
 if(['blob:','data:'].includes(u.protocol))return await route.continue();if(u.origin!==base){result.external++;return await route.abort();}
 if(['GET','HEAD'].includes(req.method())){if(u.pathname.startsWith('/api/')&&u.pathname!==S){result.blocked++;return await route.abort();}const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:20000});if(r.status()>=300&&r.status()<400&&r.headers().location){result.redirects++;return await route.abort();}return await route.fulfill({response:r});}
 const row=plans.shift();result.positiveAttempts++;if(!row||row.request||req.method()!=='POST'||u.search||u.pathname!==row.path||!keys(req.postDataJSON(),row.plan)){result.blocked++;return await route.abort();}
 row.request=req;completed.push(row);result.allowedPosts++;const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:25000});row.status=r.status();result.statuses.push(row.status);if(r.status()>=300&&r.status()<400&&r.headers().location){result.redirects++;return await route.abort();}row.body=await r.json();row.noStore=(r.headers()['cache-control']||'').includes('no-store');await route.fulfill({response:r});row.delivered=true;
 }catch{result.blocked++;try{await route.abort();}catch{}}});
 const p=await ctx.newPage();p.on('pageerror',()=>result.pageErrors++);p.on('response',r=>{const row=completed.find(x=>x.request===r.request());if(row){result.browserStatuses.push(r.status());row.browserSeen=true;}});
 const open=async path=>{await p.goto(base+path,{waitUntil:'domcontentloaded'});await p.locator('main h1').first().waitFor({timeout:15000});await p.evaluate(async()=>{await document.fonts.ready;window.scrollTo(0,0);await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});};
 const theme=async(name)=>{if(await p.locator('html').getAttribute('data-theme')!==name)await p.getByRole('button',{name:/切换为(米白宣纸|深青夜景)主题/}).click();await wait('theme_'+name,async()=>await p.locator('html').getAttribute('data-theme')===name);};
 for(const mode of ['night','paper'])for(const width of [360,390,1440])for(const item of paths){
  await p.setViewportSize({width,height:844});await open('/'+item.id);await theme(mode);
  const root=p.locator(item.scope),first=root.locator(item.first).first(),submit=root.locator('button[type=submit]'),tag=item.id+'_'+mode+'_'+width;
  const a=await first.boundingBox(),b=await submit.boundingBox();check(tag+'_visible',!!a&&!!b);if(width<=390){const n=await p.locator('.mobile-bottom-nav').boundingBox();check(tag+'_first_screen',a.y+a.height<=n.y&&a.y<590&&await first.evaluate(e=>{const r=e.getBoundingClientRect();return e===document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)}));check(tag+'_compact_submit',b.y<item.max);}
  check(tag+'_no_overflow',await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  for(const el of await root.locator('input:not([type=checkbox]):not([type=hidden]),textarea,select,button').all())if(await el.isVisible()){const g=await el.boundingBox();check(tag+'_target',!!g&&g.height>=44);result.targets++;}
  result.geometry.push({id:item.id,theme:mode,width,firstY:Math.round(a.y),submitY:Math.round(b.y)});result.layouts++;
  if(mode==='night'&&width===390){await p.screenshot({path:join(out,item.id+'-entry.png'),animations:'disabled'});result.screenshots++;}
 }
 check('zero_early_layout_posts',result.allowedPosts===0);await p.setViewportSize({width:390,height:844});await theme('night');
 const profile=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)||'null'),localKey);
 await open('/bazi-profile');const f=p.locator('.bazi-input-card'),submit=f.getByRole('button',{name:'生成基础档案',exact:true});
 await submit.click();await wait('bazi_blank_reject',()=>f.getByRole('alert').first().isVisible());check('bazi_blank_no_post',result.allowedPosts===0);result.localRejections++;
 await f.getByRole('button',{name:'填入示例'}).click();check('bazi_sample_not_saved',await profile()===null);await f.getByLabel('不知道出生时间').check();await submit.click();check('bazi_unknown_no_post',result.allowedPosts===0);result.localRejections++;
 await f.getByRole('button',{name:'保存资料',exact:true}).click();check('bazi_unknown_saved',(await profile())?.timeUnknown===true);await open('/bazi-profile');check('bazi_unknown_reopened',await f.getByLabel('不知道出生时间').isChecked());
 await f.getByRole('button',{name:'填入示例'}).click();const input={value:'2000-01-07T12:00:00+08:00',zone:'Asia/Shanghai',strength_variant:'ditiansui-root-visibility-v1'};const year=await p.evaluate(()=>new Date().getFullYear());plans.push({path:E,plan:bodyFor({id:'bazi',variant:'ziping-structural-v1',input})},{path:C,plan:{scenario_id:'bazi-profile',input:{...input,target_year:year}}});
 await submit.click();await wait('bazi_two_actual',()=>completed.length===2&&completed.every(r=>r.delivered&&r.browserSeen));check('bazi_actual_api',completed[0].status===200&&completed[0].body.domain==='bazi'&&completed[0].body.deterministic===true&&completed[0].body.explanation_status==='disabled'&&completed[1].status===200&&completed[1].body.scenario_id==='bazi-profile'&&completed[1].body.deterministic===true&&completed.every(r=>r.noStore));
 await wait('bazi_actual_display',()=>p.locator('.bazi-live-result').isVisible());check('bazi_auto_saved',(await profile())?.time==='12:00'&&(await profile())?.timeUnknown===false);
 await f.getByRole('button',{name:'清除全部本机资料',exact:true}).click();await f.getByRole('button',{name:'取消',exact:true}).click();check('bazi_cancel_preserves',(await profile())?.time==='12:00');await f.getByRole('button',{name:'清除本机资料',exact:true}).click();check('bazi_clear',await profile()===null&&await f.locator('.birth-date-row select').first().inputValue()===''&&await p.locator('.bazi-live-result').count()===0);
 for(const row of rows){
  await open('/'+row.id);const root=p.locator('.entry-workspace'),send=root.getByRole('button',{name:'确认资料',exact:true});const before=result.allowedPosts;await send.click();check(row.id+'_native_empty',await root.locator('#field-date').evaluate(e=>e.validity.valueMissing)&&result.allowedPosts===before);result.localRejections++;
  await root.getByRole('button',{name:'填入示例'}).click();
  if(row.id==='ziwei'){for(const field of ['gender','school','ratHour'])check('ziwei_disabled_'+field,await root.locator('#field-'+field).isDisabled());await root.locator('#field-calendar').selectOption('农历');await root.locator('#field-leapMonth').selectOption('闰月');await send.click();await wait('ziwei_leap_rejected',()=>root.getByRole('alert').isVisible());check('ziwei_leap_no_post',result.allowedPosts===before);result.localRejections++;await root.getByRole('button',{name:'填入示例'}).click();}
  else await root.locator('#field-subject').fill('合成备注不外传');
  plans.push({path:E,plan:bodyFor(row)});await send.click();await wait(row.id+'_actual',()=>completed.length===before+1&&completed.at(-1).delivered&&completed.at(-1).browserSeen);const r=completed.at(-1);check(row.id+'_actual_contract',r.status===200&&r.noStore&&r.body.domain===row.id&&r.body.variant===row.variant&&r.body.deterministic===true&&r.body.explanation_status==='disabled');await wait(row.id+'_actual_display',()=>p.locator('.entry-result').isVisible());check(row.id+'_not_archived',await profile()===null);await root.getByRole('button',{name:'清空',exact:true}).click();check(row.id+'_reset',await root.locator('#field-date').inputValue()===''&&await p.locator('.entry-result').count()===0&&result.allowedPosts===before+1);
 }
 await ai('after');check('exact_5_http',result.allowedPosts===5&&result.positiveAttempts===5&&equal(result.statuses,Array(5).fill(200))&&equal(result.browserStatuses,result.statuses));check('exact_rejections',result.localRejections===6);check('exact_geometry',result.layouts===24&&result.screenshots===4);check('zero_guards',['external','blocked','sockets','pageErrors','redirects'].every(k=>result[k]===0));result.success=true;
}catch(e){result.failed=active;result.failureType=e?.name==='TimeoutError'?'timeout':'verification_or_runtime';}
finally{try{await ctx?.close();}catch{result.success=false;}try{await browser?.close();}catch{result.success=false;}}
result.checks=result.checkIds.length;if(initialized)await writeFile(join(out,'summary.json'),JSON.stringify(result,null,2)+'\n',{mode:0o600,flag:'wx'});console.log('PROFESSIONAL_INPUT_LAYOUT_REAL_SUMMARY',JSON.stringify(result));if(!result.success)process.exitCode=1;
