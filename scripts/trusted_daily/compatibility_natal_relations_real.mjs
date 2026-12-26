// Trusted local static frontend + authentic reviewed backend only. Own natal relations, not cross-chart predictions. No provider,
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
const result={schema:'tianji-compatibility-natal-relations-real-v1',success:false,checks:0,sourceExact:false,staticExact:false,aiBeforeFalse:false,aiAfterFalse:false,allowedPosts:0,upstream200:0,browser200:0,evidenceMatched:0,groupsMatched:0,rowsMatched:0,emptyMatched:0,layoutsMatched:0,commonQuotes:0,mirrorMatched:false,external:0,blocked:0,ws:0,redirects:0,pageErrors:0,screenshots:0,scenes:0};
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
const zone='Asia/Shanghai',values=['2024-02-11T16:27:00+08:00','1995-06-15T08:30:00+08:00'];
const scenes=[{id:'ab',values,expected:[[0,1,1,1],[1,0,1,0]]},{id:'ba',values:[...values].reverse(),expected:[[1,0,1,0],[0,1,1,1]]}];
const order=['year','month','day','hour'],pillarLabels={year:'年柱',month:'月柱',day:'日柱',hour:'时柱'};
const groups=['stem_five_combinations','branch_six_harmonies','branch_six_harms','branch_six_clashes'];
const expectedAxes=[['甲辰','丙寅','乙巳','甲申'],['乙亥','壬午','丁丑','甲辰']];
const rows=[];
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function mirror(){
 if(rows.length!==2)return false;
 return equal(rows[0].a,rows[1].b)&&equal(rows[0].b,rows[1].a);
}
async function run(scene){
 const tag=scene.id,c=(id,v)=>check(tag+'_'+id,v);
 const plan={scenario_id:'compatibility',input:{person_a_birth_value:scene.values[0],person_b_birth_value:scene.values[1],person_a_zone:zone,person_b_zone:zone}};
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
   for(let i=0;i<2;i++){await p.getByLabel('出生日期',{exact:true}).nth(i).fill(scene.values[i].slice(0,10));await p.getByLabel('出生时间',{exact:true}).nth(i).fill(scene.values[i].slice(11,16));}
   c('no_early_post',records.length===0);await p.getByRole('button',{name:'生成双人结构',exact:true}).click();
   const table=p.getByRole('table',{name:'双方四柱逐柱对照',exact:true});await wait(tag+'_real_report',async()=>records.length===1&&records[0].delivered&&records[0].browser&&await table.isVisible());
   const envelope=records[0].body,data=envelope.result,cm=data.cross_relation_matrix;
   c('real_contract',envelope.deterministic===true&&envelope.scenario_id==='compatibility'&&envelope.status==='production_limited'&&envelope.public_release===false&&cm.interpretation_allowed===false&&Array.isArray(cm.hits)&&cm.hits.length>0);
   const pres=data.compatibility_presentation,relation=pres?.sections?.filter(x=>x.id==='relations');
   c('presentation_contract',pres?.interpretation_allowed===false&&pres.unified_verdict===null&&relation?.length===1);
   const natal=relation[0].facts.natal_relations;
   const section=p.locator('.compat-natal-section');await wait(tag+'_natal_visible',()=>section.isVisible());
   const snapshot={a:null,b:null};
   for(const [i,id] of ['a','b'].entries()){
    const person=data['person_'+id],block=natal['person_'+id],expected=expectedAxes[scene.id==='ba'?1-i:i];
    c('four_actual_pillars',Array.isArray(person.pillars)&&person.pillars.length===4);
    const axis=Object.fromEntries(order.map((name,j)=>{
     const matching=person.pillars.filter(p=>p.name===name);c('axis_unique',matching.length===1);
     const row=matching[0],g=row.ganzhi;c('axis_actual',g===expected[j]&&row.stem.value===g[0]&&row.branch.value===g[1]);return [name,g];
    }));
    c('group_block_complete',!!block&&equal(Object.keys(block).sort(),[...groups].sort()));
    snapshot[id]=groups.map((key,j)=>{
     const list=block[key];c('returned_group_count',Array.isArray(list)&&list.length===scene.expected[i][j]);
     const seen=new Set();
     for(const row of list){
      const ps=row.pillars,values=key===groups[0]?row.stems:row.branches,idx=key===groups[0]?0:1;
      c('row_two_own_distinct_pillars',Array.isArray(ps)&&ps.length===2&&ps.every(x=>order.includes(x))&&ps[0]!==ps[1]);
      c('row_returned_values',Array.isArray(values)&&values.length===2&&values[0]===axis[ps[0]][idx]&&values[1]===axis[ps[1]][idx]);
      const pair=[...ps].sort().join(':');c('row_unique',!seen.has(pair));seen.add(pair);
      c('element_contract',j<2?['木','火','土','金','水'].includes(row.traditional_result_element):row.traditional_result_element===undefined);
     }
     return list;
    });
   }
   rows.push(snapshot);
   const aggregate=data.relation_evidence_matrix.filter(r=>r.id==='cross-pillar-relation-matrix');
   c('joint_source_binding',aggregate.length===1&&aggregate[0].scope==='cross'&&aggregate[0].interpretation_allowed===false&&Array.isArray(aggregate[0].derived_from_rule_ids)&&aggregate[0].derived_from_rule_ids.length===4&&new Set(aggregate[0].derived_from_rule_ids).size===4&&aggregate[0].derived_from_rule_ids.every(x=>/^R[0-9]+$/.test(x))&&Array.isArray(aggregate[0].evidence_ids)&&new Set(aggregate[0].evidence_ids).size===aggregate[0].evidence_ids.length&&aggregate[0].evidence_ids.every(x=>/^E[0-9]+$/.test(x)));
   const quotes=aggregate[0].evidence_ids.map(id=>envelope.evidence[id]).filter(e=>e?.evidence_level==='C'&&typeof e.classic_title==='string'&&e.classic_title.trim()&&typeof e.original_text==='string'&&e.original_text.trim()&&[...e.classic_title].length<=120&&[...e.original_text].length<=120);
   c('cross_matrix_retained',await table.locator('tbody button').count()===16);
   for(const theme of ['night','paper']){
    if(await p.locator('html').getAttribute('data-theme')!==theme)await p.locator('button.theme-toggle:visible').first().click();
    c('theme',await p.locator('html').getAttribute('data-theme')===theme);
    for(const mode of ['public','pro']){
     const toggle=p.getByTestId('dual-layer-toggle');
     if(await toggle.getAttribute('data-mode')!==mode)await toggle.getByRole('tab',{name:mode==='public'?'大众解读':'专业详解',exact:true}).click();
     c('mode',await toggle.getAttribute('data-mode')===mode);
     for(const id of ['a','b']){
      const rendered=section.locator('[data-natal-person="'+id+'"]');
      c('four_rendered_groups',await rendered.locator('[data-natal-group]').count()===4);
      for(const [j,key] of groups.entries()){
       const list=snapshot[id][j],group=rendered.locator('[data-natal-group="'+key+'"]');
       c('group_state',await group.locator('[data-natal-state]').getAttribute('data-natal-state')===(list.length?'hits':'empty'));
       c('row_count',await group.locator('[data-natal-row]').count()===list.length);
       if(!list.length){c('empty_honest',norm(await group.innerText()).includes('本次已提供，本组已审结构未命中'));result.emptyMatched++;}
       for(const [k,row] of list.entries()){
        const displayed=group.locator('[data-natal-row]').nth(k),values=row.stems||row.branches;
        c('row_exact',await displayed.locator('span').textContent()===pillarLabels[row.pillars[0]]+' '+values[0]+' · '+pillarLabels[row.pillars[1]]+' '+values[1]);
        if(row.traditional_result_element)c('element_qualified',await displayed.locator('small').textContent()==='传统配属：'+row.traditional_result_element+'（不裁定合化）');
        else c('no_invented_element',await displayed.locator('small').count()===0);
        result.rowsMatched++;
       }
       result.groupsMatched++;
      }
     }
     const source=section.getByLabel('四类结构规则共用古籍依据');
     c('no_per_row_attribution',norm(await source.innerText()).includes('不是任何一方或某一条原局关系的独立引文'));
     if(quotes.length){
      if(!await source.locator('details').evaluate(e=>e.open))await source.locator('summary').click();
      c('bound_source_count',await source.locator('blockquote').count()===quotes.length);
      for(const [i,q] of quotes.entries()){
       const quote=source.locator('blockquote').nth(i);
       c('bound_source_exact',await quote.locator('strong').textContent()===q.classic_title+' · C'&&await quote.locator('p').textContent()===q.original_text);
       c('bound_source_visible',await quote.isVisible());result.commonQuotes++;
      }
      if(quotes.length<aggregate[0].evidence_ids.length)c('partial_honest',norm(await source.innerText()).includes('部分共用来源未返回可核验短引'));
     }else c('source_absence_honest',norm(await source.innerText()).includes('本次未返回可核验的共用古籍短引'));
     result.evidenceMatched++;
     for(const width of [360,390,1280]){
      await p.setViewportSize({width,height:844});await paint(p);const bounds=await section.boundingBox();
      c('no_overflow_'+width,!!bounds&&bounds.x>=0&&bounds.x+bounds.width<=width&&await p.evaluate(()=>Math.max(document.documentElement.scrollWidth,document.body.scrollWidth)<=innerWidth)&&await section.evaluate(e=>e.scrollWidth<=e.clientWidth));result.layoutsMatched++;
     }
    }
    await p.setViewportSize({width:390,height:844});await section.evaluate(e=>e.scrollIntoView({block:'start',behavior:'instant'}));await paint(p);await p.screenshot({path:join(out,tag+'-'+theme+'.png'),animations:'disabled'});result.screenshots++;
   }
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
 check('two_scene_checks',result.scenes===2&&result.groupsMatched===64&&result.rowsMatched===40&&result.emptyMatched===24&&result.evidenceMatched===8&&result.layoutsMatched===24&&result.screenshots===4);
 check('zero_guards',['external','blocked','ws','redirects','pageErrors'].every(k=>result[k]===0));result.success=true;
}catch(e){result.failure=phase;result.failureType=e?.name==='TimeoutError'?'timeout':'verification_or_runtime';}
finally{try{await ctx?.close();}catch{result.success=false;}try{await browser?.close();}catch{result.success=false;}}
if(initialized)await writeFile(join(out,'summary.json'),JSON.stringify(result,null,2)+'\n',{mode:0o600,flag:'wx'});
console.log('COMPATIBILITY_NATAL_RELATIONS_REAL_SUMMARY',JSON.stringify(result));if(!result.success)process.exitCode=1;
