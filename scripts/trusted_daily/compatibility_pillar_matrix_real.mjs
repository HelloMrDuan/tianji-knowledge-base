// Trusted local static frontend + authentic reviewed backend only. No provider,
// no stubbed response, no gameplay with timeouts, no production or personal data.
import { mkdir, readdir, readFile, writeFile, stat, realpath } from 'node:fs/promises';
import { isAbsolute, resolve, join } from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { get as httpGet } from 'node:http';

const base=process.env.AUDIT_BASE_URL, out=process.env.AUDIT_OUTPUT_DIR;
const source=process.env.AUDIT_SOURCE_DIR, expected=process.env.AUDIT_EXPECTED_SHA;
const web=resolve(process.env.PLAYWRIGHT_MODULE_DIR||process.cwd()), chromiumPath=process.env.PROTOTYPE_CHROMIUM;
const D='/api/v1/public/execute', E='/api/v1/scenarios/public', S='/api/v1/ai/status';
const result={schema:'tianji-compatibility-pillar-matrix-real-v1',success:false,checks:0,sourceExact:false,staticExact:false,aiBeforeFalse:false,aiAfterFalse:false,allowedPosts:0,upstream200:0,browser200:0,evidenceMatched:0,cellsMatched:0,emptyMatched:0,mirrorMatched:false,external:0,blocked:0,ws:0,redirects:0,pageErrors:0,screenshots:0,scenes:0};
let phase='setup',browser,ctx,initialized=false;process.umask(0o077);
function check(id,v){phase=id;if(v!==true)throw new Error('verification');result.checks++;}
const match=(a,b)=>a&&typeof a==='object'&&Object.keys(a).sort().join(',')===Object.keys(b).sort().join(',')&&Object.entries(b).every(([k,v])=>v&&typeof v==='object'?match(a[k],v):a[k]===v);
const norm=s=>String(s??'').replace(/\s+/g,' ').trim();
const git=(...args)=>execFileSync('git',args,{cwd:source,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
async function get(path){const u=new URL(path,base);if(u.origin!==base)throw new Error('origin');return new Promise((ok,no)=>{const req=httpGet(u,r=>{let n=0;const p=[];r.on('data',b=>{n+=b.length;if(n>32*1024*1024)req.destroy(new Error('size'));else p.push(b);});r.on('end',()=>ok({status:r.statusCode,body:Buffer.concat(p)}));r.on('error',no);});req.on('error',no);req.setTimeout(15000,()=>req.destroy(new Error('timeout')));});}
async function ai(tag){const r=await get(S),falseValue=r.status===200&&JSON.parse(r.body.toString()).ai_enabled===false;check(tag+'_ai_disabled',falseValue);result[tag==='before'?'aiBeforeFalse':'aiAfterFalse']=true;}
async function staticProof(){const local=await readFile(join(web,'dist/index.html')),html=local.toString('utf8'),actual=await get('/');check('static_root',actual.status===200&&actual.body.equals(local)&&!html.includes('/@vite/client')&&!html.includes('/@react-refresh'));const paths=[...new Set([...html.matchAll(/(?:src|href)=["'](\/assets\/[^"']+)["']/g)].map(m=>m[1]))];check('static_assets',paths.some(x=>x.endsWith('.js'))&&paths.some(x=>x.endsWith('.css')));for(const p of paths){check('safe_asset_path',/^\/assets\/[A-Za-z0-9_.-]+$/.test(p));const r=await get(p);check('static_asset_exact',r.status===200&&r.body.equals(await readFile(join(web,'dist',p.slice(1)))));}result.staticExact=true;}
async function wait(id,pred,timeout=20000){const end=Date.now()+timeout;while(Date.now()<end){if(await pred()){check(id,true);return;}await new Promise(r=>setTimeout(r,50));}check(id,false);}
async function paint(p){await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(r)))));}
const zone='Asia/Shanghai',values=['2000-01-07T12:00:00+08:00','2000-02-01T12:00:00+08:00'];
const scenes=[{id:'ab',values,roles:['male','female']},{id:'ba',values:[...values].reverse(),roles:['female','male']}];
const order=['year','month','day','hour'],short={stem_five_combination:'五合',six_harmony:'六合',harm:'六害',clash:'六冲'},labels={stem_five_combination:'天干五合',six_harmony:'地支六合',harm:'地支六害',clash:'地支六冲'};
const rows=[];
function mirror(){
  if(rows.length!==2)return false;
  const canon=(response,swap)=>response.cross_relation_matrix.hits.map(h=>JSON.stringify([swap?h.person_b_pillar:h.person_a_pillar,swap?h.person_a_pillar:h.person_b_pillar,h.relation_type,[...(h.stems||h.branches)].sort(),h.tier])).sort();
  return JSON.stringify(canon(rows[0],false))===JSON.stringify(canon(rows[1],true))&&JSON.stringify(rows[0].person_a.pillars.map(p=>p.ganzhi))===JSON.stringify(rows[1].person_b.pillars.map(p=>p.ganzhi))&&JSON.stringify(rows[0].person_b.pillars.map(p=>p.ganzhi))===JSON.stringify(rows[1].person_a.pillars.map(p=>p.ganzhi));
}
async function run(scene){
 const tag=scene.id,c=(id,v)=>check(tag+'_'+id,v);
 const plan={scenario_id:'compatibility',input:{person_a_birth_value:scene.values[0],person_b_birth_value:scene.values[1],person_a_zone:zone,person_b_zone:zone,person_a_traditional_role:scene.roles[0],person_b_traditional_role:scene.roles[1]}};
 const records=[];
 ctx=await browser.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:390,height:844},serviceWorkers:'block',acceptDownloads:false});
 c('ws_guard',typeof ctx.routeWebSocket==='function');await ctx.routeWebSocket('**/*',socket=>{result.ws++;socket.close();});
 await ctx.route('**/*',async route=>{const request=route.request(),u=new URL(request.url());try{
   if(['blob:','data:'].includes(u.protocol))return await route.continue();
   if(u.origin!==base){result.external++;return await route.abort();}
   if(u.pathname==='/api/v1/ai/interpret'){result.blocked++;return await route.abort();}
   if(['GET','HEAD'].includes(request.method())){
     if(u.pathname.startsWith('/api/')&&u.pathname!==S){result.blocked++;return await route.abort();}
     const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:20000});
     if(r.status()>=300&&r.status()<400&&r.headers().location){result.redirects++;return await route.abort();}
     return await route.fulfill({response:r});
   }
   if(records.length!==0||request.method()!=='POST'||u.search||u.pathname!==E||!match(request.postDataJSON(),plan)){result.blocked++;return await route.abort();}
   const row={request,status:null,body:null,delivered:false,browser:false};records.push(row);result.allowedPosts++;
   const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:25000});row.status=r.status();
   if(r.status()>=300&&r.status()<400&&r.headers().location){result.redirects++;return await route.abort();}
   if(row.status===200){row.body=await r.json();result.upstream200++;}
   await route.fulfill({response:r});row.delivered=true;
 }catch{result.blocked++;try{await route.abort();}catch{}}});
 const p=await ctx.newPage();p.on('pageerror',()=>result.pageErrors++);p.on('response',r=>{const row=records.find(x=>x.request===r.request());if(row&&!row.browser){row.browser=r.status()===200;if(row.browser)result.browser200++;}});
 try{
   phase=tag+'_open';await p.goto(base+'/compatibility-structure',{waitUntil:'domcontentloaded'});
   for(let i=0;i<2;i++){await p.getByLabel('出生日期',{exact:true}).nth(i).fill(scene.values[i].slice(0,10));await p.getByLabel('出生时间',{exact:true}).nth(i).fill('12:00');await p.locator('.compat-person-input').nth(i).locator('select').last().selectOption(scene.roles[i]);}
   c('no_early_post',records.length===0);await p.getByRole('button',{name:'生成双人结构',exact:true}).click();
   const table=p.getByRole('table',{name:'双方四柱逐柱对照',exact:true});await wait(tag+'_real_report',async()=>records.length===1&&records[0].delivered&&records[0].browser&&await table.isVisible());
   const envelope=records[0].body,data=envelope.result,cm=data.cross_relation_matrix;
   c('real_contract',envelope.deterministic===true&&envelope.scenario_id==='compatibility'&&envelope.status==='production_limited'&&envelope.public_release===false&&cm.interpretation_allowed===false&&Array.isArray(cm.hits)&&cm.hits.length>0);
   const stems='甲乙丙丁戊己庚辛壬癸',branches='子丑寅卯辰巳午未申酉戌亥';
   const axis=person=>Object.fromEntries(order.map(name=>{
     const matching=person.pillars.filter(p=>p.name===name);c('axis_unique',matching.length===1);
     const row=matching[0],g=row.ganzhi,si=typeof g==='string'?stems.indexOf(g[0]):-1,bi=typeof g==='string'?branches.indexOf(g[1]):-1;
     c('axis_valid',typeof g==='string'&&g.length===2&&si>=0&&bi>=0&&si%2===bi%2&&row.stem.value===g[0]&&row.branch.value===g[1]);
     return [name,g];
   }));
   const aa=axis(data.person_a),bb=axis(data.person_b),seen=new Set();
   for(const h of cm.hits){
     const stem=h.relation_type==='stem_five_combination',i=stem?0:1,pair=stem?h.stems:h.branches;
     c('hit_axis_known',order.includes(h.person_a_pillar)&&order.includes(h.person_b_pillar)&&Object.hasOwn(labels,h.relation_type));
     const av=aa[h.person_a_pillar][i],bv=bb[h.person_b_pillar][i];
     c('hit_axis_multiset',Array.isArray(pair)&&pair.length===2&&((pair[0]===av&&pair[1]===bv)||(pair[0]===bv&&pair[1]===av)));
     const key=[h.person_a_pillar,h.person_b_pillar,h.relation_type].join(':');c('hit_unique',!seen.has(key));seen.add(key);
   }
   rows.push(data);c('all_cells',await table.locator('tbody button').count()===16);
   for(let i=0;i<4;i++){c('axis_a',norm(await table.locator('tbody th').nth(i).innerText()).includes(data.person_a.pillars.find(p=>p.name===order[i]).ganzhi));c('axis_b',norm(await table.locator('thead th').nth(i+1).innerText()).includes(data.person_b.pillars.find(p=>p.name===order[i]).ganzhi));}
   const detail=p.getByLabel('所选柱位详情');
   for(const a of order)for(const b of order){
     const hits=cm.hits.filter(h=>h.person_a_pillar===a&&h.person_b_pillar===b);
     const cell=table.locator(`button[data-a="${a}"][data-b="${b}"]`);
     c('cell_exact',JSON.stringify(await cell.locator('span').allTextContents())===JSON.stringify(hits.length?hits.map(h=>short[h.relation_type]):['未命中']));
     await cell.click();c('selected_cell',await cell.getAttribute('aria-pressed')==='true'&&await table.locator('[aria-pressed="true"]').count()===1);
     c('selected_rows',await detail.locator('li').count()===hits.length);
     for(let j=0;j<hits.length;j++){const h=hits[j],text=norm(await detail.locator('li').nth(j).innerText());c('selected_row_fact',text.includes(labels[h.relation_type])&&text.includes((h.stems||h.branches).join(' · ')));if(h.traditional_result_element)c('element_qualified',text.includes('传统配属：'+h.traditional_result_element)&&text.includes('不裁定合化'));}
     if(!hits.length){c('no_hit_qualified',norm(await detail.innerText()).includes('不代表没有其他关系'));result.emptyMatched++;}
     result.cellsMatched++;c('no_click_post',records.length===1);
   }
   for(const width of [360,390,1280]){await p.setViewportSize({width,height:844});await paint(p);const bounds=await table.boundingBox();c('no_overflow_'+width,await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)&&bounds.x>=0&&bounds.x+bounds.width<=width&&(await table.locator('tbody button').first().boundingBox()).height>=44);}
   await p.setViewportSize({width:390,height:844});await table.locator('button[data-a="day"][data-b="day"]').click();await p.locator('.compat-pillar-section').evaluate(e=>e.scrollIntoView({block:'start',behavior:'instant'}));await paint(p);await p.screenshot({path:join(out,tag+'-matrix.png'),animations:'disabled'});result.screenshots++;
   const aggregate=data.relation_evidence_matrix.find(r=>r.id==='cross-pillar-relation-matrix');c('aggregate_bound',!!aggregate&&aggregate.interpretation_allowed===false);
   await p.getByRole('button',{name:/查看整张跨柱矩阵的古籍依据/}).click();
   const evidence=p.locator('[data-compat-cross-evidence="true"]');await wait(tag+'_aggregate_open',()=>evidence.isVisible());
   const quotes=aggregate.evidence_ids.map(id=>envelope.evidence[id]).filter(e=>e&&typeof e.original_text==='string'&&e.original_text.trim()&&typeof(e.classic_title||e.title||e.source_title)==='string');
   const text=norm(await evidence.innerText());c('honest_aggregate',quotes.length?quotes.some(e=>text.includes(norm(e.original_text))&&text.includes(norm(e.classic_title||e.title||e.source_title))):text.includes('没有对应的可核验短引'));
   c('public_mode',await p.getByTestId('dual-layer-toggle').getAttribute('data-mode')==='public');result.evidenceMatched++;
   c('no_recompute',records.length===1);result.scenes++;
 }finally{try{await ctx.close();}catch{result.blocked++;}ctx=null;}
}
try{
 check('loopback',typeof base==='string'&&/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(base)&&Number(new URL(base).port)<=65535);
 check('paths',typeof source==='string'&&isAbsolute(source)&&typeof out==='string'&&isAbsolute(out)&&resolve(out)===out&&out!=='/');
 check('expected_source',typeof expected==='string'&&/^[a-f0-9]{40}$/.test(expected));check('source_exact',git('rev-parse','HEAD')===expected&&git('status','--porcelain','--untracked-files=no')==='');result.sourceExact=true;
 check('chromium',typeof chromiumPath==='string'&&isAbsolute(chromiumPath)&&(await stat(chromiumPath)).isFile());
 await mkdir(out,{mode:0o700});check('fresh_output',(await readdir(out)).length===0&&await realpath(out)===out);initialized=true;
 await ai('before');await staticProof();const {chromium}=createRequire(join(web,'package.json'))('playwright');browser=await chromium.launch({executablePath:chromiumPath,headless:true,args:['--no-sandbox','--disable-background-networking','--no-proxy-server','--mute-audio']});
 for(const scene of scenes)await run(scene);check('mirror',mirror());result.mirrorMatched=true;
 await ai('after');check('expected_two_posts',result.allowedPosts===2&&result.upstream200===2&&result.browser200===2);
 check('two_scene_checks',result.scenes===2&&result.cellsMatched===32&&result.emptyMatched>0&&result.evidenceMatched===2&&result.screenshots===2);
 check('zero_guards',['external','blocked','ws','redirects','pageErrors'].every(k=>result[k]===0));result.success=true;
}catch(e){result.failure=phase;result.failureType=e?.name==='TimeoutError'?'timeout':'verification_or_runtime';}
finally{try{await ctx?.close();}catch{result.success=false;}try{await browser?.close();}catch{result.success=false;}}
if(initialized)await writeFile(join(out,'summary.json'),JSON.stringify(result,null,2)+'\n',{mode:0o600,flag:'wx'});
console.log('COMPATIBILITY_PILLAR_MATRIX_REAL_SUMMARY',JSON.stringify(result));if(!result.success)process.exitCode=1;
