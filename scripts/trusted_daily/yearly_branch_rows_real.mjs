// Full trusted sealed-runtime acceptance; no fixtures or response substitutions.
// AUDIT_BASE_URL/AUDIT_SOURCE_DIR/AUDIT_EXPECTED_SHA/AUDIT_OUTPUT_DIR,
// PLAYWRIGHT_MODULE_DIR (web/visual-prototype) and PROTOTYPE_CHROMIUM.
import {createRequire} from "node:module";
import {readFile,mkdir,writeFile} from "node:fs/promises";
import {resolve,join,isAbsolute} from "node:path";
import {execFileSync} from "node:child_process";
import assert from "node:assert/strict";
const {AUDIT_BASE_URL:base,AUDIT_SOURCE_DIR:source,AUDIT_EXPECTED_SHA:sha,AUDIT_OUTPUT_DIR:out,PROTOTYPE_CHROMIUM:chrome}=process.env;
const web=resolve(process.env.PLAYWRIGHT_MODULE_DIR||process.cwd());
assert.match(base||"",/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/);assert.ok(Number(new URL(base).port)<=65535);
assert.ok([source,out,web,chrome].every(v=>v&&isAbsolute(v)));assert.match(sha||"",/^[0-9a-f]{40}$/);
const git=(...args)=>execFileSync("git",args,{cwd:source,encoding:"utf8"}).trim();
assert.equal(git("rev-parse","HEAD"),sha);assert.equal(git("status","--porcelain"),"");
process.umask(0o077);await mkdir(out,{recursive:true});
const report={schema:"tianji-yearly-branch-rows-real-v1",success:false,head:sha,checks:0,http200:0,realPages:0,quickRows:0,detailRows:0,hitCards:0,noHitRows:0,linkedQuotes:0,sourceTargets:0,layouts:0,screenshots:0,external:0,blocked:0,redirects:0,ws:0,pageErrors:0,aiBeforeFalse:false,aiAfterFalse:false,staticExact:false};
const check=(v,m)=>{assert.ok(v,m);report.checks++;};
const eq=(a,b,m)=>{assert.deepEqual(a,b,m);report.checks++;};
const http=async(path,input)=>{
  const u=new URL(path,base);check(u.origin===base,"origin");
  return fetch(u,{redirect:"error",signal:AbortSignal.timeout(30000),...(input?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({scenario_id:"yearly",input})}:{})});
};
async function ai(){const r=await http("/api/v1/ai/status");eq(r.status,200,"status");eq((await r.json()).ai_enabled,false,"AI disabled");}
async function chart(input){const r=await http("/api/v1/scenarios/public",input);eq(r.status,200,"real API");report.http200++;return r.json();}
const labels={six_harmony:"六合",harm:"六害",clash:"六冲"};
const keys=["year","month","day","hour"];
let browser;
try{
  await ai();report.aiBeforeFalse=true;
  const index=await readFile(join(web,"dist/index.html"));const r=await http("/");eq(r.status,200,"static");eq(Buffer.from(await r.arrayBuffer()),index,"exact index");
  const assets=[...new Set([...index.toString("utf8").matchAll(/(?:src|href)=["'](\/assets\/[^"']+)["']/g)].map(m=>m[1]))];
  check(assets.some(x=>x.endsWith(".js"))&&assets.some(x=>x.endsWith(".css")),"build");
  for(const a of assets){check(/^\/assets\/[A-Za-z0-9_.-]+$/.test(a),"asset path");const rr=await http(a);eq(rr.status,200,"asset");eq(Buffer.from(await rr.arrayBuffer()),await readFile(join(web,"dist",a.slice(1))),"exact asset");}
  report.staticExact=true;
  const require=createRequire(join(web,"package.json"));const {chromium}=require("playwright");
  browser=await chromium.launch({executablePath:chrome,args:["--no-sandbox"]});
  const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:"block"});
  await ctx.route("**/*",r=>{if(new URL(r.request().url()).origin!==base){report.external++;report.blocked++;return r.abort();}return r.continue();});
  const page=await ctx.newPage();page.on("pageerror",()=>report.pageErrors++);page.on("websocket",()=>report.ws++);page.on("request",r=>{if(r.redirectedFrom())report.redirects++;});
  const quick=page.getByRole("region",{name:"流年四柱关系速览"}),full=page.locator(".yearly-branch-section");
  for(const [year,expected] of [[2026,2],[2027,3],[2028,0]]){
    await page.goto(base+"/yearly-structure");await page.getByRole("button",{name:"填入示例"}).click();await page.getByLabel("目标年份").fill(String(year));
    const pending=page.waitForResponse(r=>r.url()===base+"/api/v1/scenarios/public"&&r.request().method()==="POST"&&r.request().postDataJSON()?.scenario_id==="yearly");
    await page.getByRole("button",{name:`查看 ${year} 流年结构`}).click();const response=await pending;
    eq(response.status(),200,"real UI API");report.http200++;report.realPages++;
    const req=response.request().postDataJSON();eq(req.input.target_year,year,"input year");check(req.input.birth_value.includes("2000-01-07T12:00"),"synthetic birth");
    const data=await response.json(),direct=await chart(req.input);
    // The report can carry additional public explanation fields; compare the full
    // exact factual sections and evidence, not an arbitrary time-dependent envelope.
    for(const k of ["natal","target_year","annual_branch_interactions"])eq(data.result[k],direct.result[k],"same actual returned facts");
    eq(data.evidence,direct.evidence,"same actual public evidence");
    const block=data.result.annual_branch_interactions;
    eq(block.evaluated_pairs,4,"four original pairs");eq(block.hits.length,expected,"known real sample");
    eq(block.interpretation_allowed,false,"no interpretation");
    eq(block.natal_branches_checked.map(r=>r.pillar).sort(),[...keys].sort(),"all four returned pillars");
    await page.getByTestId("dual-layer-toggle").getByRole("tab",{name:"大众解读"}).click();
    await quick.waitFor();eq(await quick.locator("[data-quick-pillar]").count(),4,"quick rows");report.quickRows+=4;
    eq(await full.isVisible(),false,"pro closed");
    for(const row of block.natal_branches_checked){
      const el=quick.locator(`[data-quick-pillar="${row.pillar}"]`);const text=await el.innerText();check(text.includes(row.branch),"quick branch");
      const hitNames=block.hits.filter(h=>h.natal_pillar===row.pillar).map(h=>labels[h.relation_type]);
      check(hitNames.length?hitNames.every(n=>text.includes(n)):text.includes("本组未命中"),"quick returned status");
    }
    await page.getByTestId("dual-layer-toggle").getByRole("tab",{name:"专业详解"}).click();await full.waitFor();
    eq(await full.locator("[data-yearly-pillar]").count(),4,"detail rows");report.detailRows+=4;
    for(const row of block.natal_branches_checked){
      const el=full.locator(`[data-yearly-pillar="${row.pillar}"]`),hits=block.hits.filter(h=>h.natal_pillar===row.pillar);
      check((await el.innerText()).includes("原局地支 "+row.branch),"detail identity");
      const hitsUI=el.locator(".yearly-branch-hit");eq(await hitsUI.count(),hits.length,"detail count");report.hitCards+=hits.length;
      eq(await el.locator(".yearly-branch-no-hit").count(),hits.length?0:1,"reviewed nonmatch");if(!hits.length)report.noHitRows++;
      for(let i=0;i<hits.length;i++){
        const item=hits[i],hitUI=hitsUI.nth(i),details=hitUI.locator(".yearly-branch-sources");
        check((await hitUI.innerText()).includes(labels[item.relation_type]),"returned category");
        const citations=[...new Set(item.evidence_ids)].map(id=>data.evidence[id]).filter(e=>e&&typeof e.original_text==="string"&&e.original_text.trim()&&(e.classic_title||e.title||e.source_title));
        if(citations.length){
          const summary=details.locator("summary");check((await summary.boundingBox()).height>=44,"touch target");report.sourceTargets++;
          await summary.click();const quotes=await details.locator("blockquote").allTextContents();
          eq(quotes,citations.map(e=>e.original_text+(e.original_text_excerpt||e.classic_title_excerpt?"（节选）":"")),"exact short citations");report.linkedQuotes+=quotes.length;
        }else eq(await hitUI.locator(".yearly-branch-evidence-missing").count(),1,"missing citations stated");
      }
    }
    for(const theme of ["night","paper"]){
      await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
      for(const width of [320,390,1280]){
        await page.setViewportSize({width,height:844});
        check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"page width");
        check(await quick.evaluate(e=>e.scrollWidth<=e.clientWidth),"quick width");check(await full.evaluate(e=>e.scrollWidth<=e.clientWidth),"detail width");report.layouts++;
        if(width===390){await quick.screenshot({path:join(out,`yearly-${year}-quick-${theme}.png`)});await full.screenshot({path:join(out,`yearly-${year}-detail-${theme}.png`)});report.screenshots+=2;}
      }
    }
    await page.setViewportSize({width:390,height:844});await page.getByLabel("目标年份").fill(String(year+1));eq(await quick.count(),0,"edit clears quick");eq(await full.count(),0,"edit clears detail");
  }
  await ai();report.aiAfterFalse=true;
  for(const k of ["external","blocked","redirects","ws","pageErrors"])eq(report[k],0,k);
  eq(report.http200,6,"real calls");eq(report.realPages,3,"real pages");eq(report.quickRows,12,"quick rows");eq(report.detailRows,12,"detail rows");eq(report.hitCards,5,"actual hits");eq(report.noHitRows,7,"actual nonhits");eq(report.layouts,18,"layouts");eq(report.screenshots,12,"images");
  check(report.sourceTargets===5&&report.linkedQuotes>=5,"all reviewed hit citations");
  report.success=true;
}finally{
  if(browser)await browser.close();
  await writeFile(join(out,"yearly-branch-rows-real-receipt.json"),JSON.stringify(report,null,2)+"\n");
}
console.log(JSON.stringify(report));
