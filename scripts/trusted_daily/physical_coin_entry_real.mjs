// Fixed synthetic values for the actual physical-coin UI, with real local engine transport; never export raw private responses.
import { mkdir, readdir, readFile, writeFile, stat, realpath } from 'node:fs/promises';
import { isAbsolute, resolve, join } from 'node:path';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { get as httpGet } from 'node:http';
const base=process.env.TIANJI_ZERO_BASE_URL, out=process.env.TIANJI_ZERO_OUTPUT_DIR;
const web=resolve(process.cwd()), chromiumPath=process.env.PROTOTYPE_CHROMIUM;
const S='/api/v1/ai/status', E='/api/v1/public/execute';
const result={schema:'tianji-physical-coin-entry-real-v1',success:false,checks:0,checkIds:[],statuses:[],browserStatuses:[],aiStatuses:[],aiFalse:[],external:0,blocked:0,sockets:0,pageErrors:0,redirects:0,allowedPosts:0,positiveAttempts:0,refusalAttempts:0,cases:0,screenshots:0,combinations:0,layouts:0,targets:0,localRejections:0};
let active='setup',browser,ctx,initialized=false,pending=null;process.umask(0o077);
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const keys=(a,b)=>a&&equal(Object.keys(a).sort(),Object.keys(b).sort())&&Object.keys(b).every(k=>typeof b[k]==='object'&&!Array.isArray(b[k])?keys(a[k],b[k]):equal(a[k],b[k]));
function check(id,v){active=id;if(v!==true)throw new Error('verification');result.checkIds.push(id);}
async function wait(id,pred,timeout=20000){const end=Date.now()+timeout;while(Date.now()<end){if(await pred()){check(id,true);return;}await new Promise(r=>setTimeout(r,50));}check(id,false);}
async function get(path){const u=new URL(path,base);if(u.origin!==base)throw new Error('origin');return new Promise((ok,no)=>{const req=httpGet(u,r=>{let size=0;const parts=[];r.on('data',b=>{size+=b.length;if(size>32*1024*1024)req.destroy(new Error('size'));else parts.push(b);});r.on('end',()=>ok({status:r.statusCode,body:Buffer.concat(parts)}));r.on('error',no);});req.on('error',no);req.setTimeout(15000,()=>req.destroy(new Error('timeout')));});}
async function ai(tag){const r=await get(S),f=JSON.parse(r.body.toString()).ai_enabled===false;result.aiStatuses.push(r.status);result.aiFalse.push(f);check(tag+'_ai_disabled',r.status===200&&f);}
async function staticProof(){const local=await readFile(join(web,'dist/index.html')),html=local.toString('utf8'),actual=await get('/');check('static_root',actual.status===200&&actual.body.equals(local)&&!html.includes('/@vite/client'));const paths=[...new Set([...html.matchAll(/(?:src|href)=["'](\/assets\/[^"']+)["']/g)].map(m=>m[1]))];check('static_js_css',paths.some(x=>x.endsWith('.js'))&&paths.some(x=>x.endsWith('.css')));for(const [i,p] of paths.entries()){const r=await get(p);check('static_asset_'+i,r.status===200&&r.body.equals(await readFile(join(web,'dist',p.slice(1)))));}result.staticIndexSha256=createHash('sha256').update(local).digest('hex');}
const labels=['初爻','二爻','三爻','四爻','五爻','上爻'];
const value='2000-01-07T12:00:00+08:00';
const records=[[2,2,2],[2,2,3],[2,3,3],[3,3,3],[3,2,2],[3,2,3]];
const vals=records.map(f=>f.reduce((s,x)=>s+x,0));
const requestBody=entry=>({domain:'liuyao',variant:'jingfang-eight-palaces-v1',input:{value,yao_values:entry.values},explain:false,mode:'production'});
try {
 check('loopback',typeof base==='string'&&/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(base)&&Number(new URL(base).port)<=65535);check('output',typeof out==='string'&&isAbsolute(out)&&resolve(out)===out&&out!=='/');check('chromium',typeof chromiumPath==='string'&&isAbsolute(chromiumPath)&&(await stat(chromiumPath)).isFile());
 await mkdir(out,{mode:0o700});check('fresh_real_output',(await readdir(out)).length===0&&await realpath(out)===out);initialized=true;await ai('before');await staticProof();
 const {chromium}=createRequire(join(web,'package.json'))('playwright');browser=await chromium.launch({executablePath:chromiumPath,headless:true,args:['--no-sandbox','--disable-background-networking','--no-proxy-server','--mute-audio']});
 ctx=await browser.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:390,height:844},serviceWorkers:'block',acceptDownloads:false});
 await ctx.routeWebSocket('**/*',ws=>{result.sockets++;ws.close();});await ctx.route('**/*',async route=>{const req=route.request(),u=new URL(req.url());try{
 if(['blob:','data:'].includes(u.protocol))return await route.continue();if(u.origin!==base){result.external++;return await route.abort();}
 if(['GET','HEAD'].includes(req.method())){if(u.pathname.startsWith('/api/')&&u.pathname!==S){result.blocked++;return await route.abort();}const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:20000});if(r.status()>=300&&r.status()<400&&r.headers().location){result.redirects++;return await route.abort();}return await route.fulfill({response:r});}
 const row=pending;result.positiveAttempts++;if(!row||row.request||req.method()!=='POST'||u.search||u.pathname!==E||!keys(req.postDataJSON(),requestBody(row.entry))){result.blocked++;return await route.abort();}
 row.request=req;result.allowedPosts++;const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:25000});row.status=r.status();result.statuses.push(row.status);if(r.status()>=300&&r.status()<400&&r.headers().location){result.redirects++;return await route.abort();}row.body=await r.json();row.noStore=(r.headers()['cache-control']||'').includes('no-store');row.backendReady=true;if(row.hold)await row.hold;await route.fulfill({response:r});row.delivered=true;
 }catch{result.blocked++;try{await route.abort();}catch{}}});
 const p=await ctx.newPage();p.on('pageerror',()=>result.pageErrors++);p.on('response',r=>{if(pending?.request===r.request()){result.browserStatuses.push(r.status());pending.browserSeen=true;}});
 const panel=p.locator('.physical-coin-entry'),summary=panel.locator('summary');
 const line=p.getByLabel('实体铜钱爻位',{exact:true});
 const faces=[1,2,3].map(i=>p.getByLabel('第'+i+'枚实体铜钱',{exact:true}));
 const next=panel.getByRole('button',{name:'录入下一爻',exact:true}),submit=p.getByRole('button',{name:'开始推演',exact:true});
 const progress=p.getByRole('progressbar',{name:'起卦进度'}),report=p.locator('.live-result');
 const total=i=>p.getByLabel(labels[i]+'结果',{exact:true});
 const record=async(v)=>{for(const [i,n] of v.entries())await faces[i].selectOption(String(n));};
 const open=async()=>{await p.goto(base+'/ask',{waitUntil:'domcontentloaded'});await summary.waitFor();};
 const fill=async()=>{await p.locator('.question-workspace textarea').fill('合成验收事项，不外传');await p.getByLabel('起卦日期',{exact:true}).fill('2000-01-07');await p.getByLabel('起卦时间',{exact:true}).fill('12:00');};
 const stable=async()=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 const checkResponse=(tag,row,expected)=>{
  const b=row.body,chart=b?.chart;
  check(tag+'_real_chart',row.status===200&&row.noStore&&b.domain==='liuyao'&&b.deterministic===true&&b.mode==='production'&&b.explanation_status==='disabled'&&chart.original.binary===expected.map(v=>v===7||v===9?'1':'0').join('')&&chart.changed.binary===expected.map(v=>v===6||v===7?'1':'0').join(''));
  check(tag+'_lines',chart.lines.length===6&&chart.lines.every((x,i)=>x.position===i+1&&x.value===expected[i]&&x.moving===[6,9].includes(expected[i]))&&equal(chart.changing_lines,expected.flatMap((v,i)=>[6,9].includes(v)?[i+1]:[])));
  return chart;
 };
 for(const theme of ['night','paper'])for(const width of [320,360,390,1280]){
  const tag=theme+'_'+width;await p.setViewportSize({width,height:844});await open();
  if(await p.locator('html').getAttribute('data-theme')!==theme)await p.getByRole('button',{name:/切换为(米白宣纸|深青夜景)主题/}).click();
  await wait(tag+'_theme',async()=>await p.locator('html').getAttribute('data-theme')===theme);
  check(tag+'_closed',await panel.getAttribute('open')===null&&(await summary.boundingBox()).height>=44);
  await summary.focus();await p.keyboard.press('Enter');check(tag+'_opened',await panel.getAttribute('open')!==null);
  for(const [i,el] of (await panel.locator('select,button').all()).entries()){
    const g=await el.boundingBox();check(tag+'_target_'+i,!!g&&g.height>=44&&g.width>=44&&g.x>=0&&g.x+g.width<=width+1);result.targets++;
  }
  check(tag+'_overflow',await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  result.layouts++;
  if(width===390){await summary.scrollIntoViewIfNeeded();await p.screenshot({path:join(out,theme+'-physical.png'),animations:'disabled'});result.screenshots++;}
 }
 check('no_early_layout_posts',result.allowedPosts===0);
 await p.setViewportSize({width:390,height:844});await open();await fill();await summary.click();
 const beforeStorage=await p.evaluate(()=>[JSON.stringify(localStorage),JSON.stringify(sessionStorage)]);
 await faces[0].selectOption('2');await faces[1].selectOption('2');
 check('partial_no_value',await total(0).inputValue()===''&&await progress.getAttribute('aria-valuenow')==='0'&&await submit.isDisabled()&&await next.isDisabled()&&result.allowedPosts===0);result.localRejections++;
 for(const a of [2,3])for(const b of [2,3])for(const c of [2,3]){
  await record([a,b,c]);const expected=a+b+c;
  check('combination_'+a+b+c,await total(0).inputValue()===String(expected)&&await progress.getAttribute('aria-valuenow')==='1'&&(await panel.getByRole('status').innerText()).includes(a+' + '+b+' + '+c+' = '+expected)&&result.allowedPosts===0);result.combinations++;
 }
 for(const [i,r] of records.entries()){
  check('manual_line_'+i,await line.inputValue()===String(i));
  await record(r);check('manual_value_'+i,await total(i).inputValue()===String(vals[i])&&await progress.getAttribute('aria-valuenow')===String(i+1));
  if(i<5)await next.click();
 }
 check('manual_ready',await submit.isEnabled()&&await next.isDisabled()&&await p.locator('.yao-cast-value small').filter({hasText:'实体铜钱'}).count()===6&&result.allowedPosts===0);
 pending={entry:{values:vals}};await submit.click();await wait('physical_delivered',()=>!!pending.delivered&&pending.browserSeen===true);
 const firstChart=checkResponse('physical',pending,vals);await wait('physical_report',async()=>await report.isVisible()&&(await report.innerText()).includes(firstChart.original.name));
 await report.scrollIntoViewIfNeeded();await p.screenshot({path:join(out,'physical-report.png'),animations:'disabled'});result.screenshots++;pending=null;
 check('storage_unchanged',equal(await p.evaluate(()=>[JSON.stringify(localStorage),JSON.stringify(sessionStorage)]),beforeStorage));

 // Equal total produces the identical actual chart through the previous direct-sum entry.
 for(const [i,v] of vals.entries()){await total(i).selectOption('');await total(i).selectOption(String(v));}
 check('direct_replaces_history',await p.locator('.yao-cast-value small').count()===0&&await report.count()===0);
 pending={entry:{values:vals}};await submit.click();await wait('direct_delivered',()=>!!pending.delivered&&pending.browserSeen===true);
 const directChart=checkResponse('direct',pending,vals);check('direct_same_chart',equal(directChart,firstChart));await wait('direct_report',()=>report.isVisible());pending=null;

 // Hold a real response to verify a manual edit invalidates it rather than re-rendering stale facts.
 let releaseHold;const hold=new Promise(r=>{releaseHold=r;});pending={entry:{values:vals},hold};await submit.click();await wait('held_actual_backend_ready',()=>pending.backendReady===true);
 try {
  await line.selectOption('0');await faces[0].selectOption('3');
  check('edited_partial_rejected',await total(0).inputValue()===''&&await submit.isDisabled()&&await report.count()===0&&await faces[1].inputValue()===''&&await faces[2].inputValue()==='');result.localRejections++;
 } finally { releaseHold(); }
 await wait('held_actual_delivered',()=>!!pending.delivered&&pending.browserSeen===true);checkResponse('held',pending,vals);pending=null;await stable();check('stale_report_rejected',await report.count()===0);
 await faces[1].selectOption('3');await faces[2].selectOption('3');const changed=[9,...vals.slice(1)];
 pending={entry:{values:changed}};await submit.click();await wait('edited_delivered',()=>!!pending.delivered&&pending.browserSeen===true);const newChart=checkResponse('edited',pending,changed);await wait('edited_report',async()=>await report.isVisible()&&(await report.innerText()).includes(newChart.original.name));pending=null;
 // Old random and reset paths remain available and no eager requests occur.
 await p.getByRole('button',{name:'一次投完六次',exact:true}).click();check('random_keeps_six',await progress.getAttribute('aria-valuenow')==='6'&&await p.locator('.yao-cast-value small').count()===6&&await p.locator('.yao-cast-value small').filter({hasText:'实体铜钱'}).count()===0);
 for(const [i,face] of faces.entries())check('random_not_manual_'+i,await face.inputValue()==='');
 await p.getByRole('button',{name:'重新起卦',exact:true}).click();check('reset_empty',await progress.getAttribute('aria-valuenow')==='0'&&await submit.isDisabled()&&await line.inputValue()==='0');
 await faces[2].selectOption('3');check('partial_reset_enabled',await p.getByRole('button',{name:'重新起卦',exact:true}).isEnabled()&&await progress.getAttribute('aria-valuenow')==='0');await p.getByRole('button',{name:'重新起卦',exact:true}).click();
 check('partial_reset_empty',await faces[2].inputValue()===''&&await p.locator('.yao-cast-value small').count()===0);
 result.cases=1;await ai('after');
 check('exact_4_http',result.allowedPosts===4&&result.positiveAttempts===4&&equal(result.statuses,Array(4).fill(200))&&equal(result.browserStatuses,Array(4).fill(200)));
 check('coverage',result.combinations===8&&result.layouts===8&&result.targets===40&&result.localRejections===2&&result.screenshots===3);
 check('zero_guards',['external','blocked','sockets','pageErrors','redirects'].every(k=>result[k]===0));
 check('unique_checks',new Set(result.checkIds).size===result.checkIds.length);result.success=true;
}catch(e){result.failed=active;result.failureType=e?.name==='TimeoutError'?'timeout':'verification_or_runtime';}
finally{try{await ctx?.close();}catch{result.success=false;}try{await browser?.close();}catch{result.success=false;}}
result.checks=result.checkIds.length;if(initialized)await writeFile(join(out,'summary.json'),JSON.stringify(result,null,2)+'\n',{mode:0o600,flag:'wx'});
console.log('PHYSICAL_COIN_ENTRY_REAL_SUMMARY',JSON.stringify(result));if(!result.success)process.exitCode=1;
