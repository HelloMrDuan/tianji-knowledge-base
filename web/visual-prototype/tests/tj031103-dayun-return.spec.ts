import {test,expect,type Page,type BrowserContext} from '@playwright/test';
import {readFileSync} from 'node:fs';
const fixture=(name:string)=>JSON.parse(readFileSync(new URL('./fixtures/'+name+'.json',import.meta.url),'utf8'));
const domain=fixture('tj0173-q1-domain'),presentation=fixture('tj0173-q1-scenario').result.dayun_presentation;
const date='1958-08-15',time='19:30',birth='1958-08-15T19:30:00+08:00';
const loc=(page:Page)=>page.getByLabel('所属大运',{exact:true});
const timeline=(page:Page)=>page.locator('.bazi-dayun-presentation');
function yearlyFixture(year:number){
 const d=fixture('dual-layer-fortune-yearly');d.result.natal={pillars:domain.chart.pillars,day_master:domain.chart.day_master};
 // Original public Q1 chart, synthetic yearly envelope only; not a
 // calculation proof for the year, which the real guard verifies.
 d.result.target_year={...d.result.target_year,year,ganzhi:year===2027?'丁未':'丙午',stem:year===2027?'丁':'丙',branch:year===2027?'未':'午',stem_ten_god:year===2027?'伤官':'食神'};return d;
}
async function routes(context:BrowserContext,mutator?:(p:any)=>any){
 const requests:any[]=[];
 await context.route('**/api/v1/ai/status',r=>r.fulfill({json:{ai_enabled:false}}));
 await context.route('**/api/v1/public/execute',r=>{requests.push({domain:r.request().postDataJSON().domain});return r.fulfill({json:domain});});
 await context.route('**/api/v1/scenarios/public',r=>{
  const b=r.request().postDataJSON();requests.push(b);
  if(b.scenario_id==='yearly')return r.fulfill({json:yearlyFixture(b.input.target_year)});
  if(b.scenario_id==='dayun'){let p=structuredClone(presentation);if(mutator)p=mutator(p);return r.fulfill({json:{scenario_id:'dayun',status:'production',public_release:true,deterministic:true,result:{release_scope:'dayun_presentation_only',dayun_presentation:p},rule_matches:[],trace:[],evidence:{},warnings:[],limitations:[]}});}
  return r.abort();
 });
 return requests;
}
async function start(page:Page,year=2027){
 await page.goto('/yearly-structure');await page.getByLabel('出生日期',{exact:true}).fill(date);await page.getByLabel('出生时间',{exact:true}).fill(time);await page.getByLabel('目标年份',{exact:true}).fill(String(year));
 await page.locator('form button[type=submit]').click();await expect(loc(page)).toBeVisible();await expect(loc(page)).toContainText('尚未查看大运');
 await loc(page).getByRole('button',{name:'男',exact:true}).click();
 await expect(loc(page)).toContainText(year===2027?'2027 年 · 第 7 运 丁卯':'交运年，所属大运不唯一');
}
const expectedYear=(year:number)=>({scenario_id:'yearly',input:{birth_value:birth,birth_zone:'Asia/Shanghai',target_year:year}});
const expectedDayun={scenario_id:'dayun',input:{birth_value:birth,birth_zone:'Asia/Shanghai',traditional_role:'male'}};

for(const width of [390,1280]){
test('first direct flow-year returns same real recorded timeline without extra requests at '+width,async({page,context})=>{
 const requests=await routes(context);await page.setViewportSize({width,height:844});await start(page);
 const stored=await page.evaluate(()=>localStorage.getItem('tianji.profile.birth.v1'));
 await loc(page).getByRole('link',{name:'返回所属大运',exact:true}).click();
 await expect(page).toHaveURL(/\/bazi-profile$/);await expect(timeline(page)).toBeVisible();
 const expected=presentation.methods.sanming.entries[6];
 await expect(timeline(page).getByRole('tab',{name:'三命通会'})).toHaveAttribute('aria-selected','true');
 await expect(timeline(page).locator('.dayun-timeline li')).toHaveCount(8);
 await expect(timeline(page).locator('[data-period="7"] button')).toHaveAttribute('aria-pressed','true');
 const detail=timeline(page).locator('.dayun-detail');await expect(detail).toContainText('第 7 运 '+expected.ganzhi);
 await expect(detail).toContainText(expected.start_interval.earliest);await expect(detail).toContainText(expected.start_interval.latest);await expect(detail).toContainText(expected.ten_god_relative_to_natal_day_stem);
 await expect(timeline(page).locator('.bazi-dayun-session-note')).toContainText('本次传统男命口径');
 await expect(page.locator('#bazi-dayun-role')).toHaveValue('');
 expect(await page.evaluate(()=>localStorage.getItem('tianji.profile.birth.v1'))).toBe(stored);
 expect(await page.evaluate(()=>Object.keys(localStorage).some(k=>k.includes('dayun')))).toBe(false);
 expect(page.url()).not.toContain(date);expect(requests).toEqual([expectedYear(2027),expectedDayun]);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 if(process.env.DAYUN_RETURN_CAPTURE)await detail.screenshot({path:process.env.DAYUN_RETURN_CAPTURE+'/after-'+width+'.png',animations:'disabled'});
 // Separate tab has the shared birth profile but no dayun report.
 const other=await context.newPage();await other.goto('/bazi-profile');
 await expect(other.locator('#bazi-dayun-role')).toHaveValue('');await expect(timeline(other)).toHaveCount(0);expect(requests).toHaveLength(2);
});
}

