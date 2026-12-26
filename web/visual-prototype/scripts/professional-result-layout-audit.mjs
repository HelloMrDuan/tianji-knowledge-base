import {chromium} from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
// Controlled synthetic-browser audit, never production. Run against baseline or
// candidate loopback Vite with the same fixtures and viewport/theme combinations.
const [stage,out]=process.argv.slice(2);
const url=new URL(process.env.UX_BASE_URL || 'http://127.0.0.1:4174');
if(!['127.0.0.1','localhost','[::1]'].includes(url.hostname)||!stage||!out) throw Error('explicit loopback audit stage and output required');
fs.mkdirSync(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.PROTOTYPE_CHROMIUM||undefined,args:['--no-sandbox']});
const palaces={命宫:'子',兄弟:'亥',夫妻:'戌',子女:'酉',财帛:'申',疾厄:'未',迁移:'午',仆役:'巳',官禄:'辰',田宅:'卯',福德:'寅',父母:'丑'};
const major_stars={紫微:'亥',天机:'戌',太阳:'申',武曲:'未',天同:'午',廉贞:'卯',天府:'巳',太阴:'午',贪狼:'未',巨门:'申',天相:'酉',天梁:'戌',七杀:'亥',破军:'卯'};
const auxiliary_stars={左辅:'未',右弼:'未',文昌:'巳',文曲:'酉',禄存:'巳',擎羊:'午',陀罗:'辰',天马:'寅',地劫:'辰',天空:'午'};
const fixtures={ziwei:{life_palace:'子',body_palace:'戌',life_ganzhi:'庚子',bureau:{element:'土',number:5},palaces,major_stars,auxiliary_stars,four_transformations:{化禄:'天同',化权:'天机',化科:'文昌',化忌:'廉贞'},mutagen_variant:'iztro-default-v2'},yijing:{original:{name:'乾为天',number:1,lower:'乾',upper:'乾',binary:'111111'},change:{name:'天风姤',number:44,lower:'巽',upper:'乾',binary:'011111'},opposite:{name:'坤为地',number:2,lower:'坤',upper:'坤',binary:'000000'},inverse:{name:'乾为天',number:1,lower:'乾',upper:'乾',binary:'111111'},nuclear:{name:'乾为天',number:1,lower:'乾',upper:'乾',binary:'111111'}},liuren:{method:'重审',month_general:{name:'神后',branch:'子',terms:['冬至']},transmissions:['子','丑','寅']},qimen:{dun:'阳遁',bureau:1,yuan:'上元',chief_star:{names:['天蓬'],palace:1},chief_door:{name:'休门',palace:1}},fengshui:{degrees:90,mountain:'卯',mountain_element:'木',trigram:'震',trigram_element:'木',opposite:'酉',sector:{start_degrees:82.5,end_degrees:97.5,center_degrees:90,wraps_zero:false},opposite_sector:{start_degrees:262.5,end_degrees:277.5,center_degrees:270,wraps_zero:false}}};
const metrics=[];try {
for(const theme of ['night','paper'])for(const width of [1440,390,360]){
 const context=await browser.newContext({viewport:{width,height:844},locale:'zh-CN',timezoneId:'Asia/Shanghai'});
 await context.addInitScript(t=>localStorage.setItem('tianji.theme',t),theme);
 await context.route('**/api/v1/ai/status',r=>r.fulfill({json:{ai_enabled:false}}));
 const calls=[];await context.route('**/api/v1/public/execute',r=>{const q=r.request().postDataJSON();calls.push(q);return r.fulfill({json:{domain:q.domain,variant:'controlled-fixture',mode:'production',deterministic:true,chart:fixtures[q.domain],rule_matches:[],trace:[],evidence:{},warnings:[],limitations:[],explanation:null,explanation_status:'disabled',calendar:null}})});
 const page=await context.newPage();for(const id of Object.keys(fixtures)){
 calls.length=0;await page.goto(new URL('/'+id,url).href);await page.getByRole('button',{name:'填入示例'}).click();if(id==='fengshui')await page.locator('#field-bearing').fill('90');
 await page.getByRole('button',{name:'确认资料'}).click();const entry=page.locator('.entry-result');await entry.waitFor();await entry.getByRole('link',{name:'查看完整结果页',exact:true}).click();await page.getByTestId('core-interpretation').waitFor();await page.evaluate(()=>window.scrollTo(0,0));
 const info=await page.evaluate(()=>{const a=q=>{const e=document.querySelector(q);if(!e)return null;const b=e.getBoundingClientRect();return {x:Math.round(b.x),y:Math.round(b.y),w:Math.round(b.width),h:Math.round(b.height)};};return {core:a('.template-state .dual-core'),body:a('.template-chart-body'),state:a('.template-state'),staticIllustration:!!document.querySelector('.template-chart-body > [aria-hidden]'),inputContext:document.querySelector('[aria-label="本次提交资料"]')?.textContent||null,grid:a('.ziwei-palace-grid'),overflow:Math.max(0,document.documentElement.scrollWidth-innerWidth),cells:[...document.querySelectorAll('.ziwei-palace-cell')].map(e=>({branch:e.getAttribute('data-branch'),x:Math.round(e.getBoundingClientRect().x),y:Math.round(e.getBoundingClientRect().y),w:Math.round(e.getBoundingClientRect().width),h:Math.round(e.getBoundingClientRect().height)}))}});
 metrics.push({stage,id,theme,width,requests:calls.length,requestBinding:JSON.stringify(calls[0])===JSON.stringify(calls[1]),...info});
 if(theme==='night'&&width!==360){await page.screenshot({path:path.join(out,`${id}-${width}-viewport.png`),animations:'disabled'});if(id==='ziwei'){await page.locator('.ziwei-palace-explorer').screenshot({path:path.join(out,`${id}-${width}-palaces.png`),animations:'disabled'});await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:path.join(out,`${id}-${width}-full.png`),animations:'disabled',fullPage:true})}}
 }
 await context.close();
}
} finally {await browser.close()}
fs.writeFileSync(path.join(out,'metrics.json'),JSON.stringify(metrics,null,2)); console.log(JSON.stringify({rows:metrics.length,staticIllustrations:metrics.filter(x=>x.staticIllustration).length,overflow:metrics.filter(x=>x.overflow).length,inputsBound:metrics.filter(x=>x.requestBinding).length,mobile:metrics.filter(x=>x.width===390&&x.theme==='night').map(x=>({domain:x.id,coreY:x.core.y,coreW:x.core.w,bodyW:x.body.w,static:x.staticIllustration,context:!!x.inputContext}))}));
