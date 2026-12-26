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
const result={schema:'tianji-career-cross-layer-real-v1',success:false,checks:0,sourceExact:false,staticExact:false,aiBeforeFalse:false,aiAfterFalse:false,allowedPosts:0,upstream200:0,browser200:0,assembled:0,unassembled:0,scopeChecks:0,rowChecks:0,groupChecks:0,emptyScopes:0,truncatedScopes:0,viewsMatched:0,themesMatched:0,external:0,blocked:0,ws:0,redirects:0,pageErrors:0,screenshots:0,scenes:0};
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
const value='2000-01-07T12:00:00+08:00',zone='Asia/Shanghai';
const scopes=['flow_x_natal','dayun_x_flow','dayun_x_flow_x_natal'];
const kinds={stem_five_element:'天干五行',stem_five_combination:'天干五合',branch_six_harmony:'地支六合',branch_harm:'地支六害',branch_clash:'地支六冲',branch_triple_harmony:'地支三合',branch_directional_meeting:'地支方位会'};
const directions={same:'同五行',generates:'前者生后者',generated_by:'后者生前者',controls:'前者克后者',controlled_by:'后者克前者'};
const pillars={year:'年柱',month:'月柱',day:'日柱',hour:'时柱'};
function memberText(side){return (side.layer==='natal'?'原局'+pillars[side.pillar]:side.layer==='dayun'?'第 '+side.period_index+' 运':'流年')+' '+side.stem+side.branch+'（'+side.stem_ten_god+'）';}
async function runOne(role){
 const records=[],c=(id,v)=>check((role?'assembled_':'unassembled_')+id,v);
 const plan={scenario_id:'career',input:{birth_value:value,birth_zone:zone,target_year:2026,...(role?{traditional_role:role}:{})}};
 ctx=await browser.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:390,height:844},serviceWorkers:'block',acceptDownloads:false});
 await ctx.addInitScript(()=>{localStorage.setItem('tianji.theme','night');});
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
   phase='career_open';await p.goto(base+'/career-wealth-structure',{waitUntil:'domcontentloaded'});
   phase='fill_example';await p.getByRole('button',{name:'填入示例',exact:true}).click();
   phase='select_year';await p.getByLabel('观察年份',{exact:true}).fill('2026');
   phase='select_role';await p.locator('#career-dayun-role').selectOption(role);
   c('no_early_post',records.length===0);
   phase='submit';await p.getByRole('button',{name:'查看事业财运结构',exact:true}).click();
   const panel=p.getByLabel('跨层结构关系查阅',{exact:true});await wait('career_real_report',async()=>records.length===1&&records[0].delivered&&records[0].browser&&await panel.isVisible());
   const envelope=records[0].body,data=envelope.result;c('real_contract',envelope.deterministic===true&&envelope.scenario_id==='career'&&envelope.status==='production_limited'&&envelope.public_release===false&&Array.isArray(data.interpretation_cards)&&data.interpretation_cards.length===5);
   const linkage=data.career_presentation?.sections?.find(s=>s.id==='natal_luck_linkage'),content=linkage?.content;
   c('presentation',data.career_presentation?.public_enabled===true&&data.career_presentation?.ai_enabled===false&&content?.overall_effect===null&&Array.isArray(content.rules_registered)&&content.rules_registered.length===0);
   c('expected_state',linkage.status===(role?'assembled':'not_assembled'));
   if(role){c('all_scopes',Object.keys(content.scopes).sort().join(',')===scopes.slice().sort().join(','));result.assembled++;}
   else{c('no_scopes',!Object.hasOwn(content,'scopes')&&content.conditional_count===null);result.unassembled++;}
   for(const theme of ['night','paper']){
     if(theme==='paper')await p.locator('.theme-toggle').click();
     c('theme',await p.locator('html').getAttribute('data-theme')===theme);
     for(const view of ['事业视角','财运视角']){
       await p.getByRole('tab',{name:view,exact:true}).click();
       c('view_order',await p.locator('.career-groups > article').first().getAttribute('data-career-group')===(view==='事业视角'?'authority':'wealth'));
       c('boundary',norm(await panel.innerText()).includes('不作效力判断'));
       if(!role)c('unassembled_label',norm(await panel.innerText()).includes('本次未装配跨层结构')&&await panel.locator('[data-cross-layer-row]').count()===0);
       else for(const scope of scopes){
         const expected=content.scopes[scope],group=panel.locator('[data-cross-layer-scope="'+scope+'"]');
         c('public_shape',Number.isSafeInteger(expected.total)&&Number.isSafeInteger(expected.carried)&&expected.carried>=0&&expected.carried<=12&&expected.total>=expected.carried&&expected.rows.length===expected.carried);
         const summary=group.locator('summary');c('count_exact',norm(await summary.innerText()).includes('返回 '+expected.carried+'/'+expected.total+' 条'));
         if(!await group.evaluate(e=>e.open)){await summary.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));await summary.click();}
         c('rows_exact',await group.locator('[data-cross-layer-row]').count()===expected.carried);
         if(expected.total===0){c('empty_exact',norm(await group.innerText()).includes('本范围没有返回命中关系'));result.emptyScopes++;}
         if(expected.carried<expected.total){c('capped_exact',norm(await group.innerText()).includes('另有 '+(expected.total-expected.carried)+' 条未返回'));result.truncatedScopes++;}
         for(let i=0;i<expected.rows.length;i++){
           const row=expected.rows[i],item=group.locator('[data-cross-layer-row]').nth(i),members=row.side_a?[row.side_a,row.side_b]:row.detail.member_sides;
           c('row_type',row.scope===scope&&row.effect.verdict===null&&Object.hasOwn(kinds,row.kind)&&await item.getAttribute('data-cross-layer-kind')===row.kind);
           c('row_title',norm(await item.locator('strong').innerText())===kinds[row.kind]+(row.period_index===null?'':' · 第 '+row.period_index+' 运'));
           c('member_count',members.length===(row.side_a?2:3)&&await item.locator('div span').count()===members.length);
           for(let j=0;j<members.length;j++)c('member_exact',norm(await item.locator('div span').nth(j).innerText())===memberText(members[j]));
           const direction=row.kind==='stem_five_element'?directions[row.detail.direction_from_a_to_b]:null;
           const element=['stem_five_combination','branch_six_harmony','branch_triple_harmony','branch_directional_meeting'].includes(row.kind)?row.detail.traditional_result_element:null;
           if(direction)c('direction_exact',norm(await item.locator('p').innerText())===direction);
           else if(element)c('element_exact',norm(await item.locator('p').innerText())==='传统配属五行：'+element+'（不判定合化）');
           else c('no_extra_detail',await item.locator('p').count()===0);
           result.rowChecks++;if(!row.side_a)result.groupChecks++;
         }
         result.scopeChecks++;
       }
       c('no_additional_post',records.length===1);result.viewsMatched++;
     }
     for(const w of [360,390,1280]){await p.setViewportSize({width:w,height:844});await paint(p);c('overflow_'+w,await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
     await p.setViewportSize({width:390,height:844});await panel.evaluate(e=>e.scrollIntoView({block:'start',behavior:'instant'}));await paint(p);
     await p.screenshot({path:join(out,(role?'assembled':'unassembled')+'-'+theme+'.png'),animations:'disabled'});result.screenshots++;result.themesMatched++;
   }
   c('five_groups_retained',await p.locator('.career-groups > article').count()===5);c('global_evidence_retained',await p.locator('#career-evidence').count()===1);
   c('exact_post',records.length===1);result.scenes++;
 }finally{try{await ctx.close();}catch{result.blocked++;}ctx=null;}
}
try{
 check('loopback',typeof base==='string'&&/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(base)&&Number(new URL(base).port)<=65535);
 check('paths',typeof source==='string'&&isAbsolute(source)&&typeof out==='string'&&isAbsolute(out)&&resolve(out)===out&&out!=='/');
 check('expected_source',typeof expected==='string'&&/^[a-f0-9]{40}$/.test(expected));check('source_exact',git('rev-parse','HEAD')===expected&&git('status','--porcelain','--untracked-files=no')==='');result.sourceExact=true;
 check('chromium',typeof chromiumPath==='string'&&isAbsolute(chromiumPath)&&(await stat(chromiumPath)).isFile());
 await mkdir(out,{mode:0o700});check('fresh_output',(await readdir(out)).length===0&&await realpath(out)===out);initialized=true;
 await ai('before');await staticProof();const {chromium}=createRequire(join(web,'package.json'))('playwright');browser=await chromium.launch({executablePath:chromiumPath,headless:true,args:['--no-sandbox','--disable-background-networking','--no-proxy-server','--mute-audio']});
 await runOne('male');await runOne('');
 await ai('after');check('expected_two_posts',result.allowedPosts===2&&result.upstream200===2&&result.browser200===2);
 check('case_checks',result.scenes===2&&result.assembled===1&&result.unassembled===1&&result.scopeChecks===12&&result.rowChecks>0&&result.viewsMatched===8&&result.themesMatched===4&&result.screenshots===4);
 check('zero_guards',['external','blocked','ws','redirects','pageErrors'].every(k=>result[k]===0));result.success=true;
}catch(e){result.failure=phase;result.failureType=e?.name==='TimeoutError'?'timeout':'verification_or_runtime';}
finally{try{await ctx?.close();}catch{result.success=false;}try{await browser?.close();}catch{result.success=false;}}
if(initialized)await writeFile(join(out,'summary.json'),JSON.stringify(result,null,2)+'\n',{mode:0o600,flag:'wx'});
console.log('CAREER_CROSS_LAYER_REAL_SUMMARY',JSON.stringify(result));if(!result.success)process.exitCode=1;
