// Real two-loopback environments. Both serve the same reviewed actual
// Yijing runtime; the baseline and candidate frontends are separate builds.
// No source corpus, response bodies, or personal data are persisted.
import { createRequire } from "node:module";
import { resolve, join } from "node:path";
import { readFile,mkdir,writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
const base=process.env.TIANJI_ZERO_BASE_URL, before=process.env.TIANJI_ZERO_BEFORE_URL,
  output=process.env.TIANJI_ZERO_OUTPUT_DIR, seedPath=process.env.TIANJI_YIJING_SEED_PATH;
const web=resolve(process.cwd());
const {chromium}=createRequire(join(web,"package.json"))("playwright");
const hash=o=>createHash("sha256").update(JSON.stringify(o)).digest("hex"), eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const seed=JSON.parse(await readFile(seedPath,"utf8"));
const bitsByTrigram=Object.fromEntries(seed.trigrams.map(r=>[r.name,r.binary_bottom_to_top]));
const rows=seed.hexagrams.map(([number,name,full,upper,lower])=>({number,name,full,upper,lower,bits:bitsByTrigram[lower]+bitsByTrigram[upper]}));
const s={success:false,checks:0,baselineHttp200:0,candidateHttp200:0,sourceRows:0,lineRows:0,filterCombinations:0,navClicks:0,aiDisabled:[],external:0,blocked:0,sockets:0,pageErrors:0,redirects:0,screenshots:0,baselineDigests:{},candidateDigests:{},layout:[]};
function check(id,v){s.last=id;if(v!==true)throw new Error(id);s.checks++;}
async function ai(u){const r=await fetch(u+"/api/v1/ai/status"); const body=await r.json();check("ai-off",r.status===200&&body.ai_enabled===false);s.aiDisabled.push(true);}
function loopback(u){return /^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(u);}
check("offline-loopback",loopback(base)&&loopback(before)&&base!==before);
check("64 expected reviewed seed cases",rows.length===64&&new Set(rows.map(x=>x.bits)).size===64);
await mkdir(output,{mode:0o700});
let browser;
try{
 browser=await chromium.launch({executablePath:process.env.PROTOTYPE_CHROMIUM,headless:true,args:["--no-sandbox","--disable-background-networking","--no-proxy-server","--mute-audio"]});
 for(const [tag,u,selected] of [["baseline",before,rows.filter(x=>[1,22,64].includes(x.number))],["candidate",base,rows]]){
  await ai(u);
  const ctx=await browser.newContext({viewport:{width:390,height:844},locale:"zh-CN",timezoneId:"Asia/Shanghai",serviceWorkers:"block",acceptDownloads:false});
  let posts=0,expected;
  await ctx.routeWebSocket("**/*",w=>{s.sockets++;w.close();});
  await ctx.route("**/*",route=>{
   const r=route.request(),q=new URL(r.url());
   if(["blob:","data:"].includes(q.protocol))return route.continue();
   if(q.origin!==u){s.external++;return route.abort();}
   if(r.method()==="POST"){
    posts++; const j=r.postDataJSON();
    if(q.pathname!=="/api/v1/public/execute"||!expected||j.domain!=="yijing"||j.mode!=="production"||j.explain!==false||j.variant!=="bottom-up-six-lines-v1"||!eq(j.input,expected)){s.blocked++;return route.abort();}
   } else if(q.pathname.startsWith("/api/")&&q.pathname!=="/api/v1/ai/status"){s.blocked++;return route.abort();}
   return route.continue();
  });
  const p=await ctx.newPage();p.on("pageerror",()=>s.pageErrors++);
  p.on("response",r=>{if(r.status()>=300&&r.status()<400&&r.headers().location)s.redirects++;});
  await p.goto(u+"/yijing",{waitUntil:"domcontentloaded"});
  await p.getByRole("link",{name:"按卦名查阅原典 →",exact:true}).click();
  const pane=p.getByRole("region",{name:"六十四卦原典索引",exact:true}), name=pane.getByLabel("原典查阅卦名"), submit=pane.getByRole("button",{name:"查阅本卦原文",exact:true});
  const filter=pane.getByLabel("按卦名或卦序检索"), up=pane.getByLabel("上卦",{exact:true}), lo=pane.getByLabel("下卦",{exact:true});
  const record=pane.getByTestId("yijing-study-record");
  check(tag+"-start-64",await name.locator("option").count()===65&&await submit.isDisabled()&&posts===0);
  check(tag+"-filter-presence",await filter.count()===(tag==="candidate"?1:0));
  await pane.screenshot({path:join(output,tag+"-before-input-mobile.png"),animations:"disabled"});s.screenshots++;
  if(tag==="candidate"){
   await filter.fill("山火贲");check("full-name",await name.locator("option").nth(1).getAttribute("value")==="贲");
   await filter.fill("乾卦");check("common-suffix",await name.locator("option").nth(1).getAttribute("value")==="乾");
   await filter.fill("畜");check("substring",await name.locator("option").count()===3);
   await filter.fill("第２２卦");check("fullwidth-number",await name.locator("option").nth(1).getAttribute("value")==="贲");
   await filter.fill("65");check("empty-refuses",await name.isDisabled()&&await submit.isDisabled()&&posts===0);
   await pane.getByRole("button",{name:"清除筛选"}).click(); check("reset",await name.locator("option").count()===65);
  }
  for(const row of selected){
   const pre=posts;
   if(tag==="candidate"){
    if(row.number%8===1){await lo.selectOption("");await up.selectOption(row.upper);check("one-trigram-eight",await name.locator("option").count()===9);}
    await up.selectOption(row.upper);await lo.selectOption(row.lower);
    check("upper-lower-unique-"+row.number,await name.locator("option").count()===2&&await name.locator("option").nth(1).getAttribute("value")===row.name);
    check("canonical-display-name-"+row.number,(await name.locator("option").nth(1).innerText())===row.number+" · "+row.full);
    s.filterCombinations++;
   }
   await name.selectOption(row.name); check("select-no-post-"+row.number,posts===pre);
   expected={bits:row.bits,changing_lines:[1,2,3,4,5,6]};
   const done=p.waitForResponse(r=>r.request().method()==="POST"&&new URL(r.url()).pathname==="/api/v1/public/execute");
   await submit.click();const rr=await done;check(tag+"-http-"+row.number,rr.status()===200&&posts===pre+1);s[tag+"Http200"]++;
   const body=await rr.json(), c=body.chart.zhouyi_classic,o=c.original;
   check("actual-source-bound-"+row.number,body.domain==="yijing"&&body.mode==="production"&&body.explanation_status==="disabled"&&body.deterministic===true&&c.title==="《周易》卦辞与爻辞"&&c.source_level==="L0-public-domain-classic"&&c.scope==="verbatim_classical_excerpts_only"&&c.personal_prediction===false&&body.chart.original.binary===row.bits&&body.chart.original.number===row.number&&body.chart.original.upper===row.upper&&body.chart.original.lower===row.lower&&o.number===row.number);
   check("no-special-"+row.number,!Object.hasOwn(o,"special_use")&&!Object.hasOwn(c.changed,"special_use"));
   await record.waitFor({state:"visible"});
   const texts=await record.locator("blockquote").allTextContents();
   check("verbatim-eight-"+row.number,eq(texts,[o.judgment,o.image,...o.moving_line_texts.map(r=>r.text)]));
   check("line-order-"+row.number,eq(o.moving_line_texts.map(r=>r.line),[1,2,3,4,5,6]));
   const h=hash({number:row.number,title:o.name,texts,positions:o.moving_line_texts.map(r=>r.position)});
   s[tag+"Digests"][row.number]=h;
   if(tag==="candidate"){
    s.sourceRows+=2;s.lineRows+=6;
    check("displayed-returned-source-"+row.number,(await record.locator("[data-study-source]").innerText()).includes(c.title)&&(await record.locator("[data-study-source]").innerText()).includes("公版古籍原文（L0）")&&await record.locator("[data-study-source]").getAttribute("data-source-level")===c.source_level);
    check("displayed-trigram-"+row.number,(await record.locator("[data-study-trigrams]").innerText()).includes("上卦 "+row.upper+" · 下卦 "+row.lower));
    check("missing-edition-not-inferred",await record.getByText("版本、页码未由本接口返回",{exact:false}).count()===1);
    if([1,22,64].includes(row.number)){
     for(const [i,label] of ["初爻","二爻","三爻","四爻","五爻","上爻"].entries()){
      await record.getByRole("navigation",{name:"定位爻辞"}).getByRole("button",{name:label,exact:true}).click();
      check("line-focus-"+row.number+"-"+i,await record.locator(`[data-study-line="${i+1}"]`).evaluate(el=>el===document.activeElement));
      check("nav-no-api",posts===pre+1);
      s.navClicks++;
     }
    }
   }
   if([22,64].includes(row.number)){
    for(const width of [360,390,1280]){
     await p.setViewportSize({width,height:844});
     const metrics=await pane.evaluate(el=>({overflow:document.documentElement.scrollWidth>innerWidth,controls:[...el.querySelectorAll("select,input,button")].map(x=>x.getBoundingClientRect().height),height:el.getBoundingClientRect().height}));
     check("layout-"+tag+"-"+row.number+"-"+width,!metrics.overflow&&metrics.controls.every(n=>n>=44));
     s.layout.push({tag,number:row.number,width,height:Math.round(metrics.height),overflow:metrics.overflow,minControl:Math.min(...metrics.controls)});
    }
    await p.setViewportSize({width:row.number===22?390:1280,height:844});
    if(row.number===64)await p.getByRole("button",{name:"切换为米白宣纸主题",exact:true}).click();
    await pane.screenshot({path:join(output,tag+"-record-"+row.number+".png"),animations:"disabled"});s.screenshots++;
   }
   expected=null;
  }
  if(tag==="candidate"){
   // Changing an active selection to a contradictory filter clears the result
   // without making a second API call or affecting the independent cast form.
   const pre=posts; await filter.fill("1");
   check("contradiction-clears",await record.count()===0&&await name.isDisabled()&&await submit.isDisabled()&&posts===pre);
   await pane.getByRole("button",{name:"清除筛选"}).click();
   await p.locator("#field-hexagram").selectOption("乾");
   await p.locator("#field-line").selectOption("多动爻（自选）");
   const moving=p.getByRole("group",{name:"自选动爻"});
   // The exact separate page controls use the already-reviewed casting form.
   if(await moving.count()){
    await moving.getByLabel("初爻").check();await moving.getByLabel("三爻").check();
   }
   // Direct real HTTP through the existing route tests the mixed mask without
   // conflating it with the standalone library lookup.
   const r=await fetch(u+"/api/v1/public/execute",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({domain:"yijing",variant:"bottom-up-six-lines-v1",mode:"production",explain:false,input:{bits:"111111",changing_lines:[1,3,6]}})});
   const b=await r.json();check("existing-multi-mask-real",r.status===200&&b.chart.change.binary==="010110"&&eq(b.chart.zhouyi_classic.original.moving_line_texts.map(x=>x.line),[1,3,6]));s.mixedMaskHttp200=1;
  }
  await ai(u);await ctx.close();
 }
 check("before-after-excerpts-exact",[1,22,64].every(n=>s.baselineDigests[n]===s.candidateDigests[n]));
 check("real-exhaustive",s.baselineHttp200===3&&s.candidateHttp200===64&&s.sourceRows===128&&s.lineRows===384&&s.filterCombinations===64&&s.navClicks===18);
 check("zero-guards",["external","blocked","sockets","pageErrors","redirects"].every(k=>s[k]===0));s.success=true;
}catch(e){s.error=String(e?.message||e).slice(0,160);console.error(s.error);process.exitCode=1;}
finally{await browser?.close();await writeFile(join(output,"summary.json"),JSON.stringify(s,null,2)+"\n",{mode:0o600});console.log(JSON.stringify(s));}
