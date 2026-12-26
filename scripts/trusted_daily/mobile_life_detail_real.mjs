// A real local backend and static build are mandatory. Never emit raw replies.
// The only response manipulation is delaying delivery of one authentic 200 per independent browser session.
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { isAbsolute, resolve, join } from 'node:path';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { get as httpGet } from 'node:http';

const base=process.env.AUDIT_BASE_URL, out=process.env.AUDIT_OUTPUT_DIR;
const source=process.env.AUDIT_SOURCE_DIR, expected=process.env.AUDIT_EXPECTED_SHA;
const web=resolve(process.env.PLAYWRIGHT_MODULE_DIR||process.cwd());
const E='/api/v1/scenarios/public', S='/api/v1/ai/status';
const result={success:false,checks:[],sha:null,posts:0,upstream:0,http:[],browser_http:[],external:0,unexpected:0,ai:0,ws:0,redirect:0,page_errors:0,screenshots:0,scenarios:[]};
let active='setup',browser,ctx,initialized=false;
process.umask(0o077);
function check(id,v){active=id;if(v!==true)throw new Error('verification');result.checks.push(id);}
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const sorted=o=>Object.keys(o).sort();
const match=(a,b)=>a&&equal(sorted(a),sorted(b))&&Object.entries(b).every(([k,v])=>typeof v==='object'?match(a[k],v):a[k]===v);
const norm=s=>s.replace(/\s+/g,' ').trim();
const sha=b=>createHash('sha256').update(b).digest('hex');
const git=(...args)=>execFileSync('git',args,{cwd:source,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
async function get(path){const u=new URL(path,base);if(u.origin!==base)throw new Error('origin');return new Promise((ok,no)=>{const req=httpGet(u,r=>{let size=0;const parts=[];r.on('data',b=>{size+=b.length;if(size>32*1024*1024)req.destroy(new Error('size'));else parts.push(b);});r.on('end',()=>ok({status:r.statusCode,body:Buffer.concat(parts)}));r.on('error',no);});req.on('error',no);req.setTimeout(15000,()=>req.destroy(new Error('timeout')));});}
async function ai(tag){const r=await get(S);check(tag+'_ai_http',r.status===200);check(tag+'_ai_disabled',JSON.parse(r.body.toString()).ai_enabled===false);}
async function staticProof(){const local=await readFile(join(web,'dist/index.html')),html=local.toString('utf8');const actual=await get('/');check('static_root',actual.status===200&&actual.body.equals(local)&&!html.includes('/@vite/client'));const paths=[...new Set([...html.matchAll(/(?:src|href)=["'](\/assets\/[^"']+)["']/g)].map(m=>m[1]))];check('static_js_css',paths.some(x=>x.endsWith('.js'))&&paths.some(x=>x.endsWith('.css')));for(const p of paths){const r=await get(p);check('static_asset_'+paths.indexOf(p),r.status===200&&r.body.equals(await readFile(join(web,'dist',p.slice(1)))));}result.static_index_sha256=sha(local);}
async function wait(id,pred,timeout=20000){const end=Date.now()+timeout;while(Date.now()<end){if(await pred()){check(id,true);return;}await new Promise(r=>setTimeout(r,50));}check(id,false);}
const storage='tianji.profile.birth.v1';
const conflictCases=[
 {label:'yearly-bottom',path:'/yearly-structure',scenario:'yearly',yearLabel:'目标年份',result:'.yearly-result',link:'.life-next-actions'},
 {label:'career-bottom',path:'/career-wealth-structure',scenario:'career',yearLabel:'观察年份',result:'.career-result',link:'.life-next-actions'},
 {label:'romance-bottom',path:'/romance-structure',scenario:'romance',yearLabel:'观察年份',result:'.romance-result',link:'.life-next-actions'},
 {label:'yearly-top-control',path:'/yearly-structure',scenario:'yearly',yearLabel:'目标年份',result:'.yearly-result',link:'.slice-hub-cards'},
];
const cases=[...conflictCases,...conflictCases.filter(x=>x.link==='.life-next-actions').map(x=>({...x,label:x.label+'-normal',normal:true}))];
const pillars=p=>Array.isArray(p)?p.map(x=>[x.name,x.ganzhi]):[];
async function runCase(entry){
 const {label,scenario}=entry,birth_value='2000-01-07T12:00:00+08:00',birth_zone='Asia/Shanghai';
 const records=[];const cr={label,success:false,outcome:null};result.scenarios.push(cr);const c=(id,v)=>check(label+'_'+id,v);
 try{
  ctx=await browser.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block',acceptDownloads:false});
  await ctx.routeWebSocket('**/*',ws=>{result.ws++;ws.close();});
  await ctx.route('**/*',async route=>{const req=route.request(),u=new URL(req.url());try{
   if(['blob:','data:'].includes(u.protocol))return await route.continue();if(u.origin!==base){result.external++;return await route.abort();}if(u.pathname==='/api/v1/ai/interpret'){result.ai++;return await route.abort();}
   if(['GET','HEAD'].includes(req.method())){const resp=await route.fetch({maxRedirects:0,maxRetries:0,timeout:20000});if(resp.status()>=300&&resp.status()<400&&resp.headers().location){result.redirect++;return await route.abort();}return await route.fulfill({response:resp});}
   const idx=records.length,body=req.postDataJSON(),year=body?.input?.target_year;
   const expectedScenario=idx===0?'life':idx===1?scenario:null;
   result.posts++;if(!expectedScenario||req.method()!=='POST'||u.search||u.pathname!==E||(idx===0?year!==2026:![2026,2027].includes(year))||!match(body,{scenario_id:expectedScenario,input:{birth_value,birth_zone,target_year:year}})){result.unexpected++;return await route.abort();}
   const row={req,scenario:expectedScenario,year,body:null,status:null};records.push(row);result.upstream++;
   const resp=await route.fetch({maxRedirects:0,maxRetries:0,timeout:25000});row.status=resp.status();result.http.push(row.status);if(resp.status()>=300&&resp.status()<400&&resp.headers().location){result.redirect++;return await route.abort();}
   row.body=await resp.json();await route.fulfill({response:resp});row.delivered=true;
  }catch{result.unexpected++;try{await route.abort();}catch{}}});
  const settings=await ctx.newPage(),page=await ctx.newPage();for(const p of [settings,page])p.on('pageerror',()=>result.page_errors++);
  page.on('response',resp=>{const i=records.findIndex(x=>x.req===resp.request());if(i>=0)result.browser_http.push([label,i,resp.status()]);});
  const read=()=>settings.evaluate(key=>JSON.parse(localStorage.getItem(key)||'null'),storage);
  const readYear=()=>settings.evaluate(()=>localStorage.getItem('tianji.scenario.target-year.v1'));
  const isProfile=x=>!!x&&x.year===2000&&x.month===1&&x.day===7&&x.time==='12:00'&&x.region==='中国大陆';
  const noOverflow=()=>page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth<=1);
  active=label+'_initial_save';await settings.goto(base+'/bazi-profile',{waitUntil:'domcontentloaded'});await settings.getByRole('button',{name:'填入示例',exact:true}).click();await settings.getByRole('button',{name:'保存资料',exact:true}).click();await wait(label+'_initial_saved',async()=>isProfile(await read()));
  await settings.goto(base+'/yearly-structure',{waitUntil:'domcontentloaded'});await settings.getByLabel('目标年份',{exact:true}).fill('2025');await settings.getByLabel('目标年份',{exact:true}).fill('2026');await wait(label+'_initial_year',async()=>await readYear()==='2026');
  await page.goto(base+'/',{waitUntil:'domcontentloaded'});const homeLink=page.locator('[data-testid="home-layer-3"] a[href="/life-overview"]');c('home_entry_visible',await homeLink.isVisible());c('home_no_horizontal_overflow',await noOverflow());await homeLink.click();await wait(label+'_life_route',()=>page.url()===base+'/life-overview');
  c('profile_reused',await page.getByLabel('出生日期',{exact:true}).inputValue()==='2000-01-07'&&await page.getByLabel('出生时间',{exact:true}).inputValue()==='12:00');
  c('year_prefilled',await page.getByLabel('观察年份',{exact:true}).inputValue()==='2026');await page.locator('.life-submit').click();
  await wait(label+'_life_real_report',()=>!!records[0]?.delivered&&page.locator('.life-result').isVisible());
  c('life_http_and_year',records[0].status===200&&records[0].body.scenario_id==='life'&&records[0].body.status==='production_limited'&&records[0].body.result?.yearly?.target_year?.year===2026);
  const natal=pillars(records[0].body.result?.profile?.pillars);c('life_four_pillars',natal.length===4&&natal.every(x=>typeof x[1]==='string'&&x[1].length===2));
  c('life_report_year',norm(await page.locator('.life-result-head').innerText()).includes('2026'));c('life_no_horizontal_overflow',await noOverflow());
  if(!entry.normal){await settings.getByLabel('目标年份',{exact:true}).fill('2027');await wait(label+'_foreign_year',async()=>await readYear()==='2027');}else c('shared_year_still_2026',await readYear()==='2026');
  c('life_report_still_2026',norm(await page.locator('.life-result-head').innerText()).includes('2026'));
  const link=page.locator(entry.link+' a[href="'+entry.path+'"]');c('detail_link_visible',await link.isVisible());await link.click();await wait(label+'_detail_route',()=>page.url()===base+entry.path);
  c('no_eager_detail_post',records.length===1);c('detail_profile_unchanged',await page.getByLabel('出生日期',{exact:true}).inputValue()==='2000-01-07'&&await page.getByLabel('出生时间',{exact:true}).inputValue()==='12:00');
  const detailYear=Number(await page.getByLabel(entry.yearLabel,{exact:true}).inputValue());cr.outcome=detailYear===2026?'matched-report':detailYear===2027?'followed-foreign':'unexpected';c('matched_report_year',cr.outcome==='matched-report');
  await page.locator('form button[type="submit"]').first().click();await wait(label+'_detail_real_report',()=>!!records[1]?.delivered&&page.locator(entry.result).isVisible());
  const rr=records[1];c('detail_http_and_input',rr.status===200&&rr.year===detailYear&&rr.body.scenario_id===scenario&&rr.body.status==='production_limited');
  c('real_pillars_same',equal(pillars(rr.body.result?.natal?.pillars),natal));c('no_new_birth_record',isProfile(await read()));
  const toggle=page.getByTestId('dual-layer-toggle').getByRole('tab',{name:'专业详解'});await toggle.click();c('professional_selected',await toggle.getAttribute('aria-selected')==='true');c('detail_no_horizontal_overflow',await noOverflow());c('two_real_browser_http',result.browser_http.filter(x=>x[0]===label&&x[2]===200).length===2);
  await page.locator(entry.result).scrollIntoViewIfNeeded();await page.screenshot({path:join(out,label+'.png'),animations:'disabled'});result.screenshots++;cr.detail_year=detailYear;cr.success=true;
 }finally{try{await ctx?.close();}catch{}ctx=null;}
}
try{
 check('loopback',typeof base==='string'&&/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(base)&&Number(new URL(base).port)<=65535);
 check('paths',typeof source==='string'&&isAbsolute(source)&&typeof out==='string'&&isAbsolute(out)&&out!=='/');check('expected_sha',/^[a-f0-9]{40}$/.test(expected??''));active='source_git';result.sha=git('rev-parse','HEAD');check('exact_source',result.sha===expected&&git('status','--porcelain','--untracked-files=no')==='');
 await mkdir(out,{mode:0o700});check('fresh_directory',(await readdir(out)).length===0);initialized=true;await ai('before');await staticProof();
 const require=createRequire(join(web,'package.json'));const {chromium}=require('playwright');active='launch_chromium';browser=await chromium.launch({executablePath:process.env.PROTOTYPE_CHROMIUM,headless:true,args:['--no-sandbox','--disable-background-networking','--no-proxy-server','--mute-audio']});
 for(const entry of cases)await runCase(entry);
 await ai('after');check('exact_post_count',result.posts===14&&result.upstream===14);check('all_real_200',equal(result.http,Array(14).fill(200)));check('zero_guards',['external','unexpected','ai','ws','redirect','page_errors'].every(k=>result[k]===0));check('local_screenshots',result.screenshots===7);check('unique_check_ids',new Set(result.checks).size===result.checks.length);result.success=true;
}catch(e){result.failure=active;result.failure_type=e?.name==='TimeoutError'?'timeout':'check_or_runtime';}
finally{try{await ctx?.close();}catch{}try{await browser?.close();}catch{}}
if(initialized)await writeFile(join(out,'summary.json'),JSON.stringify(result,null,2)+'\n',{mode:0o600,flag:'wx'});
console.log('MOBILE_JOURNEY_AUDIT_SUMMARY',JSON.stringify(result));if(!result.success)process.exitCode=1;
