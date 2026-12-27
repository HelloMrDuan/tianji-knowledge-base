// Real local reviewed APIs, only synthetic fixed narratives. Never serialize responses.
import { mkdir, readdir, readFile, writeFile, stat, realpath } from 'node:fs/promises';
import { isAbsolute, resolve, join } from 'node:path';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { get as httpGet } from 'node:http';
const base=process.env.TIANJI_ZERO_BASE_URL, out=process.env.TIANJI_ZERO_OUTPUT_DIR;
const web=resolve(process.cwd()), chromiumPath=process.env.PROTOTYPE_CHROMIUM;
const S='/api/v1/ai/status', C='/api/v1/dream/culture', I='/api/v1/dream/interpret';
const result={schema:'tianji-menglin-second-real-v1',success:false,checks:0,checkIds:[],statuses:[],browserStatuses:[],aiStatuses:[],aiFalse:[],external:0,blocked:0,sockets:0,pageErrors:0,redirects:0,allowedPosts:0,positiveAttempts:0,refusalAttempts:0,matched:0,unmatched:0,screenshots:0};
let active='setup',browser,ctx,initialized=false,pending=null;process.umask(0o077);
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function check(id,v){active=id;if(v!==true)throw new Error('verification');result.checkIds.push(id);}
async function wait(id,pred,timeout=20000){const end=Date.now()+timeout;while(Date.now()<end){if(await pred()){check(id,true);return;}await new Promise(r=>setTimeout(r,50));}check(id,false);}
async function get(path){const u=new URL(path,base);if(u.origin!==base)throw new Error('origin');return new Promise((ok,no)=>{const req=httpGet(u,r=>{let size=0;const parts=[];r.on('data',b=>{size+=b.length;if(size>32*1024*1024)req.destroy(new Error('size'));else parts.push(b);});r.on('end',()=>ok({status:r.statusCode,body:Buffer.concat(parts)}));r.on('error',no);});req.on('error',no);req.setTimeout(15000,()=>req.destroy(new Error('timeout')));});}
async function ai(tag){const r=await get(S),f=JSON.parse(r.body.toString()).ai_enabled===false;result.aiStatuses.push(r.status);result.aiFalse.push(f);check(tag+'_ai_disabled',r.status===200&&f);}
async function staticProof(){const local=await readFile(join(web,'dist/index.html')),html=local.toString('utf8'),actual=await get('/');check('static_root',actual.status===200&&actual.body.equals(local)&&!html.includes('/@vite/client'));const paths=[...new Set([...html.matchAll(/(?:src|href)=["'](\/assets\/[^"']+)["']/g)].map(m=>m[1]))];check('static_js_css',paths.some(x=>x.endsWith('.js'))&&paths.some(x=>x.endsWith('.css')));for(const [i,p] of paths.entries()){const r=await get(p);check('static_asset_'+i,r.status===200&&r.body.equals(await readFile(join(web,'dist',p.slice(1)))));}result.staticIndexSha256=createHash('sha256').update(local).digest('hex');}
// These reviewed short excerpts already appear in the public Golden or batch review docs; never emit them.
const reviewedQuotes=["蛇咬人主得大财","自在水中大吉利","身在火中贵人扶","飞上天富贵大吉","身坠井中疾病凶","乘龙入水有贵位","群鱼游水主有财","屋宅更新主大吉","兄弟相打大吉利","拾得钱物皆大吉","见人死自死皆吉","死人复活主有信","齿自落者父母凶","虎入宅中官职重","将棺入宅禄位至","行路逢雨有酒食","天火烧门主凶事","蛇行水内主迁荣","橋跨大河","夢應會試","結姻稱賀","忽起大風","簷水滴成冰","凡夢已故者或懷思所感"];
const scenes=[
 ['蛇咬','蛇咬人','我梦见一条蛇咬住我的手'],['入水','自在水中','我梦见我在水里感到很自在'],['火中','身在火中','我梦见我站在火里'],['飞天','人飞上天','我梦见我飞向天空'],['坠井','人坠井中','我梦见我掉进井里'],['乘龙','乘龙入水','我梦见我骑着一条龙进入河里'],['游鱼','群鱼游水','我梦见一群鱼在水里游'],['新屋','屋宅更新','我梦见我家的房子正在翻修'],['兄弟','兄弟相打','我梦见我的两个兄弟在打架'],['拾钱','拾得钱物','我梦见我捡到了钱'],['死亡','见人死自死','我梦见自己死了'],['复活','死人复活','我梦见死人复活了'],['掉牙','齿自落','我梦见自己掉牙齿'],['虎入宅','虎入宅中','我梦见一只老虎跑进我家'],['棺入宅','将棺入宅','我梦见棺材被抬进我家'],['路遇雨','行路逢雨','我梦见在路上遇到雨'],['天火烧门','天火烧门','我梦见天火烧了我家门'],['蛇游水','蛇行水内','我梦见一条蛇在水里游'],
 ['桥跨大河','桥跨大河','我梦见一座桥横跨大河'],['古代会试','古代会试','我梦见我在古代参加科举会试'],['婚礼称贺','婚礼称贺','我梦见自己举行婚礼并受到宾客祝贺'],
 ['忽起大风','忽起大风','我梦见突然刮起大风'],['檐水滴成冰','檐水滴成冰','我梦见屋檐滴下的水结成冰'],['亡故亲人和思念','亡故亲人和思念','梦见已故母亲，非常思念她']
];
const negatives=['我梦见老虎','我梦见结婚了','我没有梦见自己掉牙齿',
 '我梦见一座断桥','梦见一座桥横跨小河','我没有梦见一座桥横跨大河','朋友梦见一座桥横跨大河',
 '梦见考试','梦见参加科举考试','我没有梦见自己参加古代会试','朋友梦见自己参加古代会试',
 '梦见婚纱','梦见办婚礼，宾客道贺','梦见办婚礼，没有人向我祝贺成婚','朋友梦见办婚礼，有人向我祝贺成婚',
 '梦见刮微风','梦见一直刮大风','我没有梦见突然刮大风','朋友梦见突然刮大风',
 '梦见屋檐下有冰柱','梦见屋檐滴水','我没梦见屋檐滴水结冰','朋友梦见屋檐滴水结冰',
 '梦见已故亲人','梦见故人非常想念','我没有梦见已故母亲，非常思念她','朋友梦见已故母亲，非常思念她','梦见已故母亲，非常思念她，这是托梦吗','梦见已故母亲，非常思念她，我是不是抑郁','梦见已故母亲，非常思念她，原来没有发生'];
