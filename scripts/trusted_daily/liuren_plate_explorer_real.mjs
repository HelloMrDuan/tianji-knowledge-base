// Real local approved chart execution; fixed synthetic masks only, no raw response exports.
import { mkdir, readdir, readFile, writeFile, stat, realpath } from 'node:fs/promises';
import { isAbsolute, resolve, join } from 'node:path';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { get as httpGet } from 'node:http';
const base=process.env.TIANJI_ZERO_BASE_URL, out=process.env.TIANJI_ZERO_OUTPUT_DIR;
const web=resolve(process.cwd()), chromiumPath=process.env.PROTOTYPE_CHROMIUM;
const S='/api/v1/ai/status', E='/api/v1/public/execute';
const result={schema:'tianji-liuren-plate-explorer-v1',success:false,checks:0,checkIds:[],statuses:[],browserStatuses:[],aiStatuses:[],aiFalse:[],external:0,blocked:0,sockets:0,pageErrors:0,redirects:0,allowedPosts:0,positiveAttempts:0,refusalAttempts:0,branches:0,lessons:0,transmissions:0,evidenceRows:0,screenshots:0};
let active='setup',browser,ctx,initialized=false,pending=null;process.umask(0o077);
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const keys=(a,b)=>a&&equal(Object.keys(a).sort(),Object.keys(b).sort())&&Object.keys(b).every(k=>typeof b[k]==='object'&&!Array.isArray(b[k])?keys(a[k],b[k]):equal(a[k],b[k]));
function check(id,v){active=id;if(v!==true)throw new Error('verification');result.checkIds.push(id);}
async function wait(id,pred,timeout=20000){const end=Date.now()+timeout;while(Date.now()<end){if(await pred()){check(id,true);return;}await new Promise(r=>setTimeout(r,50));}check(id,false);}
async function get(path){const u=new URL(path,base);if(u.origin!==base)throw new Error('origin');return new Promise((ok,no)=>{const req=httpGet(u,r=>{let size=0;const parts=[];r.on('data',b=>{size+=b.length;if(size>32*1024*1024)req.destroy(new Error('size'));else parts.push(b);});r.on('end',()=>ok({status:r.statusCode,body:Buffer.concat(parts)}));r.on('error',no);});req.on('error',no);req.setTimeout(15000,()=>req.destroy(new Error('timeout')));});}
async function ai(tag){const r=await get(S),f=JSON.parse(r.body.toString()).ai_enabled===false;result.aiStatuses.push(r.status);result.aiFalse.push(f);check(tag+'_ai_disabled',r.status===200&&f);}
async function staticProof(){const local=await readFile(join(web,'dist/index.html')),html=local.toString('utf8'),actual=await get('/');check('static_root',actual.status===200&&actual.body.equals(local)&&!html.includes('/@vite/client'));const paths=[...new Set([...html.matchAll(/(?:src|href)=["'](\/assets\/[^"']+)["']/g)].map(m=>m[1]))];check('static_js_css',paths.some(x=>x.endsWith('.js'))&&paths.some(x=>x.endsWith('.css')));for(const [i,p] of paths.entries()){const r=await get(p);check('static_asset_'+i,r.status===200&&r.body.equals(await readFile(join(web,'dist',p.slice(1)))));}result.staticIndexSha256=createHash('sha256').update(local).digest('hex');}

