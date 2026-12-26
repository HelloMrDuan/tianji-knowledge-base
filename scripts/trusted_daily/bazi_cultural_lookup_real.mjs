// Trusted real frontend + reviewed backend, exact private collation witness.
// Run in existing guarded trusted_application harness. No response stubs.
// Requires a separate old-snapshot backend using exact same candidate code for negative missing-source check.
import { mkdir,readdir,readFile,writeFile,stat,realpath } from 'node:fs/promises';
import { isAbsolute, resolve, join } from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { request as httpRequest } from 'node:http';
import { createHash } from 'node:crypto';

const base=process.env.AUDIT_BASE_URL, missing=process.env.AUDIT_MISSING_BASE_URL, out=process.env.AUDIT_OUTPUT_DIR;
const source=process.env.AUDIT_SOURCE_DIR, sha=process.env.AUDIT_EXPECTED_SHA;
const web=resolve(process.env.PLAYWRIGHT_MODULE_DIR||process.cwd()), chrome=process.env.PROTOTYPE_CHROMIUM;
const missingBackend=process.env.AUDIT_MISSING_BACKEND_ROOT;
const draftPath=process.env.AUDIT_SANMING_PRIVATE_DRAFT, draftSha=process.env.AUDIT_SANMING_PRIVATE_DRAFT_SHA256;
const routePath='/api/v1/bazi/cultural-lookup', aiPath='/api/v1/ai/status';
const stems='甲乙丙丁戊己庚辛壬癸', branches='子丑寅卯辰巳午未申酉戌亥',
 cycle=Array.from({length:60},(_,i)=>stems[i%10]+branches[i%12]);
let phase='setup',browser,ctx,initialized=false,draft;process.umask(0o077);
const result={schema:'tianji-sanming-cultural-lookup-real-v1',success:false,checks:0,sourceExact:false,staticExact:false,
 aiBeforeFalse:false,aiAfterFalse:false,missingAiFalse:false,legal200:0,illegal422:0,missing503:0,
 browser200:0,browserPosts:0,sourceMatches:0,cycleMatches:0,uiMatches:0,screenshots:0,blocked:0,external:0,redirects:0,pageErrors:0,ws:0};
