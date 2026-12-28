// Real local approved chart execution; fixed synthetic masks only, no raw response exports.
import { mkdir, readdir, readFile, writeFile, stat, realpath } from 'node:fs/promises';
import { isAbsolute, resolve, join } from 'node:path';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { get as httpGet } from 'node:http';
const base=process.env.TIANJI_ZERO_BASE_URL, out=process.env.TIANJI_ZERO_OUTPUT_DIR;
const web=resolve(process.cwd()), chromiumPath=process.env.PROTOTYPE_CHROMIUM;
const S='/api/v1/ai/status', E='/api/v1/public/execute';
const result={schema:'tianji-liuren-selection-evidence-v1',success:false,checks:0,checkIds:[],statuses:[],browserStatuses:[],aiStatuses:[],aiFalse:[],external:0,blocked:0,sockets:0,pageErrors:0,redirects:0,allowedPosts:0,positiveAttempts:0,refusalAttempts:0,cases:0,baseFacts:0,optionalFacts:0,depthRows:0,evidenceRows:0,methods:[],screenshots:0};
let active='setup',browser,ctx,initialized=false,pending=null;process.umask(0o077);
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const keys=(a,b)=>a&&equal(Object.keys(a).sort(),Object.keys(b).sort())&&Object.keys(b).every(k=>typeof b[k]==='object'&&!Array.isArray(b[k])?keys(a[k],b[k]):equal(a[k],b[k]));
function check(id,v){active=id;if(v!==true)throw new Error('verification');result.checkIds.push(id);}
async function wait(id,pred,timeout=20000){const end=Date.now()+timeout;while(Date.now()<end){if(await pred()){check(id,true);return;}await new Promise(r=>setTimeout(r,50));}check(id,false);}
async function get(path){const u=new URL(path,base);if(u.origin!==base)throw new Error('origin');return new Promise((ok,no)=>{const req=httpGet(u,r=>{let size=0;const parts=[];r.on('data',b=>{size+=b.length;if(size>32*1024*1024)req.destroy(new Error('size'));else parts.push(b);});r.on('end',()=>ok({status:r.statusCode,body:Buffer.concat(parts)}));r.on('error',no);});req.on('error',no);req.setTimeout(15000,()=>req.destroy(new Error('timeout')));});}
async function ai(tag){const r=await get(S),f=JSON.parse(r.body.toString()).ai_enabled===false;result.aiStatuses.push(r.status);result.aiFalse.push(f);check(tag+'_ai_disabled',r.status===200&&f);}
async function staticProof(){const local=await readFile(join(web,'dist/index.html')),html=local.toString('utf8'),actual=await get('/');check('static_root',actual.status===200&&actual.body.equals(local)&&!html.includes('/@vite/client'));const paths=[...new Set([...html.matchAll(/(?:src|href)=["'](\/assets\/[^"']+)["']/g)].map(m=>m[1]))];check('static_js_css',paths.some(x=>x.endsWith('.js'))&&paths.some(x=>x.endsWith('.css')));for(const [i,p] of paths.entries()){const r=await get(p);check('static_asset_'+i,r.status===200&&r.body.equals(await readFile(join(web,'dist',p.slice(1)))));}result.staticIndexSha256=createHash('sha256').update(local).digest('hex');}

