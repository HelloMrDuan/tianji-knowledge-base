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
const result={schema:'tianji-romance-r10-b9-real-v1',success:false,checks:0,sourceExact:false,staticExact:false,aiBeforeFalse:false,aiAfterFalse:false,allowedPosts:0,upstream200:0,browser200:0,natalGroups:0,natalRows:0,annualRows:0,annualNoneRows:0,presenceRows:0,roleCases:0,rolelessCases:0,basisChecks:0,spouseObservations:0,spouseHits:0,spouseNoHits:0,external:0,blocked:0,ws:0,redirects:0,pageErrors:0,screenshots:0,scenes:0};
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
const pillars={year:'年柱',month:'月柱',day:'日柱',hour:'时柱'};
const groups=['stem_five_combinations','branch_six_harmonies','branch_six_harms','branch_six_clashes','branch_triple_harmonies'];
const relationNames={none:'未命中已审成对关系',six_harmony:'六合',harm:'六害',clash:'六冲'};
async function runOne(year,role){
 const caseId=(role?'role':'roleless')+'_'+year,records=[],c=(id,v)=>check(caseId+'_'+id,v);
 const plan={scenario_id:'romance',input:{birth_value:value,birth_zone:zone,target_year:year,...(role?{traditional_role:role}:{})}};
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
   phase=caseId+'_open';await p.goto(base+'/romance-structure',{waitUntil:'domcontentloaded'});
   phase=caseId+'_example';await p.getByRole('button',{name:'填入示例',exact:true}).click();
   phase=caseId+'_year';await p.getByLabel('观察年份',{exact:true}).fill(String(year));
   phase=caseId+'_role';await p.locator('.romance-input-grid select').selectOption(role);
   c('no_early_post',records.length===0);
   phase=caseId+'_submit';await p.getByRole('button',{name:'查看桃花结构',exact:true}).click();
   const natal=p.getByLabel('原局已审关系查阅',{exact:true}),annual=p.getByLabel('流年与原局四柱查阅',{exact:true}),presence=p.getByLabel('同次计算事实在场状态',{exact:true});
   await wait(caseId+'_real_report',async()=>records.length===1&&records[0].delivered&&records[0].browser&&await natal.isVisible()&&await annual.isVisible()&&await presence.isVisible());
   const envelope=records[0].body,data=envelope.result;
   c('real_contract',envelope.deterministic===true&&envelope.scenario_id==='romance'&&envelope.status==='production_limited'&&envelope.public_release===false);
   const rawN=data.natal_relations,rawA=data.annual_branch_relations,rawB=data.fact_linkage,rawX=data.xianchi,rawP=data.spouse_palace_year_relations;
   c('formal_sections',data.romance_presentation?.sections?.map(s=>s.id).join(',')==='peach_blossom_spouse_star_palace,natal_marriage_structure,dayun_liunian_linkage,fact_linkage');
   c('four_rows',rawA.scope==='reviewed_annual_branch_pairs_all_pillars'&&rawA.interpretation_allowed===false&&rawA.pairs_checked===4&&rawA.relations.length===4&&new Set(rawA.relations.map(r=>r.natal_pillar)).size===4);
   c('target_identity',data.target_year.year===year&&data.target_year.ganzhi===data.target_year.stem+data.target_year.branch);
   const natalDay=data.natal.pillars.find(p=>p.name==="day")?.branch?.value,annualDay=rawA.relations.find(r=>r.natal_pillar==="day");
   c('spouse_contract',rawP?.scope==='reviewed_spouse_palace_day_branch_and_year_pairs'&&rawP.interpretation_allowed===false&&rawP.pairs_checked===1&&rawP.natal_day_branch===natalDay&&rawP.target_year_branch===data.target_year.branch&&Array.isArray(rawP.relations)&&rawP.relations.length<=1);
   c('spouse_annual_agree',!!annualDay&&annualDay.relation_type===(rawP.relations[0]?.relation_type??'none')&&annualDay.natal_branch===natalDay&&annualDay.flow_branch===data.target_year.branch);
   if(rawP.relations.length)c('spouse_hit_identity',rawP.relations[0].natal_pillar==='day'&&rawP.relations[0].natal_branch===natalDay&&rawP.relations[0].flow_branch===data.target_year.branch);
   c('presence_scope',rawB.scope==='strength_pattern_xiyong_dayun_presence_only'&&rawB.dayun.status===(role?'assembled':'not_assembled'));
   if(role){c('role_response',data.spouse_star_year_pairing?.traditional_role===role);result.roleCases++;}
   else{c('roleless_response',data.spouse_star_year_pairing===undefined);result.rolelessCases++;}
   for(const theme of ['night','paper']){
    if(theme==='paper')await p.locator('.theme-toggle').click();c('theme',await p.locator('html').getAttribute('data-theme')===theme);
    for(const mode of ['大众解读','专业详解']){
      await p.getByTestId('dual-layer-toggle').getByRole('tab',{name:mode,exact:true}).click();
      c('five_groups',await natal.locator('[data-natal-group]').count()===5);
      for(const group of groups){
       const expected=rawN[group],card=natal.locator('[data-natal-group="'+group+'"]');c('natal_count',Array.isArray(expected)&&await card.locator('[data-natal-row]').count()===expected.length);
       for(let j=0;j<expected.length;j++){
        const row=expected[j],item=card.locator('[data-natal-row]').nth(j),symbols=row.stems||row.branches;
        const member=row.pillars.map((p,i)=>pillars[p]+' '+symbols[i]).join('、');
        c('natal_members',norm(await item.innerText()).includes(member));
        if(row.traditional_result_element)c('natal_element',norm(await item.innerText()).includes('传统配属：'+row.traditional_result_element+'（不判合化）'));
        result.natalRows++;
       }
       if(expected.length===0)c('empty_group',norm(await card.innerText()).includes('未命中本类已审结构'));
       result.natalGroups++;
      }
      c('flow_stem',norm(await annual.innerText()).includes('流年天干十神：'+data.target_year.flow_stem_ten_god));
      c('count_four',norm(await annual.innerText()).includes('共核对 4 对；命中 '+rawA.relations.filter(r=>r.relation_type!=='none').length+' 对'));
      for(const row of rawA.relations){
       const card=annual.locator('[data-annual-pillar="'+row.natal_pillar+'"]'),label=pillars[row.natal_pillar]+' '+row.natal_branch+' ↔ 流年 '+row.flow_branch;
       c('annual_exact',await card.getAttribute('data-annual-relation')===row.relation_type&&norm(await card.locator('h4').innerText())===label&&norm(await card.innerText()).includes(relationNames[row.relation_type]));
       if(row.traditional_result_element)c('annual_element',norm(await card.innerText()).includes('传统配属：'+row.traditional_result_element+'（不判合化）'));
       if(row.relation_type==='none'){c('none_has_no_citation',await card.locator('blockquote').count()===0);result.annualNoneRows++;}
       else{
        const quotes=[...new Set(row.evidence_ids||[])].flatMap(id=>{const e=envelope.evidence[id],title=e?.classic_title||e?.title||e?.source_title;return e?.evidence_level==='C'&&typeof title==='string'&&title.trim()&&typeof e.original_text==='string'&&e.original_text.trim()?[{title,quote:e.original_text,excerpt:e.original_text_excerpt===true||e.classic_title_excerpt===true}]:[];});
        if(quotes.length){const details=card.locator('details');c('quote_count',await details.locator('blockquote').count()===quotes.length);if(!(await details.evaluate(el=>el.open)))await details.locator('summary').click();for(let i=0;i<quotes.length;i++){const q=quotes[i],b=details.locator('blockquote').nth(i),paragraph=b.locator('p'),literal=q.quote+(q.excerpt?'（节选）':'');c('quote_exact',await b.locator('strong').textContent()===q.title+' · C级'&&await paragraph.textContent()===literal&&await paragraph.innerText()===literal&&await paragraph.evaluate(el=>getComputedStyle(el).whiteSpace)==='pre-wrap');}}
        else c('no_fake_quote',norm(await card.innerText()).includes('未返回可核验的对应古籍短引'));
       }
       result.annualRows++;
      }
      const basisCards=p.locator('.romance-basis-grid > article');
      for(const [i,basis] of ['year_branch','day_branch'].entries()){
       const card=basisCards.nth(i),hits=rawX.natal_matches.filter(x=>x.basis===basis),activation=data.target_year_activation[basis+'_basis'];
       c('basis_target',norm(await card.innerText()).includes('咸池目标：'+rawX.targets[basis]));
       c('basis_match',norm(await card.locator('.romance-signal').nth(0).locator('b').innerText())===(hits.length?'有结构命中':'未见结构命中'));
       c('basis_annual',norm(await card.locator('.romance-signal').nth(1).locator('b').innerText())===(activation.matched?'命中目标支':'未命中目标支'));
       if(hits.length)c('basis_positions',norm(await card.innerText()).includes('原局位置：'+hits.map(h=>pillars[h.pillar]).join('、')));
       result.basisChecks++;
      }
      const palace=p.getByLabel('日支与流年地支关系',{exact:true}),core=p.getByTestId('core-interpretation'),linkage=p.locator('.romance-linkage-facts > div').filter({has:p.getByText('夫妻宫 × 流年',{exact:true})});
      c('spouse_one_pair_visible',norm(await palace.innerText()).includes('已核对 1 组成对地支关系')&&await palace.locator('.romance-spouse-hits article').count()===rawP.relations.length);
      if(rawP.relations.length){
       const row=rawP.relations[0],label=relationNames[row.relation_type];
       c('spouse_hit_core',norm(await core.innerText()).includes('日支 '+natalDay+' 与流年 '+data.target_year.branch+'：'+label+'。'));
       c('spouse_hit_detail',norm(await palace.locator('.romance-spouse-hits article').innerText()).includes(label)&&norm(await palace.locator('.romance-spouse-hits article').innerText()).includes(natalDay+' ↔ '+data.target_year.branch));
       c('spouse_hit_linkage',norm(await linkage.innerText()).includes(label+'（'+natalDay+' ↔ '+data.target_year.branch));result.spouseHits++;
      }else{
       c('spouse_nohit_core',norm(await core.innerText()).includes('日支与流年地支未命中已审'));
       c('spouse_nohit_detail',norm(await palace.innerText()).includes('当前未命中本版已审核'));
       c('spouse_nohit_linkage',norm(await linkage.innerText()).includes('未命中已审'));result.spouseNoHits++;
      }
      result.spouseObservations++;
      c('presence_count',await presence.locator('[data-presence]').count()===4);
      for(const key of ['strength','pattern','xiyong','dayun']){
       const entry=rawB[key],card=presence.locator('[data-presence="'+key+'"]');
       const expected=key==='dayun'?(entry.status==='assembled'?'已计算（8 运序列）；本页不展开时间轴':role?'已选传统口径，本次大运装配未返回结果':'未选择传统口径，大运未计算'):(entry.status==='computed'?'本次已计算':'本次未计算');
       c('presence_exact',norm(await card.innerText()).includes(expected));result.presenceRows++;
      }
      c('no_conflicting_dayun_statement',!(await p.locator('.romance-result').innerText()).includes('本场景不计算大运'));
      if(role){const pairing=data.spouse_star_year_pairing,candidates=pairing.candidate_positions.visible.length+pairing.candidate_positions.hidden.length;c('spouse_position_count',await p.locator('.romance-spouse-pairing [data-position-key]').count()===candidates);}
      else c('no_spouse_ui',await p.locator('.romance-spouse-pairing').count()===0);
      c('no_additional_post',records.length===1);
      for(const w of [360,390,1280]){await p.setViewportSize({width:w,height:844});await paint(p);c('overflow_'+w,await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
      await p.setViewportSize({width:390,height:844});
    }
    await annual.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));await paint(p);await p.screenshot({path:join(out,caseId+'-'+theme+'.png'),animations:'disabled'});result.screenshots++;
   }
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
 await runOne(2026,'');await runOne(2028,'');await runOne(2026,'female');
 await ai('after');check('expected_three_posts',result.allowedPosts===3&&result.upstream200===3&&result.browser200===3);
 check('case_checks',result.scenes===3&&result.roleCases===1&&result.rolelessCases===2&&result.natalGroups===60&&result.annualRows===48&&result.presenceRows===48&&result.basisChecks===24&&result.spouseObservations===12&&result.spouseHits===8&&result.spouseNoHits===4&&result.screenshots===6);
 check('zero_guards',['external','blocked','ws','redirects','pageErrors'].every(k=>result[k]===0));result.success=true;
}catch(e){result.failure=phase;result.failureType=e?.name==='TimeoutError'?'timeout':'verification_or_runtime';}
finally{try{await ctx?.close();}catch{result.success=false;}try{await browser?.close();}catch{result.success=false;}}
if(initialized)await writeFile(join(out,'summary.json'),JSON.stringify(result,null,2)+'\n',{mode:0o600,flag:'wx'});
console.log('ROMANCE_R10_B9_REAL_SUMMARY',JSON.stringify(result));if(!result.success)process.exitCode=1;
