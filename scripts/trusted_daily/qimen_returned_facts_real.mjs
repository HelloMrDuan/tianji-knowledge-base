// Real trusted local approved Qimen chart execution; six fixed synthetic input times, no raw response exports.
import { mkdir, readdir, readFile, writeFile, stat, realpath } from 'node:fs/promises';
import { isAbsolute, resolve, join } from 'node:path';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { get as httpGet } from 'node:http';
const base=process.env.TIANJI_ZERO_BASE_URL, out=process.env.TIANJI_ZERO_OUTPUT_DIR;
const web=resolve(process.cwd()), chromiumPath=process.env.PROTOTYPE_CHROMIUM;
const S='/api/v1/ai/status', E='/api/v1/public/execute';
const result={schema:'tianji-qimen-returned-facts-v1',success:false,checks:0,checkIds:[],statuses:[],browserStatuses:[],aiStatuses:[],aiFalse:[],external:0,blocked:0,sockets:0,pageErrors:0,redirects:0,allowedPosts:0,positiveAttempts:0,refusalAttempts:0,layouts:0,factChecks:0,screenshots:0};
let active='setup',browser,ctx,initialized=false,pending=null;process.umask(0o077);
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const keys=(a,b)=>a&&equal(Object.keys(a).sort(),Object.keys(b).sort())&&Object.keys(b).every(k=>typeof b[k]==='object'&&!Array.isArray(b[k])?keys(a[k],b[k]):equal(a[k],b[k]));
function check(id,v){active=id;if(v!==true)throw new Error('verification');result.checkIds.push(id);}
async function wait(id,pred,timeout=20000){const end=Date.now()+timeout;while(Date.now()<end){if(await pred()){check(id,true);return;}await new Promise(r=>setTimeout(r,50));}check(id,false);}
async function get(path){const u=new URL(path,base);if(u.origin!==base)throw new Error('origin');return new Promise((ok,no)=>{const req=httpGet(u,r=>{let size=0;const parts=[];r.on('data',b=>{size+=b.length;if(size>32*1024*1024)req.destroy(new Error('size'));else parts.push(b);});r.on('end',()=>ok({status:r.statusCode,body:Buffer.concat(parts)}));r.on('error',no);});req.on('error',no);req.setTimeout(15000,()=>req.destroy(new Error('timeout')));});}
async function ai(tag){const r=await get(S),f=JSON.parse(r.body.toString()).ai_enabled===false;result.aiStatuses.push(r.status);result.aiFalse.push(f);check(tag+'_ai_disabled',r.status===200&&f);}
async function staticProof(){const local=await readFile(join(web,'dist/index.html')),html=local.toString('utf8'),actual=await get('/');check('static_root',actual.status===200&&actual.body.equals(local)&&!html.includes('/@vite/client'));const paths=[...new Set([...html.matchAll(/(?:src|href)=["'](\/assets\/[^"']+)["']/g)].map(m=>m[1]))];check('static_js_css',paths.some(x=>x.endsWith('.js'))&&paths.some(x=>x.endsWith('.css')));for(const [i,p] of paths.entries()){const r=await get(p);check('static_asset_'+i,r.status===200&&r.body.equals(await readFile(join(web,'dist',p.slice(1)))));}result.staticIndexSha256=createHash('sha256').update(local).digest('hex');}

