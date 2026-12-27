// Trusted machine actual sealed-data acceptance, no fixtures or response substitutions.
// Requires two source-verified backends with identical candidate code: newly
// reviewed sources and healthy older sources without the two 八宅 culture registrations.
import {mkdir,readdir,readFile,writeFile,stat,realpath} from 'node:fs/promises';
import {isAbsolute,resolve,join} from 'node:path';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {request as httpRequest} from 'node:http';
import {createHash} from 'node:crypto';

const base=process.env.AUDIT_BASE_URL,missing=process.env.AUDIT_MISSING_BASE_URL,out=process.env.AUDIT_OUTPUT_DIR;
const source=process.env.AUDIT_SOURCE_DIR,expectedSha=process.env.AUDIT_EXPECTED_SHA;
const web=resolve(process.env.PLAYWRIGHT_MODULE_DIR||process.cwd()),chrome=process.env.PROTOTYPE_CHROMIUM;
const actualRoot=process.env.AUDIT_BAZHAI_SOURCE_ROOT,missingRoot=process.env.AUDIT_MISSING_BACKEND_ROOT;
const lookup='/api/v1/fengshui/bazhai-culture',exec='/api/v1/public/execute',status='/api/v1/ai/status';
const symbols=['坎','离','震','巽','乾','坤','艮','兑'];
const sourcePlans=[
 {id:'fengshui.source.bazhai-saoye-v1',work:'八宅明鏡',edition:'清上海掃葉山房合刊',
  catalog:'NLC892-GBZX0301012368-287543',pdf:'347281dba5998391b59138cbf45224e0df30f41d9eda2767f9d54f5ccb3f8315',
  sha:'ba2375c69932a0e61eeb84381cf8fa4827e3410568a98f19171555df55bd978c',
  path:'data/quarantine/public_domain_snapshots/bazhai_culture/saoye-v1.json',
  context:'本书卷上正文涉及宅、命；这里只抄东／西四宅名称，不据此判断人或住宅。',
  east:{label:'東四宅',text:'坎離震巽東四宅',locator:'卷上二十一 · PDF 31',image_sha256:'7f76ca65d5a593899f8ad87f89a463834f5409fb3f5239243cf7d634761e37b4'},
  west:{label:'西四宅',text:'乾坤艮兌西四宅',locator:'卷上二十一 · PDF 31',image_sha256:'7f76ca65d5a593899f8ad87f89a463834f5409fb3f5239243cf7d634761e37b4'}},
 {id:'fengshui.source.yangzhai-tianyige-wanli-v1',work:'新刻東海王先生纂輯陽宅十書',edition:'明萬曆刻本',
  catalog:'Tianyige-330000-1705-0007405',pdf:'b6394102a995bb66df173452b37614b29d58e34ff85e08c43077006572ac48a5',
  sha:'936addac25d3fea4af5c3b6070431d7192ab5897edac98d7f0a66e61b5ca9a17',
  path:'data/quarantine/public_domain_snapshots/bazhai_culture/yangzhai-tianyige-wanli-v1.json',
  context:'原书用福元／生人历史名目，并非实际住宅坐向；不同著作不合并为统一宅法判断。',
  east:{label:'東四位',text:'震巽坎離宮為東四位',locator:'上卷三十六 · PDF 41',image_sha256:'89753bee336d3a4ea4549a746fcdc661f42337ef5ab9f3bc4668a0fd54cd3cbf'},
  west:{label:'西四位',text:'乾坤艮兌宮為西四位',locator:'上卷四十四 · PDF 49',image_sha256:'f83f8311a77b502d12a32089bda3f876dd5b672487b90d8fb381a382019c42da'}},
];
const scope='仅两部不同古籍的八卦历史分组名目查阅，不推导住宅、出生、命宅、方位、吉凶或布局。';
const result={schema:'tianji-bazhai-culture-real-v1',success:false,checks:0,sourceExact:false,staticExact:false,
  aiBeforeFalse:false,aiAfterFalse:false,missingAiFalse:false,legal200:0,illegal422:0,missing503:0,sourceMatches:0,
  compassMatches:0,browserPosts:0,browser200:0,uiMatches:0,layouts:0,targets:0,screenshots:0,external:0,blocked:0,redirects:0,pageErrors:0,ws:0};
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
async function verifySource(){
 const registry=JSON.parse(await readFile(join(actualRoot,'config/knowledge_sources.json'),'utf8')).sources;
 const older=JSON.parse(await readFile(join(missingRoot,'config/knowledge_sources.json'),'utf8')).sources;
 for(const sp of sourcePlans){
  const matches=registry.filter(x=>x.source_id===sp.id);
  check('exact_one_source',matches.length===1&&older.every(x=>x.source_id!==sp.id));
  const s=matches[0];
  check('source_registration',s.content_path===sp.path&&s.sha256===sp.sha&&s.pdf_sha256===sp.pdf&&s.catalog_id===sp.catalog&&s.evidence_level==='C'&&s.public_domain===true&&s.kind==='classical'&&s.provenance_kind==='library_scan');
  const raw=await readFile(join(actualRoot,sp.path));check('source_exact_sha',sha(raw)===sp.sha);
  const d=JSON.parse(raw.toString());check('private_witness_metadata',d.classic===sp.work&&d.edition===sp.edition&&d.catalog_id===sp.catalog&&d.pdf_sha256===sp.pdf&&d.evidence_grade_ceiling==='C'&&d.independent_doctrinal_vote===false);
  for(const key of ['east','west']){const x=d.groups[key],v=sp[key];check('private_witness_exact',x.text===v.text&&x.label===v.label&&x.locator===v.locator&&x.image_sha256===v.image_sha256);}
 }
 result.sourceExact=true;
}
function verify(g,d){
 check('response_shape',keys(d,['status','scope','trigram','citations','ai_enabled'])&&d.status==='reviewed_bazhai_culture_lookup'&&d.trigram===g&&d.scope===scope&&d.ai_enabled===false&&d.citations.length===2);
 const group=symbols.indexOf(g)<4?'east':'west';
 for(let i=0;i<sourcePlans.length;i++){
  const c=d.citations[i],s=sourcePlans[i],v=s[group];
  check('citation_contract',keys(c,['work','edition','locator','label','text','grade','context'])&&c.work===s.work&&c.edition===s.edition&&c.locator===v.locator&&c.label===v.label&&c.text===v.text&&c.grade==='C'&&c.context===s.context);result.sourceMatches++;
 }
 check('separate_terminology',d.citations[0].label!==d.citations[1].label);
}
const compassBody=degrees=>({domain:'fengshui',variant:'compass-half-open-explicit-epoch-v1',input:{degrees},explain:false,mode:'production'});
async function compareCompass(){
 const mountains=[...'子癸丑艮寅甲卯乙辰巽巳丙午丁未坤申庚酉辛戌乾亥壬'];
 for(const [i,m] of mountains.entries()){
  const body=compassBody(i*15),n=await http(base,exec,body),o=await http(missing,exec,body);
  const a=JSON.parse(n.body.toString()),b=JSON.parse(o.body.toString());
  check('actual_old_new_compass_same',n.status===200&&o.status===200&&a.domain==='fengshui'&&b.domain==='fengshui'&&a.explanation_status==='disabled'&&b.explanation_status==='disabled'&&a.chart.period===null&&a.chart.mountain===m&&equal(a.chart,b.chart)&&equal(a.trace,b.trace)&&equal(a.rule_matches,b.rule_matches)&&equal(a.evidence,b.evidence));
  result.compassMatches++;
 }
}
async function runBrowser(){
 const plans=symbols.map(g=>({path:lookup,body:{trigram:g}}));plans.push({path:exec,body:compassBody(0)});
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
 const page=await ctx.newPage();
 page.on('pageerror',()=>result.pageErrors++);
 page.on('response',r=>{if([lookup,exec].includes(new URL(r.url()).pathname)&&r.request().method()==='POST'&&r.status()===200)result.browser200++;});
 await page.goto(base+'/fengshui',{waitUntil:'domcontentloaded'});
 const panel=page.locator('#fengshui-bazhai-culture'),summary=panel.locator('summary'),select=page.getByLabel('查阅卦名',{exact:true});
 const region=page.getByRole('region',{name:'八宅历史名目查阅结果'}),button=panel.getByRole('button',{name:'查阅两部古籍',exact:true});
 await summary.click();check('initial_explicit_no_request',await select.inputValue()===''&&await button.isDisabled()&&await region.count()===0&&records.length===0);
 await page.locator('#field-bearing').fill('135');
 for(const [i,g] of symbols.entries()){
  await select.selectOption(g);check('clear_previous_result',await region.count()===0&&records.length===i);
  await button.click();await wait('browser_real_response',async()=>records.length===i+1&&records[i].delivered&&records[i].status===200&&await region.isVisible());
  verify(g,records[i].body);const cards=region.locator('article');check('browser_two_sources',await cards.count()===2);
  for(const [j,c] of records[i].body.citations.entries()){
   const card=cards.nth(j);check('browser_evidence_text',(await card.locator('blockquote').innerText())===c.text&&(await card.locator('.fengshui-bazhai-label').innerText())===c.label&&(await card.innerText()).includes(c.work)&&(await card.innerText()).includes(c.edition)&&(await card.innerText()).includes(c.locator));result.uiMatches++;
  }
  check('compass_input_untouched',await page.locator('#field-bearing').inputValue()==='135');
  if(i===3||i===7){const theme=i===3?'night':'paper';
   if(await page.locator('html').getAttribute('data-theme')!==theme)await page.getByRole('button',{name:/切换为(米白宣纸|深青夜景)主题/}).click();
   await wait('theme_selected',async()=>await page.locator('html').getAttribute('data-theme')===theme);
   for(const width of [320,360,390,1280]){
    await page.setViewportSize({width,height:844});check('layout_no_overflow',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));result.layouts++;
    for(const el of [select,button]){const g=await el.boundingBox();check('control_44',!!g&&g.height>=44&&g.width>=44&&g.x>=0&&g.x+g.width<=width+1);result.targets++;}
   }
   await page.setViewportSize({width:390,height:844});await region.scrollIntoViewIfNeeded();await page.screenshot({path:join(out,theme+'-reviewed-sources.png'),animations:'disabled'});result.screenshots++;
  }
 }
 check('only_explicit_name_queries',records.length===8);
 await page.locator('#field-bearing').fill('0');await page.locator('.entry-workspace form button[type=submit]').first().click();
 await wait('compass_browser_delivered',async()=>records.length===9&&records[8].delivered&&records[8].status===200&&await page.locator('.entry-result').isVisible());
 check('compass_browser_independent',records[8].body.chart.mountain==='子'&&records[8].body.chart.period===null&&(await region.innerText()).includes('兑 · 原文分组名目'));
 await ctx.close();ctx=null;
}
try{
 check('strict_loopback',loopback(base)&&loopback(missing)&&base!==missing);
 check('safe_paths',[source,out,actualRoot,missingRoot,chrome].every(x=>typeof x==='string'&&isAbsolute(x))&&resolve(out)===out&&out!=='/');
 check('exact_candidate_head',/^[a-f0-9]{40}$/.test(expectedSha||'')&&git('rev-parse','HEAD')===expectedSha&&git('status','--porcelain','--untracked-files=no')==='');
 check('chrome_exists',(await stat(chrome)).isFile());
 for(const file of ['src/tianji_kb/fengshui_bazhai_culture.py','src/tianji_kb/api.py']){
  const a=await readFile(join(source,file));check('same_candidate_backend_code',a.equals(await readFile(join(actualRoot,file)))&&a.equals(await readFile(join(missingRoot,file))));
 }
 await mkdir(out,{mode:0o700});check('fresh_output',(await readdir(out)).length===0&&await realpath(out)===out);initialized=true;
 await verifySource();await ai(base);result.aiBeforeFalse=true;await ai(missing);result.missingAiFalse=true;
 check('healthy_old_new',(await http(base,'/health')).status===200&&(await http(missing,'/health')).status===200);await staticProof();
 for(const g of symbols){const r=await http(base,lookup,{trigram:g});check('legal_real_http',r.status===200&&r.headers['cache-control']==='no-store');verify(g,JSON.parse(r.body.toString()));result.legal200++;}
 const invalid=[{},{trigram:null},{trigram:true},{trigram:1},{trigram:['坎']},{trigram:'中'},{trigram:'子'},{trigram:'乾坤'},{trigram:'坎',degrees:0},{trigram:'坎',birth:'2000-01-01'},{trigram:'坎',group:'西四位'},{trigram:'乾',group:'東四宅'},{trigram:'坎',house:'private-refuse'}];
 for(const body of invalid){const r=await http(base,lookup,body);check('invalid_real_http',r.status===422&&!r.body.toString().includes('"citations"')&&!r.body.toString().includes('private-refuse')&&!r.body.toString().includes('2000-01-01'));result.illegal422++;}
 for(const g of symbols){const r=await http(missing,lookup,{trigram:g});check('missing_real_http',r.status===503&&JSON.parse(r.body.toString()).detail?.code==='runtime_unavailable'&&!r.body.toString().includes('"citations"'));result.missing503++;}
 await compareCompass();
 const {chromium}=createRequire(join(web,'package.json'))('playwright');
 browser=await chromium.launch({executablePath:chrome,headless:true,args:['--no-sandbox','--disable-background-networking','--no-proxy-server','--mute-audio']});
 await runBrowser();await ai(base);await ai(missing);result.aiAfterFalse=true;
 check('exact_counts',result.legal200===8&&result.illegal422===13&&result.missing503===8&&result.compassMatches===24&&result.browserPosts===9&&result.browser200===9&&result.sourceMatches===32&&result.uiMatches===16&&result.layouts===8&&result.targets===16&&result.screenshots===2);
 check('zero_guards',['external','blocked','redirects','pageErrors','ws'].every(k=>result[k]===0));result.success=true;
}catch(e){result.failure=phase;result.failureType=e?.name==='TimeoutError'?'timeout':'verification_or_runtime';}
finally{try{await ctx?.close()}catch{result.success=false}try{await browser?.close()}catch{result.success=false}}
if(initialized)await writeFile(join(out,'summary.json'),JSON.stringify(result,null,2)+'\n',{mode:0o600,flag:'wx'});
console.log('FENGSHUI_BAZHAI_CULTURE_REAL_SUMMARY',JSON.stringify(result));if(!result.success)process.exitCode=1;