const pages=[{id:'culture',path:'/dream-culture',section:'已审核梦象示例',submit:'查阅梦象',api:C,field:'matches',selector:'.dream-culture-match'},{id:'interpret',path:'/dream-interpret',section:'常见梦象快捷入口',submit:'解读梦境',api:I,field:'symbols',selector:'.dream-interpret-symbol'}];
try {
 check('loopback',typeof base==='string'&&/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(base)&&Number(new URL(base).port)<=65535);
 check('output',typeof out==='string'&&isAbsolute(out)&&resolve(out)===out&&out!=='/');
 check('chromium',typeof chromiumPath==='string'&&isAbsolute(chromiumPath)&&(await stat(chromiumPath)).isFile());
 await mkdir(out,{mode:0o700});check('fresh_real_output',(await readdir(out)).length===0&&await realpath(out)===out);initialized=true;await ai('before');await staticProof();
 const {chromium}=createRequire(join(web,'package.json'))('playwright');
 browser=await chromium.launch({executablePath:chromiumPath,headless:true,args:['--no-sandbox','--disable-background-networking','--no-proxy-server','--mute-audio']});
 ctx=await browser.newContext({locale:'zh-CN',timezoneId:'Asia/Shanghai',viewport:{width:390,height:844},serviceWorkers:'block',acceptDownloads:false});
 await ctx.routeWebSocket('**/*',ws=>{result.sockets++;ws.close();});
 await ctx.route('**/*',async route=>{const req=route.request(),u=new URL(req.url());try{
  if(['blob:','data:'].includes(u.protocol))return await route.continue();
  if(u.origin!==base){result.external++;return await route.abort();}
  if(['GET','HEAD'].includes(req.method())){if(u.pathname.startsWith('/api/')&&u.pathname!==S){result.blocked++;return await route.abort();}const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:20000});if(r.status()>=300&&r.status()<400&&r.headers().location){result.redirects++;return await route.abort();}return await route.fulfill({response:r});}
  const row=pending;result.positiveAttempts++;
  if(!row||row.request||req.method()!=='POST'||u.search||u.pathname!==row.api||!equal(req.postDataJSON(),{dream_text:row.text})){result.blocked++;return await route.abort();}
  row.request=req;result.allowedPosts++;const r=await route.fetch({maxRedirects:0,maxRetries:0,timeout:25000});row.status=r.status();result.statuses.push(row.status);
  if(r.status()>=300&&r.status()<400&&r.headers().location){result.redirects++;return await route.abort();}
  row.body=await r.json();row.noStore=(r.headers()['cache-control']||'').includes('no-store');await route.fulfill({response:r});row.delivered=true;
 }catch{result.blocked++;try{await route.abort();}catch{}}});
 const page=await ctx.newPage();page.on('pageerror',()=>result.pageErrors++);page.on('response',r=>{if(pending?.request===r.request()){result.browserStatuses.push(r.status());pending.browserSeen=true;}});
 for(const p of pages){
   active=p.id+'_open';await page.goto(base+p.path,{waitUntil:'domcontentloaded'});const section=page.getByLabel(p.section), input=page.getByLabel('梦境叙述'), submit=page.getByRole('button',{name:p.submit,exact:true});
   await wait(p.id+'_all24',async()=>await section.locator('button').count()===24);
   check(p.id+'_input_before_examples',(await input.boundingBox()).y < (await section.boundingBox()).y);
   const initial=result.allowedPosts;await section.getByLabel('场景分类').selectOption('动物');await section.getByLabel('检索示例').fill('蛇');
   check(p.id+'_filtered_two',await section.locator('button').count()===2);await section.getByLabel('检索示例').fill('考试');check(p.id+'_filtered_empty',await section.locator('button').count()===0);
   await section.getByLabel('场景分类').selectOption('全部');await section.getByLabel('检索示例').fill('');
   let count=0;
   for(const [label,scene,text] of [...scenes,...negatives.map(text=>[null,null,text])]){
      const key=p.id+'_'+count++;const prev=result.allowedPosts;
      if(label)await section.getByRole('button',{name:'填入'+label+'梦境示例',exact:true}).click();else await input.fill(text);
      check(key+'_exact_input_no_post',await input.inputValue()===text&&result.allowedPosts===prev);
      if(label)check(key+'_focus_input',await input.evaluate(el=>el===document.activeElement));
      pending={api:p.api,text};await submit.click();
      await wait(key+'_delivered',()=>!!pending.delivered&&pending.browserSeen===true);
      const b=pending.body, rows=b[p.field];
      check(key+'_contract',pending.status===200&&pending.noStore&&b.api_version==='v1'&&b.public_release===true&&b.cultural_reference_only===true&&b.ai_enabled===false&&b.personal_prediction===false&&Array.isArray(rows));
      if(p.id==='interpret')check(key+'_ai_disabled',b.ai_interpretation?.status==='not_enabled');
      if(scene){
       check(key+'_exact_scene_evidence',b.status==='reviewed_cultural_matches'&&rows.length===1&&rows[0].scene===scene&&rows[0].evidence_level==='C'&&typeof rows[0].short_quote==='string'&&rows[0].short_quote.length>1&&rows[0].short_quote===reviewedQuotes[count-1]&&typeof rows[0].source_title==='string'&&rows[0].source_title.length>1&&(count<=18||rows[0].source_title==='梦林玄解')&&Array.isArray(rows[0].matched_texts)&&rows[0].matched_texts.length>0&&rows[0].matched_texts.every(x=>typeof x==='string'&&x.length>0&&text.includes(x)));
       await wait(key+'_real_dom',async()=>await page.locator(p.selector).count()===1&&(await page.locator(p.selector).textContent()).includes(scene));result.matched++;
       const detail=page.locator(p.selector);await detail.locator('summary').click();
       check(key+'_visible_exact_source',await detail.locator('blockquote').isVisible()&&(await detail.locator('blockquote').textContent())==='“'+rows[0].short_quote+'”'&&await detail.locator('small').isVisible()&&(await detail.locator('small').textContent()).includes(rows[0].source_title)&&(await detail.locator('small').textContent()).includes('审核证据等级 C'));
       check(key+'_visible_original_input',rows[0].matched_texts.every(x=>text.includes(x))&&(await detail.locator('p').first().textContent()).includes(rows[0].matched_texts[0]));

       if(count>=19&&count<=24){await page.locator(p.selector).scrollIntoViewIfNeeded();await page.screenshot({path:join(out,p.id+'-reviewed-'+count+'.png'),animations:'disabled'});result.screenshots++;}
      }else{
       check(key+'_no_unreviewed_prediction',b.status==='no_reviewed_interpretation'&&rows.length===0);
       await wait(key+'_real_empty_dom',async()=>await page.getByRole('heading',{name:'暂无可核验的对应条目',exact:true}).isVisible()&&await page.locator(p.selector).count()===0);result.unmatched++;
      }
      pending=null;
   }
   check(p.id+'_54_posts',result.allowedPosts===initial+54);
   check(p.id+'_private_no_persistence',await page.evaluate(()=>Object.keys(localStorage).filter(k=>/dream|token/i.test(k)).length===0));
   for(const width of [360,390,1280]){await page.setViewportSize({width,height:844});check(p.id+'_overflow_'+width,await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
 }
 await ai('after');check('exact_108_http',result.allowedPosts===108&&result.positiveAttempts===108&&equal(result.statuses,Array(108).fill(200))&&equal(result.browserStatuses,Array(108).fill(200)));
 check('exact_48_positive_60_negative',result.matched===48&&result.unmatched===60);
 check('zero_guards', ['external','blocked','sockets','pageErrors','redirects'].every(k=>result[k]===0));
 check('screenshots',result.screenshots===12);result.success=true;
}catch(e){result.failed=active;result.failureType=e?.name==='TimeoutError'?'timeout':'verification_or_runtime';}
finally {try{await ctx?.close();}catch{result.success=false;}try{await browser?.close();}catch{result.success=false;}}
result.checks=result.checkIds.length;
if(initialized)await writeFile(join(out,'summary.json'),JSON.stringify(result,null,2)+'\n',{mode:0o600,flag:'wx'});
console.log('MENGLIN_SECOND_BATCH_REAL_SUMMARY',JSON.stringify(result));if(!result.success)process.exitCode=1;
