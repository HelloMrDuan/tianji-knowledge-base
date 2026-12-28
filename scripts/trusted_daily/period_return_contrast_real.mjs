// Source-verified static build and actual loopback backend; fixed synthetic inputs only.
// Measure the readable return-card text against every concrete gradient endpoint.
// Never export source text, identities, internal evidence IDs, or raw responses.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, join, isAbsolute } from "node:path";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";

const base=process.env.AUDIT_BASE_URL,out=process.env.AUDIT_OUTPUT_DIR,source=process.env.AUDIT_SOURCE_DIR,expected=process.env.AUDIT_EXPECTED_SHA;
const web=resolve(process.env.PLAYWRIGHT_MODULE_DIR||process.cwd()),executablePath=process.env.PROTOTYPE_CHROMIUM;
const E="/api/v1/scenarios/public",D="/api/v1/public/execute",A="/api/v1/ai/status";
const birth_value="2000-01-07T12:00:00+08:00",birth_zone="Asia/Shanghai",strength_variant="ditiansui-root-visibility-v1";
const scenario=(id,input)=>({path:E,body:{scenario_id:id,input:{birth_value,birth_zone,...input}}});
const scenes=[
 {id:"daily",page:"/daily-structure",card:".daily-return",plan:[scenario("daily",{target_date:"2026-10-04"})]},
 {id:"weekly",page:"/weekly-structure",card:".period-return",plan:[scenario("weekly",{anchor_date:"2026-10-04"})]},
 {id:"monthly",page:"/monthly-structure",card:".period-return",plan:[scenario("monthly",{target_month:"2026-10"})]},
];
const receipt={schema:"period-return-contrast-real-v1",success:false,sourceExact:false,staticExact:false,checks:0,posts:0,http200:0,browser200:0,contrastChecks:0,minimumContrast:99,layouts:0,screenshots:0,external:0,blocked:0,sockets:0,redirects:0,pageErrors:0,pages:[]};
let phase="setup",browser,ctx,initialized=false;
function check(id,value){phase=id;if(!value)throw Error("check");receipt.checks++;}
const git=(...args)=>execFileSync("git",args,{cwd:source,encoding:"utf8"}).trim();
const stable=x=>Array.isArray(x)?x.map(stable):x&&typeof x==="object"?Object.fromEntries(Object.entries(x).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,stable(v)])):x;
const equal=(a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b));
async function get(path){const r=await fetch(base+path,{redirect:"error",signal:AbortSignal.timeout(20000)});check("get",r.status===200);return Buffer.from(await r.arrayBuffer());}
async function run(scene){
 const records=[],start=receipt.posts,prior=receipt.contrastChecks;let min=99;
 const c=(id,value)=>check(scene.id+"_"+id,value);
 ctx=await browser.newContext({locale:"zh-CN",timezoneId:"Asia/Shanghai",viewport:{width:390,height:844},serviceWorkers:"block",acceptDownloads:false});
 await ctx.addInitScript(()=>{localStorage.setItem("tianji.theme","night");localStorage.setItem("tianji.scenario.target-year.v1","2026");});
 await ctx.routeWebSocket("**/*",ws=>{receipt.sockets++;ws.close();});
 await ctx.route("**/*",async route=>{
  const req=route.request(),u=new URL(req.url()),method=req.method();
  try {
   if(["data:","blob:"].includes(u.protocol))return route.continue();
   if(u.origin!==base){receipt.external++;return route.abort();}
   let record;
   if(method==="GET"||method==="HEAD"){if(u.pathname.startsWith("/api/")&&u.pathname!==A){receipt.blocked++;return route.abort();}}
   else{
    const planned=scene.plan[records.length];
    if(!planned||method!=="POST"||u.pathname!==planned.path||u.search||!equal(req.postDataJSON(),planned.body)){receipt.blocked++;return route.abort();}
    record={request:req};records.push(record);receipt.posts++;
   }
   const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:60000});
   if(r.status()>=300&&r.status()<400&&r.headers().location){receipt.redirects++;return route.abort();}
   if(record){if(r.status()!==200){receipt.blocked++;return route.abort();}record.body=await r.json();receipt.http200++;}
   return route.fulfill({response:r});
  }catch{receipt.blocked++;try{await route.abort();}catch{}}
 });
 const p=await ctx.newPage();p.on("pageerror",()=>receipt.pageErrors++);
 p.on("response",r=>{const rec=records.find(x=>x.request===r.request());if(rec&&!rec.browser&&r.status()===200){rec.browser=true;receipt.browser200++;}});
 await p.goto(base+scene.page,{waitUntil:"domcontentloaded"});
 if(scene.id==="weekly"||scene.id==="monthly"){
  await p.getByLabel("出生日期",{exact:true}).fill("2000-01-07");await p.getByLabel("出生时间",{exact:true}).fill("12:00");
  await p.getByLabel(scene.id==="weekly"?"本周参考日期":"查看月份",{exact:true}).fill(scene.id==="weekly"?"2026-10-04":"2026-10");
 }else{
  await p.getByRole("button",{name:"填入示例",exact:true}).click();
  if(scene.id==="daily")await p.getByLabel("查看日期",{exact:true}).fill("2026-10-04");
  if(scene.id==="yearly")await p.getByLabel("目标年份",{exact:true}).fill("2026");
  if(scene.id==="career")await p.getByLabel("观察年份",{exact:true}).fill("2026");
 }
 c("no_early_post",records.length===0);
 if(scene.id==="bazi")await p.getByRole("button",{name:"生成基础档案",exact:true}).click();
 else if(scene.id==="career")await p.getByRole("button",{name:"查看事业财运结构",exact:true}).click();
 else await p.locator("form button[type=submit]").first().click();
 await p.getByTestId("core-interpretation").waitFor({state:"visible",timeout:60000});
 const deadline=Date.now()+60000;while((records.length!==scene.plan.length||records.some(x=>!x.body||!x.browser))&&Date.now()<deadline)await new Promise(r=>setTimeout(r,75));
 c("real_posts",records.length===scene.plan.length&&records.every(x=>x.body&&x.browser));c("deterministic",records.every(x=>x.body.deterministic===true));
 const card=p.locator(scene.card);await card.waitFor({state:"visible",timeout:20000});
 const before=records.length;
 for(const theme of ["night","paper"]){
  if(await p.locator("html").getAttribute("data-theme")!==theme){
   await p.getByRole("button",{name:/切换为(米白宣纸|深青夜景)主题/}).click();
   c("theme",await p.locator("html").getAttribute("data-theme")===theme);
  }
  for(const width of [360,390,1280]){
   await p.setViewportSize({width,height:844});
   const result=await card.locator(".eyebrow,h2,p,a").evaluateAll(nodes=>{
    const rgb=s=>Array.from(s.matchAll(/rgba?\((\d+(?:\.\d+)?)[,\s]+(\d+(?:\.\d+)?)[,\s]+(\d+(?:\.\d+)?)(?:[,\s/]+(\d+(?:\.\d+)?))?\)/g),m=>[+m[1],+m[2],+m[3],m[4]===undefined?1:+m[4]]);
    const lum=x=>x.slice(0,3).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
    const ratio=(a,b)=>{const x=lum(a),y=lum(b);return(Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
    return nodes.map(n=>{
     const color=rgb(getComputedStyle(n).color)[0];let bgs=[];
     for(let el=n;el&&!bgs.length;el=el.parentElement){
      const s=getComputedStyle(el);bgs=rgb(s.backgroundImage).filter(c=>c[3]===1);
      if(!bgs.length)bgs=rgb(s.backgroundColor).filter(c=>c[3]===1);
     }
     return {tag:n.tagName,kind:n.classList.contains("eyebrow")?"eyebrow":n.className||n.tagName,ratio:color&&bgs.length?Math.min(...bgs.map(bg=>ratio(color,bg))):0};
    });
   });
   c("count",result.length>=7);
   for(const item of result){c("text_contrast_"+item.kind,item.ratio>=4.5);receipt.contrastChecks++;min=Math.min(min,item.ratio);}
   c("card_width",await card.evaluate(el=>el.scrollWidth-el.clientWidth)<=1);
   c("page_width",await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)<=1);receipt.layouts++;
   if(width===390){await card.scrollIntoViewIfNeeded();await card.screenshot({path:join(out,scene.id+"-"+theme+".png"),animations:"disabled"});receipt.screenshots++;}
  }
 }
 c("no_extra_post",records.length===before&&receipt.posts===start+1);
 receipt.minimumContrast=Math.min(receipt.minimumContrast,min);
 receipt.pages.push({id:scene.id,contrastChecks:receipt.contrastChecks-prior,minimumContrast:min});
 await ctx.close();ctx=null;
}
try{
 check("loopback",/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(base));check("paths",isAbsolute(out)&&isAbsolute(source)&&isAbsolute(executablePath)&&/^[a-f0-9]{40}$/.test(expected));
 check("exact_source",git("rev-parse","HEAD")===expected&&git("status","--porcelain","--untracked-files=no")==="");receipt.sourceExact=true;
 await mkdir(out,{mode:0o700});initialized=true;
 check("ai_before",JSON.parse((await get(A)).toString()).ai_enabled===false);
 const local=await readFile(join(web,"dist/index.html"));check("static_root",(await get("/")).equals(local));
 for(const match of local.toString().matchAll(/(?:src|href)=["'](\/assets\/[^"']+)["']/g))check("asset_exact",(await get(match[1])).equals(await readFile(join(web,"dist",match[1].slice(1)))));receipt.staticExact=true;
 const {chromium}=createRequire(join(web,"package.json"))("playwright");browser=await chromium.launch({executablePath,headless:true,args:["--no-sandbox","--disable-background-networking","--no-proxy-server"]});
 for(const scene of scenes)await run(scene);
 check("ai_after",JSON.parse((await get(A)).toString()).ai_enabled===false);
 check("counts",receipt.posts===3&&receipt.http200===3&&receipt.browser200===3&&receipt.pages.length===3&&receipt.minimumContrast>=4.5&&receipt.layouts===18&&receipt.screenshots===6&&receipt.contrastChecks>=126);
 check("zero_guards",["external","blocked","sockets","redirects","pageErrors"].every(k=>receipt[k]===0));receipt.success=true;
}catch(e){receipt.failure=phase;receipt.failureType=e?.name==="TimeoutError"?"timeout":"verification";}
finally{await ctx?.close();await browser?.close();}
if(initialized)await writeFile(join(out,"summary.json"),JSON.stringify(receipt,null,2)+"\n",{mode:0o600,flag:"wx"});
console.log(JSON.stringify(receipt));if(!receipt.success)process.exitCode=1;