// Public pinned Golden inputs/results, calendar dates independently mapped with lunar-python 1.4.8.
// Eleven existing cases from evals/explanations/cases-v1.json, not newly asserted algorithms.
const cases=[
 ["zeike","2025-02-24","01:30","贼克",["戌","申","午"]],
 ["biyong","2025-02-24","00:30","比用",["子","亥","戌"]],
 ["shehai","2025-02-27","01:30","涉害",["亥","酉","未"]],
 ["yaoke","2025-02-26","03:30","遥克",["亥","申","巳"]],
 ["maoxing","2026-02-24","19:30","昴星",["申","申","午"]],
 ["bieze","2025-02-28","19:30","别责",["寅","午","午"]],
 ["bazhuan","2021-02-28","00:30","八专",["卯","午","午"]],
 ["fuyin","2025-02-24","21:30","伏吟",["寅","巳","申"]],
 ["fanyin","2025-02-24","09:30","返吟",["寅","申","寅"]],
 ["fanyin-no-controls","2021-02-22","09:30","返吟",["亥","未","辰"]],
 ["biyong-upstream-crash","2025-02-25","07:30","比用",["卯","戌","巳"]],
].map(([name,date,time,method,transmissions])=>({name,date,time,method,transmissions,value:date+"T"+time+":00+08:00"}));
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
  const c=body.chart,selection=c.selection;
  check(tag+"_response",pending.status===200&&body.domain==="liuren"&&body.variant==="daquan-nine-methods-lodged-stems-v1"&&body.mode==="production"&&body.deterministic===true&&body.explanation_status==="disabled"&&c.method===entry.method&&equal(c.transmissions,entry.transmissions));
  check(tag+"_facts_present",Array.isArray(selection.control_candidates)&&typeof selection.lower_controls_upper==="boolean"&&Number.isInteger(selection.distinct_uppers));
  const pane=p.getByRole("region",{name:"九宗门取传依据"});
  await wait(tag+"_visible",async()=>await pane.isVisible()&&await pane.locator("[data-method]").count()===1);
  check(tag+"_method",await pane.locator("[data-method]").getAttribute("data-method")===entry.method);
  const txt=async locator=>(await locator.innerText()).trim();
  check(tag+"_distinct",await txt(pane.locator("[data-selection-distinct]"))===String(selection.distinct_uppers));
  check(tag+"_lower",await txt(pane.locator("[data-selection-lower]"))===(selection.lower_controls_upper?"是":"否"));
  check(tag+"_candidates",await txt(pane.locator("[data-selection-candidates]"))===(selection.control_candidates.join("、")||"本次无"));
  result.baseFacts+=4;
  for(const [field,attr] of [["selection_method","submethod"],["polarity_candidates","polarity"],["remote_candidates","remote"]]){
   const value=selection[field],target=pane.locator("[data-selection-"+attr+"]");
   if(value===undefined)check(tag+"_absent_"+field,await target.count()===0);
   else{check(tag+"_exact_"+field,await txt(target)===(Array.isArray(value)?value.join("、"):value));result.optionalFacts++;}
  }
  const depths=Object.entries(selection.depths||{});
  check(tag+"_depth_count",await pane.locator("[data-depth-candidate]").count()===depths.length);
  for(const [candidate,depth] of depths){
   const target=pane.locator("[data-depth-candidate='"+candidate+"']");
   check(tag+"_depth_"+candidate,await txt(target.locator("[data-depth-value]"))===String(depth));
   check(tag+"_earth_"+candidate,await txt(target.locator("[data-depth-earth]"))===selection.earth_positions[candidate]);
   result.depthRows++;
  }
  const matches=body.rule_matches.filter(m=>m.kind==="algorithm_selection"&&m.matched===true);
  check(tag+"_selection_match",matches.length===1&&Array.isArray(matches[0].evidence_ids));
  const selected=matches[0],execution=body.rule_matches.filter(m=>m.kind==="executed_calculation"&&m.matched===true&&m.rule_id===selected.rule_id);
  check(tag+"_execution_link",execution.length===1&&equal(execution[0].evidence_ids,selected.evidence_ids));
  const publicC=selected.evidence_ids.filter(id=>body.evidence[id]?.evidence_level==="C");
  check(tag+"_source_nonempty",publicC.length>0);
  check(tag+"_source_count",await pane.locator("[data-selection-evidence]").count()===publicC.length);
  check(tag+"_rule",(await txt(pane.locator("[data-selection-rule]"))).includes(selected.rule_id));
  for(const [idx,id] of publicC.entries()){
   const row=body.evidence[id],actual=pane.locator("[data-selection-evidence='"+id+"']");
   check(tag+"_title_"+idx,await actual.locator("[data-citation-title]").textContent()===row.classic_title);
   check(tag+"_quote_"+idx,await actual.locator("[data-citation-text]").textContent()===row.original_text&&
     await actual.locator("[data-citation-text]").innerText()===row.original_text&&
     await actual.locator("[data-citation-text]").evaluate(el=>getComputedStyle(el).whiteSpace)==="pre-wrap");
   const label=await txt(actual.locator(".liuren-selection-grade"));
   check(tag+"_excerpt_"+idx,label.includes("C级")&&label.includes(row.original_text_excerpt?"原文截取":"短引")&&label.includes("书名截取")===row.classic_title_excerpt);
   result.evidenceRows++;
  }
  for(const id of Object.keys(body.evidence).filter(id=>!publicC.includes(id)))check(tag+"_unbound_absent_"+id,await pane.locator("[data-selection-evidence='"+id+"']").count()===0);
  check(tag+"_no_predictions",(await pane.innerText()).includes("没有命断、应期或天将推演"));
  result.cases++;if(!result.methods.includes(c.method))result.methods.push(c.method);
  if(["shehai","fanyin-no-controls"].includes(entry.name)){
   for(const width of [360,390,1280]){
    await p.setViewportSize({width,height:844});
    check(tag+"_overflow_"+width,await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)&&await pane.evaluate(el=>el.scrollWidth<=el.clientWidth));
   }
  }
 }
 for(const entry of cases){
  const tag=entry.name;
  if(tag==="shehai"){
   active=tag+"_home_open";await p.goto(base+"/liuren",{waitUntil:"domcontentloaded"});
   await p.locator("#field-date").fill(entry.date);await p.locator("#field-time").fill(entry.time);
   pending={entry};await p.locator('form button[type="submit"]').first().click();
   await wait(tag+"_home_delivered",()=>!!pending.delivered&&pending.browserSeen===true);
   const chart=pending.body.chart;await verify(tag+"_home",entry,pending.body);
   const link=p.getByRole("link",{name:"查看完整结果页",exact:true});
   check(tag+"_link_exact",await link.getAttribute("href")==="/liuren/result?value="+encodeURIComponent(entry.value));
   pending={entry};await link.click();
   await wait(tag+"_detail_delivered",()=>!!pending.delivered&&pending.browserSeen===true);
   check(tag+"_detail_exact",equal(pending.body.chart,chart));
  }else{
   pending={entry};active=tag+"_detail_open";await p.goto(base+"/liuren/result?value="+encodeURIComponent(entry.value),{waitUntil:"domcontentloaded"});
   await wait(tag+"_detail_delivered",()=>!!pending.delivered&&pending.browserSeen===true);
  }
  await verify(tag+"_detail",entry,pending.body);pending=null;
  if(["shehai","fanyin-no-controls"].includes(entry.name)){
   await p.setViewportSize({width:tag==="shehai"?1280:390,height:844});const pane=p.getByRole("region",{name:"九宗门取传依据"});
   await pane.scrollIntoViewIfNeeded();await pane.screenshot({path:join(out,tag+".png"),animations:"disabled"});result.screenshots++;
  }
 }
 await ai("after");check("exact_12_http",result.allowedPosts===12&&result.positiveAttempts===12&&equal(result.statuses,Array(12).fill(200))&&equal(result.browserStatuses,result.statuses));
 check("all_rows",result.cases===12&&result.baseFacts===48&&result.methods.length===9&&result.optionalFacts>0&&result.depthRows>=4&&result.evidenceRows>=12);
 check("zero_guards",["external","blocked","sockets","pageErrors","redirects"].every(k=>result[k]===0));
 result.success=true;
}catch(e){result.failed=active;result.failureType=e?.name==="TimeoutError"?"timeout":"verification_or_runtime";}
finally{try{await ctx?.close();}catch{result.success=false;}try{await browser?.close();}catch{result.success=false;}}
result.checks=result.checkIds.length;if(initialized)await writeFile(join(out,"summary.json"),JSON.stringify(result,null,2)+"\n",{mode:0o600,flag:"wx"});
console.log("LIUREN_SELECTION_EVIDENCE_REAL_SUMMARY",JSON.stringify(result));if(!result.success)process.exitCode=1;
