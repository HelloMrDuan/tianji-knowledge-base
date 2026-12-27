// Real reviewed backend + exact static candidate. No test doubles, provider,
// personal birth data, production traffic, or additional bazi profile requests.
import { mkdir, readdir, readFile, writeFile, stat, realpath } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { get as httpGet } from "node:http";

const base=process.env.AUDIT_BASE_URL, out=process.env.AUDIT_OUTPUT_DIR;
const source=process.env.AUDIT_SOURCE_DIR, expected=process.env.AUDIT_EXPECTED_SHA;
const web=resolve(process.env.PLAYWRIGHT_MODULE_DIR||process.cwd()), chromiumPath=process.env.PROTOTYPE_CHROMIUM;
const dist=resolve(process.env.AUDIT_STATIC_DIST||join(web,"dist"));
const old=process.env.AUDIT_MODE==="baseline", endpoint="/api/v1/scenarios/public", aiPath="/api/v1/ai/status";
const report={schema:"tianji-compat-first-dayun-real-v1",mode:old?"baseline":"candidate",success:false,checks:0,sourceExact:false,staticExact:false,aiBeforeFalse:false,aiAfterFalse:false,allowedPosts:0,upstream200:0,browser200:0,scenes:0,matchedPeopleMethods:0,inclusive:0,exclusive:0,noRole:0,unresolved:0,mirrorMatched:false,oldFalseCurrent:0,oldFalseUpper:0,oldPhantomLayers:0,layouts:0,targets:0,external:0,blocked:0,ws:0,redirects:0,pageErrors:0,screenshots:0};
let phase="setup",browser,ctx,created=false;process.umask(0o077);
function check(id,v){phase=id;if(v!==true)throw Error("verification");report.checks++;}
const same=(a,b)=>a&&typeof a==="object"&&Object.keys(a).sort().join(",")===Object.keys(b).sort().join(",")&&Object.entries(b).every(([k,v])=>v&&typeof v==="object"?same(a[k],v):a[k]===v);
const norm=s=>String(s??"").replace(/\s+/g," ").trim();
const git=(...args)=>execFileSync("git",args,{cwd:source,encoding:"utf8",stdio:["ignore","pipe","ignore"]}).trim();
const get=path=>new Promise((ok,no)=>{const u=new URL(path,base);if(u.origin!==base)return no(Error("origin"));const req=httpGet(u,r=>{let n=0;const chunks=[];r.on("data",b=>{n+=b.length;if(n>32*1024*1024)req.destroy(Error("size"));else chunks.push(b);});r.on("end",()=>ok({status:r.statusCode,body:Buffer.concat(chunks)}));r.on("error",no);});req.on("error",no);req.setTimeout(15000,()=>req.destroy(Error("timeout")));});
async function ai(before){const r=await get(aiPath);check(before?"before_ai":"after_ai",r.status===200&&JSON.parse(r.body.toString()).ai_enabled===false);report[before?"aiBeforeFalse":"aiAfterFalse"]=true;}
async function staticProof(){const local=await readFile(join(dist,"index.html")),actual=await get("/"),html=local.toString("utf8");check("static_exact_root",actual.status===200&&actual.body.equals(local)&&!html.includes("/@vite/client")&&!html.includes("/@react-refresh"));const assets=[...new Set([...html.matchAll(/(?:src|href)=["'](\/assets\/[^"']+)["']/g)].map(x=>x[1]))];check("static_assets_list",assets.some(x=>x.endsWith(".js"))&&assets.some(x=>x.endsWith(".css")));for(const path of assets){check("asset_path_safe",/^\/assets\/[A-Za-z0-9_.-]+$/.test(path));const r=await get(path);check("asset_exact",r.status===200&&r.body.equals(await readFile(join(dist,path.slice(1)))));}report.staticExact=true;}
async function wait(id,pred,timeout=30000){const end=Date.now()+timeout;while(Date.now()<end){if(await pred()){check(id,true);return;}await new Promise(r=>setTimeout(r,50));}check(id,false);}
async function paint(page){await page.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(ok)))));}
const persons=[
 {date:"1971-04-03",time:"18:36",role:"female"},
 {date:"2000-02-01",time:"12:00",role:"male"},
];
const cases=[
 {id:"both",people:persons,theme:"paper"},
 {id:"reverse",people:[...persons].reverse(),theme:"night"},
 {id:"one",people:[{date:"2000-01-07",time:"12:00",role:""},persons[0]],theme:"paper"},
 {id:"unresolved",people:[{date:"1971-04-05",time:"18:36",role:"male"},{...persons[1],role:""}],theme:"night"},
];
const methods={sanming:"三命口径",shenfeng:"神峰口径"};
const factsSeen=[];
function makeInput(people){const input={};for(const [i,p] of people.entries()){const k="person_"+(i?"b":"a");input[k+"_birth_value"]=p.date+"T"+p.time+":00+08:00";input[k+"_zone"]="Asia/Shanghai";if(p.role)input[k+"_traditional_role"]=p.role;}return input;}
function mirrorFacts(response){const f=response.result.compatibility_presentation.sections.find(s=>s.id==="dayun").facts;return ["person_a","person_b"].map(k=>Object.fromEntries(Object.entries(f[k].methods||{}).map(([m,v])=>[m,{status:v.status,direction:v.direction,entry:v.entries[0]}])));}
async function verifyDisplay(panel, id, data, method, count=true){
 const row=panel.locator('[data-dayun-person="'+id+'"]'),value=data["person_"+id];
 const visible=norm(await row.innerText());
 check("person_card_"+id,await row.count()===1);
 if(value.status==="not_available"){check("not_available",visible.includes("未选择传统大运口径")&&await row.locator("[data-dayun-ganzhi]").count()===0);if(count)report.noRole++;return;}
 const v=value.methods[method];
 if(v.status==="unresolved"){check("unresolved",visible.includes("交运时间暂不可判")&&await row.locator("[data-dayun-ganzhi]").count()===0);if(count)report.unresolved++;return;}
 check("exact_method",v.status==="converted"&&v.method===method&&v.entries.filter(e=>e.period_index===1).length===1);
 const first=v.entries.find(e=>e.period_index===1),i=first.start_interval;
 check("first_only_fact",first.state==="interval"&&typeof i.max_inclusive==="boolean"&&visible.includes("第 1 运 "+first.ganzhi)&&visible.includes(v.direction.label)&&visible.includes(first.ten_god_relative_to_natal_day_stem));
 const band=row.getByLabel("首运交运区间",{exact:true});
 check("exact_interval",await band.isVisible()&&norm(await band.innerText()).includes(i.earliest)&&norm(await band.innerText()).includes(i.latest));
 check("exact_upper",visible.includes(i.max_inclusive?"（含上限）":"（不含上限）")&&!visible.includes(i.max_inclusive?"（不含上限）":"（含上限）"));
 check("no_later_periods",await row.locator("[data-dayun-ganzhi]").count()===1&&!/第 [2-8] 运/.test(visible));
 if(count){report.matchedPeopleMethods++;report[i.max_inclusive?"inclusive":"exclusive"]++;}
}
async function run(s){
 const plan={scenario_id:"compatibility",input:makeInput(s.people)},records=[];
 ctx=await browser.newContext({locale:"zh-CN",timezoneId:"Asia/Shanghai",viewport:{width:390,height:844},serviceWorkers:"block",acceptDownloads:false});
 check("ws_guard",typeof ctx.routeWebSocket==="function");
 await ctx.routeWebSocket("**/*",socket=>{report.ws++;socket.close();});
 await ctx.addInitScript(t=>localStorage.setItem("tianji.theme",t),s.theme);
 await ctx.route("**/*",async route=>{
  const req=route.request(),u=new URL(req.url());
  try{
   if(["blob:","data:"].includes(u.protocol))return route.continue();
   if(u.origin!==base){report.external++;return route.abort();}
   if(["GET","HEAD"].includes(req.method())){
    if(u.pathname.startsWith("/api/")&&u.pathname!==aiPath){report.blocked++;return route.abort();}
    const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:20000});if(r.status()>=300&&r.status()<400&&r.headers().location){report.redirects++;return route.abort();}
    return route.fulfill({response:r});
   }
   if(records.length||req.method()!=="POST"||u.search||u.pathname!==endpoint||!same(req.postDataJSON(),plan)){report.blocked++;return route.abort();}
   const row={request:req,status:null,body:null,delivered:false,browser:false};records.push(row);report.allowedPosts++;
   const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:29000});row.status=r.status();
   if(r.status()>=300&&r.status()<400&&r.headers().location){report.redirects++;return route.abort();}
   if(row.status===200){row.body=await r.json();report.upstream200++;}
   await route.fulfill({response:r});row.delivered=true;
  }catch{report.blocked++;try{await route.abort();}catch{}}
 });
 const p=await ctx.newPage();p.on("pageerror",()=>report.pageErrors++);p.on("response",r=>{const row=records.find(x=>x.request===r.request());if(row&&!row.browser){row.browser=r.status()===200;if(row.browser)report.browser200++;}});
 try{
  phase=s.id+"_open";await p.goto(base+"/compatibility-structure",{waitUntil:"domcontentloaded"});
  for(const [i,person] of s.people.entries()){
   await p.getByLabel("显示称呼",{exact:true}).nth(i).fill(i?"乙方测试称呼":"甲方测试称呼");
   await p.getByLabel("出生日期",{exact:true}).nth(i).fill(person.date);
   await p.getByLabel("出生时间",{exact:true}).nth(i).fill(person.time);
   await p.locator(".compat-person-input").nth(i).locator("select").last().selectOption(person.role);
  }
  check("no_early_post",records.length===0);await p.getByRole("button",{name:"生成双人结构",exact:true}).click();
  await wait("real_report",async()=>records.length===1&&records[0].delivered&&records[0].browser&&await p.locator(".compat-result").isVisible());
  const response=records[0].body,data=response.result,facts=data.compatibility_presentation.sections.find(x=>x.id==="dayun").facts;
  check("authentic_contract",response.scenario_id==="compatibility"&&response.deterministic===true&&response.status==="production_limited"&&response.public_release===false&&facts.periods_opened==="first_only"&&data.compatibility_presentation.interpretation_allowed===false&&Object.keys(response.evidence).length>0);
  check("existing_matrix",await p.getByRole("table",{name:"双方四柱逐柱对照",exact:true}).locator("tbody button").count()===16);
  for(const [i,person] of s.people.entries()){
   const value=facts[i?"person_b":"person_a"];
   check("role_truth",person.role?["presented","unresolved"].includes(value.status):value.status==="not_available");
  }
  if(s.id==="both"||s.id==="reverse")factsSeen.push(mirrorFacts(response));
  if(old){
   const t=p.locator(".compat-result .qb-timeline");check("old_false_current",await t.isVisible()&&norm(await t.innerText()).includes("当前大运")&&norm(await t.innerText()).includes("我方第 1 运 "+facts.person_a.methods.sanming.entries[0].ganzhi));report.oldFalseCurrent++;
   check("old_phantom_layers",norm(await t.innerText()).includes("今年流年")&&norm(await t.innerText()).includes("本月"));report.oldPhantomLayers+=2;
   await t.scrollIntoViewIfNeeded();await paint(p);await p.screenshot({path:join(out,s.id+"-before-overview.png"),animations:"disabled"});report.screenshots++;
   await p.getByTestId("dual-layer-toggle").getByRole("tab",{name:"专业详解"}).click();
   const detail=p.getByLabel("双方大运 · 只看首运",{exact:true});
   check("old_first_true_bound",facts.person_a.methods.sanming.entries[0].start_interval.max_inclusive===true);
   const text=norm(await detail.locator(".compat-presentation-card").first().innerText());
   check("old_false_upper",text.includes("（不含上限）"));report.oldFalseUpper++;
   await detail.scrollIntoViewIfNeeded();await paint(p);await p.screenshot({path:join(out,s.id+"-before-detail.png"),animations:"disabled"});report.screenshots++;
  }else{
   const panel=p.getByTestId("compat-first-dayun-overview");check("scope",await panel.isVisible()&&norm(await panel.innerText()).includes("只显示第 1 运")&&await p.locator(".compat-result .qb-timeline").count()===0&&!norm(await panel.innerText()).includes("当前大运"));
   for(const method of ["sanming","shenfeng"]){
    await panel.getByRole("button",{name:methods[method],exact:true}).click();
    check("method_selected",await panel.getByRole("button",{name:methods[method],exact:true}).getAttribute("aria-pressed")==="true");
    for(const [i,id] of ["a","b"].entries()){
     check("person_label",norm(await panel.locator('[data-dayun-person="'+id+'"] h3').innerText()).includes(i?"乙方测试称呼":"甲方测试称呼"));
     await verifyDisplay(panel,id,facts,method);
    }
    check("same_request",records.length===1);
   }
   for(const width of [360,390,1280]){
    await p.setViewportSize({width,height:844});await paint(p);const b=await panel.boundingBox();
    check("no_overflow_"+width,!!b&&b.x>=0&&b.x+b.width<=width&&await panel.evaluate(e=>e.scrollWidth<=e.clientWidth)&&await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));report.layouts++;
    for(const b of await panel.getByRole("button").all()){const bb=await b.boundingBox();check("target_44",!!bb&&bb.height>=44);report.targets++;}
   }
   await p.setViewportSize({width:390,height:844});await panel.getByRole("button",{name:"三命口径",exact:true}).click();await panel.scrollIntoViewIfNeeded();await paint(p);
   await p.screenshot({path:join(out,s.id+"-after-overview.png"),animations:"disabled"});report.screenshots++;
   await panel.getByRole("button",{name:"神峰口径",exact:true}).click();
   await panel.getByRole("button",{name:"查看双方首运详解",exact:true}).click();
   const detail=p.getByLabel("双方大运 · 只看首运",{exact:true});
   check("detail_disclosed",await detail.locator("details").first().evaluate(e=>e.open)===true&&await detail.getByRole("tab",{name:"神峰口径",exact:true}).getAttribute("aria-selected")==="true");
   for(const [i,id] of ["a","b"].entries()){
    const card=detail.locator(".compat-presentation-card").nth(i),value=facts["person_"+id],txt=norm(await card.innerText());
    if(value.status==="not_available")check("detail_missing",txt.includes("未选择传统大运口径"));
    else if(value.methods.shenfeng.status==="unresolved")check("detail_unresolved",txt.includes("交运时间暂不可判"));
    else {const first=value.methods.shenfeng.entries[0];check("detail_exact",txt.includes(first.ganzhi)&&txt.includes(first.start_interval.earliest)&&txt.includes(first.start_interval.latest));}
   }
   await detail.getByRole("tab",{name:"三命口径",exact:true}).click();
   check("detail_synchronizes_summary",await panel.getByRole("button",{name:"三命口径",exact:true}).getAttribute("aria-pressed")==="true");
   for(const [i,id] of ["a","b"].entries())await verifyDisplay(panel,id,facts,"sanming",false);
   await detail.scrollIntoViewIfNeeded();await paint(p);await p.screenshot({path:join(out,s.id+"-after-detail.png"),animations:"disabled"});report.screenshots++;
  }
  check("no_second_calculation",records.length===1);report.scenes++;
 }finally{try{await ctx.close();}catch{report.blocked++;}ctx=null;}
}
try{
 check("loopback",typeof base==="string"&&/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(base)&&Number(new URL(base).port)<=65535);
 check("paths",typeof source==="string"&&isAbsolute(source)&&typeof out==="string"&&isAbsolute(out)&&resolve(out)===out&&out!=="/");
 check("source_exact",typeof expected==="string"&&/^[a-f0-9]{40}$/.test(expected)&&git("rev-parse","HEAD")===expected&&git("status","--porcelain","--untracked-files=no")==="");report.sourceExact=true;
 check("chromium_path",typeof chromiumPath==="string"&&isAbsolute(chromiumPath)&&(await stat(chromiumPath)).isFile());
 await mkdir(out,{mode:0o700});check("fresh_output",(await readdir(out)).length===0&&await realpath(out)===out);created=true;
 await ai(true);await staticProof();const {chromium}=createRequire(join(web,"package.json"))("playwright");
 browser=await chromium.launch({executablePath:chromiumPath,headless:true,args:["--no-sandbox","--disable-background-networking","--no-proxy-server","--mute-audio"]});
 for(const s of old?[cases[0]]:cases)await run(s);
 if(!old){check("mirrored_facts",factsSeen.length===2&&JSON.stringify(factsSeen[0][0])===JSON.stringify(factsSeen[1][1])&&JSON.stringify(factsSeen[0][1])===JSON.stringify(factsSeen[1][0]));report.mirrorMatched=true;check("both_methods_missing_resolved",report.matchedPeopleMethods===10&&report.inclusive===3&&report.exclusive===7&&report.noRole===4&&report.unresolved===2);check("layout_and_target_counts",report.layouts===12&&report.targets===36&&report.screenshots===8);}
 else check("old_bugs_proven",report.oldFalseCurrent===1&&report.oldFalseUpper===1&&report.oldPhantomLayers===2&&report.screenshots===2);
 await ai(false);check("exact_posts",report.allowedPosts===(old?1:4)&&report.upstream200===report.allowedPosts&&report.browser200===report.allowedPosts&&report.scenes===report.allowedPosts);
 check("zero_guards",["external","blocked","ws","redirects","pageErrors"].every(k=>report[k]===0));report.success=true;
}catch(e){report.failure=phase;report.failureType=e?.name==="TimeoutError"?"timeout":"verification_or_runtime";}
finally{try{await ctx?.close();}catch{report.success=false;}try{await browser?.close();}catch{report.success=false;}}
if(created)await writeFile(join(out,"summary.json"),JSON.stringify(report,null,2)+"\n",{mode:0o600,flag:"wx"});
console.log("COMPAT_FIRST_DAYUN_REAL_SUMMARY",JSON.stringify(report));if(!report.success)process.exitCode=1;
