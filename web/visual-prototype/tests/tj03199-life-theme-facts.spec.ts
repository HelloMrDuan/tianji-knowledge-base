import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { cleanPublicText } from '../src/public/presentation';
const fixtures=JSON.parse(readFileSync(new URL('./fixtures/tj03199-life-themes.json',import.meta.url),'utf8'));
const clean=(s:string)=>cleanPublicText(s).replace(/\bnot_judgeable\b/g,'不可判').replace(/\bcandidate\b/g,'候选').replace(/\bconflict\b/g,'冲突');
const targets=[['bazi','five_elements'],['romance','peach_blossom_spouse_star_palace'],['romance','natal_marriage_structure'],['romance','dayun_liunian_linkage'],['romance','fact_linkage']];
const section=(page:Page,theme:string,id:string)=>page.locator(`[data-life-theme="${theme}"] [data-life-theme-section="${id}"]`);
async function submit(page:Page,role='male'){
 await page.goto('/life-overview');await page.getByLabel('出生日期',{exact:true}).fill('2024-02-11');
 await page.getByLabel('出生时间',{exact:true}).fill('16:27');await page.getByLabel('观察年份',{exact:true}).fill('2026');
 await page.locator('#life-dayun-role').selectOption(role);await page.locator('.life-submit').click();
 await expect(page.getByLabel('人生总览呈现',{exact:true})).toBeVisible();
}
async function assertSection(page:Page,year:number,theme:string,id:string){
 const body=fixtures[year].result.life_presentation.themes[theme].sections.find((s:any)=>s.id===id);
 const s=section(page,theme,id),lines=body.lines||[],facts=body.facts||[];
 const open=s.locator('details'),summary=open.locator('summary');
 await expect(open).not.toHaveAttribute('open','');
 await expect(summary).toHaveText(`查看其余 ${Math.max(0,lines.length-2)+Math.max(0,facts.length-3)} 项（共 ${lines.length+facts.length} 项）`);
 expect((await summary.boundingBox())!.height).toBeGreaterThanOrEqual(44);
 await expect(s.locator('[data-life-theme-line]:visible')).toHaveCount(Math.min(2,lines.length));
 await expect(s.locator('[data-life-theme-fact]:visible')).toHaveCount(Math.min(3,facts.length));
 await summary.focus();await page.keyboard.press('Enter');await expect(open).toHaveAttribute('open','');
 await expect(s.locator('[data-life-theme-line]:visible')).toHaveCount(lines.length);
 await expect(s.locator('[data-life-theme-fact]:visible')).toHaveCount(facts.length);
 for(let i=0;i<lines.length;i++)await expect(s.locator(`[data-life-theme-line="${i}"]`)).toHaveText(clean(lines[i]));
 for(let i=0;i<facts.length;i++)await expect(s.locator(`[data-life-theme-fact="${i}"]`)).toHaveText(facts[i].label+'：'+clean(facts[i].value));
}
test('public builder facts become discoverable without changing report identity or requests',async({page})=>{
 const bodies:any[]=[];
 await page.route('**/api/v1/ai/status',r=>r.fulfill({json:{ai_enabled:false}}));
 await page.route('**/api/v1/scenarios/public',r=>{const b=r.request().postDataJSON();bodies.push(b);return r.fulfill({json:fixtures[b.input.target_year]});});
 await submit(page);
 expect(bodies).toEqual([{scenario_id:'life',input:{birth_value:'2024-02-11T16:27:00+08:00',birth_zone:'Asia/Shanghai',target_year:2026,traditional_role:'male'}}]);
 for(const [theme,id] of targets)await assertSection(page,2026,theme,id);
 await expect(section(page,'bazi','fuyi_research').locator('details')).toHaveCount(0);
 await expect(section(page,'bazi','fuyi_research')).toContainText('研究参考与专业边界');
 const theme=page.getByRole('button',{name:/切换为(米白宣纸|深青夜景)主题/});
 const modes=page.getByTestId('dual-layer-toggle');
 for(const t of ['paper','night']){
  if(await page.locator('html').getAttribute('data-theme')!==t)await theme.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme',t);
  for(const mode of ['大众解读','专业详解']){
   await modes.getByRole('tab',{name:mode,exact:true}).click();
   for(const w of [360,390,1280]){
    await page.setViewportSize({width:w,height:844});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await expect(section(page,'romance','dayun_liunian_linkage').locator('[data-life-theme-fact="3"]')).toBeVisible();
   }
  }
 }
 expect(bodies).toHaveLength(1);
 if(await page.locator('html').getAttribute('data-theme')!=='night')await theme.click();
 await modes.getByRole('tab',{name:'大众解读',exact:true}).click();
 if(process.env.LIFE_THEME_SCREENSHOT_DIR) for(const w of [390,1280]){await page.setViewportSize({width:w,height:844});await section(page,'romance','dayun_liunian_linkage').screenshot({path:process.env.LIFE_THEME_SCREENSHOT_DIR+'/after-'+w+'.png',animations:'disabled'});}
 // Existing navigation remains reachable without another calculation.
 const navigation=page.getByRole('tablist',{name:'总览分屏'});
 await navigation.getByRole('tab',{name:/事业财运/}).click();await expect(page.getByLabel('人生总览呈现',{exact:true})).toHaveCount(0);
 await navigation.getByRole('tab',{name:/命盘概况/}).click();await expect(page.getByLabel('人生总览呈现',{exact:true})).toBeVisible();
 expect(bodies).toHaveLength(1);
 await page.getByLabel('切换年份',{exact:true}).getByRole('button',{name:'2027 年 →',exact:true}).click();
 await expect(page.getByLabel('人生总览呈现',{exact:true})).toBeVisible();
 expect(bodies).toHaveLength(2);expect(bodies[1]).toEqual({...bodies[0],input:{...bodies[0].input,target_year:2027}});
 await assertSection(page,2027,'romance','dayun_liunian_linkage');
 await expect(section(page,'romance','dayun_liunian_linkage')).not.toContainText('2026 年');
 expect(bodies).toHaveLength(2);
});

