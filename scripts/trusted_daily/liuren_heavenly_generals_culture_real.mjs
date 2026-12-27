// Actual sealed dual-backend acceptance. No mock, private response export, provider or prediction.
// AUDIT_ACTUAL_SOURCE_ROOT (or AUDIT_BAZHAI_SOURCE_ROOT) identifies new sealed backend.
import {mkdir,readdir,readFile,writeFile,stat,realpath} from 'node:fs/promises';
import {isAbsolute,resolve,join} from 'node:path';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {request as httpRequest} from 'node:http';
import {createHash} from 'node:crypto';

const base=process.env.AUDIT_BASE_URL,missing=process.env.AUDIT_MISSING_BASE_URL,out=process.env.AUDIT_OUTPUT_DIR;
const source=process.env.AUDIT_SOURCE_DIR,expectedSha=process.env.AUDIT_EXPECTED_SHA;
const web=resolve(process.env.PLAYWRIGHT_MODULE_DIR||process.cwd()),chrome=process.env.PROTOTYPE_CHROMIUM;
const actualRoot=process.env.AUDIT_ACTUAL_SOURCE_ROOT||process.env.AUDIT_BAZHAI_SOURCE_ROOT,missingRoot=process.env.AUDIT_MISSING_BACKEND_ROOT;
const lookup='/api/v1/liuren/heavenly-generals-culture',exec='/api/v1/public/execute',status='/api/v1/ai/status';
const symbols=['贵人','腾蛇','朱雀','六合','勾陈','青龙','天空','白虎','太常','玄武','太阴','天后','天乙','真武'];
const result={schema:'tianji-liuren-heavenly-generals-culture-real-v1',success:false,checks:0,sourceExact:false,staticExact:false,
 aiBeforeFalse:false,aiAfterFalse:false,missingAiFalse:false,legal200:0,illegal422:0,missing503:0,sourceMatches:0,
 chartMatches:0,browserPosts:0,browser200:0,uiMatches:0,layouts:0,targets:0,screenshots:0,external:0,blocked:0,redirects:0,pageErrors:0,ws:0};
