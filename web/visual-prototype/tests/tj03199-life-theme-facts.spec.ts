import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { cleanPublicText } from '../src/public/presentation';
const fixtures=JSON.parse(readFileSync(new URL('./fixtures/tj03199-life-themes.json',import.meta.url),'utf8'));
const clean=(s:string)=>cleanPublicText(s).replace(/\bnot_judgeable\b/g,'不可判').replace(/\bcandidate\b/g,'候选').replace(/\bconflict\b/g,'冲突');
const targets=[['bazi','five_elements'],['romance','peach_blossom_spouse_star_palace'],['romance','natal_marriage_structure'],['romance','dayun_liunian_linkage'],['romance','fact_linkage']];
const section=(page:Page,theme:string,id:string)=>page.locator(`[data-life-theme="${theme}"] [data-life-theme-section="${id}"]`);
async function submit(page:Page){
 await page.goto('/life-overview');await page.getByLabel('出生日期',{exact:true}).fill('2024-02-11');
 await page.getByLabel('出生时间',{exact:true}).fill('16:27');await page.getByLabel('观察年份',{exact:true}).fill('2026');
 await page.locator('#life-dayun-role').selectOption('male');await page.locator('.life-submit').click();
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