test('existing same-birth cache is replaced by explicitly selected different method and period, not old selection',async({page,context})=>{
 const requests=await routes(context);await start(page);await loc(page).getByRole('link',{name:'返回所属大运',exact:true}).click();await expect(timeline(page)).toBeVisible();
 await timeline(page).locator('[data-period="1"] button').click();
 await timeline(page).getByRole('link',{name:'1966 年',exact:true}).click();
 await expect(page).toHaveURL(/\/yearly-structure$/);await expect(loc(page)).toBeVisible();await expect(loc(page)).toContainText('尚未查看大运');
 await loc(page).getByRole('button',{name:'男',exact:true}).click();await loc(page).getByRole('tab',{name:'神峰通考'}).click();
 await expect(loc(page)).toContainText('交运年，所属大运不唯一');await loc(page).getByRole('link',{name:'查看第 1 运',exact:true}).click();
 await expect(timeline(page).getByRole('tab',{name:'神峰通考'})).toHaveAttribute('aria-selected','true');
 await expect(timeline(page).locator('[data-period="1"] button')).toHaveAttribute('aria-pressed','true');
 const detail=timeline(page).locator('.dayun-detail'),entry=presentation.methods.shenfeng.entries[0];await expect(detail).toContainText(entry.start_interval.earliest);await expect(detail).toContainText(entry.start_interval.latest);
 await expect(detail).not.toContainText(presentation.methods.sanming.entries[0].start_interval.earliest);
 await expect(page.locator('#bazi-dayun-role')).toHaveValue('');
 expect(requests).toEqual([expectedYear(2027),expectedDayun,expectedYear(1966),expectedDayun]);
});

test('later explicit profile save and modified-click/new tab never restore mismatched report',async({page,context})=>{
 const requests=await routes(context);await start(page);
 await loc(page).getByRole('link',{name:'返回所属大运',exact:true}).click({modifiers:['Control']});
 await loc(page).getByRole('link',{name:'返回所属大运',exact:true}).click({button:'middle'});
 await expect(page).toHaveURL(/\/yearly-structure$/);await expect(loc(page).getByRole('status')).toContainText('当前标签页');expect(context.pages()).toHaveLength(1);
 const settings=await context.newPage();await settings.goto('/bazi-profile');
 await expect(timeline(settings)).toHaveCount(0);await settings.getByRole('button',{name:'填入示例',exact:true}).click();await settings.getByRole('button',{name:'保存资料',exact:true}).click();
 const saved=await settings.evaluate(()=>localStorage.getItem('tianji.profile.birth.v1'));expect(JSON.parse(saved!).year).toBe(2000);
 await loc(page).getByRole('link',{name:'返回所属大运',exact:true}).click();
 await expect(page).toHaveURL(/\/yearly-structure$/);await expect(loc(page).getByRole('status')).toContainText('不能恢复');
 await loc(page).getByRole('link',{name:'前往八字基础档案',exact:true}).click();await expect(page).toHaveURL(/\/bazi-profile$/);await expect(timeline(page)).toHaveCount(0);await expect(page.locator('#bazi-dayun-role')).toHaveValue('');
 expect(await page.evaluate(()=>localStorage.getItem('tianji.profile.birth.v1'))).toBe(saved);expect(requests).toEqual([expectedYear(2027),expectedDayun]);
});

for(const [name,mutator] of [
 ['wrong chart',(p:any)=>{p.methods.sanming.natal.pillars.day='乙丑';return p;}],
 ['missing other method rendering source',(p:any)=>{p.methods.shenfeng.sources=null;return p;}],
 ['wrong role',(p:any)=>{p.role.traditional_role='female';return p;}],
] as const){
test(name+' cannot be transferred as a confirmed timeline',async({page,context})=>{
 const requests=await routes(context,mutator);await start(page);
 await loc(page).getByRole('link',{name:'返回所属大运',exact:true}).click();
 await expect(page).toHaveURL(/\/yearly-structure$/);await expect(loc(page).getByRole('status')).toContainText('不能恢复');
 await loc(page).getByRole('link',{name:'前往八字基础档案',exact:true}).click();await expect(timeline(page)).toHaveCount(0);expect(requests).toEqual([expectedYear(2027),expectedDayun]);
});
}
