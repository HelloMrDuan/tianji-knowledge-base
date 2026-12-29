// Exact product build on trusted original; only synthetic inputs, real loopback API, no fixture responses.
import { mkdir,readFile,writeFile,readdir,stat } from 'node:fs/promises';
import { resolve,join } from 'node:path';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
const base=process.env.AUDIT_BASE_URL, out=process.env.AUDIT_OUTPUT_DIR, web=resolve(process.cwd());
const bin=process.env.PROTOTYPE_CHROMIUM, S='/api/v1/ai/status', E='/api/v1/scenarios/public', D='/api/v1/public/execute';
if(!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(base??'')||!out||resolve(out)!==out||!bin)throw Error('trusted loopback only');
process.umask(0o077);await mkdir(out,{mode:0o700});if((await readdir(out)).length)throw Error('fresh output needed');
const h=b=>createHash('sha256').update(b).digest('hex');
const birth='2000-01-07T12:00:00+08:00', zone='Asia/Shanghai', date='2026-10-03', y=2026, role='male', time='2026-10-03T09:30:00+08:00';
const values=[6,8,8,8,8,8], dream='我梦见被蛇咬了。', strength='ditiansui-root-visibility-v1';
const scenario=(id,input)=>({path:E,body:{scenario_id:id,input}});
const domain=(id,variant,input)=>({path:D,body:{domain:id,variant,input,explain:false,mode:'production'}});
const natal={birth_value:birth,birth_zone:zone};
const bazi=[domain('bazi','ziping-structural-v1',{value:birth,zone,strength_variant:strength}),scenario('bazi-profile',{value:birth,zone,strength_variant:strength,target_year:y,traditional_role:role})];
const liuyao=domain('liuyao','jingfang-eight-palaces-v1',{value:birth,yao_values:values});
const same=(a,b)=>a&&b&&typeof a==='object'&&typeof b==='object'?Object.keys(a).sort().join()===Object.keys(b).sort().join()&&Object.keys(b).every(k=>same(a[k],b[k])):a===b;
const lives=[
 {id:'daily',route:'/daily-structure',marker:'.daily-result',plans:[scenario('daily',{...natal,target_date:date})]},
 {id:'weekly',route:'/weekly-structure',marker:'.period-result',plans:[scenario('weekly',{...natal,anchor_date:date})]},
 {id:'monthly',route:'/monthly-structure',marker:'.period-result',plans:[scenario('monthly',{...natal,target_month:'2026-10'})]},
 {id:'yearly',route:'/yearly-structure',marker:'.yearly-result',plans:[scenario('yearly',{...natal,target_year:y})]},
 {id:'romance',route:'/romance-structure',marker:'.romance-result',plans:[scenario('romance',{...natal,target_year:y,traditional_role:role})]},
 {id:'career',route:'/career-wealth-structure',marker:'.career-result',plans:[scenario('career',{...natal,target_year:y,traditional_role:role})]},
 {id:'bazi-profile',route:'/bazi-profile',marker:'.bazi-live-result',plans:bazi},
 {id:'compatibility',route:'/compatibility-structure',marker:'.compat-result',plans:[scenario('compatibility',{person_a_birth_value:birth,person_b_birth_value:'2000-02-01T12:00:00+08:00',person_a_zone:zone,person_b_zone:zone,person_a_traditional_role:'male',person_b_traditional_role:'female'})]},
 {id:'dream',route:'/dream-interpret',marker:'.dream-interpret-results',plans:[{path:'/api/v1/dream/interpret',body:{dream_text:dream}}]},
 {id:'dream-culture',route:'/dream-culture',marker:'.dream-culture-results',plans:[{path:'/api/v1/dream/culture',body:{dream_text:dream}}]},
 {id:'ask',route:'/ask',marker:'.live-result',plans:[liuyao]},
 {id:'life',route:'/life-overview',marker:'.life-result',plans:[scenario('life',{...natal,target_year:y,traditional_role:role})]},
];
const professionals=[
 {id:'bazi-pro',route:'/bazi',marker:'.bazi-live-result',plans:bazi},
 {id:'liuyao',route:'/liuyao',marker:'.live-result',plans:[liuyao,liuyao]},
 ...[
 ['qimen','qfdk-exact-term-midnight-v2',{value:time}],['liuren','daquan-nine-methods-lodged-stems-v1',{value:time}],['ziwei','quanshu-lunar-iztro-mutagen-v1',{value:'1996-05-18T09:30:00+08:00',year_boundary:'lunar-new-year'}],['yijing','bottom-up-six-lines-v1',{bits:'111111',changing_lines:[1]}],['fengshui','compass-half-open-explicit-epoch-v1',{degrees:90}]
 ].map(([id,variant,input])=>({id,route:'/'+id,marker:'.template-state',plans:[domain(id,variant,input),domain(id,variant,input)]}))
];
const report={schema:'tianji-full-visual-audit-current-v2',success:false,scenes:[],staticExact:false,aiBefore:false,aiAfter:false,external:0,blocked:0,sockets:0,pageErrors:0,redirects:0,posts:0,statuses:[],screenshots:0};
const local=await readFile(join(web,'dist/index.html')), actual=await fetch(base+'/',{redirect:'error'});if(actual.status!==200||!Buffer.from(await actual.arrayBuffer()).equals(local))throw Error('static mismatch');
for(const match of local.toString().matchAll(/(?:src|href)="(\/assets\/[A-Za-z0-9_.-]+)"/g)){const a=await fetch(base+match[1],{redirect:'error'});if(a.status!==200||!Buffer.from(await a.arrayBuffer()).equals(await readFile(join(web,'dist',match[1].slice(1)))))throw Error('asset mismatch');}
report.staticExact=true;report.staticHash=h(local);
const ai=async()=>{const r=await fetch(base+S,{redirect:'error'});return r.status===200&&(await r.json()).ai_enabled===false;};report.aiBefore=await ai();if(!report.aiBefore)throw Error('AI must be off');
const {chromium}=createRequire(join(web,'package.json'))('playwright');
const browser=await chromium.launch({executablePath:bin,headless:true,args:['--no-sandbox','--disable-background-networking','--no-proxy-server','--mute-audio']});
let totalBytes=0;const shot=async(p,name)=>{const b=await p.screenshot({type:'jpeg',quality:62,animations:'disabled'});totalBytes+=b.length;if(totalBytes>32*1024*1024)throw Error('audit screenshot cap');await writeFile(join(out,name+'.jpg'),b,{flag:'wx',mode:0o600});report.screenshots++;return {name,bytes:b.length,sha256:h(b)};};
async function metrics(p,marker){return p.evaluate(sel=>{const visible=e=>!!e&&e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden';const rect=e=>{const b=e.getBoundingClientRect();return {y:Math.round(b.top),h:Math.round(b.height),w:Math.round(b.width)};};const main=document.querySelector('main'),r=sel?document.querySelector(sel):null,core=r?.querySelector('[data-testid="core-interpretation"]')??r;const coreHeading=core?.querySelector('h2');const sticky=r?.querySelector('.report-navigator');const fixed=document.querySelector('.mobile-bottom-nav');const fixedTop=fixed&&visible(fixed)?fixed.getBoundingClientRect().top:innerHeight;const stickyBottom=sticky&&visible(sticky)?sticky.getBoundingClientRect().bottom:0;const headingRect=coreHeading?.getBoundingClientRect();const target=main.querySelector('input:not([type=hidden]),select,textarea');const headings=[...(r??main).querySelectorAll('h1,h2,h3,h4')].filter(visible).map(e=>({tag:e.tagName,text:e.innerText.slice(0,90),...rect(e)}));const buttons=[...(r??main).querySelectorAll('button,a.button,select,input,textarea')].filter(visible).map(e=>({tag:e.tagName,text:(e.getAttribute('aria-label')||e.innerText||e.getAttribute('type')||'').slice(0,70),...rect(e)}));return {scrollY:Math.round(window.scrollY),viewportHeight:innerHeight,coreVisible:core?core.getBoundingClientRect().top<innerHeight&&core.getBoundingClientRect().bottom>0:null,coreHeading:coreHeading?rect(coreHeading):null,coreHeadingVisible:headingRect?headingRect.top>=Math.max(0,stickyBottom)&&headingRect.bottom<=Math.min(innerHeight,fixedTop):null,coreFocused:core?document.activeElement===core:null,title:main.querySelector('h1')?.innerText??null,overflow:document.documentElement.scrollWidth-innerWidth,core:core?rect(core):null,firstField:target&&visible(target)?rect(target):null,headings,smallTargets:buttons.filter(e=>e.h>0&&e.h<44).slice(0,35),buttonCount:buttons.length,documentHeight:document.documentElement.scrollHeight,navTop:document.querySelector('.mobile-bottom-nav')&&visible(document.querySelector('.mobile-bottom-nav'))?rect(document.querySelector('.mobile-bottom-nav')).y:null};},marker);}
async function capture(p,scene,stage,marker){const rows=[];for(const theme of ['night','paper']){if(await p.locator('html').getAttribute('data-theme')!==theme)await p.getByRole('button',{name:/切换为(米白宣纸|深青夜景)主题/}).click();if(await p.locator('html').getAttribute('data-theme')!==theme)throw Error('theme mismatch');
 for(const [width,height] of [[1440,1000],[360,800]]){await p.setViewportSize({width,height});await p.evaluate(()=>window.scrollTo({top:0,left:0,behavior:'instant'}));await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));const row={stage,theme,width,...await metrics(p,marker)};row.top=await shot(p,scene.id+'-'+stage+'-'+theme+'-'+width);if(marker){await p.locator(marker).first().evaluate(e=>(e.querySelector('[data-testid="core-interpretation"]')??e).scrollIntoView({block:'start',behavior:'instant'}));await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));row.reportMetrics=await metrics(p,marker);if(!row.reportMetrics.coreVisible)throw Error('forced report screenshot did not reach core');row.report=await shot(p,scene.id+'-'+stage+'-report-'+theme+'-'+width);}rows.push(row);}
}return rows;}
async function fillLife(p,id){
 const sample=p.getByRole('button',{name:'填入示例',exact:true});if(await sample.count())await sample.click();
 if(id==='bazi-profile'||id==='bazi-pro'){await p.locator('#bazi-dayun-role').selectOption(role);}
 else if(id==='compatibility')await p.getByRole('button',{name:'填入双人示例',exact:true}).click();
 else if(id==='dream'||id==='dream-culture')await p.getByLabel('梦境叙述',{exact:true}).fill(dream);
 else if(id==='ask'){await p.locator('.question-workspace textarea').fill('虚构审计事项');await p.getByLabel('起卦日期',{exact:true}).fill('2000-01-07');await p.getByLabel('起卦时间',{exact:true}).fill('12:00');for(const [i,label] of ['初爻','二爻','三爻','四爻','五爻','上爻'].entries())await p.getByLabel(label+'结果',{exact:true}).selectOption(String(values[i]));}
 else{
  await p.getByLabel('出生日期',{exact:true}).fill('2000-01-07');await p.getByLabel('出生时间',{exact:true}).fill('12:00');
  if(id==='daily')await p.locator('form input[type=date]').nth(1).fill(date);
  if(id==='weekly')await p.getByLabel('本周参考日期',{exact:true}).fill(date);
  if(id==='monthly')await p.getByLabel('查看月份',{exact:true}).fill('2026-10');
  if(id==='yearly')await p.getByLabel('目标年份',{exact:true}).fill('2026');
  if(['career','life','romance'].includes(id)){await p.getByLabel('观察年份',{exact:true}).fill('2026');const sel=id==='romance'?p.locator('select').filter({has:p.locator('option[value=male]')}).first():p.locator('#'+id+'-dayun-role');await sel.selectOption(role);}
 }
 await p.locator('form button[type=submit]').first().click();
}
async function run(scene,pro){
 const c=await browser.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:1440,height:1000},serviceWorkers:'block',acceptDownloads:false});
 const data={id:scene.id,route:scene.route,rows:[],statuses:[],success:false,stage:'entry'};let pending=[],pos=0,delivered=0,received=0;const records=[];const waitDelivered=async n=>{const until=Date.now()+35000;while(delivered<n||received<n){if(Date.now()>until)throw Error('response delivery timeout '+delivered+'/'+received+'/'+n);await new Promise(r=>setTimeout(r,100));}};
 await c.addInitScript(()=>{localStorage.setItem('tianji.theme','night');localStorage.setItem('tianji.scenario.target-year.v1','2026');});
 await c.routeWebSocket('**/*',ws=>{report.sockets++;ws.close();});
 await c.route('**/*',async route=>{const req=route.request(),u=new URL(req.url());try{
  if(['blob:','data:'].includes(u.protocol))return route.continue();
  if(u.origin!==base){report.external++;return route.abort();}
  if(['GET','HEAD'].includes(req.method())){if(u.pathname.startsWith('/api/')&&u.pathname!==S){report.blocked++;return route.abort();}const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:25000});if(r.status()>=300&&r.status()<400&&r.headers().location){report.redirects++;return route.abort();}return route.fulfill({response:r});}
  const expect=pending[pos];if(req.method()!=='POST'||u.search||!expect||expect.path!==u.pathname||!same(req.postDataJSON(),expect.body)){report.blocked++;data.mismatched={method:req.method(),path:u.pathname,expected:expect?.path,actualKeys:Object.keys(req.postDataJSON()??{}),expectedKeys:Object.keys(expect?.body??{}),actualInputKeys:Object.keys(req.postDataJSON()?.input??{}),expectedInputKeys:Object.keys(expect?.body?.input??{})};return route.abort();}
  pos++;report.posts++;const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:30000});data.statuses.push(r.status());report.statuses.push(r.status());if(r.status()>=300&&r.status()<400&&r.headers().location){report.redirects++;return route.abort();}const body=await r.json();records.push(body);await route.fulfill({response:r});delivered++;
 }catch{report.blocked++;try{await route.abort();}catch{}}});
 const p=await c.newPage();p.on('pageerror',()=>report.pageErrors++);p.on('response',r=>{if(r.request().method()==='POST'&&new URL(r.url()).origin===base)received++;});
 try{
  await p.goto(base+scene.route,{waitUntil:'domcontentloaded'});await p.locator('main h1').first().waitFor();
  data.rows.push(...await capture(p,scene,'entry',null));
  data.stage='submit';pending=scene.plans;
  if(!pro)await fillLife(p,scene.id);
  else if(scene.id==='bazi-pro'){await p.getByRole('link',{name:'进入真实八字排盘',exact:true}).click();await fillLife(p,scene.id);}
  else{
   if(scene.id==='liuyao'){await p.locator('#field-date').fill('2000-01-07');await p.locator('#field-time').fill('12:00');for(let i=0;i<6;i++)await p.locator('#line-'+i).selectOption(String(values[i]));}
   else{await p.getByRole('button',{name:'填入示例',exact:true}).click();if(scene.id==='fengshui')await p.locator('#field-bearing').fill('90');}
   await p.getByRole('button',{name:'确认资料',exact:true}).click();const entryMarker=scene.id==='liuyao'?'.liuyao-live-report':'.entry-result';await p.locator(entryMarker).waitFor({timeout:35000});await waitDelivered(1);data.naturalEntryResult=await metrics(p,entryMarker);data.rows.push(...await capture(p,scene,'entry-result',entryMarker));
   data.stage='detail';await p.getByRole('link',{name:'查看完整结果页',exact:true}).click();
  }
  await waitDelivered(scene.plans.length);await p.locator(scene.marker).first().waitFor({timeout:35000});await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));data.naturalResult=await metrics(p,scene.marker);data.naturalShot=await shot(p,scene.id+'-natural-result-mobile');if(process.env.AUDIT_EXPECT_ARRIVAL==='1'&&(!pro||scene.id==='bazi-pro')&&(!data.naturalResult.coreHeadingVisible||!data.naturalResult.coreFocused))throw Error('new live report heading/focus did not arrive naturally');
  if(data.statuses.length!==scene.plans.length||data.statuses.some(s=>s!==200)||records.some(x=>x.ai_enabled===true||x.explanation_status==='enabled'))throw Error('real response mismatch');
  data.stage='result';data.rows.push(...await capture(p,scene,'result',scene.marker));
  data.success=true;
 }catch(e){data.failure=e?.name==='TimeoutError'?'timeout':String(e.message??e).slice(0,120);}
 finally{await c.close();report.scenes.push(data);console.log('VISUAL_SCENE',scene.id,data.success?'PASS':'INCOMPLETE',data.statuses.join(','),data.failure??'');}
}
try{for(const scene of lives)await run(scene,false);for(const scene of professionals)await run(scene,true);report.aiAfter=await ai();report.success=report.scenes.every(s=>s.success)&&report.aiAfter&&['external','blocked','sockets','pageErrors','redirects'].every(k=>report[k]===0);}finally{await browser.close();report.totalBytes=totalBytes;await writeFile(join(out,'summary.json'),JSON.stringify(report,null,2),{mode:0o600,flag:'wx'});console.log('VISUAL_SUMMARY',JSON.stringify({success:report.success,scenes:report.scenes.length,passed:report.scenes.filter(x=>x.success).length,posts:report.posts,statuses:report.statuses,screenshots:report.screenshots,bytes:report.totalBytes,external:report.external,blocked:report.blocked,sockets:report.sockets,pageErrors:report.pageErrors,redirects:report.redirects}));}
if(!report.success)process.exitCode=1;
