// One selected hexagram at a time through the existing public structural API.
// Test all 64 distinct selectors; output counts and local screenshots only,
// never raw response/excerpt corpora. Run on the approved offline stack.
import { mkdir, readdir, readFile, writeFile, stat, realpath } from "node:fs/promises";
import { isAbsolute, resolve, join } from "node:path";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { get as httpGet } from "node:http";
const base=process.env.TIANJI_ZERO_BASE_URL, out=process.env.TIANJI_ZERO_OUTPUT_DIR;
const web=resolve(process.cwd()), chromiumPath=process.env.PROTOTYPE_CHROMIUM;
const S="/api/v1/ai/status", E="/api/v1/public/execute";
const summary={schema:"tianji-yijing-classic-library-v1",success:false,checks:0,checkIds:[],
  statuses:[],browserStatuses:[],aiStatuses:[],aiFalse:[],external:0,blocked:0,sockets:0,
  pageErrors:0,redirects:0,allowedPosts:0,positiveAttempts:0,hexagrams:0,excerptRows:0,movingRows:0,screenshots:0};
let phase="setup",browser,ctx,initialized=false,pending=null;
process.umask(0o077);
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const keys=(a,b)=>a&&eq(Object.keys(a).sort(),Object.keys(b).sort())&&Object.keys(b).every(k=>typeof b[k]==="object"&&!Array.isArray(b[k])?keys(a[k],b[k]):eq(a[k],b[k]));
function check(id,v){phase=id;if(v!==true)throw new Error("verification");summary.checkIds.push(id);}
async function wait(id,pred,timeout=20000){const end=Date.now()+timeout;while(Date.now()<end){if(await pred()){check(id,true);return;}await new Promise(r=>setTimeout(r,50));}check(id,false);}
async function get(path){const u=new URL(path,base);if(u.origin!==base)throw new Error("origin");return new Promise((ok,no)=>{const req=httpGet(u,r=>{let size=0;const parts=[];r.on("data",b=>{size+=b.length;if(size>32*1024*1024)req.destroy(new Error("size"));else parts.push(b);});r.on("end",()=>ok({status:r.statusCode,body:Buffer.concat(parts)}));r.on("error",no);});req.on("error",no);req.setTimeout(15000,()=>req.destroy(new Error("timeout")));});}
async function ai(tag){const r=await get(S),f=JSON.parse(r.body.toString()).ai_enabled===false;summary.aiStatuses.push(r.status);summary.aiFalse.push(f);check(tag+"_ai_disabled",r.status===200&&f);}
async function staticProof(){const local=await readFile(join(web,"dist/index.html")),html=local.toString("utf8"),actual=await get("/");check("static_root",actual.status===200&&actual.body.equals(local)&&!html.includes("/@vite/client"));const paths=[...new Set([...html.matchAll(/(?:src|href)=["'](\/assets\/[^"']+)["']/g)].map(m=>m[1]))];check("static_js_css",paths.some(x=>x.endsWith(".js"))&&paths.some(x=>x.endsWith(".css")));for(const [i,p] of paths.entries()){const r=await get(p);check("static_asset_"+i,r.status===200&&r.body.equals(await readFile(join(web,"dist",p.slice(1)))));}summary.staticIndexSha256=createHash("sha256").update(local).digest("hex");}
// These labels and bits are the existing public fixed selector, also checked
// independently by the real sealed result number and original.binary.
const labels="乾 坤 屯 蒙 需 讼 师 比 小畜 履 泰 否 同人 大有 谦 豫 随 蛊 临 观 噬嗑 贲 剥 复 无妄 大畜 颐 大过 坎 离 咸 恒 遁 大壮 晋 明夷 家人 睽 蹇 解 损 益 夬 姤 萃 升 困 井 革 鼎 震 艮 渐 归妹 丰 旅 巽 兑 涣 节 中孚 小过 既济 未济".split(" ");
const bits="111111 000000 100010 010001 111010 010111 010000 000010 111011 110111 111000 000111 101111 111101 001000 000100 100110 011001 110000 000011 100101 101001 000001 100000 100111 111001 100001 011110 010010 101101 001110 011100 001111 111100 000101 101000 101011 110101 001010 010100 110001 100011 111110 011111 000110 011000 010110 011010 101110 011101 100100 001001 001011 110100 101100 001101 011011 110110 010011 110010 110011 001100 101010 010101".split(" ");
const mask=[1,2,3,4,5,6];
const requestBody=b=>({domain:"yijing",variant:"bottom-up-six-lines-v1",input:{bits:b,changing_lines:mask},explain:false,mode:"production"});
const scope="verbatim_classical_hexagram_text_not_a_verdict", hasText=s=>typeof s==="string"&&s.trim().length>0;
try{
  check("loopback",typeof base==="string"&&/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(base)&&Number(new URL(base).port)<=65535);check("output",typeof out==="string"&&isAbsolute(out)&&resolve(out)===out&&out!=="/");check("chromium",typeof chromiumPath==="string"&&isAbsolute(chromiumPath)&&(await stat(chromiumPath)).isFile());
  check("selector_unique",labels.length===64&&bits.length===64&&new Set(labels).size===64&&new Set(bits).size===64);
  await mkdir(out,{mode:0o700});check("fresh_real_output",(await readdir(out)).length===0&&await realpath(out)===out);initialized=true;
  await ai("before");await staticProof();
  const {chromium}=createRequire(join(web,"package.json"))("playwright");
  browser=await chromium.launch({executablePath:chromiumPath,headless:true,args:["--no-sandbox","--disable-background-networking","--no-proxy-server","--mute-audio"]});
  ctx=await browser.newContext({locale:"zh-CN",timezoneId:"Asia/Shanghai",viewport:{width:390,height:844},serviceWorkers:"block",acceptDownloads:false});
  await ctx.routeWebSocket("**/*",ws=>{summary.sockets++;ws.close();});
  await ctx.route("**/*",async route=>{
    const req=route.request(),u=new URL(req.url());
    try{
      if(["blob:","data:"].includes(u.protocol))return await route.continue();
      if(u.origin!==base){summary.external++;return await route.abort();}
      if(["GET","HEAD"].includes(req.method())){
        if(u.pathname.startsWith("/api/")&&u.pathname!==S){summary.blocked++;return await route.abort();}
        const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:20000});
        if(r.status()>=300&&r.status()<400&&r.headers().location){summary.redirects++;return await route.abort();}
        return await route.fulfill({response:r});
      }
      const row=pending;summary.positiveAttempts++;
      if(!row||row.request||req.method()!=="POST"||u.search||u.pathname!==E||!keys(req.postDataJSON(),requestBody(row.bits))){summary.blocked++;return await route.abort();}
      row.request=req;summary.allowedPosts++;
      const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:25000});
      row.status=r.status();summary.statuses.push(row.status);
      if(r.status()>=300&&r.status()<400&&r.headers().location){summary.redirects++;return await route.abort();}
      row.body=await r.json();await route.fulfill({response:r});row.delivered=true;
    }catch{summary.blocked++;try{await route.abort();}catch{}}
  });
  const p=await ctx.newPage();p.on("pageerror",()=>summary.pageErrors++);
  p.on("response",r=>{if(pending?.request===r.request()){summary.browserStatuses.push(r.status());pending.browserSeen=true;}});
  await p.goto(base+"/yijing",{waitUntil:"domcontentloaded"});
  const pane=p.getByRole("region",{name:"六十四卦原典索引",exact:true}),select=pane.getByLabel("原典查阅卦名"),submit=pane.getByRole("button",{name:"查阅本卦原文",exact:true});
  const record=pane.getByTestId("yijing-study-record");
  await wait("initial_pane",()=>pane.isVisible());
  check("jump_link",await p.getByRole("link",{name:"按卦名查阅原典 →",exact:true}).getAttribute("href")==="#yijing-study");await p.getByRole("link",{name:"按卦名查阅原典 →",exact:true}).click();
  check("all_selectors",eq(await select.locator("option").evaluateAll(els=>els.map(e=>e.value)),["",...labels]));
  check("initial_no_request",await submit.isDisabled()&&summary.allowedPosts===0);
  for(const [i,label] of labels.entries()){
    const tag="hexagram_"+(i+1),b=bits[i];phase=tag+"_select";
    await select.selectOption(label);check(tag+"_cleared",await record.count()===0&&summary.allowedPosts===i);
    pending={bits:b};phase=tag+"_submit";await submit.click();
    await wait(tag+"_reply",()=>pending.delivered&&pending.browserSeen===true);
    const body=pending.body,chart=body.chart,c=chart?.zhouyi_classic,o=c?.original,v=c?.changed,rows=o?.moving_line_texts;
    const changed=[...b].map(x=>x==="1"?"0":"1").join("");
    check(tag+"_core",pending.status===200&&body.domain==="yijing"&&body.mode==="production"&&body.deterministic===true&&body.explanation_status==="disabled"&&chart.original.binary===b&&chart.original.number===i+1&&chart.change.binary===changed);
    check(tag+"_scope",c?.scope==="verbatim_classical_excerpts_only"&&c?.source_level==="L0-public-domain-classic"&&c?.personal_prediction===false&&o?.number===i+1&&v?.number===chart.change.number&&o?.judgment_scope===scope&&v?.judgment_scope===scope&&hasText(o?.name)&&hasText(o?.judgment)&&hasText(o?.image));
    check(tag+"_no_special",!Object.hasOwn(o,"special_use")&&!Object.hasOwn(o,"special_use_scope")&&!Object.hasOwn(v,"special_use")&&!Object.hasOwn(v,"special_use_scope"));
    check(tag+"_rows_exact",Array.isArray(rows)&&eq(rows.map(r=>r.line),mask)&&rows.every(r=>hasText(r.position)&&hasText(r.text)));
    await wait(tag+"_record",()=>record.isVisible());
    check(tag+"_title",await record.locator("h3").innerText()===`第 ${i+1} 卦 · ${o.name}`);
    check(tag+"_judgment",await record.locator("[data-study-judgment]").innerText()===o.judgment);
    check(tag+"_image",await record.locator("[data-study-image]").innerText()===o.image);
    check(tag+"_eight_only",await record.locator("blockquote").count()===8&&await record.locator("[data-study-line]").count()===6);
    for(const r of rows){check(tag+"_line_"+r.line,await record.locator(`[data-study-line="${r.line}"] blockquote`).innerText()===r.text);}
    summary.hexagrams++;summary.excerptRows+=2;summary.movingRows+=6;
    if([0,63].includes(i)){
      for(const width of [360,390,1280]){await p.setViewportSize({width,height:844});check(tag+"_overflow_"+width,await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
      await p.setViewportSize({width:i===0?390:1280,height:844});
      if(i===63){await p.getByRole("button",{name:"切换为米白宣纸主题",exact:true}).click();check(tag+"_paper_theme",await p.locator("html").getAttribute("data-theme")==="paper");}
      await pane.screenshot({path:join(out,tag+".png"),animations:"disabled"});summary.screenshots++;
    }
    pending=null;
  }
  await select.selectOption("");check("clear_no_request",await submit.isDisabled()&&await record.count()===0&&summary.allowedPosts===64);
  await ai("after");
  check("exact_64_http",summary.allowedPosts===64&&summary.positiveAttempts===64&&eq(summary.statuses,Array(64).fill(200))&&eq(summary.browserStatuses,summary.statuses));
  check("all_rows",summary.hexagrams===64&&summary.excerptRows===128&&summary.movingRows===384);
  check("zero_guards",["external","blocked","sockets","pageErrors","redirects"].every(k=>summary[k]===0));
  check("screenshots",summary.screenshots===2);summary.success=true;
}catch(e){summary.failed=phase;summary.failureType=e?.name==="TimeoutError"?"timeout":"verification_or_runtime";}
finally{try{await ctx?.close();}catch{summary.success=false;}try{await browser?.close();}catch{summary.success=false;}}
summary.checks=summary.checkIds.length;
if(initialized)await writeFile(join(out,"summary.json"),JSON.stringify(summary,null,2)+"\n",{mode:0o600,flag:"wx"});
console.log("YIJING_CLASSIC_LIBRARY_REAL_SUMMARY",JSON.stringify(summary));if(!summary.success)process.exitCode=1;
