// Real source-verified or sealed life scenario, fixed synthetic inputs only.
// Does not export raw responses, identities, aliases, or evidence text.
import { mkdir,readFile,writeFile } from 'node:fs/promises';
import { resolve,join,isAbsolute } from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
const base=process.env.AUDIT_BASE_URL,out=process.env.AUDIT_OUTPUT_DIR,source=process.env.AUDIT_SOURCE_DIR,expected=process.env.AUDIT_EXPECTED_SHA,
 web=resolve(process.env.PLAYWRIGHT_MODULE_DIR||process.cwd()),executablePath=process.env.PROTOTYPE_CHROMIUM,baseline=process.env.AUDIT_BASELINE==='1';
const E='/api/v1/scenarios/public',A='/api/v1/ai/status';
const receipt={schema:'life-marker-evidence-real-v1',success:false,baseline,checks:0,sourceExact:false,staticExact:false,posts:0,http200:0,browser200:0,markers:0,boundQuotes:0,layouts:0,screenshots:0,external:0,blocked:0,sockets:0,pageErrors:0,redirects:0};
const bindings=[
 ['natal_foundation','命盘基础','foundation','all_natal_charts_identical','strength_factor_evidence_present'],
 ['annual_career','事业财运结构','career','all_target_years_identical','annual_career_evidence_present'],
 ['annual_romance','桃花与夫妻宫结构','romance','all_target_years_identical','spouse_structure_evidence_present'],
];
let phase='setup',browser,ctx,initialized=false;
function check(id,ok){phase=id;if(!ok)throw Error('check');receipt.checks++;}
const git=(...a)=>execFileSync('git',a,{cwd:source,encoding:'utf8'}).trim();
async function get(path){const r=await fetch(base+path,{redirect:'error'});check('http_get',r.status===200);return Buffer.from(await r.arrayBuffer());}
async function run(year){
 const start=receipt.posts;let body,seen=false;
 ctx=await browser.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:390,height:844},serviceWorkers:'block',acceptDownloads:false});
 await ctx.routeWebSocket('**/*',ws=>{receipt.sockets++;ws.close();});
 await ctx.route('**/*',async route=>{const req=route.request(),u=new URL(req.url()),method=req.method();try{
  if(['data:','blob:'].includes(u.protocol))return await route.continue();
  if(u.origin!==base){receipt.external++;return await route.abort();}
  if(method==='GET'||method==='HEAD'){
   if(u.pathname.startsWith('/api/')&&u.pathname!==A){receipt.blocked++;return await route.abort();}
  }else{
   const b=req.postDataJSON();
   if(method!=='POST'||u.pathname!==E||u.search||receipt.posts!==start||b.scenario_id!=='life'||
      b.input?.target_year!==year||b.input.birth_value!=='2000-01-07T12:00:00+08:00'||
      b.input.birth_zone!=='Asia/Shanghai'||Object.keys(b.input).length!==3){receipt.blocked++;return await route.abort();}
   receipt.posts++;
  }
  const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:60000});
  if(r.status()>=300&&r.status()<400&&r.headers().location){receipt.redirects++;return await route.abort();}
  if(method==='POST'){if(r.status()!==200){receipt.blocked++;}else{body=await r.json();receipt.http200++;}}
  await route.fulfill({response:r});
 }catch{receipt.blocked++;try{await route.abort();}catch{}}});
 const p=await ctx.newPage();p.on('pageerror',()=>receipt.pageErrors++);
 p.on('response',r=>{if(new URL(r.url()).pathname===E&&r.status()===200){seen=true;receipt.browser200++;}});
 await p.goto(base+'/life-overview');await p.getByRole('button',{name:'填入示例',exact:true}).click();await p.getByLabel('观察年份').fill(String(year));
 await p.getByRole('button',{name:'生成我的人生总览'}).click();
 const sec=p.locator('#life-condition-markers');await sec.locator('..').locator(':scope > summary').waitFor({timeout:60000});
 check('real_response',seen&&body?.scenario_id==='life'&&body?.deterministic===true&&body?.status==='production_limited'&&body?.result?.target_year===year);
 const r=body.result,proof=r.integration_provenance,reading=r.integrated_reading;
 check('scope',r.release_scope==='deterministic_aggregate_only'&&reading.personal_prediction===false&&proof.interpretation_allowed===false&&proof.independent_evidence_claim===false);
 await sec.locator('..').locator(':scope > summary').click();
 const cards=sec.locator('details.life-marker-evidence');
 check('card_count',await cards.count()===(baseline?0:3));
 for(const [i,[dimension,label,exit,identity,evidenceFlag]] of bindings.entries()){
  const m=r.condition_markers.find(x=>x.dimension===dimension);
  const ownIds=i===0?r.profile.strength_context.evidence_ids:i===1?r.career.annual_reading.evidence_ids:r.romance.spouse_palace_year_relations.evidence_ids;
  check('marker_actual_bound',m?.condition==='available'&&m.scope==='reviewed_structure_only'&&m.label===label&&m.exit_text===reading[exit]&&m.basis?.[identity]===true&&m.basis?.[evidenceFlag]===true&&JSON.stringify(m.evidence_ids)===JSON.stringify(ownIds)&&m.evidence_ids.every(id=>Object.hasOwn(body.evidence,id)));
  receipt.markers++;
  if(baseline)continue;
  const card=cards.nth(i),btn=card.locator('summary');await btn.focus();await p.keyboard.press('Enter');
  check('keyboard_open',await card.evaluate(el=>el.open));check('same_source',(await card.innerText()).includes('不是独立印证或个人判断'));
  const quotes=m.evidence_ids.map(id=>body.evidence[id]).filter(s=>s.evidence_level==='C'&&typeof s.original_text==='string'&&s.original_text.trim()&&typeof s.classic_title==='string'&&s.classic_title.trim());
  const blocks=card.locator('blockquote');check('exact_quote_count',await blocks.count()===quotes.length);
  for(const [j,q] of quotes.entries()){const b=blocks.nth(j);check('quote_title',await b.locator('small').innerText()===q.classic_title+' · C级');check('quote_text',await b.locator('p').innerText()===q.original_text+(q.original_text_excerpt===true||q.classic_title_excerpt===true?'（节选）':''));receipt.boundQuotes++;}
  check('no_alias_label',!(await card.innerText()).includes('证据编号'));
  if(i===0){await card.scrollIntoViewIfNeeded();await p.screenshot({path:join(out,String(year)+'.png'),animations:'disabled'});receipt.screenshots++;}
  await btn.focus();await p.keyboard.press('Enter');check('keyboard_close',!(await card.evaluate(el=>el.open)));
 }
 if(baseline){await sec.scrollIntoViewIfNeeded();await p.screenshot({path:join(out,String(year)+'.png'),animations:'disabled'});receipt.screenshots++;}
 else for(const theme of ['night','paper']){
  if(await p.locator('html').getAttribute('data-theme')!==theme)await p.getByRole('button',{name:/切换为(米白宣纸|深青夜景)主题/}).click();
  for(const width of [360,390,1280]){await p.setViewportSize({width,height:844});check('layout',await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));receipt.layouts++;}
 }
 check('no_extra_post',receipt.posts===start+1);await ctx.close();ctx=null;
}
try{
 check('loopback',/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(base));check('paths',isAbsolute(out)&&isAbsolute(source)&&isAbsolute(executablePath)&&/^[a-f0-9]{40}$/.test(expected));
 check('source_exact',git('rev-parse','HEAD')===expected&&git('status','--porcelain','--untracked-files=no')==='');receipt.sourceExact=true;
 await mkdir(out,{mode:0o700});initialized=true;check('ai_before',JSON.parse((await get(A)).toString()).ai_enabled===false);
 const local=await readFile(join(web,'dist/index.html'));check('static_exact',(await get('/')).equals(local));
 for(const match of local.toString().matchAll(/(?:src|href)=["'](\/assets\/[^"']+)["']/g))check('asset_exact',(await get(match[1])).equals(await readFile(join(web,'dist',match[1].slice(1)))));receipt.staticExact=true;
 const {chromium}=createRequire(join(web,'package.json'))('playwright');browser=await chromium.launch({executablePath,headless:true,args:['--no-sandbox','--disable-background-networking','--no-proxy-server']});
 await run(2026);await run(2027);check('ai_after',JSON.parse((await get(A)).toString()).ai_enabled===false);
 check('counts',receipt.posts===2&&receipt.http200===2&&receipt.browser200===2&&receipt.markers===6&&receipt.screenshots===2&&(baseline?receipt.boundQuotes===0:receipt.boundQuotes>0&&receipt.layouts===12));
 check('zero_guards',['external','blocked','sockets','pageErrors','redirects'].every(k=>receipt[k]===0));receipt.success=true;
}catch(e){receipt.failure=phase;receipt.failureType=e?.name==='TimeoutError'?'timeout':'verification';}
finally{await ctx?.close();await browser?.close();}
if(initialized)await writeFile(join(out,'summary.json'),JSON.stringify(receipt,null,2)+'\n',{mode:0o600,flag:'wx'});
console.log(JSON.stringify(receipt));if(!receipt.success)process.exitCode=1;
