// Real local approved chart execution; fixed synthetic masks only, no raw response exports.
import { mkdir, readdir, readFile, writeFile, stat, realpath } from 'node:fs/promises';
import { isAbsolute, resolve, join } from 'node:path';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { get as httpGet } from 'node:http';
import { matchesZiweiEvidence } from './ziwei_evidence_assertion.mjs';
const base=process.env.TIANJI_ZERO_BASE_URL, out=process.env.TIANJI_ZERO_OUTPUT_DIR;
const web=resolve(process.cwd()), chromiumPath=process.env.PROTOTYPE_CHROMIUM;
const S='/api/v1/ai/status', E='/api/v1/public/execute';
const result={schema:'tianji-ziwei-star-index-real-v1',success:false,checks:0,checkIds:[],statuses:[],browserStatuses:[],aiStatuses:[],aiFalse:[],external:0,blocked:0,sockets:0,pageErrors:0,redirects:0,allowedPosts:0,positiveAttempts:0,refusalAttempts:0,charts:0,stars:0,mutagens:0,evidenceRows:0,layouts:0,touchTargets:0,exactStems:[],screenshots:0};
let active='setup',browser,ctx,initialized=false,pending=null;process.umask(0o077);
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const keys=(a,b)=>a&&equal(Object.keys(a).sort(),Object.keys(b).sort())&&Object.keys(b).every(k=>typeof b[k]==='object'&&!Array.isArray(b[k])?keys(a[k],b[k]):equal(a[k],b[k]));
function check(id,v){active=id;if(v!==true)throw new Error('verification');result.checkIds.push(id);}
async function wait(id,pred,timeout=20000){const end=Date.now()+timeout;while(Date.now()<end){if(await pred()){check(id,true);return;}await new Promise(r=>setTimeout(r,50));}check(id,false);}
async function get(path){const u=new URL(path,base);if(u.origin!==base)throw new Error('origin');return new Promise((ok,no)=>{const req=httpGet(u,r=>{let size=0;const parts=[];r.on('data',b=>{size+=b.length;if(size>32*1024*1024)req.destroy(new Error('size'));else parts.push(b);});r.on('end',()=>ok({status:r.statusCode,body:Buffer.concat(parts)}));r.on('error',no);});req.on('error',no);req.setTimeout(15000,()=>req.destroy(new Error('timeout')));});}
async function ai(tag){const r=await get(S),f=JSON.parse(r.body.toString()).ai_enabled===false;result.aiStatuses.push(r.status);result.aiFalse.push(f);check(tag+'_ai_disabled',r.status===200&&f);}
async function staticProof(){const local=await readFile(join(web,'dist/index.html')),html=local.toString('utf8'),actual=await get('/');check('static_root',actual.status===200&&actual.body.equals(local)&&!html.includes('/@vite/client'));const paths=[...new Set([...html.matchAll(/(?:src|href)=["'](\/assets\/[^"']+)["']/g)].map(m=>m[1]))];check('static_js_css',paths.some(x=>x.endsWith('.js'))&&paths.some(x=>x.endsWith('.css')));for(const [i,p] of paths.entries()){const r=await get(p);check('static_asset_'+i,r.status===200&&r.body.equals(await readFile(join(web,'dist',p.slice(1)))));}result.staticIndexSha256=createHash('sha256').update(local).digest('hex');}