let phase='setup',browser,ctx,initialized=false;process.umask(0o077);
const loopback=v=>typeof v==='string'&&/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(v)&&Number(new URL(v).port)<=65535;
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const keys=(a,b)=>a&&typeof a==='object'&&equal(Object.keys(a).sort(),[...b].sort());
const sha=b=>createHash('sha256').update(b).digest('hex');
function check(id,v){phase=id;if(v!==true)throw Error('verification');result.checks++;}
const git=(...args)=>execFileSync('git',args,{cwd:source,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
function http(origin,path,body){
 const u=new URL(path,origin);check('origin_guard',u.origin===origin&&loopback(origin));
 return new Promise((ok,no)=>{
  const payload=body===undefined?undefined:Buffer.from(JSON.stringify(body));
  const req=httpRequest(u,{method:payload===undefined?'GET':'POST',headers:payload===undefined?{}:{'Content-Type':'application/json','Content-Length':payload.length}},r=>{
   let n=0;const b=[];r.on('data',v=>{n+=v.length;if(n>32*1024*1024)req.destroy(Error('size'));else b.push(v)});
   r.on('end',()=>ok({status:r.statusCode,body:Buffer.concat(b),headers:r.headers}));
  });req.on('error',no);req.setTimeout(20000,()=>req.destroy(Error('timeout')));req.end(payload);
 });
}
async function ai(origin){const r=await http(origin,status);check('ai_disabled',r.status===200&&JSON.parse(r.body.toString()).ai_enabled===false);}
async function wait(id,pred,timeout=20000){const end=Date.now()+timeout;while(Date.now()<end){if(await pred()){check(id,true);return;}await new Promise(r=>setTimeout(r,50));}check(id,false);}
async function staticProof(){
 const local=await readFile(join(web,'dist/index.html')),h=local.toString('utf8'),actual=await http(base,'/');
 check('static_root',actual.status===200&&actual.body.equals(local)&&!h.includes('/@vite/client')&&!h.includes('/@react-refresh'));
 const assets=[...new Set([...h.matchAll(/(?:src|href)=["'](\/assets\/[^"']+)["']/g)].map(m=>m[1]))];
 check('static_assets',assets.some(x=>x.endsWith('.js'))&&assets.some(x=>x.endsWith('.css')));
 for(const p of assets){check('safe_static_asset',/^\/assets\/[A-Za-z0-9_.-]+$/.test(p));const r=await http(base,p);check('static_bytes',r.status===200&&r.body.equals(await readFile(join(web,'dist',p.slice(1)))));}
 result.staticExact=true;
}
const sp=[
 {key:'zhinan',id:'liuren.source.zhinan-nlc-1925-heavenly-generals-v1',edition:'六壬指南（国图1925校勘本）',privateEdition:'六壬指南（国图1925校勘本）',catalog:'NLC416-12jh005348-45347',pdf:'b2c24631dcc855bd0e2b1578b1050b26c792bc8e52b7bab6dbeae6ed2bc3db5d',sha:'d7aa70e80ef9babd80766d62c8e38a676fc26f3d565e5827f3894667dd8184f2',
  path:'data/quarantine/public_domain_snapshots/liuren_culture/zhinan-heavenly-generals-v1.json',count:12,back:['天空','白虎','太常','玄武','太陰','天后'],note:'天乙即贵人，不另计第十三名；一主、前五、后六为本选段名目。',
  context:['alias'],sections:{alias:['天乙乃貴人也','PDF 17；卷一七'],front:['蛇朱雀六合勾陳青龍','PDF 18；卷一八'],back:['天空白虎太常玄武太陰天后','PDF 18；卷一八']}},
 {key:'mengxi',id:'liuren.source.mengxi-nlc-ming-heavenly-generals-v1',edition:'梦溪笔谈（国图明刻本）',privateEdition:'夢溪筆談（国图明刻本）',catalog:'NLC892-411999012226-120371',pdf:'90fd7af8e4520da78000c8d4794d3e6f3e484017bbea15145f96cacdc35a8930',sha:'2fe2aaa78a5f988c1330d7b4f91925f8e52253b3e664a9cabdefaf8b2308f206',
  path:'data/quarantine/public_domain_snapshots/liuren_culture/mengxi-heavenly-generals-v1.json',count:11,back:['天后','太陰','真武','太常','白虎'],note:'本选段记十一神将；天空为空位而非神将；真武与太阴位置异说原文存疑，不作裁决。',
  context:['count','empty','doubt'],sections:{count:['止合有十一神將','PDF 5'],leader:['貴人為之主','PDF 5'],front:['蛇朱雀六合勾陳青龍','PDF 5'],back:['天后太陰真武太常白虎','PDF 5'],empty:['故謂之天空空者無所有也非神將也','PDF 5'],doubt:['理似可疑也','PDF 5']}}
];
const scope='仅查阅两种古籍的天将名目与异说，不起贵人、不排天将、不作吉凶判断。';
const front=['蛇（首字疑读）','朱雀','六合','勾陳','青龍'];
const states={listed:'本选段列名',alias:'同名，不另计',uncertain_reading:'首字疑读未定',empty_position:'空位，非神将',not_attested:'本选段未见此名'};
async function verifySource(){
 const registry=JSON.parse(await readFile(join(actualRoot,'config/knowledge_sources.json'),'utf8')).sources;
 const older=JSON.parse(await readFile(join(missingRoot,'config/knowledge_sources.json'),'utf8')).sources;
 const bundlePath='data/canonical/liuren/phase1_knowledge.json';
 const b=JSON.parse(await readFile(join(actualRoot,bundlePath),'utf8')),o=JSON.parse(await readFile(join(missingRoot,bundlePath),'utf8'));
 for(const [k,delta] of Object.entries({classics:2,chapters:2,sections:9,terms:0,rules:0,concepts:0})){
  check('canonical_old_entities_same',b[k].length===o[k].length+delta&&equal(b[k].slice(0,o[k].length),o[k]));
 }
 check('original_12_general_concepts',b.concepts.length===12&&b.concepts.every((c,i)=>c.id==='liuren.concept.general'+(i+1)&&c.kind==='heavenly_general'&&c.attributes.name===symbols[i]));
 for(const s of sp){
  const matches=registry.filter(x=>x.source_id===s.id);check('one_new_source_absent_old',matches.length===1&&older.every(x=>x.source_id!==s.id));
  const r=matches[0];
  check('source_pins',r.path.startsWith(s.catalog)&&r.content_path===s.path&&r.sha256===s.sha&&r.pdf_sha256===s.pdf&&r.catalog_id===s.catalog&&r.evidence_level==='C'&&r.public_domain===true&&r.kind==='classical'&&r.provenance_kind==='library_scan'&&r.commit===null&&r.blob_sha===null);
  const raw=await readFile(join(actualRoot,s.path));check('source_exact_sha',sha(raw)===s.sha);
  const d=JSON.parse(raw.toString()),entries=Object.entries(s.sections);
  check('minimal_witness',d.edition===s.privateEdition&&equal(d.excerpts,entries.map(([,v])=>({text:v[0],locator:v[1]}))));
  for(const [key,v] of entries){
   const sec=b.sections.find(x=>x.id==='liuren.section.heavenly-generals-culture-v1.'+s.key+'.'+key);
   check('canonical_review',sec?.text===v[0]&&sec.locator===v[1]&&sec.source_id===s.id&&sec.review?.status==='approved'&&sec.review.scope==='liuren-heavenly-generals-culture-v1');
  }
 }
 result.sourceExact=true;
}
function expected(term,i){
 if(term==='腾蛇')return ['uncertain_reading',['front']];
 if(term==='天乙')return i===0?['alias',['alias']]:['not_attested',[]];
 if(term==='贵人')return ['listed',[i===0?'alias':'leader']];
 if(term==='天空'&&i===1)return ['empty_position',['empty']];
 if(term==='真武'&&i===0||term==='玄武'&&i===1)return ['not_attested',[]];
 return ['listed',[symbols.slice(2,6).includes(term)?'front':'back']];
}
function verify(term,d){
 check('strict_response',keys(d,['status','scope','term','editions','ai_enabled'])&&d.status==='reviewed_culture_lookup'&&d.term===term&&d.scope===scope&&d.ai_enabled===false&&Array.isArray(d.editions)&&d.editions.length===2);
 for(const [i,s] of sp.entries()){
  const e=d.editions[i],[match,refs]=expected(term,i);
  const wire=k=>({text:s.sections[k][0],locator:s.sections[k][1],grade:'C'});
  check('edition_exact',keys(e,['edition','grade','count','leader','front','back','match','evidence','context','note'])&&e.edition===s.edition&&e.grade==='C'&&e.count===s.count&&e.leader==='貴人'&&equal(e.front,front)&&equal(e.back,s.back)&&e.match===match&&e.note===s.note);
  check('quotation_exact',equal(e.evidence,refs.map(wire))&&equal(e.context,s.context.map(wire)));result.sourceMatches++;
 }
}
const cases=[
 ['2025-02-24','01:30','贼克',['戌','申','午']],['2025-02-24','00:30','比用',['子','亥','戌']],
 ['2025-02-27','01:30','涉害',['亥','酉','未']],['2025-02-26','03:30','遥克',['亥','申','巳']],
 ['2026-02-24','19:30','昴星',['申','申','午']],['2025-02-28','19:30','别责',['寅','午','午']],
 ['2021-02-28','00:30','八专',['卯','午','午']],['2025-02-24','21:30','伏吟',['寅','巳','申']],
 ['2025-02-24','09:30','返吟',['寅','申','寅']],['2021-02-22','09:30','返吟',['亥','未','辰']],
 ['2025-02-25','07:30','比用',['卯','戌','巳']]
];
const chartBody=c=>({domain:'liuren',variant:'daquan-nine-methods-lodged-stems-v1',input:{value:c[0]+'T'+c[1]+':00+08:00'},explain:false,mode:'production'});
function chartCheck(a,c){
 return a.domain==='liuren'&&a.variant==='daquan-nine-methods-lodged-stems-v1'&&a.deterministic===true&&a.mode==='production'&&a.explanation_status==='disabled'&&
 a.chart.method===c[2]&&equal(a.chart.transmissions,c[3])&&a.chart.four_lessons.length===4;
}
async function compareCharts(){
 for(const c of cases){
  const n=await http(base,exec,chartBody(c)),o=await http(missing,exec,chartBody(c));
  check('actual_chart_200',n.status===200&&o.status===200);
  const a=JSON.parse(n.body.toString()),b=JSON.parse(o.body.toString());
  check('old_new_nine_methods_same',chartCheck(a,c)&&chartCheck(b,c)&&equal(a.chart,b.chart)&&equal(a.trace,b.trace)&&equal(a.rule_matches,b.rule_matches)&&equal(a.evidence,b.evidence));result.chartMatches++;
 }
}
async function runBrowser(){
 const plans=symbols.map(term=>({path:lookup,body:{term}}));plans.push({path:exec,body:chartBody(cases[7])});
 const records=[];
 ctx=await browser.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:390,height:844},serviceWorkers:'block',acceptDownloads:false});
 await ctx.addInitScript(()=>localStorage.setItem('tianji.theme','night'));
 await ctx.routeWebSocket('**/*',s=>{result.ws++;s.close();});
 await ctx.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());
  try{
   if(['data:','blob:'].includes(u.protocol))return await route.continue();
   if(u.origin!==base){result.external++;return await route.abort();}
   if(['GET','HEAD'].includes(req.method())){
    if(u.pathname.startsWith('/api/')&&u.pathname!==status){result.blocked++;return await route.abort();}
    const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:20000});if(r.status()>=300&&r.status()<400&&r.headers().location){result.redirects++;return await route.abort();}return await route.fulfill({response:r});
   }
   const plan=plans[records.length];if(!plan||req.method()!=='POST'||u.pathname!==plan.path||u.search||!equal(req.postDataJSON(),plan.body)){result.blocked++;return await route.abort();}
   const row={status:0,delivered:false,body:null};records.push(row);result.browserPosts++;
   const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:25000});if(r.status()>=300&&r.status()<400&&r.headers().location){result.redirects++;return await route.abort();}
   row.status=r.status();if(row.status===200)row.body=await r.json();await route.fulfill({response:r});row.delivered=true;
  }catch{result.blocked++;try{await route.abort();}catch{}}
 });
 const page=await ctx.newPage();page.on('pageerror',()=>result.pageErrors++);
 page.on('response',r=>{if([lookup,exec].includes(new URL(r.url()).pathname)&&r.request().method()==='POST'&&r.status()===200)result.browser200++;});
 await page.goto(base+'/liuren',{waitUntil:'domcontentloaded'});
 const panel=page.locator('#liuren-heavenly-culture'),select=panel.getByLabel('查阅名目',{exact:true}),btn=panel.getByRole('button',{name:'查阅古籍',exact:true});
 const date=page.locator('#field-date'),time=page.locator('#field-time');
 await date.fill(cases[7][0]);await time.fill(cases[7][1]);
 check('no_initial_automatic_lookup',records.length===0&&await panel.locator('article').count()===0);
 for(const [i,term] of symbols.entries()){
  await select.selectOption(term);check('old_query_cleared',await panel.locator('article').count()===0&&records.length===i);
  await btn.click();const heading=panel.getByRole('heading',{name:'「'+term+'」各书记载',exact:true});
  await wait('browser_actual_response',async()=>records.length===i+1&&records[i].delivered&&records[i].status===200&&await heading.isVisible());
  verify(term,records[i].body);
  const articles=panel.locator('article');check('two_separate_editions',await articles.count()===2);
  for(const [j,e] of records[i].body.editions.entries()){
   const card=articles.nth(j),txt=await card.innerText();
   check('user_facing_exact',txt.includes(e.edition)&&txt.includes(e.count+'神将名目')&&txt.includes(states[e.match])&&txt.includes(e.leader)&&txt.includes(e.front.join('、'))&&txt.includes(e.back.join('、'))&&txt.includes(e.note));
   const visible=card.locator(':scope > blockquote');check('visible_quote_count',await visible.count()===e.evidence.length);
   for(const [k,q] of e.evidence.entries()){const t=await visible.nth(k).innerText();check('visible_exact_quote',t.includes('「'+q.text+'」')&&t.includes(q.locator)&&t.includes('C级'));}
   await card.locator('summary').click();const ctxQuotes=card.locator('details blockquote');check('context_count',await ctxQuotes.count()===e.context.length);
   for(const [k,q] of e.context.entries()){const t=await ctxQuotes.nth(k).innerText();check('context_exact_quote',t.includes('「'+q.text+'」')&&t.includes(q.locator)&&t.includes('C级'));}
   await card.locator('summary').click();result.uiMatches++;
  }
  check('chart_values_not_changed',await date.inputValue()===cases[7][0]&&await time.inputValue()===cases[7][1]);
  if(term==='天空'||term==='真武'){
   const theme=term==='天空'?'night':'paper';
   if(await page.locator('html').getAttribute('data-theme')!==theme)await page.getByRole('button',{name:/切换为(米白宣纸|深青夜景)主题/}).click();
   await wait('theme_selected',async()=>await page.locator('html').getAttribute('data-theme')===theme);
   for(const width of [320,360,390,1280]){
    await page.setViewportSize({width,height:844});check('layout_no_overflow',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));result.layouts++;
    for(const el of [select,btn]){const g=await el.boundingBox();check('control_44',!!g&&g.height>=44&&g.width>=44&&g.x>=0&&g.x+g.width<=width+1);result.targets++;}
   }
   await page.setViewportSize({width:390,height:844});await heading.scrollIntoViewIfNeeded();await panel.screenshot({path:join(out,theme+'-reviewed-sources.png'),animations:'disabled'});result.screenshots++;
  }
 }
 check('only_explicit_queries',records.length===14);
 await page.locator('.entry-workspace form button[type=submit]').first().click();
 const pane=page.getByRole('region',{name:'四课三传天地盘查阅'});
 await wait('unchanged_chart_browser',async()=>records.length===15&&records[14].delivered&&records[14].status===200&&await pane.isVisible());
 check('old_chart_and_lookup_independent',chartCheck(records[14].body,cases[7])&&(await pane.innerText()).includes('天将未实现')&&await panel.getByRole('heading',{name:'「真武」各书记载'}).isVisible());
 await ctx.close();ctx=null;
}
try{
 check('strict_loopback',loopback(base)&&loopback(missing)&&base!==missing);
 check('safe_paths',[source,out,actualRoot,missingRoot,chrome].every(x=>typeof x==='string'&&isAbsolute(x))&&resolve(out)===out&&out!=='/');
 check('exact_candidate_head',/^[a-f0-9]{40}$/.test(expectedSha||'')&&git('rev-parse','HEAD')===expectedSha&&git('status','--porcelain','--untracked-files=no')==='');
 check('chrome_exists',(await stat(chrome)).isFile());
 for(const file of ['src/tianji_kb/liuren_heavenly_generals_culture.py','src/tianji_kb/api.py']){
  const a=await readFile(join(source,file));check('same_candidate_backend_code',a.equals(await readFile(join(actualRoot,file)))&&a.equals(await readFile(join(missingRoot,file))));
 }
 await mkdir(out,{mode:0o700});check('fresh_output',(await readdir(out)).length===0&&await realpath(out)===out);initialized=true;
 await verifySource();await ai(base);result.aiBeforeFalse=true;await ai(missing);result.missingAiFalse=true;
 check('healthy_old_new',(await http(base,'/health')).status===200&&(await http(missing,'/health')).status===200);await staticProof();
 for(const term of symbols){
  const r=await http(base,lookup,{term});check('legal_real_http',r.status===200&&r.headers['cache-control']==='no-store');verify(term,JSON.parse(r.body.toString()));result.legal200++;
 }
 const invalid=[{},{term:null},{term:true},{term:1},{term:['天空']},{term:'排天将'},{term:'起贵人'},{term:'吉凶'},{term:'天将'},{term:'天空 '},{term:'真武玄武'},{term:'乾'},{term:'天空',birth:'2000-01-01'},{term:'天空',chart:'private-refuse'}];
 for(const body of invalid){
  const r=await http(base,lookup,body);check('invalid_real_http',r.status===422&&!r.body.toString().includes('"editions"'));result.illegal422++;
 }
 for(const term of symbols){
  const r=await http(missing,lookup,{term});check('missing_real_http',r.status===503&&JSON.parse(r.body.toString()).detail?.code==='runtime_unavailable'&&!r.body.toString().includes('"editions"'));result.missing503++;
 }
 await compareCharts();
 const {chromium}=createRequire(join(web,'package.json'))('playwright');
 browser=await chromium.launch({executablePath:chrome,headless:true,args:['--no-sandbox','--disable-background-networking','--no-proxy-server','--mute-audio']});
 await runBrowser();await ai(base);await ai(missing);result.aiAfterFalse=true;
 check('exact_counts',result.legal200===14&&result.illegal422===14&&result.missing503===14&&result.chartMatches===11&&result.browserPosts===15&&result.browser200===15&&result.sourceMatches===56&&result.uiMatches===28&&result.layouts===8&&result.targets===16&&result.screenshots===2);
 check('zero_guards',['external','blocked','redirects','pageErrors','ws'].every(k=>result[k]===0));result.success=true;
}catch(e){result.failure=phase;result.failureType=e?.name==='TimeoutError'?'timeout':'verification_or_runtime';}
finally{try{await ctx?.close()}catch{result.success=false}try{await browser?.close()}catch{result.success=false}}
if(initialized)await writeFile(join(out,'summary.json'),JSON.stringify(result,null,2)+'\n',{mode:0o600,flag:'wx'});
console.log('LIUREN_HEAVENLY_GENERALS_CULTURE_REAL_SUMMARY',JSON.stringify(result));if(!result.success)process.exitCode=1;
