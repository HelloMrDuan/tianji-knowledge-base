// Real local approved chart execution; fixed synthetic masks only, no raw response exports.
import { mkdir, readdir, readFile, writeFile, stat, realpath } from 'node:fs/promises';
import { isAbsolute, resolve, join } from 'node:path';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { get as httpGet } from 'node:http';
const base=process.env.TIANJI_ZERO_BASE_URL, out=process.env.TIANJI_ZERO_OUTPUT_DIR;
const web=resolve(process.cwd()), chromiumPath=process.env.PROTOTYPE_CHROMIUM;
const S='/api/v1/ai/status', E='/api/v1/public/execute';
const result={schema:'tianji-yijing-classical-excerpts-v1',success:false,checks:0,checkIds:[],statuses:[],browserStatuses:[],aiStatuses:[],aiFalse:[],external:0,blocked:0,sockets:0,pageErrors:0,redirects:0,allowedPosts:0,positiveAttempts:0,refusalAttempts:0,masks:0,excerptRows:0,movingRows:0,equalLiuyao:0,screenshots:0};
let active='setup',browser,ctx,initialized=false,pending=null;process.umask(0o077);
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const keys=(a,b)=>a&&equal(Object.keys(a).sort(),Object.keys(b).sort())&&Object.keys(b).every(k=>typeof b[k]==='object'&&!Array.isArray(b[k])?keys(a[k],b[k]):equal(a[k],b[k]));
function check(id,v){active=id;if(v!==true)throw new Error('verification');result.checkIds.push(id);}
async function wait(id,pred,timeout=20000){const end=Date.now()+timeout;while(Date.now()<end){if(await pred()){check(id,true);return;}await new Promise(r=>setTimeout(r,50));}check(id,false);}
async function get(path){const u=new URL(path,base);if(u.origin!==base)throw new Error('origin');return new Promise((ok,no)=>{const req=httpGet(u,r=>{let size=0;const parts=[];r.on('data',b=>{size+=b.length;if(size>32*1024*1024)req.destroy(new Error('size'));else parts.push(b);});r.on('end',()=>ok({status:r.statusCode,body:Buffer.concat(parts)}));r.on('error',no);});req.on('error',no);req.setTimeout(15000,()=>req.destroy(new Error('timeout')));});}
async function ai(tag){const r=await get(S),f=JSON.parse(r.body.toString()).ai_enabled===false;result.aiStatuses.push(r.status);result.aiFalse.push(f);check(tag+'_ai_disabled',r.status===200&&f);}
async function staticProof(){const local=await readFile(join(web,'dist/index.html')),html=local.toString('utf8'),actual=await get('/');check('static_root',actual.status===200&&actual.body.equals(local)&&!html.includes('/@vite/client'));const paths=[...new Set([...html.matchAll(/(?:src|href)=["'](\/assets\/[^"']+)["']/g)].map(m=>m[1]))];check('static_js_css',paths.some(x=>x.endsWith('.js'))&&paths.some(x=>x.endsWith('.css')));for(const [i,p] of paths.entries()){const r=await get(p);check('static_asset_'+i,r.status===200&&r.body.equals(await readFile(join(web,'dist',p.slice(1)))));}result.staticIndexSha256=createHash('sha256').update(local).digest('hex');}
const labels=['初爻','二爻','三爻','四爻','五爻','上爻'];
const cases=[{name:'static',mask:[],bits:'111111'},{name:'mixed',mask:[1,3,6],bits:'111111'},{name:'all',mask:[1,2,3,4,5,6],bits:'111111'}];
const requestBody=entry=>entry.liuyao?({domain:'liuyao',variant:'jingfang-eight-palaces-v1',input:{value:'2000-01-07T12:00:00+08:00',yao_values:[...entry.bits].map((x,i)=>x==='1'?(entry.mask.includes(i+1)?9:7):(entry.mask.includes(i+1)?6:8))},explain:false,mode:'production'}):({domain:'yijing',variant:'bottom-up-six-lines-v1',input:{bits:entry.bits,changing_lines:entry.mask},explain:false,mode:'production'});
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
 async function verify(tag,entry,body){
  const chart=body.chart,c=chart?.zhouyi_classic,o=c?.original,v=c?.changed,rows=o?.moving_line_texts;
  const expected=[...entry.bits].map((b,i)=>String(Number(b)^Number(entry.mask.includes(i+1)))).join('');
  check(tag+'_response',pending.status===200&&body.domain==='yijing'&&body.mode==='production'&&body.deterministic===true&&body.explanation_status==='disabled'&&chart.original.binary===entry.bits&&chart.change.binary===expected);
  check(tag+'_scope',c?.scope==='verbatim_classical_excerpts_only'&&c?.source_level==='L0-public-domain-classic'&&c?.personal_prediction===false&&o?.number===chart.original.number&&v?.number===chart.change.number);
  check(tag+'_no_special',!('special_use' in o)&&!('special_use_scope' in o)&&!('special_use' in v));
  check(tag+'_rows',Array.isArray(rows)&&equal(rows.map(r=>r.line),entry.mask)&&rows.every(r=>typeof r.position==='string'&&r.position.length>0&&typeof r.text==='string'&&r.text.length>0));
  const pane=p.getByRole('region',{name:'周易原典查阅',exact:true});active=tag+'_pane_wait';await wait(tag+'_pane_visible',()=>pane.isVisible());
  check(tag+'_original_judgment',await pane.locator('[data-original-judgment]').innerText()===o.judgment);
  check(tag+'_original_image',await pane.locator('[data-original-image]').innerText()===o.image);
  check(tag+'_changed_judgment',await pane.locator('[data-changed-judgment]').innerText()===v.judgment);
  check(tag+'_count',await pane.locator('[data-moving-line]').count()===entry.mask.length);
  for(const [i,r] of rows.entries())check(tag+'_exact_line_'+i,await pane.locator(`[data-moving-line='${r.line}'] blockquote`).innerText()===r.text);
  if(!rows.length)check(tag+'_static', (await pane.innerText()).includes('本次无动爻'));
  result.excerptRows+=3;result.movingRows+=rows.length;
  for(const width of [360,390,1280]){active=tag+'_resize_'+width;await p.setViewportSize({width,height:844});check(tag+'_overflow_'+width,await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
  return c;
 }
 for(const entry of cases){
  const tag=entry.name,prev=result.allowedPosts;active=tag+'_open';await p.goto(base+'/yijing',{waitUntil:'domcontentloaded'});
  active=tag+'_hex';await p.locator('#field-hexagram').selectOption('乾');active=tag+'_line';await p.locator('#field-line').selectOption(entry.mask.length?'多动爻（自选）':'全卦');
  for(const n of [...entry.mask].reverse()){active=tag+'_select_'+n;await p.getByRole('group',{name:'多动爻选择'}).getByRole('checkbox',{name:labels[n-1],exact:true}).check();}
  pending={entry};active=tag+'_submit';await p.getByRole('button',{name:'确认资料',exact:true}).click();active=tag+'_home_wait';await wait(tag+'_home_delivered',()=>!!pending.delivered&&pending.browserSeen===true);
  const home=await verify(tag+'_home',entry,pending.body);
  const href='/yijing/result?bits='+entry.bits+'&changing_lines='+entry.mask.join(',');const link=p.getByRole('link',{name:'查看完整结果页',exact:true});check(tag+'_href',await link.getAttribute('href')===href);
  pending={entry};active=tag+'_detail_click';await link.click();active=tag+'_detail_wait';await wait(tag+'_detail_delivered',()=>!!pending.delivered&&pending.browserSeen===true);const detail=await verify(tag+'_detail',entry,pending.body);
  check(tag+'_detail_exact',equal(home,detail));
  // Compare with the already-admitted formal Liuyao projection using the
  // identical bottom-up hexagram and mask. No raw response is exported.
  pending={entry:{...entry,liuyao:true}};active=tag+'_liuyao_fetch';await p.evaluate(async b=>{const r=await fetch('/api/v1/public/execute',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)});await r.json();},requestBody(pending.entry));
  active=tag+'_liuyao_wait';await wait(tag+'_liuyao_delivered',()=>!!pending.delivered&&pending.browserSeen===true);
  check(tag+'_liuyao_public',pending.status===200&&pending.body.domain==='liuyao'&&pending.body.explanation_status==='disabled');
  const prior=structuredClone(pending.body.chart.zhouyi_classic);if(entry.mask.length===6)check(tag+'_liuyao_special_unchanged',!!prior.original.special_use&&!!prior.original.special_use_scope);
  delete prior.original.special_use;delete prior.original.special_use_scope;check(tag+'_strict_minimal_equal',equal(prior,detail));result.equalLiuyao++;
  pending=null;check(tag+'_three_requests',result.allowedPosts===prev+3);active=tag+'_screenshot';await p.getByRole('region',{name:'周易原典查阅',exact:true}).scrollIntoViewIfNeeded();await p.screenshot({path:join(out,tag+'.png'),animations:'disabled'});result.screenshots++;result.masks++;
 }
 for(const [i,invalid] of ['1,7','1,1','1,,2'].entries()){active='invalid_url_'+i;await p.goto(base+'/yijing/result?bits=111111&changing_lines='+invalid,{waitUntil:'domcontentloaded'});active='invalid_wait_'+i;await wait('reject_'+i,async()=>await p.getByRole('alert').isVisible()&&(await p.getByRole('alert').innerText()).includes('动爻参数无效'));check('reject_no_post_'+i,result.allowedPosts===9);}
 await ai('after');check('exact_9_http',result.allowedPosts===9&&result.positiveAttempts===9&&equal(result.statuses,Array(9).fill(200))&&equal(result.browserStatuses,result.statuses));check('all_rows',result.masks===3&&result.excerptRows===18&&result.movingRows===18&&result.equalLiuyao===3);check('zero_guards',['external','blocked','sockets','pageErrors','redirects'].every(k=>result[k]===0));check('screenshots',result.screenshots===3);result.success=true;
}catch(e){result.failed=active;result.failureType=e?.name==='TimeoutError'?'timeout':'verification_or_runtime';}
finally{try{await ctx?.close();}catch{result.success=false;}try{await browser?.close();}catch{result.success=false;}}
result.checks=result.checkIds.length;if(initialized)await writeFile(join(out,'summary.json'),JSON.stringify(result,null,2)+'\n',{mode:0o600,flag:'wx'});
console.log('YIJING_CLASSICAL_EXCERPTS_REAL_SUMMARY',JSON.stringify(result));if(!result.success)process.exitCode=1;
