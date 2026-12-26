// Real local approved chart execution; fixed synthetic masks only, no raw response exports.
import { mkdir, readdir, readFile, writeFile, stat, realpath } from 'node:fs/promises';
import { isAbsolute, resolve, join } from 'node:path';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { get as httpGet } from 'node:http';
const base=process.env.TIANJI_ZERO_BASE_URL, out=process.env.TIANJI_ZERO_OUTPUT_DIR;
const web=resolve(process.cwd()), chromiumPath=process.env.PROTOTYPE_CHROMIUM;
const S='/api/v1/ai/status', E='/api/v1/public/execute';
const result={schema:'tianji-yijing-multi-v1',success:false,checks:0,checkIds:[],statuses:[],browserStatuses:[],aiStatuses:[],aiFalse:[],external:0,blocked:0,sockets:0,pageErrors:0,redirects:0,allowedPosts:0,positiveAttempts:0,refusalAttempts:0,masks:0,screenshots:0};
let active='setup',browser,ctx,initialized=false,pending=null;process.umask(0o077);
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const keys=(a,b)=>a&&equal(Object.keys(a).sort(),Object.keys(b).sort())&&Object.keys(b).every(k=>typeof b[k]==='object'&&!Array.isArray(b[k])?keys(a[k],b[k]):equal(a[k],b[k]));
function check(id,v){active=id;if(v!==true)throw new Error('verification');result.checkIds.push(id);}
async function wait(id,pred,timeout=20000){const end=Date.now()+timeout;while(Date.now()<end){if(await pred()){check(id,true);return;}await new Promise(r=>setTimeout(r,50));}check(id,false);}
async function get(path){const u=new URL(path,base);if(u.origin!==base)throw new Error('origin');return new Promise((ok,no)=>{const req=httpGet(u,r=>{let size=0;const parts=[];r.on('data',b=>{size+=b.length;if(size>32*1024*1024)req.destroy(new Error('size'));else parts.push(b);});r.on('end',()=>ok({status:r.statusCode,body:Buffer.concat(parts)}));r.on('error',no);});req.on('error',no);req.setTimeout(15000,()=>req.destroy(new Error('timeout')));});}
async function ai(tag){const r=await get(S),f=JSON.parse(r.body.toString()).ai_enabled===false;result.aiStatuses.push(r.status);result.aiFalse.push(f);check(tag+'_ai_disabled',r.status===200&&f);}
async function staticProof(){const local=await readFile(join(web,'dist/index.html')),html=local.toString('utf8'),actual=await get('/');check('static_root',actual.status===200&&actual.body.equals(local)&&!html.includes('/@vite/client'));const paths=[...new Set([...html.matchAll(/(?:src|href)=["'](\/assets\/[^"']+)["']/g)].map(m=>m[1]))];check('static_js_css',paths.some(x=>x.endsWith('.js'))&&paths.some(x=>x.endsWith('.css')));for(const [i,p] of paths.entries()){const r=await get(p);check('static_asset_'+i,r.status===200&&r.body.equals(await readFile(join(web,'dist',p.slice(1)))));}result.staticIndexSha256=createHash('sha256').update(local).digest('hex');}
const labels=['初爻','二爻','三爻','四爻','五爻','上爻'];
const cases=[{name:'mixed',mask:[1,3,6],hex:'乾',bits:'111111'},{name:'all',mask:[1,2,3,4,5,6],hex:'乾',bits:'111111'}];
const requestBody=entry=>({domain:'yijing',variant:'bottom-up-six-lines-v1',input:{bits:entry.bits,changing_lines:entry.mask},explain:false,mode:'production'});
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
 for(const entry of cases){
  const tag=entry.name,prev=result.allowedPosts;active=tag+'_open';await p.goto(base+'/yijing',{waitUntil:'domcontentloaded'});await p.locator('#field-hexagram').selectOption(entry.hex);await p.locator('#field-line').selectOption('多动爻（自选）');const g=p.getByRole('group',{name:'多动爻选择'}),submit=p.getByRole('button',{name:'确认资料',exact:true});check(tag+'_six_controls',await g.getByRole('checkbox').count()===6);
  const reversed=[...entry.mask].reverse();await g.getByRole('checkbox',{name:labels[reversed[0]-1],exact:true}).check();await submit.click();await wait(tag+'_one_invalid',async()=>await p.getByRole('alert').isVisible()&&(await p.getByRole('alert').innerText()).includes('至少选择两个'));check(tag+'_one_no_post',result.allowedPosts===prev);
  for(const n of reversed.slice(1))await g.getByRole('checkbox',{name:labels[n-1],exact:true}).check();check(tag+'_selected_exact',await g.locator('input:checked').count()===entry.mask.length);
  pending={entry};await submit.click();await wait(tag+'_home_delivered',()=>!!pending.delivered&&pending.browserSeen===true);
  const expected=[...entry.bits].map((b,i)=>String(Number(b)^Number(entry.mask.includes(i+1)))).join(''),chart=pending.body?.chart;
  check(tag+'_home_real_calculation',pending.status===200&&pending.body.domain==='yijing'&&pending.body.deterministic===true&&pending.body.mode==='production'&&pending.body.explanation_status==='disabled'&&chart?.original?.binary===entry.bits&&chart?.change?.binary===expected&&typeof chart.change.name==='string');
  const name=chart.change.name;await wait(tag+'_result_view',async()=>await p.locator('.entry-result').isVisible()&&(await p.locator('.entry-result').innerText()).includes(name)&&(await p.locator('.entry-result').innerText()).includes(entry.mask.map(n=>labels[n-1]).join('、')));
  const link=p.getByRole('link',{name:'查看完整结果页',exact:true}),href='/yijing/result?bits='+entry.bits+'&changing_lines='+entry.mask.join(',');check(tag+'_link_exact',await link.getAttribute('href')===href);
  pending={entry};await link.click();await wait(tag+'_detail_delivered',()=>!!pending.delivered&&pending.browserSeen===true);check(tag+'_detail_identical',pending.status===200&&pending.body.chart.original.binary===entry.bits&&pending.body.chart.change.binary===expected&&pending.body.chart.change.name===name);
  await wait(tag+'_detail_view',async()=>await p.locator('.template-chart').isVisible()&&(await p.locator('.template-chart').textContent()).includes(name));
  pending=null;check(tag+'_two_requests',result.allowedPosts===prev+2);
  for(const width of [360,390,1280]){await p.setViewportSize({width,height:844});check(tag+'_overflow_'+width,await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
  await p.locator('.template-chart').scrollIntoViewIfNeeded();await p.screenshot({path:join(out,tag+'.png'),animations:'disabled'});result.screenshots++;result.masks++;
 }
 for(const [i,invalid] of ['1,7','1,1','1,,2','1.5,2','1x,2','1&changing_lines=2'].entries()){await p.goto(base+'/yijing/result?bits=111111&changing_lines='+invalid,{waitUntil:'domcontentloaded'});await wait('reject_'+i,async()=>await p.getByRole('alert').isVisible()&&(await p.getByRole('alert').innerText()).includes('动爻参数无效'));check('reject_no_post_'+i,result.allowedPosts===4);}
 await ai('after');check('exact_4_http',result.allowedPosts===4&&result.positiveAttempts===4&&equal(result.statuses,Array(4).fill(200))&&equal(result.browserStatuses,Array(4).fill(200)));check('two_masks',result.masks===2);check('zero_guards',['external','blocked','sockets','pageErrors','redirects'].every(k=>result[k]===0));check('screenshots',result.screenshots===2);result.success=true;
}catch(e){result.failed=active;result.failureType=e?.name==='TimeoutError'?'timeout':'verification_or_runtime';}
finally{try{await ctx?.close();}catch{result.success=false;}try{await browser?.close();}catch{result.success=false;}}
result.checks=result.checkIds.length;if(initialized)await writeFile(join(out,'summary.json'),JSON.stringify(result,null,2)+'\n',{mode:0o600,flag:'wx'});
console.log('YIJING_MULTIPLE_REAL_SUMMARY',JSON.stringify(result));if(!result.success)process.exitCode=1;
