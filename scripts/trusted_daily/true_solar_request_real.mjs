// A real local backend and static build are mandatory. Never emit raw replies.
// The only response manipulation is delaying delivery of one authentic 200.
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { isAbsolute, resolve, join } from 'node:path';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { get as httpGet } from 'node:http';

const base=process.env.SOLAR_BASE_URL, out=process.env.SOLAR_OUTPUT_DIR;
const source=process.env.SOLAR_SOURCE_DIR, expected=process.env.SOLAR_EXPECTED_SHA;
const web=resolve(process.env.PLAYWRIGHT_MODULE_DIR||process.cwd());
const E='/api/v1/scenarios/public', D='/api/v1/public/execute', S='/api/v1/ai/status';
const result={success:false,checks:[],sha:null,posts:0,upstream:0,http:[],browser_http:[],external:0,unexpected:0,ai:0,ws:0,redirect:0,page_errors:0,matched_rows:0,screenshots:0,direct_negative_status:null,direct_negative_count:0};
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
const value='2000-01-07T12:00:00+08:00',zone='Asia/Shanghai',strength_variant='ditiansui-root-visibility-v1';
const domain={domain:'bazi',variant:'ziping-structural-v1',input:{value,zone,strength_variant},explain:false,mode:'production'};
const profile={scenario_id:'bazi-profile',input:{value,zone,strength_variant,target_year:2026}};
const solar=(longitude_deg,tz_name)=>({scenario_id:'true-solar',input:{value,longitude_deg,tz_name}});
const plan=[[D,domain,200],[E,profile,200],[E,solar(116.4,zone),200],[E,solar(121.5,'Asia/Taipei'),200],[D,domain,200],[E,profile,200],[E,solar(121.5,'Asia/Tokyo'),200]];
const records=[];let release;const hold=new Promise(r=>{release=r;});
try{
 check('loopback',typeof base==='string'&&/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(base)&&Number(new URL(base).port)<=65535);
 check('paths',typeof source==='string'&&isAbsolute(source)&&typeof out==='string'&&isAbsolute(out)&&out!=='/');
 check('expected_sha',/^[a-f0-9]{40}$/.test(expected??''));active='source_git';result.sha=git('rev-parse','HEAD');check('exact_source',result.sha===expected&&git('status','--porcelain','--untracked-files=no')==='');
 check('product_blob',git('hash-object','web/visual-prototype/src/public/BaziProfilePage.tsx')==='2f3c51b6e316177f2b5a0558f515158b6b138b98');
 await mkdir(out,{mode:0o700});check('fresh_directory',(await readdir(out)).length===0);initialized=true;
 await ai('before');await staticProof();
 const require=createRequire(join(web,'package.json'));const {chromium}=require('playwright');
 active='launch_chromium';browser=await chromium.launch({executablePath:process.env.PROTOTYPE_CHROMIUM,headless:true,args:['--no-sandbox','--disable-background-networking','--no-proxy-server','--mute-audio']});
 active='new_context';ctx=await browser.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:1440,height:1000},serviceWorkers:'block',acceptDownloads:false});
 await ctx.addInitScript(()=>localStorage.setItem('tianji.scenario.target-year.v1','2026'));
 await ctx.routeWebSocket('**/*',ws=>{result.ws++;ws.close();});
 await ctx.route('**/*',async route=>{const req=route.request(),u=new URL(req.url());try{
  if(['blob:','data:'].includes(u.protocol))return await route.continue();
  if(u.origin!==base){result.external++;return await route.abort();}
  if(u.pathname==='/api/v1/ai/interpret'){result.ai++;return await route.abort();}
  if(['GET','HEAD'].includes(req.method())){const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:20000});if(r.status()>=300&&r.status()<400&&r.headers().location){result.redirect++;return await route.abort();}return await route.fulfill({response:r});}
  const idx=result.posts++;const expected=plan[idx];if(req.method()!=='POST'||u.search||!expected||u.pathname!==expected[0]||!match(req.postDataJSON(),expected[1])){result.unexpected++;return await route.abort();}
  const item={req,started:Date.now(),delivered:false,body:null,status:null};records.push(item);result.upstream++;
  const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:20000});item.status=r.status();result.http.push(item.status);if(item.status>=300&&item.status<400&&r.headers().location){result.redirect++;return await route.abort();}
  item.body=await r.json();if(idx===2)await hold;await route.fulfill({response:r});item.delivered=true;
 }catch{result.unexpected++;try{await route.abort();}catch{}}});
 const page=await ctx.newPage();page.on('pageerror',()=>result.page_errors++);
 page.on('response',r=>{const i=records.findIndex(x=>x.req===r.request());if(i>=0)result.browser_http.push([i,r.status()]);});
 const paint=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 const button=name=>page.getByRole('button',{name,exact:true});
 const main=button('生成基础档案'),sun=button('计算真太阳时对照');
 const longitude=page.getByLabel('出生地经度（东经为正，西经为负）'),tz=page.getByLabel('出生地时区');
 const comparison=page.locator('.bazi-true-solar-result'),heading=page.locator('.bazi-result-head h2');
 const section=page.locator('.bazi-detail-section[aria-label="真太阳时对照（研究）"]');
 async function ready(i,delivery=true){await wait('request_'+i+(delivery?'_delivered':'_held'),()=>!!records[i]?.body&&(!delivery||records[i].delivered));check('request_'+i+'_status_'+(delivery?'delivered':'held'),records[i].status===plan[i][2]);if(delivery)await paint();return records[i];}
 async function mainFacts(i){const chart=records[i].body.chart;check('main_'+i+'_pillars',Array.isArray(chart?.pillars)&&chart.pillars.length===4);const title=chart.pillars.map(x=>x.ganzhi).join(' · ');await wait('main_'+i+'_heading',async()=>await heading.isVisible()&&norm(await heading.innerText())===title);return title;}
 async function solarFacts(i){const row=records[i].body.result?.true_solar_comparison;check('solar_'+i+'_scope',records[i].body.status==='production_limited'&&records[i].body.public_release===false&&row?.research_only===true&&row.public===false&&row.ai===false&&row.conversion.longitude_deg===plan[i][1].input.longitude_deg);await wait('solar_'+i+'_visible',async()=>await comparison.isVisible()&&(await comparison.innerText()).includes('出生地经度 '+row.conversion.longitude_deg+'°'));const fact=await comparison.innerText();check('solar_'+i+'_time',fact.includes(row.conversion.apparent_solar_time.replace('T',' ').replace(/\.\d+/,'')));const rows=comparison.locator('.bazi-research-row');check('solar_'+i+'_four_rows',await rows.count()===4&&row.pillar_comparison.pillars.length===4);for(let j=0;j<4;j++){const v=row.pillar_comparison.pillars[j],t=norm(await rows.nth(j).innerText());check('solar_'+i+'_row_'+j,t.includes('标准 '+v.standard.ganzhi)&&t.includes('真太阳时 '+v.true_solar.ganzhi)&&t.includes(v.changed?'有变化':'相同'));result.matched_rows++;}return row;}
 const snap=async(name)=>{await comparison.scrollIntoViewIfNeeded();await page.screenshot({path:join(out,name+'.png'),animations:'disabled'});result.screenshots++;};
 active='open_page';await page.goto(base+'/bazi-profile',{waitUntil:'domcontentloaded'});active='sample_click';await button('填入示例').click();active='sample_selects';const fields=page.locator('form.bazi-input-card select');const sample=await Promise.all([0,1,2,3,4].map(i=>fields.nth(i).inputValue()));check('sample_date_time',equal(sample,['2000','1','7','12','0']));active='main_submit';await main.click();await ready(0);await ready(1);const standard=await mainFacts(0);active='switch_pro';await page.getByTestId('dual-layer-toggle').getByRole('tab',{name:'专业详解'}).click();
 active='old_solar_submit';await longitude.fill('116.4');await sun.click();await ready(2,false);check('old_response_held',!records[2].delivered);
 active='edited_solar_inputs';await longitude.fill('121.5');await tz.selectOption('Asia/Taipei');check('fresh_button_released',await sun.isEnabled()&&await comparison.count()===0);await sun.click();await ready(3);const newer=await solarFacts(3);check('newer_before_old',!records[2].delivered);await snap('newer_before_old');
 result.old_elapsed_ms=Date.now()-records[2].started;check('old_within_deadline',result.old_elapsed_ms<27000);release();await ready(2);await paint();check('late_ignored',await comparison.isVisible()&&(await comparison.innerText()).includes('出生地经度 '+newer.conversion.longitude_deg+'°')&&!(await comparison.innerText()).includes('出生地经度 116.4°'));check('standard_unchanged',norm(await heading.innerText())===standard);await snap('late_discarded');
 active='repeat_main_submit';await main.click();await ready(4);await ready(5);check('same_chart',await mainFacts(4)===standard);check('new_chart_clears_solar',await comparison.count()===0&&await sun.isEnabled());
 // A zone name alone resolves the civil offset at the same absolute birth
 // instant; a +08:00 input is not a contradictory explicit tz_offset.
 active='tokyo_zone_submit';await tz.selectOption('Asia/Tokyo');await sun.click();await ready(6);const tokyo=await solarFacts(6);check('tokyo_tzdb_resolved',tokyo.tz_validation?.status==='resolved_from_tzdb'&&tokyo.conversion.tz_offset_hours===9&&(await comparison.innerText()).includes('时区偏移 UTC+9'));check('tokyo_keeps_chart',norm(await heading.innerText())===standard);
 active='invalid_longitude_ui';await longitude.fill('200');check('edited_invalid_clears_comparison',await comparison.count()===0);await sun.click();await wait('invalid_longitude_honest_error',async()=>await section.locator('.question-error').isVisible()&&await comparison.count()===0);check('invalid_longitude_keeps_chart',norm(await heading.innerText())===standard);check('invalid_ui_no_post',result.posts===7);
 // Separate fixed, synthetic public contract probe; it tests an invalid
 // longitude which the UI correctly refuses to submit. No redirect/AI.
 active='direct_invalid_longitude';result.direct_negative_count++;const rejected=await ctx.request.post(base+E,{data:solar(200,zone),maxRedirects:0,timeout:20000,failOnStatusCode:false});result.direct_negative_status=rejected.status();check('direct_invalid_longitude_422',rejected.status()===422&&(await rejected.json()).detail?.code==='invalid_scenario_input');
 await ai('after');check('exact_post_count',result.posts===7&&result.upstream===7&&records.length===7&&result.direct_negative_count===1);check('http_statuses',equal(records.map(x=>x.status),plan.map(x=>x[2])));check('browser_statuses',equal(result.browser_http.sort((a,b)=>a[0]-b[0]).map(x=>x[1]),plan.map(x=>x[2])));check('zero_guards',['external','unexpected','ai','ws','redirect','page_errors'].every(k=>result[k]===0));check('local_screenshots',result.screenshots===2);result.success=true;
}catch(e){result.failure=active;result.failure_type=e?.name==='TimeoutError'?'timeout':'check_or_runtime';}
finally{release();try{await ctx?.close();}catch{}try{await browser?.close();}catch{}}
if(initialized)await writeFile(join(out,'summary.json'),JSON.stringify(result,null,2)+'\n',{mode:0o600,flag:'wx'});
console.log('SOLAR_REAL_SUMMARY',JSON.stringify(result));if(!result.success)process.exitCode=1;
