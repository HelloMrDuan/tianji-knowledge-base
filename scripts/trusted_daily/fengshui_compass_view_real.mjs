// Full trusted-machine UI acceptance: no mocks, substitutions, or source changes.
// Invoke with AUDIT_BASE_URL, AUDIT_SOURCE_DIR, AUDIT_EXPECTED_SHA, AUDIT_OUTPUT_DIR,
// PLAYWRIGHT_MODULE_DIR (web/visual-prototype), PROTOTYPE_CHROMIUM.
import {createRequire} from "node:module";
import {readFile, mkdir, writeFile} from "node:fs/promises";
import {resolve, join, isAbsolute} from "node:path";
import {execFileSync} from "node:child_process";
import assert from "node:assert/strict";

const {AUDIT_BASE_URL:base,AUDIT_SOURCE_DIR:source,AUDIT_EXPECTED_SHA:sha,AUDIT_OUTPUT_DIR:out,PROTOTYPE_CHROMIUM:chrome}=process.env;
const web=resolve(process.env.PLAYWRIGHT_MODULE_DIR||process.cwd());
assert.match(base||"",/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/);
assert.ok(Number(new URL(base).port)<=65535);
assert.ok([source,out,web,chrome].every(v=>v&&isAbsolute(v)));
assert.match(sha||"",/^[0-9a-f]{40}$/);
const git=(...args)=>execFileSync("git",args,{cwd:source,encoding:"utf8"}).trim();
assert.equal(git("rev-parse","HEAD"),sha);
assert.equal(git("status","--porcelain"),"");
process.umask(0o077);
await mkdir(out,{recursive:true});
const result={schema:"tianji-compass-view-real-v1",success:false,head:sha,checks:0,actualHttp200:0,realPages:0,layouts:0,targets:0,external:0,blocked:0,redirects:0,pageErrors:0,ws:0,screenshots:0,aiBeforeFalse:false,aiAfterFalse:false,staticExact:false};
const check=(b,label)=>{assert.ok(b,label);result.checks++;};
const equal=(a,b,label)=>{assert.deepEqual(a,b,label);result.checks++;};
function visuallyAt(point,expected){
  const [x,y]=point.split(",").map(Number);
  const actual=(Math.atan2(x-150,150-y)*180/Math.PI+360)%360;
  check(Math.abs((actual-expected+540)%360-180)<1e-6,"rendered bearing");
}
const http=async(path,input)=>{
  const url=new URL(path,base);check(url.origin===base,"origin");
  return await fetch(url,{redirect:"error",signal:AbortSignal.timeout(20000),...(input===undefined?{}:{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({domain:"fengshui",variant:"compass-half-open-explicit-epoch-v1",input,mode:"production",explain:false})})});
};
const execute=async input=>{const r=await http("/api/v1/public/execute",input);equal(r.status,200,"actual chart");result.actualHttp200++;const data=await r.json();equal(data.explanation_status,"disabled","AI not used");return data.chart;};
const ai=async()=>{const r=await http("/api/v1/ai/status");equal(r.status,200,"AI status");equal((await r.json()).ai_enabled,false,"AI disabled");};
let browser;
try {
  await ai();result.aiBeforeFalse=true;
  const index=await readFile(join(web,"dist/index.html"));
  const local=await http("/");equal(local.status,200,"static root");
  equal(Buffer.from(await local.arrayBuffer()),index,"exact static");
  const assets=[...new Set([...index.toString("utf8").matchAll(/(?:src|href)=["'](\/assets\/[^"']+)["']/g)].map(m=>m[1]))];
  check(assets.some(a=>a.endsWith(".js"))&&assets.some(a=>a.endsWith(".css")),"real bundled static");
  for(const asset of assets){check(/^\/assets\/[A-Za-z0-9_.-]+$/.test(asset),"safe asset");const r=await http(asset);equal(r.status,200,"asset");equal(Buffer.from(await r.arrayBuffer()),await readFile(join(web,"dist",asset.slice(1))),"exact asset");}
  result.staticExact=true;
  const names=[..."子癸丑艮寅甲卯乙辰巽巳丙午丁未坤申庚酉辛戌乾亥壬"];
  for(const mountain of names){const c=await execute({mountain});equal(c.mountain,mountain,"reviewed reverse lookup");equal(c.sector.mountain,mountain,"reviewed sector");equal(c.opposite_sector.mountain,c.opposite,"opposite");}
  const require=createRequire(join(web,"package.json"));
  const {chromium}=require("playwright");
  browser=await chromium.launch({executablePath:chrome,args:["--no-sandbox"]});
  const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:"block"});
  await ctx.route("**/*",r=>{const req=r.request(),u=new URL(req.url());if(u.origin!==base){result.external++;result.blocked++;return r.abort();}return r.continue();});
  const page=await ctx.newPage();page.on("pageerror",()=>result.pageErrors++);page.on("websocket",()=>result.ws++);page.on("request",r=>{if(r.redirectedFrom())result.redirects++;});
  const graph=page.getByRole("figure",{name:"本次返回的二十四山测向方位图"});
  const cases=[[0,"子"],[359.99,"子"],[352.49,"壬"],[352.5,"子"],[7.49,"子"],[7.5,"癸"],[90,"卯"],[180,"午"],[270,"酉"]];
  for(const [degrees,mountain] of cases){
    const truth=await execute({degrees});equal(truth.mountain,mountain,"reviewed boundary");
    await page.goto(base+"/fengshui");equal(await graph.count(),0,"no pre-calculation chart");
    await page.locator("#field-bearing").fill(String(degrees));
    const submit=page.locator('form button[type="submit"]').first();
    const pending=page.waitForResponse(r=>r.url()===base+"/api/v1/public/execute"&&r.request().method()==="POST");
    await submit.click();const r=await pending;equal(r.status(),200,"actual entry");result.actualHttp200++;equal((await r.json()).chart,truth,"entry exact");
    await graph.waitFor();
    equal(await graph.locator("[data-angle]").getAttribute("data-angle"),String(degrees),"arrow matches angle");
    const text=await graph.innerText();check(text.includes("本向 "+truth.mountain)&&text.includes("对向 "+truth.opposite),"both returned names");
    const own=await graph.locator("[data-sector=own]").getAttribute("d"),other=await graph.locator("[data-sector=opposite]").getAttribute("d");
    check(!!own&&!!other&&own!==other,"two distinct sectors");
    visuallyAt((await graph.locator("[data-angle]").getAttribute("points")).split(" ")[0],degrees);
    for(const [path,row] of [[own,truth.sector],[other,truth.opposite_sector]]){
      visuallyAt(path.split(" ").slice(1,3).join(","),row.start_degrees);
      visuallyAt(path.split(" ").slice(9,11).join(","),row.end_degrees);
    }
    check((await submit.boundingBox()).height>=44,"entry target");result.targets++;
    const pending2=page.waitForResponse(r=>r.url()===base+"/api/v1/public/execute"&&r.request().method()==="POST");
    await page.getByRole("link",{name:"查看完整结果页",exact:true}).click();const r2=await pending2;equal(r2.status(),200,"actual detail");result.actualHttp200++;equal((await r2.json()).chart,truth,"detail exact");
    await graph.waitFor();equal(await graph.locator("[data-sector=own]").getAttribute("d"),own,"same own diagram");equal(await graph.locator("[data-sector=opposite]").getAttribute("d"),other,"same opposite diagram");
    result.realPages+=2;
    if(degrees===359.99||degrees===7.5){
      for(const theme of ["night","paper"]){
        await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
        for(const width of [320,390,1280]){
          await page.setViewportSize({width,height:844});
          check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"no viewport overflow");
          check(await graph.evaluate(e=>e.scrollWidth<=e.clientWidth),"no diagram overflow");result.layouts++;
          if(width===390){await graph.screenshot({path:join(out,`compass-${degrees}-${theme}.png`)});result.screenshots++;}
        }
      }
      await page.setViewportSize({width:390,height:844});
    }
  }
  await ai();result.aiAfterFalse=true;
  equal(result.actualHttp200,51,"actual calls");
  equal(result.realPages,18,"actual pages");equal(result.layouts,12,"layouts");equal(result.screenshots,4,"screenshots");equal(result.targets,9,"targets");
  for(const key of ["external","blocked","redirects","pageErrors","ws"]) equal(result[key],0,key);
  result.success=true;
} finally {
  if(browser)await browser.close();
  await writeFile(join(out,"fengshui-compass-view-real-receipt.json"),JSON.stringify(result,null,2)+"\n");
}
console.log(JSON.stringify(result));
