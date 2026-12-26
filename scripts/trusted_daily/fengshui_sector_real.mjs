// Real local approved chart execution; fixed synthetic masks only, no raw response exports.
import { mkdir, readdir, readFile, writeFile, stat, realpath } from 'node:fs/promises';
import { isAbsolute, resolve, join } from 'node:path';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { get as httpGet } from 'node:http';
const base=process.env.TIANJI_ZERO_BASE_URL, out=process.env.TIANJI_ZERO_OUTPUT_DIR;
const web=resolve(process.cwd()), chromiumPath=process.env.PROTOTYPE_CHROMIUM;
const S='/api/v1/ai/status', E='/api/v1/public/execute';
const result={schema:'tianji-fengshui-sector-v1',success:false,checks:0,checkIds:[],statuses:[],browserStatuses:[],aiStatuses:[],aiFalse:[],external:0,blocked:0,sockets:0,pageErrors:0,redirects:0,allowedPosts:0,positiveAttempts:0,refusalAttempts:0,mountains:0,edges:0,screenshots:0};
let active='setup',browser,ctx,initialized=false,pending=null;process.umask(0o077);
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const keys=(a,b)=>a&&equal(Object.keys(a).sort(),Object.keys(b).sort())&&Object.keys(b).every(k=>typeof b[k]==='object'&&!Array.isArray(b[k])?keys(a[k],b[k]):equal(a[k],b[k]));
function check(id,v){active=id;if(v!==true)throw new Error('verification');result.checkIds.push(id);}
async function wait(id,pred,timeout=20000){const end=Date.now()+timeout;while(Date.now()<end){if(await pred()){check(id,true);return;}await new Promise(r=>setTimeout(r,50));}check(id,false);}
async function get(path){const u=new URL(path,base);if(u.origin!==base)throw new Error('origin');return new Promise((ok,no)=>{const req=httpGet(u,r=>{let size=0;const parts=[];r.on('data',b=>{size+=b.length;if(size>32*1024*1024)req.destroy(new Error('size'));else parts.push(b);});r.on('end',()=>ok({status:r.statusCode,body:Buffer.concat(parts)}));r.on('error',no);});req.on('error',no);req.setTimeout(15000,()=>req.destroy(new Error('timeout')));});}
async function ai(tag){const r=await get(S),f=JSON.parse(r.body.toString()).ai_enabled===false;result.aiStatuses.push(r.status);result.aiFalse.push(f);check(tag+'_ai_disabled',r.status===200&&f);}
async function staticProof(){const local=await readFile(join(web,'dist/index.html')),html=local.toString('utf8'),actual=await get('/');check('static_root',actual.status===200&&actual.body.equals(local)&&!html.includes('/@vite/client'));const paths=[...new Set([...html.matchAll(/(?:src|href)=["'](\/assets\/[^"']+)["']/g)].map(m=>m[1]))];check('static_js_css',paths.some(x=>x.endsWith('.js'))&&paths.some(x=>x.endsWith('.css')));for(const [i,p] of paths.entries()){const r=await get(p);check('static_asset_'+i,r.status===200&&r.body.equals(await readFile(join(web,'dist',p.slice(1)))));}result.staticIndexSha256=createHash('sha256').update(local).digest('hex');}

