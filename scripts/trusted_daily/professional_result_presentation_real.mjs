// Original trusted machine only: true loopback backend and built web bundle.
// Synthetic inputs, strict request allowlist; no raw API body is persisted.
import { mkdir,readdir,readFile,writeFile,stat,realpath } from 'node:fs/promises';
import { isAbsolute,resolve,join } from 'node:path';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { get as httpGet } from 'node:http';
const base=process.env.TIANJI_ZERO_BASE_URL,out=process.env.TIANJI_ZERO_OUTPUT_DIR,web=resolve(process.cwd()),chromiumPath=process.env.PROTOTYPE_CHROMIUM;
const S='/api/v1/ai/status',E='/api/v1/public/execute';
const rows=[
 {id:'yijing',variant:'bottom-up-six-lines-v1',input:{bits:'111111',changing_lines:[1]},context:['乾','初爻'],invalid:'?bits=000',facts:c=>[c.original?.name]},
 {id:'liuren',variant:'daquan-nine-methods-lodged-stems-v1',input:{value:'2026-10-03T09:30:00+08:00'},context:['2026-10-03 09:30:00+08:00'],invalid:'?other=1',facts:c=>[c.month_general?.name,c.method,c.transmissions?.[0]]},
 {id:'ziwei',variant:'quanshu-lunar-iztro-mutagen-v1',input:{value:'1996-05-18T09:30:00+08:00',year_boundary:'lunar-new-year'},context:['1996-05-18 09:30:00+08:00','春节安星年'],invalid:'?value=1996-05-18T09%3A30%3A00%2B08%3A00&year_boundary=bad',facts:c=>[c.life_palace,c.body_palace]},
 {id:'qimen',variant:'qfdk-exact-term-midnight-v2',input:{value:'2026-10-03T09:30:00+08:00'},context:['2026-10-03 09:30:00+08:00'],invalid:'?other=1',facts:c=>[c.dun,`第${c.bureau}局`]},
 {id:'fengshui',variant:'compass-half-open-explicit-epoch-v1',input:{degrees:90},context:['90°'],invalid:'?degrees=90&mountain=子',facts:c=>[String(c.degrees)+'°',c.mountain]},
];
const result={schema:'tianji-professional-result-presentation-v1',success:false,checks:0,checkIds:[],statuses:[],browserStatuses:[],aiStatuses:[],aiFalse:[],external:0,blocked:0,sockets:0,pageErrors:0,redirects:0,allowedPosts:0,attempts:0,screenshots:0,invalidRejected:0,geometry:[]};
let active='setup',initialized=false,browser,ctx,pending=null;process.umask(0o077);
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const keys=(a,b)=>a&&eq(Object.keys(a).sort(),Object.keys(b).sort())&&Object.keys(b).every(k=>typeof b[k]==='object'&&!Array.isArray(b[k])?keys(a[k],b[k]):eq(a[k],b[k]));
const bodyFor=row=>({domain:row.id,variant:row.variant,input:row.input,explain:false,mode:'production'});
function check(id,value){active=id;if(value!==true)throw Error('verification');result.checkIds.push(id);}
async function until(id,pred,timeout=30000){const end=Date.now()+timeout;while(Date.now()<end){if(await pred()){check(id,true);return;}await new Promise(r=>setTimeout(r,50));}check(id,false);}
async function get(path){const u=new URL(path,base);if(u.origin!==base)throw Error('origin');return new Promise((ok,no)=>{const req=httpGet(u,r=>{let size=0;const parts=[];r.on('data',b=>{size+=b.length;if(size>32*1024*1024)req.destroy(Error('size'));else parts.push(b);});r.on('end',()=>ok({status:r.statusCode,body:Buffer.concat(parts)}));r.on('error',no);});req.on('error',no);req.setTimeout(15000,()=>req.destroy(Error('timeout')));});}
async function ai(tag){const r=await get(S),f=JSON.parse(r.body.toString()).ai_enabled===false;result.aiStatuses.push(r.status);result.aiFalse.push(f);check(tag+'_ai_disabled',r.status===200&&f);}
async function staticProof(){const local=await readFile(join(web,'dist/index.html')),html=local.toString('utf8'),actual=await get('/');check('static_root',actual.status===200&&actual.body.equals(local)&&!html.includes('/@vite/client'));const paths=[...new Set([...html.matchAll(/(?:src|href)=["'](\/assets\/[^"']+)["']/g)].map(m=>m[1]))];check('static_js_css',paths.some(x=>x.endsWith('.js'))&&paths.some(x=>x.endsWith('.css')));for(const [i,p] of paths.entries()){const r=await get(p);check('static_asset_'+i,r.status===200&&r.body.equals(await readFile(join(web,'dist',p.slice(1)))));}result.staticIndexSha256=createHash('sha256').update(local).digest('hex');}
async function contrast(locator){return locator.evaluate(el=>{const parse=c=>c.match(/[\d.]+/g).map(Number);let cur=el;const stack=[];while(cur){stack.push(parse(getComputedStyle(cur).backgroundColor));cur=cur.parentElement;}let bg=[255,255,255];for(const c of stack.reverse()){const alpha=c[3]??1;bg=bg.map((v,i)=>v*(1-alpha)+c[i]*alpha);}const lum=c=>c.slice(0,3).map(x=>{x/=255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;}).reduce((v,c,i)=>v+c*[.2126,.7152,.0722][i],0);const a=lum(parse(getComputedStyle(el).color)),b=lum(bg);return(Math.max(a,b)+.05)/(Math.min(a,b)+.05);});}
try{
 check('loopback',typeof base==='string'&&/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(base)&&Number(new URL(base).port)<=65535);
 check('output',typeof out==='string'&&isAbsolute(out)&&resolve(out)===out&&out!=='/');check('chromium',typeof chromiumPath==='string'&&isAbsolute(chromiumPath)&&(await stat(chromiumPath)).isFile());
 await mkdir(out,{mode:0o700});check('fresh_real_output',(await readdir(out)).length===0&&await realpath(out)===out);initialized=true;await ai('before');await staticProof();
 const {chromium}=createRequire(join(web,'package.json'))('playwright');browser=await chromium.launch({executablePath:chromiumPath,headless:true,args:['--no-sandbox','--disable-background-networking','--no-proxy-server','--mute-audio']});
 ctx=await browser.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:390,height:844},serviceWorkers:'block',acceptDownloads:false});
 await ctx.routeWebSocket('**/*',ws=>{result.sockets++;ws.close();});await ctx.route('**/*',async route=>{const req=route.request(),u=new URL(req.url());try{
   if(['blob:','data:'].includes(u.protocol))return route.continue();if(u.origin!==base){result.external++;return route.abort();}
   if(['GET','HEAD'].includes(req.method())){if(u.pathname.startsWith('/api/')&&u.pathname!==S){result.blocked++;return route.abort();}const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:20000});if(r.status()>=300&&r.status()<400&&r.headers().location){result.redirects++;return route.abort();}return route.fulfill({response:r});}
   const record=pending;result.attempts++;if(!record||record.request||req.method()!=='POST'||u.search||u.pathname!==E||!keys(req.postDataJSON(),bodyFor(record.row))){result.blocked++;return route.abort();}
   record.request=req;result.allowedPosts++;const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:25000});record.status=r.status();result.statuses.push(record.status);if(r.status()>=300&&r.status()<400&&r.headers().location){result.redirects++;return route.abort();}record.body=await r.json();await route.fulfill({response:r});record.delivered=true;
 }catch{result.blocked++;try{await route.abort();}catch{}}});
 const p=await ctx.newPage();p.on('pageerror',()=>result.pageErrors++);p.on('response',r=>{if(pending?.request===r.request()){result.browserStatuses.push(r.status());pending.browserSeen=true;}});
 const core=p.getByTestId('core-interpretation');
 const state=p.locator('.template-state');
 const summary=p.getByLabel('本次提交资料',{exact:true});
 const geom=[];
 async function realResult(tag,row,locator){await until(tag+'_delivered',()=>!!pending.delivered&&pending.browserSeen===true);const b=pending.body;check(tag+'_response',pending.status===200&&b.domain===row.id&&b.variant===row.variant&&b.mode==='production'&&b.deterministic===true&&b.explanation_status==='disabled');await until(tag+'_facts',async()=>{if(!await locator.isVisible())return false;const text=await locator.innerText();return row.facts(b.chart).every(x=>typeof x==='string'&&x.trim()&&text.includes(x));});return b.chart;}
 async function visual(tag,row){
   check(tag+'_detail_not_preview',await p.getByText('设计状态预览',{exact:true}).count()===0&&await p.locator('.template-chart-body > [aria-hidden]').count()===0);
   const submitted=await summary.innerText();check(tag+'_input_summary',row.context.every(v=>submitted.includes(v)));
   const a=await p.locator('.template-chart-body').boundingBox(),b=await state.boundingBox();check(tag+'_full_width',!!a&&!!b&&b.width>=a.width-1);
   check(tag+'_no_horizontal',await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   for(const [i,s] of ['.template-result .basic-grid span','.submitted-details dt','.submitted-details dd','.template-result .result-basic h2','.template-result .template-chart h2'].entries()) check(tag+'_contrast_'+i,(await contrast(p.locator(s).first()))>=4.5);
 }
 for(const row of rows){
   await p.setViewportSize({width:390,height:844});await p.goto(base+'/'+row.id,{waitUntil:'domcontentloaded'});await p.getByRole('button',{name:'填入示例'}).click();if(row.id==='fengshui')await p.locator('#field-bearing').fill('90');
   pending={row};await p.getByRole('button',{name:'确认资料',exact:true}).click();const first=await realResult(row.id+'_entry',row,p.locator('.entry-result'));
   const link=p.locator('.entry-result').getByRole('link',{name:'查看完整结果页',exact:true});const url=new URL(await link.getAttribute('href'),base);check(row.id+'_detail_href',url.pathname==='/'+row.id+'/result'&&keys(Object.fromEntries(url.searchParams),Object.fromEntries(Object.entries(row.input).map(([k,v])=>[k,Array.isArray(v)?v.join(','):String(v)]))));
   pending={row};await link.click();const chart=await realResult(row.id+'_detail',row,core);check(row.id+'_same_chart',eq(chart,first));pending=null;
   for(const theme of ['night','paper']){
     if(await p.locator('html').getAttribute('data-theme')!==theme)await p.getByRole('button',{name:/切换为(米白宣纸|深青夜景)主题/}).click();
     await until(row.id+'_'+theme+'_theme',async()=>await p.locator('html').getAttribute('data-theme')===theme);
     for(const width of [390,360,1440]){await p.setViewportSize({width,height:844});await p.evaluate(()=>window.scrollTo(0,0));const tag=row.id+'_'+theme+'_'+width;await visual(tag,row);const box=await core.boundingBox();check(tag+'_core',!!box&&(width>390||box.y<844));geom.push({id:row.id,theme,width,coreY:Math.round(box.y),coreW:Math.round(box.width)});if(width===390){await p.screenshot({path:join(out,tag+'.png'),animations:'disabled'});result.screenshots++;}}
   }
   if(row.id==='ziwei'){
     const panel=p.getByRole('region',{name:'十二宫查阅'}),grid=panel.locator('.ziwei-palace-grid');
     await until('ziwei_wide_chart',async()=>await grid.getAttribute('data-layout')==='chart');
     const positions={巳:[1,1],午:[1,2],未:[1,3],申:[1,4],辰:[2,1],酉:[2,4],卯:[3,1],戌:[3,4],寅:[4,1],丑:[4,2],子:[4,3],亥:[4,4]};
     for(const [i,[name,branch]] of Object.entries(chart.palaces).entries()){
       const cell=panel.getByRole('button',{name:'查阅'+name,exact:true});check('ziwei_branch_'+i,await cell.getAttribute('data-branch')===branch);
       check('ziwei_position_'+i,eq(await cell.evaluate(el=>[el.style.gridRow,el.style.gridColumn]),positions[branch].map(String)));
       const text=await cell.innerText();check('ziwei_stars_'+i,[...Object.entries(chart.major_stars),...Object.entries(chart.auxiliary_stars)].filter(([,b])=>b===branch).every(([star])=>text.includes(star)));
     }
     await grid.screenshot({path:join(out,'ziwei-perimeter.png'),animations:'disabled'});result.screenshots++;
     await panel.getByRole('button',{name:'查阅夫妻',exact:true}).click();await p.setViewportSize({width:360,height:844});await until('ziwei_narrow_list',async()=>await grid.getAttribute('data-layout')==='list');check('ziwei_selection_retained',await panel.getByRole('button',{name:'查阅夫妻',exact:true}).getAttribute('aria-pressed')==='true');
     await panel.getByRole('button',{name:'地支盘面',exact:true}).click();const scroll=panel.getByRole('region',{name:'可横向查阅的十二宫盘面'});check('ziwei_chart_internal_only',await scroll.evaluate(e=>e.scrollWidth>e.clientWidth)&&await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
     await panel.getByRole('button',{name:'宫位列表',exact:true}).click();check('ziwei_narrow_list_all',await grid.locator('[data-palace]').count()===12);
   }
   const before=result.allowedPosts;await p.goto(base+'/'+row.id+'/result'+row.invalid,{waitUntil:'domcontentloaded'});await until(row.id+'_invalid_alert',()=>state.getByRole('alert').isVisible());check(row.id+'_invalid_no_preview',await p.getByText('设计状态预览',{exact:true}).count()===0&&await core.count()===0&&await p.locator('.template-chart-body > [aria-hidden]').count()===0);check(row.id+'_invalid_no_request',result.allowedPosts===before);result.invalidRejected++;
 }
 result.geometry=geom;await ai('after');check('exact_10_http',result.allowedPosts===10&&result.attempts===10&&eq(result.statuses,Array(10).fill(200))&&eq(result.browserStatuses,result.statuses));check('exact_5_ui_rejections',result.invalidRejected===5);check('zero_guards',['external','blocked','sockets','pageErrors','redirects'].every(k=>result[k]===0));result.success=true;
}catch(e){result.failed=active;result.failureType=e?.name==='TimeoutError'?'timeout':'verification_or_runtime';}
finally{try{await ctx?.close();}catch{result.success=false;}try{await browser?.close();}catch{result.success=false;}}
result.checks=result.checkIds.length;if(initialized)await writeFile(join(out,'summary.json'),JSON.stringify(result,null,2)+'\n',{mode:0o600,flag:'wx'});console.log('PROFESSIONAL_RESULT_PRESENTATION_REAL_SUMMARY',JSON.stringify(result));if(!result.success)process.exitCode=1;