// Ten fixed non-leap spring dates, covering every returned birth-year stem.
const cases=Array.from({length:10},(_,i)=>({date:(1994+i)+"-03-10",time:"09:30",value:(1994+i)+"-03-10T09:30:00+08:00",stem:"甲乙丙丁戊己庚辛壬癸"[i]}));
const requestBody=entry=>({domain:'ziwei',variant:'quanshu-lunar-iztro-mutagen-v1',input:{value:entry.value,year_boundary:'lunar-new-year'},explain:false,mode:'production'});
try {
 check('loopback',typeof base==='string'&&/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(base)&&Number(new URL(base).port)<=65535);check('output',typeof out==='string'&&isAbsolute(out)&&resolve(out)===out&&out!=='/');check('chromium',typeof chromiumPath==='string'&&isAbsolute(chromiumPath)&&(await stat(chromiumPath)).isFile());
 await mkdir(out,{mode:0o700});check('fresh_real_output',(await readdir(out)).length===0&&await realpath(out)===out);initialized=true;await ai('before');await staticProof();
 const {chromium}=createRequire(join(web,'package.json'))('playwright');browser=await chromium.launch({executablePath:chromiumPath,headless:true,args:['--no-sandbox','--disable-background-networking','--no-proxy-server','--mute-audio']});
 ctx=await browser.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:390,height:844},serviceWorkers:'block',acceptDownloads:false});
 await ctx.routeWebSocket('**/*',ws=>{result.sockets++;ws.close();});await ctx.route('**/*',async route=>{const req=route.request(),u=new URL(req.url());try{
 if(['blob:','data:'].includes(u.protocol))return await route.continue();if(u.origin!==base){result.external++;return await route.abort();}
 if(['GET','HEAD'].includes(req.method())){if(u.pathname.startsWith('/api/')&&u.pathname!==S){result.blocked++;return await route.abort();}const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:20000});if(r.status()>=300&&r.status()<400&&r.headers().location){result.redirects++;return await route.abort();}return await route.fulfill({response:r});}
 const row=pending;result.positiveAttempts++;if(!row||row.request||req.method()!=='POST'||u.search||u.pathname!==E||!keys(req.postDataJSON(),requestBody(row.entry))){result.blocked++;return await route.abort();}
 row.request=req;result.allowedPosts++;const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:25000});row.status=r.status();result.statuses.push(row.status);if(r.status()>=300&&r.status()<400&&r.headers().location){result.redirects++;return await route.abort();}row.body=await r.json();await route.fulfill({response:r});row.delivered=true;
 }catch{result.blocked++;try{await route.abort();}catch{}}});
 const p=await ctx.newPage();p.on('pageerror',()=>result.pageErrors++);p.on('response',r=>{if(pending?.request===r.request()){result.browserStatuses.push(r.status());pending.browserSeen=true;}});

 async function verify(tag,entry,body){
  const c=body.chart;check(tag+'_actual_chart',pending.status===200&&body.domain==='ziwei'&&body.variant==='quanshu-lunar-iztro-mutagen-v1'&&body.mode==='production'&&body.deterministic===true&&body.explanation_status==='disabled'&&body.calendar.ziwei_year_ganzhi[0]===entry.stem);
  check(tag+'_actual_valid_maps',Object.keys(c.palaces).length===12&&new Set(Object.values(c.palaces)).size===12&&Object.keys(c.major_stars).length===14&&Object.keys(c.auxiliary_stars).length===10&&Object.keys(c.four_transformations).length===4&&new Set(Object.values(c.four_transformations)).size===4&&c.mutagen_variant==='iztro-default-v2'&&c.mutagen_evidence==='D implementation table; classical types are C; 壬府/辅 unresolved');
  const pane=p.getByRole('region',{name:'十二宫查阅'}),index=pane.getByRole('region',{name:'星曜反向定位与四化全览'});
  const select=index.getByLabel('选择星曜',{exact:true}),detail=pane.getByRole('region',{name:'所选宫位星曜'}),jump=index.getByRole('button',{name:'查看所选宫详情',exact:true});
  await wait(tag+'_visible',async()=>await index.isVisible()&&await select.locator('option').count()===25);
  const before=result.allowedPosts,reverse=Object.fromEntries(Object.entries(c.palaces).map(([k,v])=>[v,k]));
  const stars={...c.major_stars,...c.auxiliary_stars};check(tag+'_24_distinct',Object.keys(stars).length===24);
  for(const [name,branch] of Object.entries(stars)){
   const palace=reverse[branch],kind=Object.hasOwn(c.major_stars,name)?'主星':'辅星';
   check(tag+'_option_'+result.stars,(await select.locator('option').filter({hasText:new RegExp('^'+name+' · '+palace+'（'+branch+'）$')}).count())===1);
   await select.selectOption(name);
   check(tag+'_star_'+result.stars,(await index.getByRole('status').innerText())===name+' · '+kind+' · '+palace+'（'+branch+'）'&&
     await pane.getByRole('button',{name:'查阅'+palace,exact:true}).getAttribute('aria-pressed')==='true'&&
     (await detail.innerText()).includes(palace+' · '+branch)&&(await detail.innerText()).includes(name));
   result.stars++;
  }
  const group=index.getByRole('group',{name:'本次返回四化定位'});
  check(tag+'_four_group',await group.getByRole('button').count()===4);
  for(const [key,star] of Object.entries(c.four_transformations)){
   const branch=stars[star],palace=reverse[branch],btn=group.getByRole('button',{name:key+' '+star+' 定位',exact:true});
   const text=await btn.innerText();check(tag+'_mutagen_text_'+result.mutagens,text.includes(key+' → '+star)&&text.includes(palace+' · '+branch)&&text.includes('D级'));
   await btn.focus();await p.keyboard.press('Space');
   check(tag+'_mutagen_select_'+result.mutagens,await btn.getAttribute('aria-pressed')==='true'&&await select.inputValue()===star&&
     (await detail.innerText()).includes(palace+' · '+branch)&&(await detail.innerText()).includes(key+'→'+star)&&(await detail.innerText()).includes('D级实施口径'));
   result.mutagens++;
  }
  await select.focus();await p.keyboard.press('Tab');check(tag+'_keyboard_jump',await jump.evaluate(el=>el===document.activeElement));
  await p.keyboard.press('Enter');check(tag+'_keyboard_detail',await detail.evaluate(el=>el===document.activeElement));
  await pane.getByRole('button',{name:'查阅命宫',exact:true}).click();
  check(tag+'_manual_palace_clears_star',await select.inputValue()===''&&await jump.isDisabled()&&result.allowedPosts===before);
  const publicC=Object.values(body.evidence).filter(row=>row.evidence_level==='C'&&typeof (row.classic_title||row.title||row.source_title)==='string'&&(row.classic_title||row.title||row.source_title).trim()&&typeof(row.original_text||row.quote)==='string'&&(row.original_text||row.quote).trim());
  await pane.locator('summary').click();
  check(tag+'_source_count',await pane.locator('.ziwei-palace-source blockquote').count()===publicC.length);
  for(const [i,row] of publicC.entries())check(tag+'_source_'+i,await matchesZiweiEvidence(pane.locator('.ziwei-palace-source blockquote').nth(i),row));
  result.evidenceRows+=publicC.length;
  check(tag+'_boundary',(await index.innerText()).includes('四化异文未裁决')&&(await index.innerText()).includes('不推导飞化或吉凶'));
  for(const width of [320,360,390,1280]){
   await p.setViewportSize({width,height:844});check(tag+'_overflow_'+width,await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));result.layouts++;
   for(const el of [select,jump,...await group.getByRole('button').all()]){
    const b=await el.boundingBox();check(tag+'_size_'+result.touchTargets,!!b&&b.height>=44&&b.width>=44&&b.x>=0&&b.x+b.width<=width+1);result.touchTargets++;
   }
  }
  result.charts++;return c;
 }
 let firstChart;
 for(const [i,entry] of cases.entries()){
  const tag='stem_'+entry.stem,prev=result.allowedPosts;
  if(i===0){
   await p.goto(base+'/ziwei',{waitUntil:'domcontentloaded'});await p.locator('#field-date').fill(entry.date);await p.locator('#field-time').fill(entry.time);
   pending={entry};await p.locator('form button[type="submit"]').first().click();
   await wait(tag+'_home_delivered',()=>!!pending.delivered&&pending.browserSeen===true);firstChart=await verify(tag+'_home',entry,pending.body);
   const link=p.getByRole('link',{name:'查看完整结果页',exact:true});check(tag+'_exact_link',await link.getAttribute('href')==='/ziwei/result?value='+encodeURIComponent(entry.value)+'&year_boundary=lunar-new-year');
   pending={entry};await link.click();await wait(tag+'_link_delivered',()=>!!pending.delivered&&pending.browserSeen===true);
   check(tag+'_same_chart',equal(firstChart,pending.body.chart));
  }else{
   pending={entry};await p.goto(base+'/ziwei/result?value='+encodeURIComponent(entry.value)+'&year_boundary=lunar-new-year',{waitUntil:'domcontentloaded'});
   await wait(tag+'_detail_delivered',()=>!!pending.delivered&&pending.browserSeen===true);
  }
  await verify(tag+'_detail',entry,pending.body);
  result.exactStems.push(entry.stem);
  if(i===0||i===8){
   await p.setViewportSize({width:390,height:844});const index=p.getByRole('region',{name:'星曜反向定位与四化全览'});await index.getByLabel('选择星曜').selectOption('紫微');
   await index.evaluate(el=>window.scrollTo(0,el.getBoundingClientRect().top+scrollY-76));await p.screenshot({path:join(out,'stem-'+i+'.png'),animations:'disabled'});result.screenshots++;
  }
  check(tag+'_no_extra_requests',result.allowedPosts===prev+(i===0?2:1));pending=null;
 }
 await ai('after');
 check('actual_11_http',result.allowedPosts===11&&result.positiveAttempts===11&&equal(result.statuses,Array(11).fill(200))&&equal(result.browserStatuses,result.statuses));
 check('exact_stems',equal(result.exactStems,[...'甲乙丙丁戊己庚辛壬癸']));
 check('exact_index_counts',result.charts===11&&result.stars===264&&result.mutagens===44&&result.layouts===44&&result.touchTargets===264&&result.screenshots===2);
 check('zero_guards',['external','blocked','sockets','pageErrors','redirects'].every(k=>result[k]===0));result.success=true;
}catch(e){result.failed=active;result.failureType=e?.name==='TimeoutError'?'timeout':'verification_or_runtime';}
finally{try{await ctx?.close();}catch{result.success=false;}try{await browser?.close();}catch{result.success=false;}}
result.checks=result.checkIds.length;if(initialized)await writeFile(join(out,'summary.json'),JSON.stringify(result,null,2)+'\n',{mode:0o600,flag:'wx'});
console.log('ZIWEI_STAR_INDEX_REAL_SUMMARY',JSON.stringify({...result,checkIds:undefined}));if(!result.success)process.exitCode=1;