const cases=[
 {name:"winter",value:"2000-01-07T12:00:00+08:00",term:"小寒",started:"2000-01-06 09:00:42+08:00",day:"甲子",hour:"庚午",dun:"阳",bureau:2},
 {name:"rehost_candidate",value:"2000-01-07T05:30:00+08:00",term:"小寒",started:"2000-01-06 09:00:42+08:00",day:"甲子",hour:"丁卯",dun:"阳",bureau:2},
 {name:"term_before",value:"2026-06-21T16:24:29+08:00",term:"芒种",started:"2026-06-05 23:48:21+08:00",day:"丙寅",hour:"丙申",dun:"阳",bureau:6,detailOnly:true},
 {name:"term_at",value:"2026-06-21T16:24:30+08:00",term:"夏至",started:"2026-06-21 16:24:30+08:00",day:"丙寅",hour:"丙申",dun:"阴",bureau:9,detailOnly:true},
 {name:"late_zi",value:"2026-02-03T23:00:00+08:00",term:"大寒",started:"2026-01-20 09:44:56+08:00",day:"戊申",hour:"壬子"},
 {name:"midnight",value:"2026-02-04T00:00:00+08:00",term:"大寒",started:"2026-01-20 09:44:56+08:00",day:"己酉",hour:"甲子"}
];
const requestBody=entry=>({domain:'qimen',variant:'qfdk-exact-term-midnight-v2',input:{value:entry.value},explain:false,mode:'production'});
const fields=c=>({local_datetime:c.calendar.local_datetime,solar_term:c.calendar.solar_term,solar_term_started_at:c.calendar.solar_term_started_at,day_ganzhi:c.calendar.day_ganzhi,hour_ganzhi:c.calendar.hour_ganzhi,futou_branch:c.futou_branch,day_boundary:c.calendar.day_boundary,calendar_provider:c.calendar.calendar_provider,chief_star_origin:c.chief_star.origin,chief_star_palace:c.chief_star.palace,chief_door_raw:c.chief_door_raw,chief_door_palace:c.chief_door.palace});
try {
 check('loopback',typeof base==='string'&&/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(base)&&Number(new URL(base).port)<=65535);check('output',typeof out==='string'&&isAbsolute(out)&&resolve(out)===out&&out!=='/');check('chromium',typeof chromiumPath==='string'&&isAbsolute(chromiumPath)&&(await stat(chromiumPath)).isFile());
 await mkdir(out,{mode:0o700});check('fresh_real_output',(await readdir(out)).length===0&&await realpath(out)===out);initialized=true;await ai('before');await staticProof();
 const {chromium}=createRequire(join(web,'package.json'))('playwright');browser=await chromium.launch({executablePath:chromiumPath,headless:true,args:['--no-sandbox','--disable-background-networking','--no-proxy-server','--mute-audio']});
 ctx=await browser.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:390,height:844},serviceWorkers:'block',acceptDownloads:false});
 await ctx.routeWebSocket('**/*',ws=>{result.sockets++;ws.close();});await ctx.route('**/*',async route=>{const req=route.request(),u=new URL(req.url());try{
 if(['blob:','data:'].includes(u.protocol))return await route.continue();if(u.origin!==base){result.external++;return await route.abort();}
 if(['GET','HEAD'].includes(req.method())){if(u.pathname.startsWith('/api/')&&u.pathname!==S){result.blocked++;return await route.abort();}const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:20000});if(r.status()>=300&&r.status()<400&&r.headers().location){result.redirects++;return await route.abort();}return await route.fulfill({response:r});}
 const row=pending;result.positiveAttempts++;if(!row||row.request||req.method()!=='POST'||u.search||u.pathname!==E||!keys(req.postDataJSON(),requestBody(row.entry))){result.blocked++;return await route.abort();}
 row.request=req;result.allowedPosts++;const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:25000});row.status=r.status();result.statuses.push(row.status);if(r.status()>=300&&r.status()<400&&r.headers().location){result.redirects++;return await route.abort();}row.body=await r.json();row.noStore=(r.headers()["cache-control"]||"").includes("no-store");await route.fulfill({response:r});row.delivered=true;
 }catch{result.blocked++;try{await route.abort();}catch{}}});
 const p=await ctx.newPage();p.on('pageerror',()=>result.pageErrors++);p.on('response',r=>{if(pending?.request===r.request()){result.browserStatuses.push(r.status());pending.browserSeen=true;}});

 async function verify(tag,entry,b){
  const c=b.chart,cal=c.calendar,expected=fields(c);
  check(tag+"_response",pending.status===200&&pending.noStore&&b.domain==="qimen"&&b.variant==="qfdk-exact-term-midnight-v2"&&b.mode==="production"&&b.deterministic===true&&b.explanation_status==="disabled");
  check(tag+"_calendar_contract",cal.local_datetime===entry.value&&cal.solar_term===entry.term&&c.solar_term===entry.term&&cal.solar_term_started_at===entry.started&&cal.day_ganzhi===entry.day&&c.day_ganzhi===entry.day&&cal.hour_ganzhi===entry.hour&&c.hour_ganzhi===entry.hour&&cal.day_boundary==="midnight"&&cal.calendar_provider==="lunar-python==1.4.8");
  if(entry.dun)check(tag+"_public_golden_bureau",c.dun===entry.dun&&c.bureau===entry.bureau);
  check(tag+"_calendar_dupe",!b.calendar||Object.keys(cal).every(k=>!(k in b.calendar)||b.calendar[k]===cal[k]));
  check(tag+"_chief_duplicates",c.chief_star.origin===c.chief_star_origin&&c.chief_star.palace===c.chief_star_palace&&c.chief_door.palace===c.chief_door_palace&&c.chief_star.names.every(n=>c.star_positions[n]===c.chief_star.palace)&&c.door_positions[c.chief_door.name]===c.chief_door_palace);
  check(tag+"_door_pair",c.chief_door_raw===c.chief_door_palace||c.chief_door_raw==="5"&&c.chief_door_palace==="2");
  if(entry.name==="winter")check(tag+"_winter_public_golden",c.chief_star.origin==="2"&&c.chief_star.palace==="4"&&c.chief_door.palace==="8");
  // The candidate is not pre-certified; fail explicitly if the actual response
  // disagrees. Do not fabricate a rehost case or weaken the test.
  if(entry.name==="rehost_candidate")check(tag+"_actual_candidate_rehost",c.chief_door_raw==="5"&&c.chief_door_palace==="2");
  const panel=p.getByRole("region",{name:"本次起局时刻与值符值使核对"}),nine=p.getByRole("region",{name:"九宫查阅"});
  await wait(tag+"_visible",async()=>await panel.isVisible()&&await panel.locator("[data-qimen-fact]").count()===12&&await nine.locator("[data-palace]").count()===9);
  for(const mode of ["night","paper"]){
   if(await p.locator("html").getAttribute("data-theme")!==mode)await p.getByRole("button",{name:/切换为(米白宣纸|深青夜景)主题/}).click();
   for(const width of [360,390,1440]){
    await p.setViewportSize({width,height:844});
    check(tag+"_overflow_"+mode+"_"+width,await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    for(const [k,v] of Object.entries(expected)){
     const text=await panel.locator('[data-qimen-fact="'+k+'"]').textContent();
     check(tag+"_exact_"+mode+"_"+width+"_"+k,typeof v==="string"&&v===text);
     result.factChecks++;
    }
    result.layouts++;
    if(mode==="night"&&width===390){await p.setViewportSize({width,height:1400});await panel.screenshot({path:join(out,tag+".png"),animations:"disabled"});await p.setViewportSize({width,height:844});result.screenshots++;}
   }
  }
  const rehost=panel.locator("[data-qimen-rehost]");
  check(tag+"_rehost_exact",await rehost.count()===(c.chief_door_raw==="5"&&c.chief_door_palace==="2"?1:0));
  if(await rehost.count())check(tag+"_rehost_label",(await rehost.innerText()).includes("5 → 实际落宫 2（中宫寄坤）"));
  const prev=result.allowedPosts;await nine.getByRole("button",{name:"查阅巽4宫",exact:true}).click();check(tag+"_select_no_post",result.allowedPosts===prev);
  for(const name of ["专业详解","大众解读"]){
   await p.getByRole("tab",{name,exact:true}).click();check(tag+"_layer_"+name,await panel.isVisible()&&result.allowedPosts===prev);
  }
 }
 for(const entry of cases){
  const tag=entry.name,prev=result.allowedPosts;
  if(!entry.detailOnly){
   await p.goto(base+"/qimen",{waitUntil:"domcontentloaded"});
   await p.locator("#field-date").fill(entry.value.slice(0,10));await p.locator("#field-time").fill(entry.value.slice(11,16));
   pending={entry};await p.getByRole("button",{name:"确认资料",exact:true}).click();
   await wait(tag+"_home_delivered",()=>!!pending.delivered&&pending.browserSeen===true);
   const original=pending.body.chart;await verify(tag+"_home",entry,pending.body);
   const link=p.getByRole("link",{name:"查看完整结果页",exact:true});check(tag+"_link_exact",await link.getAttribute("href")==="/qimen/result?value="+encodeURIComponent(entry.value));
   pending={entry};await link.click();await wait(tag+"_detail_delivered",()=>!!pending.delivered&&pending.browserSeen===true);
   check(tag+"_detail_same_chart",equal(original,pending.body.chart));
   await verify(tag+"_detail",entry,pending.body);check(tag+"_exact_requests",result.allowedPosts===prev+2);
  }else{
   // Existing entry accepts minute precision only. No edit to the wire
   // contract: the already supported detail URL preserves exact seconds.
   pending={entry};await p.goto(base+"/qimen/result?value="+encodeURIComponent(entry.value),{waitUntil:"domcontentloaded"});
   await wait(tag+"_detail_delivered",()=>!!pending.delivered&&pending.browserSeen===true);await verify(tag+"_detail",entry,pending.body);
   check(tag+"_exact_requests",result.allowedPosts===prev+1);
  }
  pending=null;
 }
 await ai("after");
 check("exact_10_http",result.allowedPosts===10&&result.positiveAttempts===10&&equal(result.statuses,Array(10).fill(200))&&equal(result.browserStatuses,result.statuses));
 check("exact_facts",result.layouts===60&&result.factChecks===720&&result.screenshots===10);
 check("zero_guards",["external","blocked","sockets","pageErrors","redirects"].every(k=>result[k]===0));
 result.success=true;
}catch(e){result.failed=active;result.failureType=e?.name==="TimeoutError"?"timeout":"verification_or_runtime";}
finally{try{await ctx?.close();}catch{result.success=false;}try{await browser?.close();}catch{result.success=false;}}
result.checks=result.checkIds.length;if(initialized)await writeFile(join(out,"summary.json"),JSON.stringify(result,null,2)+"\n",{mode:0o600,flag:"wx"});
console.log("QIMEN_RETURNED_FACTS_REAL_SUMMARY",JSON.stringify(result));if(!result.success)process.exitCode=1;