const names=[..."子丑寅卯辰巳午未申酉戌亥"];
const cases=[{name:"fuyin",date:"2025-02-24",time:"21:30",method:"伏吟",transmissions:["寅","巳","申"]},{name:"bazhuan",date:"2021-02-28",time:"00:30",method:"八专",transmissions:["卯","午","午"]}].map(e=>({...e,value:e.date+"T"+e.time+":00+08:00"}));
const requestBody=entry=>({domain:'liuren',variant:'daquan-nine-methods-lodged-stems-v1',input:{value:entry.value},explain:false,mode:'production'});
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
  const c=body.chart;
  check(tag+"_response",pending.status===200&&body.domain==="liuren"&&body.mode==="production"&&body.deterministic===true&&body.explanation_status==="disabled"&&c.method===entry.method&&equal(c.transmissions,entry.transmissions));
  check(tag+"_sky",equal(Object.keys(c.sky_plate).sort(),[...names].sort())&&new Set(Object.values(c.sky_plate)).size===12&&Object.values(c.sky_plate).every(v=>names.includes(v)));
  check(tag+"_lessons",Array.isArray(c.four_lessons)&&c.four_lessons.length===4&&c.four_lessons.every((l,i)=>l.lesson===i+1&&names.includes(l.upper)&&typeof l.lower==="string"));
  const pane=p.getByRole("region",{name:"四课三传天地盘查阅"});
  await wait(tag+"_visible",async()=>await pane.isVisible()&&await pane.locator("[data-earth]").count()===12);
  check(tag+"_boundary",(await pane.innerText()).includes("天将未实现"));
  for(const [i,earth] of names.entries()){
   const cell=pane.getByRole("button",{name:"查阅地盘"+earth,exact:true}),sky=c.sky_plate[earth];
   check(tag+"_sky_"+i,await cell.getAttribute("data-sky")===sky);
   const labels=["一课","二课","三课","四课"],order=["初传","中传","末传"];
   const lessons=c.four_lessons.filter(l=>l.upper===sky).map(l=>labels[l.lesson-1]).join("、")||"本次无";
   const transmissions=c.transmissions.flatMap((v,i)=>v===sky?[order[i]]:[]).join("、")||"本次无";
   const text=await cell.innerText();
   check(tag+"_cross_"+i,text.includes("四课上神："+lessons)&&text.includes("三传："+transmissions));
  }
  for(const [i,l] of c.four_lessons.entries()){
   const card=pane.locator("[data-lesson='"+(i+1)+"']");
   check(tag+"_lesson_"+i,(await card.innerText()).includes("上神："+l.upper)&&(await card.innerText()).includes("下神："+l.lower));
   active=tag+"_lesson_click_"+i;await card.click();const earth=names.find(k=>c.sky_plate[k]===l.upper);
   check(tag+"_lesson_focus_"+i,(await pane.getByRole("region",{name:"所选天地盘"}).innerText()).includes("地盘 "+earth+" · 天盘 "+l.upper));
  }
  for(const [i,v] of c.transmissions.entries()){
   const card=pane.locator("[data-transmission='"+(i+1)+"']");
   check(tag+"_transmission_"+i,(await card.innerText()).includes(["初传","中传","末传"][i]+" "+v));
   active=tag+"_transmission_click_"+i;await card.click();const earth=names.find(k=>c.sky_plate[k]===v);
   check(tag+"_transmission_focus_"+i,(await pane.getByRole("region",{name:"所选天地盘"}).innerText()).includes("地盘 "+earth+" · 天盘 "+v));
  }
  if(entry.method==="八专")check(tag+"_repeat",(await pane.getByRole("region",{name:"所选天地盘"}).innerText()).includes("中传、末传"));
  const publicC=Object.values(body.evidence).filter(row=>row.evidence_level==="C"&&typeof (row.classic_title||row.title||row.source_title)==="string"&&(row.classic_title||row.title||row.source_title).trim()&&typeof (row.original_text||row.quote)==="string"&&(row.original_text||row.quote).trim());
  active=tag+"_source_open";await pane.locator("summary").click();check(tag+"_source_count",await pane.locator(".liuren-plate-source blockquote").count()===publicC.length);
  for(const [i,row] of publicC.entries()){
   const quote=await pane.locator(".liuren-plate-source blockquote").nth(i).innerText();
   check(tag+"_source_"+i,quote.includes(row.classic_title||row.title||row.source_title)&&quote.includes(row.original_text||row.quote));
  }
  result.branches+=12;result.lessons+=4;result.transmissions+=3;result.evidenceRows+=publicC.length;
  for(const width of [360,390,1280]){active=tag+"_resize_"+width;await p.setViewportSize({width,height:844});check(tag+"_overflow_"+width,await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
 }
 for(const entry of cases){
  const tag=entry.name,prev=result.allowedPosts;
  active=tag+"_open";await p.goto(base+"/liuren",{waitUntil:"domcontentloaded"});await p.locator("#field-date").fill(entry.date);await p.locator("#field-time").fill(entry.time);
  pending={entry};active=tag+"_submit";await p.locator('form button[type="submit"]').first().click();
  active=tag+"_home_wait";await wait(tag+"_home_delivered",()=>!!pending.delivered&&pending.browserSeen===true);
  const chart=pending.body.chart;await verify(tag+"_home",entry,pending.body);
  const link=p.getByRole("link",{name:"查看完整结果页",exact:true});
  check(tag+"_link_exact",await link.getAttribute("href")==="/liuren/result?value="+encodeURIComponent(entry.value));
  pending={entry};active=tag+"_link_click";await link.click();
  active=tag+"_detail_wait";await wait(tag+"_detail_delivered",()=>!!pending.delivered&&pending.browserSeen===true);
  check(tag+"_detail_exact",equal(pending.body.chart,chart));await verify(tag+"_detail",entry,pending.body);pending=null;
  check(tag+"_two_requests",result.allowedPosts===prev+2);
  active=tag+"_screenshot";await p.getByRole("region",{name:"四课三传天地盘查阅"}).scrollIntoViewIfNeeded();await p.screenshot({path:join(out,tag+".png"),animations:"disabled"});result.screenshots++;
 }
 await ai("after");check("exact_4_http",result.allowedPosts===4&&result.positiveAttempts===4&&equal(result.statuses,Array(4).fill(200))&&equal(result.browserStatuses,result.statuses));
 check("all_rows",result.branches===48&&result.lessons===16&&result.transmissions===12);
 check("zero_guards",["external","blocked","sockets","pageErrors","redirects"].every(k=>result[k]===0));
 result.success=true;
}catch(e){result.failed=active;result.failureType=e?.name==="TimeoutError"?"timeout":"verification_or_runtime";}
finally{try{await ctx?.close();}catch{result.success=false;}try{await browser?.close();}catch{result.success=false;}}
result.checks=result.checkIds.length;if(initialized)await writeFile(join(out,"summary.json"),JSON.stringify(result,null,2)+"\n",{mode:0o600,flag:"wx"});
console.log("LIUREN_PLATE_EXPLORER_REAL_SUMMARY",JSON.stringify(result));if(!result.success)process.exitCode=1;