const names=[..."子癸丑艮寅甲卯乙辰巽巳丙午丁未坤申庚酉辛戌乾亥壬"];
const requestBody=entry=>({domain:'fengshui',variant:'compass-half-open-explicit-epoch-v1',input:entry.input,explain:false,mode:'production'});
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

 function evidence(entry, tag) {
  const r=pending.body,c=r?.chart,i=entry.index,center=i*15,j=(i+12)%24;
  check(tag+'_response',pending.status===200&&r.domain==='fengshui'&&r.mode==='production'&&r.deterministic===true&&r.explanation_status==='disabled'&&c.period===null&&c.mountain===names[i]&&c.opposite===names[j]);
  for(const [row,n] of [[c.sector,i],[c.opposite_sector,j]]) {
   check(tag+'_sector_'+n,!!row&&equal(Object.keys(row).sort(),['center_degrees','direction','element','end_degrees','mountain','start_degrees','wraps_zero'])&&row.mountain===names[n]&&row.center_degrees===n*15&&row.start_degrees===(n*15+352.5)%360&&row.end_degrees===(n*15+7.5)%360&&row.wraps_zero===(n===0)&&typeof row.direction==='string'&&row.direction.length>0&&typeof row.element==='string'&&row.element.length>0);
  }
  check(tag+'_degree',c.degrees===(entry.input.degrees===undefined?center:entry.input.degrees));
 }
 async function detail(entry,tag) {
  pending={entry};const query=entry.input.mountain!==undefined?'mountain='+encodeURIComponent(entry.input.mountain):'degrees='+entry.input.degrees;
  await p.goto(base+'/fengshui/result?'+query,{waitUntil:'domcontentloaded'});
  await wait(tag+'_delivered',()=>!!pending.delivered&&pending.browserSeen===true);evidence(entry,tag);
  await wait(tag+'_rendered',async()=>await p.locator('.template-chart').isVisible()&&(await p.locator('.template-chart').textContent()).includes(names[entry.index]));
  await wait(tag+'_angle_rendered',async()=>(await p.locator('.template-chart').innerText()).includes('中心 '+entry.index*15+'°'));
  pending=null;
 }
 for(const [index,mountain] of names.entries()) {
  await detail({input:{mountain},index},'name_'+index);result.mountains++;
 }
 for(const [i,[degrees,index]] of [[0,0],[7.49,0],[7.5,1],[352.49,23],[352.5,0],[359.99,0]].entries()) {
  await detail({input:{degrees},index},'edge_'+i);result.edges++;
 }
 await p.goto(base+'/fengshui',{waitUntil:'domcontentloaded'});
 await p.locator('#field-compassMode').selectOption('按山名查阅');
 check('name_selector_count',await p.locator('#field-mountain option').count()===24);
 check('angle_hidden',await p.locator('#field-bearing').count()===0);
 await p.locator('#field-mountain').selectOption('午');
 const entry={index:12,input:{mountain:'午'}};pending={entry};
 await p.locator('form button[type="submit"]').first().click();
 await wait('home_delivered',()=>!!pending.delivered&&pending.browserSeen===true);evidence(entry,'home');
 await wait('home_result',async()=>await p.locator('.entry-result').isVisible()&&(await p.locator('.entry-result').textContent()).includes('[172.5°, 187.5°)'));
 check('home_link',await p.getByRole('link',{name:'查看完整结果页',exact:true}).getAttribute('href')==='/fengshui/result?mountain='+encodeURIComponent('午'));
 for(const width of [360,390,1280]) {await p.setViewportSize({width,height:844});check('overflow_'+width,await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
 await p.locator('.entry-result').scrollIntoViewIfNeeded();await p.screenshot({path:join(out,'compass-home.png'),animations:'disabled'});result.screenshots++;
 pending={entry};await p.getByRole('link',{name:'查看完整结果页',exact:true}).click();await wait('link_delivered',()=>!!pending.delivered&&pending.browserSeen===true);evidence(entry,'link');pending=null;
 for(const [i,invalid] of ['mountain=bad','mountain=午&degrees=180','mountain=午&mountain=子','degrees=360','degrees=-1','degrees=0&degrees=15'].entries()){
  await p.goto(base+'/fengshui/result?'+invalid,{waitUntil:'domcontentloaded'});
  await wait('invalid_'+i,async()=>await p.getByRole('alert').isVisible()&&(await p.getByRole('alert').innerText()).includes('仅提供一个有效角度或山名'));
  check('invalid_no_post_'+i,result.allowedPosts===32);
 }
 for(const [i,input] of [{mountain:'未知'},{mountain:'子',degrees:0},{mountain:'子',year:2024}].entries()){
  pending={entry:{input}};await p.evaluate(async body=>{await fetch('/api/v1/public/execute',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});},requestBody({input}));
  await wait('http_reject_'+i,()=>!!pending.delivered&&pending.browserSeen===true);
  check('http_422_'+i,pending.status===422);pending=null;result.refusalAttempts++;
 }
 await ai('after');check('exact_http',result.allowedPosts===35&&result.positiveAttempts===35&&equal(result.statuses,[...Array(32).fill(200),422,422,422])&&equal(result.browserStatuses,result.statuses));
 check('all_mountains_edges',result.mountains===24&&result.edges===6);
 check('zero_guards',['external','blocked','sockets','pageErrors','redirects'].every(k=>result[k]===0));
 result.success=true;
}catch(e){result.failed=active;result.failureType=e?.name==='TimeoutError'?'timeout':'verification_or_runtime';}
finally{try{await ctx?.close();}catch{result.success=false;}try{await browser?.close();}catch{result.success=false;}}
result.checks=result.checkIds.length;if(initialized)await writeFile(join(out,'summary.json'),JSON.stringify(result,null,2)+'\n',{mode:0o600,flag:'wx'});
console.log('FENGSHUI_SECTOR_REAL_SUMMARY',JSON.stringify(result));if(!result.success)process.exitCode=1;