function check(id,v){phase=id;if(v!==true)throw Error('verification');result.checks++;}
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b), keys=(o,k)=>o&&typeof o==='object'&&equal(Object.keys(o).sort(),[...k].sort());
const loopback=v=>typeof v==='string'&&/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(v)&&Number(new URL(v).port)<=65535;
const git=(...args)=>execFileSync('git',args,{cwd:source,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
function http(origin,path,body){
 const u=new URL(path,origin);check('origin_guard',u.origin===origin&&loopback(origin));
 return new Promise((ok,no)=>{
   const payload=body===undefined?undefined:Buffer.from(JSON.stringify(body));
   const req=httpRequest(u,{method:payload===undefined?'GET':'POST',headers:payload===undefined?{}:{'Content-Type':'application/json','Content-Length':payload.length}},r=>{
     let n=0;const b=[];r.on('data',v=>{n+=v.length;if(n>32*1024*1024) req.destroy(Error('size'));else b.push(v);});
     r.on('end',()=>ok({status:r.statusCode,body:Buffer.concat(b),headers:r.headers}));
   });req.on('error',no);req.setTimeout(20000,()=>req.destroy(Error('timeout')));req.end(payload);
 });
}
async function ai(origin){const a=await http(origin,aiPath);check('ai_disabled',a.status===200&&JSON.parse(a.body.toString()).ai_enabled===false);}
async function staticProof(){
 const local=await readFile(join(web,'dist/index.html'));const h=local.toString('utf8'),real=await http(base,'/');
 check('static_root',real.status===200&&real.body.equals(local)&&!h.includes('/@vite/client')&&!h.includes('/@react-refresh'));
 const paths=[...new Set([...h.matchAll(/(?:src|href)=["'](\/assets\/[^"']+)["']/g)].map(m=>m[1]))];
 check('static_assets',paths.some(p=>p.endsWith('.js'))&&paths.some(p=>p.endsWith('.css')));
 for(const path of paths){check('safe_asset',/^\/assets\/[A-Za-z0-9_.-]+$/.test(path));const r=await http(base,path);check('asset_exact',r.status===200&&r.body.equals(await readFile(join(web,'dist',path.slice(1)))));}
 result.staticExact=true;
}
const edition=['国图明万历刻本','哈佛燕京约1735补刊本'];
const labels=['卷一·論納音取象','卷三·論空亡'];
const expectedIds=['bazi.source.sanming-nlc-wanli-v1','bazi.source.sanming-harvard-yongzheng-v1','bazi.source.sanming-nlc-wanli-v3','bazi.source.sanming-harvard-yongzheng-v3'];
const pdfs=['c86de59f4225cba980d2b28b401b93ab7082195e7a56487ae32b6ea2a25ef6ae','af48a02807222915574a7b03f2bcda1dea2810f69fe7112ee8c40967bc8de2d5','603200e676eb05e29872696888a5c17a23e1bd600729cb7378db5b6f0afc3e1a','aa05b09b345ce6c5a821a87346d0e97a3198082554d26aa527183687b4c8cbf9'];
function cite(c,j,kind,reading,page,extra){
 check('citation_keys',keys(c,['edition','chapter','locator','text','grade',...(extra?['reading_uncertain','alternate_readings']:[])]));
 check('citation_bound',c.edition===edition[j]&&c.chapter===labels[kind]&&c.locator==='PDF '+page&&c.text===reading&&c.grade==='C');result.sourceMatches++;
}
function verifyData(g,data){
 const i=cycle.indexOf(g),p=Math.floor(i/2)*2,h=Math.floor(i/10)*10;
 check('response_contract',keys(data,['status','scope','ganzhi','nayin','xunkong','ai_enabled'])&&data.status==='reviewed_culture_lookup'&&data.ganzhi===g&&data.ai_enabled===false&&data.scope.includes('不选择生辰起算柱'));
 const n=data.nayin,x=data.xunkong,pair=cycle.slice(p,p+2),member=cycle.slice(h,h+10);
 check('nayin_keys',keys(n,['pair','element','editions'])&&equal(n.pair,pair)&&n.editions.length===2);
 for(let j=0;j<2;j++){
   const rows=draft.sources[j].edition_readings.filter(r=>equal(r.pair,pair));check('private_witness_unique',rows.length===1);
   const w=rows[0],c=n.editions[j];cite(c,j,0,w.reading,w.pdf_locator,true);
   check('element_bound',n.element===w.reading.slice(-1));
   check('uncertainty',c.reading_uncertain===(j===0&&pair[0]==='庚辰'));
   const alts=w.alternate_readings||[];check('alternate_count',Array.isArray(c.alternate_readings)&&c.alternate_readings.length===alts.length);
   alts.forEach((alt,k)=>cite(c.alternate_readings[k],j,0,alt.reading,alt.pdf_locator,false));
 }
 const inverse=(branches.indexOf(g[1])-stems.indexOf(g[0])+12)%12,
 missingBranches=[branches[(inverse+10)%12],branches[(inverse+11)%12]],unused=[...branches].filter(b=>!member.some(m=>m[1]===b));
 check('xunkong_keys',keys(x,['xun_start','members','unlisted_branches','editions','note'])&&x.editions.length===2);
 check('six_xun',x.xun_start===member[0]&&equal(x.members,member)&&equal(x.unlisted_branches,missingBranches)&&equal([...missingBranches].sort(),unused.sort())&&x.note.includes('循环推导'));result.cycleMatches++;
 for(let j=0;j<2;j++){const w=draft.sources[j+2];cite(x.editions[j],j,1,w.evidence_excerpt,w.pdf_locator,false);}
}
async function wait(id,pred,timeout=20000){const end=Date.now()+timeout;while(Date.now()<end){if(await pred()){check(id,true);return;} await new Promise(r=>setTimeout(r,50));}check(id,false);}
const norm=s=>String(s??'').replace(/\s+/g,' ').trim();
async function runBrowser(){
 const planned=['甲子','壬寅','庚辰','癸亥'],records=[];
 ctx=await browser.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:390,height:844},serviceWorkers:'block',acceptDownloads:false});
 await ctx.addInitScript(()=>localStorage.setItem('tianji.theme','night'));
 check('ws_guard',typeof ctx.routeWebSocket==='function');await ctx.routeWebSocket('**/*',socket=>{result.ws++;socket.close()});
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());try{
    if(['blob:','data:'].includes(u.protocol))return route.continue();
    if(u.origin!==base){result.external++;return route.abort();}
    if(['GET','HEAD'].includes(req.method())){
       if(u.pathname.startsWith('/api/')&&u.pathname!==aiPath){result.blocked++;return route.abort();}
       const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:20000});
       if(r.status()>=300&&r.status()<400&&r.headers().location){result.redirects++;return route.abort();}
       return route.fulfill({response:r});
    }
    if(req.method()!=='POST'||u.pathname!==routePath||u.search||records.length>=planned.length||!equal(req.postDataJSON(),{ganzhi:planned[records.length]})){result.blocked++;return route.abort();}
    const row={req,status:0,body:null,delivered:false};records.push(row);result.browserPosts++;
    const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:25000});
    if(r.status()>=300&&r.status()<400&&r.headers().location){result.redirects++;return route.abort();}
    row.status=r.status();if(row.status===200)row.body=await r.json();
    await route.fulfill({response:r});row.delivered=true;
  }catch{result.blocked++;try{await route.abort();}catch{}}
 });
 const page=await ctx.newPage();page.on('pageerror',()=>result.pageErrors++);page.on('response',r=>{if(r.url()===base+routePath&&r.request().method()==='POST'&&r.status()===200)result.browser200++;});
 await page.goto(base+'/bazi-profile',{waitUntil:'domcontentloaded'});
 const block=page.locator('#bazi-culture-lookup');await block.locator('summary').click();
 const select=page.getByLabel('干支',{exact:true}),submit=block.getByRole('button',{name:'查阅典籍',exact:true}),region=block.getByRole('region',{name:'传统干支查阅结果'});
 check('explicit_empty',await select.inputValue()===''&&await submit.isDisabled()&&await region.count()===0&&records.length===0);
 for(const [i,g] of planned.entries()){
  await select.selectOption(g);check('stale_result_cleared',await region.count()===0);
  await submit.click();await wait('real_ui_answer',async()=>records.length===i+1&&records[i].delivered&&records[i].status===200&&await region.isVisible());
  verifyData(g,records[i].body);
  const text=norm(await region.innerText());check('ui_symbol',text.includes(g+' · 传统名目查阅'));
  for(const e of records[i].body.nayin.editions){
   check('ui_edition_text',text.includes(e.edition)&&text.includes(e.text)&&text.includes(e.locator));result.uiMatches++;
   for(const alt of e.alternate_readings)check('ui_same_edition_variant',text.includes('同版异文：'+alt.text));
   if(e.reading_uncertain)check('ui_uncertain',text.includes('疑读'));
  }
  const x=records[i].body.xunkong; check('ui_cycle',text.includes('旬首：'+x.xun_start)&&text.includes('本旬未列二支：'+x.unlisted_branches.join('、')));
  check('ui_limits',text.includes('非统一名')&&text.includes('不判个人空亡'));
  for(const width of [360,390,1440]){
   await page.setViewportSize({width,height:844});
   const b=await block.boundingBox();check('ui_no_horizontal_overflow',b!==null&&b.x>=0&&b.x+b.width<=width+1&&await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  if(i===1||i===2){await page.setViewportSize({width:390,height:844});await region.scrollIntoViewIfNeeded();await page.screenshot({path:join(out,'reviewed-editions-'+i+'.png'),animations:'disabled'});result.screenshots++}
 }
 check('ui_no_natal_recompute',records.length===planned.length);
 await ctx.close();ctx=null;
}
try{
 check('strict_loopback_servers',loopback(base)&&loopback(missing)&&base!==missing);
 check('safe_paths',typeof source==='string'&&isAbsolute(source)&&typeof out==='string'&&isAbsolute(out)&&resolve(out)===out&&out!=='/'&&typeof chrome==='string'&&isAbsolute(chrome));
 check('candidate_exact',/^[a-f0-9]{40}$/.test(sha||'')&&git('rev-parse','HEAD')===sha&&git('status','--porcelain','--untracked-files=no')==='');result.sourceExact=true;
 check('chrome_exists',(await stat(chrome)).isFile());
 check('private_witness_absolute',typeof draftPath==='string'&&isAbsolute(draftPath)&&/^[a-f0-9]{64}$/.test(draftSha||''));
 const raw=await readFile(draftPath);check('private_witness_hash',createHash('sha256').update(raw).digest('hex')===draftSha);
 draft=JSON.parse(raw);check('witness_exact',draft.sources.length===4&&equal(draft.sources.map(x=>x.proposed_source_id),expectedIds)&&equal(draft.sources.map(x=>x.pdf_sha256),pdfs)&&draft.sources.slice(0,2).every(x=>x.edition_readings.length===30));
 await mkdir(out,{mode:0o700});check('fresh_output',(await readdir(out)).length===0&&await realpath(out)===out);initialized=true;
 await ai(base);result.aiBeforeFalse=true;await ai(missing);result.missingAiFalse=true;
 await staticProof();
 check('missing_backend_root',typeof missingBackend==='string'&&isAbsolute(missingBackend));
 for(const rel of ['src/tianji_kb/api.py','src/tianji_kb/bazi_cultural_lookup.py']){
   check('missing_backend_exact_code',(await readFile(join(missingBackend,rel))).equals(await readFile(join(source,rel))));
 }
 const missingHealth=await http(missing,'/health');check('missing_backend_old_runtime_healthy',missingHealth.status===200);
 // Verify exactly the source registry used by the old source-verified assembly.
 // Reading only IDs/grades, no raw text or rendered medical/personal data.
 const missingRegistry=JSON.parse(await readFile(join(missingBackend,'config/knowledge_sources.json'),'utf8'));
 check('missing_backend_no_new_sources',missingRegistry.sources.length===105&&missingRegistry.sources.every(x=>!expectedIds.includes(x.source_id))&&missingRegistry.sources.filter(x=>x.evidence_level==='C').length===99);
 for(const g of cycle){const r=await http(base,routePath,{ganzhi:g});check('real_legal_http',r.status===200&&r.headers['cache-control']==='no-store');verifyData(g,JSON.parse(r.body.toString()));result.legal200++;}
 for(const body of [{},{ganzhi:'甲丑'},{ganzhi:'甲戊'},{ganzhi:'已亥'},{ganzhi:''},{ganzhi:'甲子乙丑'},{ganzhi:'甲子',pillar:'年柱'},{ganzhi:['甲子']},{ganzhi:1}]){
  const r=await http(base,routePath,body);check('real_invalid_http',r.status===422&&!r.body.toString().includes('"nayin"'));result.illegal422++;
 }
 // Missing server must exist and run same route with old data, not a 404/stub.
 const negative=await http(missing,routePath,{ganzhi:'甲子'});
 check('missing_source_fail_closed',negative.status===503&&JSON.parse(negative.body.toString()).detail?.code==='runtime_unavailable'&&!negative.body.toString().includes('"nayin"'));result.missing503++;
 const {chromium}=createRequire(join(web,'package.json'))('playwright');
 browser=await chromium.launch({executablePath:chrome,headless:true,args:['--no-sandbox','--disable-background-networking','--no-proxy-server','--mute-audio']});
 await runBrowser();await ai(base);await ai(missing);result.aiAfterFalse=true;
 check('strict_counts',result.legal200===60&&result.illegal422===9&&result.missing503===1&&result.browserPosts===4&&result.browser200===4&&result.cycleMatches===64&&result.sourceMatches===259&&result.uiMatches===8&&result.screenshots===2);
 check('zero_guards',['external','blocked','ws','redirects','pageErrors'].every(k=>result[k]===0));result.success=true;
}catch(e){result.failure=phase;result.failureType=e?.name==='TimeoutError'?'timeout':'verification_or_runtime';}
finally{try{await ctx?.close()}catch{result.success=false}try{await browser?.close()}catch{result.success=false}}
if(initialized)await writeFile(join(out,'summary.json'),JSON.stringify(result,null,2)+'\n',{mode:0o600,flag:'wx'});
console.log('SANMING_CULTURAL_LOOKUP_REAL_SUMMARY',JSON.stringify(result));if(!result.success)process.exitCode=1;