// Existing public career-scopes fixture uses the same F2 natal chart and
// 2026 flow year. These are synthetic HTTP responses, not sealed computation.
const careerScopes=JSON.parse(readFileSync(new URL('./fixtures/career-cross-layer-public.json',import.meta.url),'utf8'));
const scopeSection=(body:any)=>body.result.life_presentation.themes.career.sections.find((s:any)=>s.id==='natal_luck_linkage');
function lifeCareerFixture(year:number,kind:string){
 const body=structuredClone(fixtures[year]);const section=scopeSection(body);
 if(kind==='unassembled')return body;
 if(kind==='roleless'){body.result.life_presentation.unified.traditional_role=null;return body;}
 section.status='assembled';section.content.scopes=structuredClone(careerScopes);section.content.overall_effect=null;section.content.rules_registered=[];
 if(kind==='empty') for(const k of Object.keys(section.content.scopes))section.content.scopes[k]={total:0,carried:0,rows:[]};
 if(kind==='missing')delete section.content.scopes;
 if(kind==='bad')section.content.scopes.flow_x_natal.carried=99;
 if(kind==='truncated'){section.content.scopes.flow_x_natal.total=15;}
 if(kind==='wrong-year')body.result.life_presentation.themes.career.target_year=2027;
 return body;
}
const careerPanel=(p:Page)=>p.getByRole('region',{name:'跨层结构关系查阅',exact:true});
async function openCareer(p:Page){await p.getByRole('tablist',{name:'总览分屏'}).getByRole('tab',{name:/事业财运/}).click();}
test('life career shows returned scopes in the same report without a second scenario request',async({page})=>{
 const requests:any[]=[];
 await page.route('**/api/v1/ai/status',r=>r.fulfill({json:{ai_enabled:false}}));
 await page.route('**/api/v1/scenarios/public',r=>{const b=r.request().postDataJSON();requests.push(b);return r.fulfill({json:lifeCareerFixture(b.input.target_year,b.input.target_year===2026?'positive':'empty')});});
 await submit(page);await openCareer(page);const p=careerPanel(page);
 await expect(p).toBeVisible();
 for(const [key,g] of Object.entries(careerScopes) as [string,any][]){const group=p.locator(`[data-cross-layer-scope="${key}"]`);await expect(group.locator('summary')).toContainText(`返回 ${g.carried}/${g.total} 条`);await group.locator('summary').click();await expect(group.locator('[data-cross-layer-row]')).toHaveCount(g.carried);for(const [i,row] of g.rows.entries()){const actual=group.locator('[data-cross-layer-row]').nth(i);await expect(actual).toHaveAttribute('data-cross-layer-kind',row.kind);for(const member of row.detail.member_sides||[row.side_a,row.side_b])await expect(actual).toContainText(`${member.stem}${member.branch}（${member.stem_ten_god}）`);}}
 const theme=page.getByRole('button',{name:/切换为(米白宣纸|深青夜景)主题/});
 for(const t of ['paper','night']){if(await page.locator('html').getAttribute('data-theme')!==t)await theme.click();for(const mode of ['大众解读','专业详解']){await page.getByTestId('dual-layer-toggle').getByRole('tab',{name:mode,exact:true}).click();for(const width of [360,390,1280]){await page.setViewportSize({width,height:844});await expect(p).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);}}}
 expect(requests).toHaveLength(1);
 await page.getByLabel('切换年份',{exact:true}).getByRole('button',{name:'2027 年 →',exact:true}).click();await expect(p.locator('summary').first()).toContainText('返回 0/0 条');await expect(p.locator('[data-cross-layer-row]')).toHaveCount(0);expect(requests).toHaveLength(2);expect(requests[1].input.target_year).toBe(2027);
});
for(const kind of ['unassembled','missing','bad','wrong-year','roleless','truncated'])test(`life career ${kind} does not invent returned facts`,async({page})=>{
 await page.route('**/api/v1/ai/status',r=>r.fulfill({json:{ai_enabled:false}}));
 await page.route('**/api/v1/scenarios/public',r=>r.fulfill({json:lifeCareerFixture(2026,kind)}));
 await submit(page,kind==='roleless'?'':'male');await openCareer(page);const p=careerPanel(page);await expect(p).toBeVisible();
 if(kind==='truncated'){const box=p.locator('[data-cross-layer-scope="flow_x_natal"]');await expect(box.locator('summary')).toContainText('返回 4/15 条');await box.locator('summary').click();await expect(box).toContainText('另有 11 条未返回');await expect(box.locator('[data-cross-layer-row]')).toHaveCount(4);}
 else if(kind==='bad'){await expect(p.locator('[data-cross-layer-scope="flow_x_natal"]')).toContainText('返回内容格式异常');await expect(p.locator('[data-cross-layer-scope="flow_x_natal"] [data-cross-layer-row]')).toHaveCount(0);}
 else {await expect(p).toContainText((kind==='unassembled'||kind==='roleless')?'本次未装配跨层结构':kind==='missing'?'本次未返回跨层关系明细':'本次事业主题与总览身份不一致');await expect(p.locator('[data-cross-layer-row]')).toHaveCount(0);}
});
