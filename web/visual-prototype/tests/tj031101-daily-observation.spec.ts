import {test,expect,type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';
const cases=JSON.parse(readFileSync(new URL('./fixtures/tj031101-daily-observation.json',import.meta.url),'utf8'));
const obs=(page:Page)=>page.getByLabel('本次观察时刻',{exact:true});
const hourNatal=(page:Page)=>page.getByLabel('时支与原局四柱',{exact:true});
const hourControl=(page:Page)=>page.locator('label').filter({has:page.getByText('目标时辰（可选）',{exact:true})}).locator('select');
const mode=(page:Page,name:string)=>page.getByTestId('dual-layer-toggle').getByRole('tab',{name,exact:true});
async function init(page:Page,mutator?:(reply:any)=>any){
 const requests:any[]=[];
 await page.route('**/api/v1/ai/status',r=>r.fulfill({json:{ai_enabled:false}}));
 await page.route('**/api/v1/scenarios/public',r=>{const b=r.request().postDataJSON();requests.push(b);let reply=structuredClone(cases[b.input.target_date+':'+(b.input.target_hour??'none')]);if(mutator)reply=mutator(reply);return r.fulfill({json:reply});});
 await page.goto('/daily-structure');await page.getByLabel('出生日期',{exact:true}).fill('2000-01-07');await page.getByLabel('出生时间',{exact:true}).fill('12:00');
 return requests;
}
async function submit(page:Page,date:string,hour:number|null){
 await page.getByLabel('查看日期',{exact:true}).fill(date);await hourControl(page).selectOption(hour==null?'':String(hour));await page.locator('.daily-submit').click();await expect(obs(page)).toBeVisible();
}
async function sameFacts(page:Page,date:string,hour:number|null){
 const src=cases[date+':'+(hour??'none')].result,o=obs(page),year=src.flow_year_linkage.flow_year;
 await expect(o.locator('time')).toHaveAttribute('datetime',year.observation_instant);
 await expect(o.locator('time')).toHaveText(year.observation_instant);
 await expect(o.locator('[data-observation-layer="year"]')).toHaveText(year.ganzhi);
 await expect(o.locator('[data-observation-layer="month"]')).toHaveText(src.flow_month_linkage.flow_month.ganzhi);
 await expect(o.locator('[data-observation-layer="hour"]')).toHaveText(src.hour_layer.hour_ganzhi??(src.hour_layer.status==='uncertain_zi_hour'?'暂不可判':'未列'));
 await expect(o).toContainText('日干支按目标日北京时间中午参考取样');
}
test('same date hour report explicitly differs across Li Chun and preserves exact hour/natal evidence',async({page})=>{
 const requests=await init(page);
 const date='2026-02-04';
 await submit(page,date,2);await sameFacts(page,date,2);
 const core=page.getByTestId('core-interpretation'),lead=await core.locator('.dual-core-lead').innerText();
 expect(lead).toContain('己酉');
 const capture=process.env.DAILY_OBSERVATION_CAPTURE;
 if(capture){for(const w of [390,1280]){await page.setViewportSize({width:w,height:844});await core.screenshot({path:capture+'/after-'+w+'.png',animations:'disabled'});}await obs(page).screenshot({path:capture+'/early.png',animations:'disabled'});}
 await mode(page,'专业详解').click();
 const panel=hourNatal(page);await expect(panel).toBeVisible();await expect(panel.locator('[data-hour-pillar]')).toHaveCount(4);
 await expect(panel.locator('[data-hour-pillar="day"]')).toContainText('时支 丑 ↔ 原局地支 子');
 const hit=panel.locator('[data-hour-pillar="day"] [data-hour-relation="six_harmony"]');
 await expect(hit).toContainText('六合');const summary=hit.locator('summary');
 expect((await summary.boundingBox())!.height).toBeGreaterThanOrEqual(44);await summary.focus();await page.keyboard.press('Enter');
 await expect(hit.locator('blockquote')).toContainText('合成短引：时支与原局对照记录。');
 await expect(hit.locator('blockquote')).not.toContainText('未绑定合成短引。');
 await expect(panel.locator('[data-hour-pillar="hour"] [data-hour-relation="harm"]')).toContainText('本条未返回可核验的原典短引');
 await expect(panel.locator('.daily-hour-nohit')).toHaveCount(2);
 const theme=page.getByRole('button',{name:/切换为(米白宣纸|深青夜景)主题/});
 for(const t of ['night','paper']){
  if(await page.locator('html').getAttribute('data-theme')!==t)await theme.click();
  for(const m of ['大众解读','专业详解']){
   await mode(page,m).click();
   for(const w of [360,390,1280]){
    await page.setViewportSize({width:w,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await sameFacts(page,date,2);
    if(m==='专业详解')await expect(panel.locator('[data-hour-pillar]')).toHaveCount(4);
   }
  }
 }
 expect(requests).toHaveLength(1);
 await mode(page,'大众解读').click();await hourControl(page).selectOption('5');await expect(obs(page)).toHaveCount(0);expect(requests).toHaveLength(1);
 await page.locator('.daily-submit').click();await sameFacts(page,date,5);expect(await core.locator('.dual-core-lead').innerText()).toBe(lead);
 await expect(obs(page)).not.toContainText('乙巳');
 if(capture){if(await page.locator('html').getAttribute('data-theme')!=='night')await theme.click();await obs(page).screenshot({path:capture+'/late.png',animations:'disabled'});}
 await mode(page,'专业详解').click();await expect(hourNatal(page).locator('.daily-hour-nohit')).toHaveCount(4);await expect(hourNatal(page).locator('[data-hour-relation]')).toHaveCount(0);
 expect(requests).toEqual([2,5].map(target_hour=>({scenario_id:'daily',input:{birth_value:'2000-01-07T12:00:00+08:00',birth_zone:'Asia/Shanghai',target_date:date,target_hour}})));
});

test('default/noon, zi-hour abstention, and same-day Jingzhe month transition do not derive hour facts',async({page})=>{
 const requests=await init(page);
 for(const [date,hour] of [['2026-02-04',null],['2026-02-04',23],['2026-03-05',20],['2026-03-05',22]] as const){
  await submit(page,date,hour);await sameFacts(page,date,hour);
  if(hour===null)await expect(obs(page)).toContainText('本次采用中午参考时刻');
  if(hour===23)await expect(obs(page)).toContainText('子时日子归属未裁定');
  await mode(page,'专业详解').click();
  if(hour===null||hour===23)await expect(hourNatal(page)).toHaveCount(0);
  else await expect(hourNatal(page).locator('[data-hour-pillar]')).toHaveCount(4);
  await mode(page,'大众解读').click();
 }
 expect(requests[0].input).not.toHaveProperty('target_hour');
 expect(requests.slice(1).map(x=>x.input.target_hour)).toEqual([23,20,22]);
});

test('observation identity and hour-axis inconsistencies never fabricate confirmed or absent relationships',async({page})=>{
 let variant='missing';
 const requests=await init(page,r=>{
  const d=r.result;
  if(variant==='missing')delete d.flow_year_linkage.flow_year.observation_instant;
  if(variant==='hour-mismatch')d.flow_year_linkage.flow_year.observation_instant='2026-02-04T05:00:00+08:00';
  if(variant==='date-mismatch')d.flow_year_linkage.flow_year.observation_instant='2026-02-05T02:00:00+08:00';
  if(variant==='invalid')d.flow_year_linkage.flow_year.observation_instant='2026-02-30T02:00:00+08:00';
  if(variant==='axis')d.hour_layer.natal_branch_structure.hits[0].natal_branch='寅';
  if(variant==='duplicate')d.hour_layer.natal_branch_structure.hits.push({...d.hour_layer.natal_branch_structure.hits[0]});
  if(variant==='counts')d.hour_layer.natal_branch_structure.counts.six_harmony=0;
  if(variant==='no-block')delete d.hour_layer.natal_branch_structure;
  return r;
 });
 for(const v of ['missing','hour-mismatch','date-mismatch','invalid','axis','duplicate','counts','no-block']){
  variant=v;await submit(page,'2026-02-04',2);
  if(v==='missing')await expect(obs(page)).toContainText('未返回实际观察时刻');
  if(['hour-mismatch','date-mismatch','invalid'].includes(v))await expect(obs(page)).toContainText('暂不可核对');
  if(['missing','hour-mismatch','date-mismatch','invalid'].includes(v))await expect(obs(page).locator('time')).toHaveCount(0);
  await mode(page,'专业详解').click();await expect(hourNatal(page)).toContainText('不认作无命中');await expect(hourNatal(page).locator('[data-hour-pillar]')).toHaveCount(0);
  await mode(page,'大众解读').click();
 }
 expect(requests).toHaveLength(8);
});
