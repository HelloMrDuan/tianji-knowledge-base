// Real local approved chart execution; fixed synthetic six-line inputs only, no raw response exports.
import { mkdir, readdir, readFile, writeFile, stat, realpath } from 'node:fs/promises';
import { isAbsolute, resolve, join } from 'node:path';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { get as httpGet } from 'node:http';
const base=process.env.TIANJI_ZERO_BASE_URL, out=process.env.TIANJI_ZERO_OUTPUT_DIR;
const web=resolve(process.cwd()), chromiumPath=process.env.PROTOTYPE_CHROMIUM;
const S='/api/v1/ai/status', E='/api/v1/public/execute';
const result={schema:'tianji-liuyao-returned-facts-v1',success:false,checks:0,checkIds:[],statuses:[],browserStatuses:[],aiStatuses:[],aiFalse:[],external:0,blocked:0,sockets:0,pageErrors:0,redirects:0,allowedPosts:0,positiveAttempts:0,refusalAttempts:0,cases:0,screenshots:0,palaceFields:0,lineStates:0,dualFlags:0};
let active='setup',browser,ctx,initialized=false,pending=null;process.umask(0o077);
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const keys=(a,b)=>a&&equal(Object.keys(a).sort(),Object.keys(b).sort())&&Object.keys(b).every(k=>typeof b[k]==='object'&&!Array.isArray(b[k])?keys(a[k],b[k]):equal(a[k],b[k]));
function check(id,v){active=id;if(v!==true)throw new Error('verification');result.checkIds.push(id);}
async function wait(id,pred,timeout=20000){const end=Date.now()+timeout;while(Date.now()<end){if(await pred()){check(id,true);return;}await new Promise(r=>setTimeout(r,50));}check(id,false);}
async function get(path){const u=new URL(path,base);if(u.origin!==base)throw new Error('origin');return new Promise((ok,no)=>{const req=httpGet(u,r=>{let size=0;const parts=[];r.on('data',b=>{size+=b.length;if(size>32*1024*1024)req.destroy(new Error('size'));else parts.push(b);});r.on('end',()=>ok({status:r.statusCode,body:Buffer.concat(parts)}));r.on('error',no);});req.on('error',no);req.setTimeout(15000,()=>req.destroy(new Error('timeout')));});}
async function ai(tag){const r=await get(S),f=JSON.parse(r.body.toString()).ai_enabled===false;result.aiStatuses.push(r.status);result.aiFalse.push(f);check(tag+'_ai_disabled',r.status===200&&f);}
async function staticProof(){const local=await readFile(join(web,'dist/index.html')),html=local.toString('utf8'),actual=await get('/');check('static_root',actual.status===200&&actual.body.equals(local)&&!html.includes('/@vite/client'));const paths=[...new Set([...html.matchAll(/(?:src|href)=["'](\/assets\/[^"']+)["']/g)].map(m=>m[1]))];check('static_js_css',paths.some(x=>x.endsWith('.js'))&&paths.some(x=>x.endsWith('.css')));for(const [i,p] of paths.entries()){const r=await get(p);check('static_asset_'+i,r.status===200&&r.body.equals(await readFile(join(web,'dist',p.slice(1)))));}result.staticIndexSha256=createHash('sha256').update(local).digest('hex');}
const labels=['初爻','二爻','三爻','四爻','五爻','上爻'];
const cases=[
 {name:'qian-to-gou',date:'2000-01-07',time:'12:00',values:[9,7,7,7,7,7],expected:{palace:'乾',sequence:'一世',shi:1,ying:4}},
 {name:'tai-to-sheng',date:'2000-01-07',time:'12:00',values:[9,7,7,8,8,8],expected:{palace:'震',sequence:'四世',shi:4,ying:1}},
 {name:'double-flags',date:'2025-04-25',time:'12:00',values:[7,7,7,7,7,7],double:true}
].map(e=>({...e,value:e.date+'T'+e.time+':00+08:00'}));
const requestBody=entry=>({domain:'liuyao',variant:'jingfang-eight-palaces-v1',input:{value:entry.value,yao_values:entry.values},explain:false,mode:'production'});
const query=entry=>new URLSearchParams({value:entry.value,yao_values:entry.values.join(',')}).toString();
try {
 check('loopback',typeof base==='string'&&/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(base)&&Number(new URL(base).port)<=65535);check('output',typeof out==='string'&&isAbsolute(out)&&resolve(out)===out&&out!=='/');check('chromium',typeof chromiumPath==='string'&&isAbsolute(chromiumPath)&&(await stat(chromiumPath)).isFile());
 await mkdir(out,{mode:0o700});check('fresh_real_output',(await readdir(out)).length===0&&await realpath(out)===out);initialized=true;await ai('before');await staticProof();
 const {chromium}=createRequire(join(web,'package.json'))('playwright');browser=await chromium.launch({executablePath:chromiumPath,headless:true,args:['--no-sandbox','--disable-background-networking','--no-proxy-server','--mute-audio']});
 ctx=await browser.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:390,height:844},serviceWorkers:'block',acceptDownloads:false});
 await ctx.routeWebSocket('**/*',ws=>{result.sockets++;ws.close();});await ctx.route('**/*',async route=>{const req=route.request(),u=new URL(req.url());try{
 if(['blob:','data:'].includes(u.protocol))return await route.continue();if(u.origin!==base){result.external++;return await route.abort();}
 if(['GET','HEAD'].includes(req.method())){if(u.pathname.startsWith('/api/')&&u.pathname!==S){result.blocked++;return await route.abort();}const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:20000});if(r.status()>=300&&r.status()<400&&r.headers().location){result.redirects++;return await route.abort();}return await route.fulfill({response:r});}
 const row=pending;result.positiveAttempts++;if(!row||row.request||req.method()!=='POST'||u.search||u.pathname!==E||!keys(req.postDataJSON(),requestBody(row.entry))){result.blocked++;return await route.abort();}
 row.request=req;result.allowedPosts++;const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:25000});row.status=r.status();result.statuses.push(row.status);if(r.status()>=300&&r.status()<400&&r.headers().location){result.redirects++;return await route.abort();}row.body=await r.json();row.noStore=(r.headers()['cache-control']||'').includes('no-store');await route.fulfill({response:r});row.delivered=true;
 }catch{result.blocked++;try{await route.abort();}catch{}}});
 const p=await ctx.newPage();p.on('pageerror',()=>result.pageErrors++);p.on('response',r=>{if(pending?.request===r.request()){result.browserStatuses.push(r.status());pending.browserSeen=true;}});
 async function verifyReturnedFacts(tag,b,entry){
  const chart=b.chart,pane=p.getByRole("region",{name:"本变两卦归宫与世应"});
  const text=async l=>(await l.textContent()).trim();
  for(const [side,key] of [["original","palace"],["changed","changed_palace"]]){
   const data=chart[key],card=pane.locator("[data-palace-side='"+side+"']");
   check(tag+"_palace_"+side,data&&typeof data.palace==="string"&&typeof data.element==="string"&&typeof data.sequence==="string"&&Number.isInteger(data.shi)&&Number.isInteger(data.ying));
   for(const k of ["palace","element","sequence"]){check(tag+"_"+side+"_"+k,await text(card.locator("[data-palace-field='"+k+"']"))===data[k]);result.palaceFields++;}
   for(const k of ["shi","ying"]){
    const node=card.locator("[data-palace-field='"+k+"']");
    check(tag+"_"+side+"_"+k,await node.getAttribute("data-position")===String(data[k])&&await text(node)===labels[data[k]-1]);result.palaceFields++;
   }
  }
  if(entry.expected)for(const [k,v] of Object.entries(entry.expected))check(tag+"_existing_golden_"+k,chart.changed_palace[k]===v);
  if(entry.double){
   check(tag+"_dual_calendar",b.calendar?.day_ganzhi==="甲子"&&b.calendar?.month_ganzhi?.endsWith("辰"));
   check(tag+"_static_same_returned_palaces",equal(chart.palace,chart.changed_palace));
   check(tag+"_double_exists",chart.lines.some(r=>r.empty===true&&r.month_break===true));
  }
  for(const line of chart.lines){
   const row=p.locator("[data-live-line='"+line.position+"']");
   const states=[["motion",line.moving?"动":"静"],["empty",line.empty?"旬空":"不在旬空"],["break",line.month_break?"月破":"非月破"]];
   for(const [k,label] of states){
    const loc=row.locator("[data-line-"+k+"]");check(tag+"_"+line.position+"_"+k,await loc.isVisible()&&await text(loc)===label);result.lineStates++;
   }
   if(line.empty&&line.month_break)result.dualFlags++;
  }
  check(tag+"_no_reclassification",(await pane.innerText()).includes("变爻六亲仍相对本卦宫"));
 }
 for(const entry of cases){
  const tag=entry.name,prev=result.allowedPosts;active=tag+'_open';await p.goto(base+'/liuyao',{waitUntil:'domcontentloaded'});await p.locator('#field-date').fill(entry.date);await p.locator('#field-time').fill(entry.time);await p.locator('#field-subject').fill('合成验收备注不外传');
  for(const [i,v] of entry.values.entries())await p.locator('#line-'+i).selectOption(String(v));await p.locator('#line-5').selectOption('');
  const submit=p.getByRole('button',{name:'确认资料',exact:true});await submit.click();await wait(tag+'_missing_refused',async()=>await p.getByRole('alert').isVisible()&&(await p.getByRole('alert').innerText()).includes('全部六个爻值'));check(tag+'_missing_no_post',result.allowedPosts===prev);
  await p.locator('#line-5').selectOption(String(entry.values[5]));pending={entry};await submit.click();await wait(tag+'_home_delivered',()=>!!pending.delivered&&pending.browserSeen===true);
  const b=pending.body, chart=b?.chart;
  const original=entry.values.map(v=>v===7||v===9?'1':'0').join(''),changed=entry.values.map(v=>v===6||v===7?'1':'0').join(''),motion=entry.values.flatMap((v,i)=>[6,9].includes(v)?[i+1]:[]);
  check(tag+'_home_real_chart',pending.status===200&&pending.noStore&&b.domain==='liuyao'&&b.deterministic===true&&b.mode==='production'&&b.explanation_status==='disabled'&&chart?.original?.binary===original&&chart?.changed?.binary===changed&&equal(chart.changing_lines,motion));
  check(tag+'_actual_calendar',typeof b.calendar?.local_datetime==='string'&&b.calendar.local_datetime.startsWith(entry.date+'T'+entry.time)&&b.calendar.local_datetime.endsWith('+08:00')&&typeof b.calendar.month_ganzhi==='string'&&typeof b.calendar.day_ganzhi==='string');
  check(tag+'_six_actual_lines',Array.isArray(chart.lines)&&chart.lines.length===6&&chart.lines.every((r,i)=>r.position===i+1&&r.value===entry.values[i]&&r.moving===motion.includes(i+1)&&typeof r.najia==='string'&&typeof r.relative==='string'&&typeof r.spirit==='string'&&typeof r.changed_najia==='string'&&typeof r.empty==='boolean'&&typeof r.month_break==='boolean'));
  check(tag+'_actual_palace',Number.isInteger(chart.palace?.shi)&&chart.palace.shi>=1&&chart.palace.shi<=6&&Number.isInteger(chart.palace?.ying)&&chart.palace.ying>=1&&chart.palace.ying<=6);
  const classic=chart.zhouyi_classic;check(tag+'_actual_classic',classic?.scope==='verbatim_classical_excerpts_only'&&typeof classic.title==='string'&&classic.title.length>0&&typeof classic.original?.judgment==='string'&&classic.original.judgment.length>0&&classic.original.number===chart.original.number&&classic.changed?.number===chart.changed.number&&equal(classic.original.moving_line_texts.map(r=>r.line),motion));
  const report=p.getByLabel('六爻真实计算结果');
  await wait(tag+'_home_display',async()=>await report.isVisible()&&(await report.textContent()).includes(chart.original.name)&&(await report.textContent()).includes(chart.changed.name));
  const facts=report.getByLabel('本次排盘输入');check(tag+'_actual_input_visible',(await facts.innerText()).includes(entry.values.join(' · '))&&(await facts.innerText()).includes(entry.date+' '+entry.time));
  check(tag+'_professional_lines',await report.locator('#liuyao-line-details article').count()===6);await verifyReturnedFacts(tag+'_home',b,entry);
  const link=p.getByRole('link',{name:'查看完整结果页',exact:true}),href='/liuyao/result?'+query(entry);check(tag+'_detail_href_exact',await link.getAttribute('href')===href&&!href.includes('备注'));
  pending={entry};await link.click();await wait(tag+'_detail_delivered',()=>!!pending.delivered&&pending.browserSeen===true);check(tag+'_detail_same_chart',pending.status===200&&pending.noStore&&equal(pending.body.chart,chart));
  await wait(tag+'_detail_display',async()=>await report.isVisible()&&(await report.innerText()).includes(chart.original.name)&&!(await report.innerText()).includes('合成验收备注不外传'));
  await verifyReturnedFacts(tag+'_detail',pending.body,entry);
  for(const width of [360,390,1280]){await p.setViewportSize({width,height:844});check(tag+'_overflow_'+width,await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));check(tag+'_flags_visible_'+width,await p.locator('[data-line-empty]').first().isVisible()&&await p.locator('[data-line-break]').first().isVisible());}
  active=tag+'_detail_scroll';await p.setViewportSize({width:entry.name==='tai-to-sheng'?1280:390,height:844});const target=entry.double?report.locator('.live-lines'):report.getByRole('region',{name:'本变两卦归宫与世应'});await target.scrollIntoViewIfNeeded();active=tag+'_detail_screenshot';await target.screenshot({path:join(out,tag+'.png'),animations:'disabled'});result.screenshots++;
  pending=null;active=tag+'_life_goto';await p.goto(base+'/ask',{waitUntil:'domcontentloaded'});active=tag+'_life_question';await p.locator('.question-workspace textarea').fill('合成验收事项');active=tag+'_life_date';await p.getByLabel('起卦日期',{exact:true}).fill(entry.date);active=tag+'_life_time';await p.getByLabel('起卦时间',{exact:true}).fill(entry.time);
  for(const [i,v] of entry.values.entries()){active=tag+'_life_line_'+(i+1);await p.getByLabel(labels[i]+'结果',{exact:true}).selectOption(String(v));}
  pending={entry};active=tag+'_life_click';await p.getByRole('button',{name:'开始推演',exact:true}).click();active=tag+'_life_delivered_wait';await wait(tag+'_life_delivered',()=>!!pending.delivered&&pending.browserSeen===true);check(tag+'_life_same_chart',pending.status===200&&pending.noStore&&equal(pending.body.chart,chart));
  await wait(tag+'_life_display',async()=>await p.locator('.live-result').isVisible()&&(await p.locator('.live-result').innerText()).includes(chart.original.name));await verifyReturnedFacts(tag+'_life',pending.body,entry);pending=null;check(tag+'_three_requests',result.allowedPosts===prev+3);result.cases++;
 }
 const bad=[ 'value=bad',query({...cases[0],values:[6,8,8,8,8,5]}),query({...cases[0],value:'2000-02-30T12:00:00+08:00'}),query({...cases[0],value:'2000-01-07T12:00:00+09:00'}),query(cases[0])+'&value=duplicate',query(cases[0])+'&subject=private'];
 for(const [i,q] of bad.entries()){await p.goto(base+'/liuyao/result?'+q,{waitUntil:'domcontentloaded'});await wait('reject_'+i,async()=>await p.getByRole('alert').isVisible()&&(await p.getByRole('alert').innerText()).includes('参数不完整或无效'));check('reject_no_post_'+i,result.allowedPosts===9);}
 await p.goto(base+'/liuyao/result',{waitUntil:'domcontentloaded'});await wait('static_sample_explicit',()=>p.getByText('静态视觉示例：时间与干支为展示资料，未进行真实排盘。',{exact:true}).isVisible());check('sample_no_post',result.allowedPosts===9);
 await ai('after');check('exact_9_http',result.allowedPosts===9&&result.positiveAttempts===9&&equal(result.statuses,Array(9).fill(200))&&equal(result.browserStatuses,Array(9).fill(200)));check('three_cases',result.cases===3&&result.palaceFields===90&&result.lineStates===162&&result.dualFlags>=3);check('zero_guards',['external','blocked','sockets','pageErrors','redirects'].every(k=>result[k]===0));check('screenshots',result.screenshots===3);result.success=true;
}catch(e){result.failed=active;result.failureType=e?.name==='TimeoutError'?'timeout':'verification_or_runtime';}
finally{try{await ctx?.close();}catch{result.success=false;}try{await browser?.close();}catch{result.success=false;}}
result.checks=result.checkIds.length;if(initialized)await writeFile(join(out,'summary.json'),JSON.stringify(result,null,2)+'\n',{mode:0o600,flag:'wx'});
console.log('LIUYAO_RETURNED_FACTS_REAL_SUMMARY',JSON.stringify(result));if(!result.success)process.exitCode=1;
