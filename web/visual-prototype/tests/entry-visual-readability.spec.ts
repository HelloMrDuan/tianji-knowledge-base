import { test, expect, type Locator } from '@playwright/test';

async function contrast(locator: Locator, pseudo: string|null = null) {
  return locator.evaluate((el,pseudo) => {
    const rgb = (s: string) => s.match(/[\d.]+/g)!.map(Number);
    const stack: number[][] = [];
    let p: Element | null = el;
    while (p) { stack.push(rgb(getComputedStyle(p).backgroundColor)); p = p.parentElement; }
    let bg = [255,255,255];
    for (const row of stack.reverse()) bg = bg.map((v,i) => v*(1-(row[3]??1)) + row[i]*(row[3]??1));
    const light = (a: number[]) => a.slice(0,3).map(v => (v/=255)<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((v,c,i)=>v+c*[.2126,.7152,.0722][i],0);
    const style=getComputedStyle(el,pseudo), color=rgb(style.color), alpha=(color[3]??1)*Number(style.opacity);
    const a = light(bg), b = light(bg.map((v,i)=>v*(1-alpha)+color[i]*alpha));
    return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
  }, pseudo);
}
async function target(loc: Locator) {
  const box = await loc.boundingBox();
  expect(box).not.toBeNull(); expect(box!.width).toBeGreaterThanOrEqual(44); expect(box!.height).toBeGreaterThanOrEqual(44);
}
for (const theme of ['night','paper']) for (const width of [360,390,1280]) {
  test(`entry readability ${theme}/${width}: first birth field, dream privacy and boundary, yearly targets`, async ({page}) => {
    await page.setViewportSize({width,height:width===360?800:width===390?844:900});
    await page.addInitScript(t=>localStorage.setItem('tianji.theme',t),theme);
    let posts=0, errors=0; page.on('pageerror',()=>errors++);
    await page.route('**/api/v1/ai/status',r=>r.fulfill({json:{ai_enabled:false}}));
    await page.route('**/api/**',r=>{if(r.request().url().endsWith('/api/v1/ai/status'))return r.fulfill({json:{ai_enabled:false}});if(r.request().method()==='POST')posts++;return r.abort();});
    await page.goto('/bazi-profile');
    await expect(page.locator('html')).toHaveAttribute('data-theme',theme);
    const first=page.locator('.birth-date-row select').first();
    await expect(first).toBeVisible();
    const rect=(await first.boundingBox())!;
    if(width<=390){
      const nav=(await page.locator('.mobile-bottom-nav').boundingBox())!;
      expect(rect.y+rect.height).toBeLessThanOrEqual(nav.y);
      expect(await first.evaluate(e=>{const r=e.getBoundingClientRect();return e===document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)})).toBe(true);
    }else {
      const form=(await page.locator('.bazi-input-card').boundingBox())!,side=(await page.locator('.bazi-boundary-card').boundingBox())!;
      expect(form.y).toBe(side.y); expect(side.x).toBeGreaterThan(form.x);
    }
    await target(first);
    const brief=page.locator('.bazi-hero-brief'),scope=page.locator('.bazi-hero-scope');
    await expect(brief).toBeVisible();
    await expect(brief).toContainText('不会提前生成断语');
    expect(await contrast(brief)).toBeGreaterThanOrEqual(4.5);
    await expect(page.locator('.bazi-scope-card')).toBeVisible();
    await expect(page.locator('.bazi-scope-card')).toContainText('现在真实可用');
    // The full previously visible explanation is now a real disclosure,
    // not deleted or replaced by a less demanding assertion.
    const summary=scope.locator('summary'),full=scope.locator('p');
    await expect(summary).toBeVisible(); await target(summary);
    expect(await contrast(summary)).toBeGreaterThanOrEqual(4.5);
    await expect(full).not.toBeVisible();
    await summary.focus(); await page.keyboard.press('Enter');
    await expect(full).toBeVisible();
    for(const phrase of ['月支藏干','通根候选','透藏位置','须先选择传统口径','完整喜用神结论仍未完成证据裁定','不会提前生成断语','晚子时变体尚未开放'])await expect(full).toContainText(phrase);
    expect(await contrast(full)).toBeGreaterThanOrEqual(4.5);
    await page.keyboard.press('Enter'); await expect(full).not.toBeVisible();
    for(const name of ['填入示例','保存资料','清除本机资料','清除全部本机资料']){
      const b=page.getByRole('button',{name,exact:true});await expect(b).toBeVisible();await target(b);
    }
    await page.getByRole('button',{name:'填入示例',exact:true}).click();
    await page.getByRole('button',{name:'保存资料',exact:true}).click();
    const stored=await page.evaluate(()=>localStorage.getItem('tianji.profile.birth.v1'));expect(stored).not.toBeNull();
    await page.getByRole('button',{name:'清除全部本机资料',exact:true}).click();
    await expect(page.getByRole('group',{name:'确认清除全部本机资料'})).toContainText('只影响本浏览器');
    await page.getByRole('button',{name:'取消',exact:true}).click();
    expect(await page.evaluate(()=>localStorage.getItem('tianji.profile.birth.v1'))).toBe(stored);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await page.goto('/dream-culture');
    const privacy=page.locator('.dream-culture-form-bottom > span');
    await expect(privacy).toContainText('内容仅用于本次查阅，不在本站保存');
    const boundary=page.locator('.dream-culture-aside p');await expect(boundary).toHaveCount(2);
    for(const node of [privacy,...await boundary.all(),page.locator('.dream-culture-form label'),page.locator('.dream-culture-example span')]){
      await expect(node).toBeVisible();expect(await contrast(node)).toBeGreaterThanOrEqual(4.5);
    }
    expect(await contrast(page.locator('.dream-culture-form textarea'),'::placeholder')).toBeGreaterThanOrEqual(4.5);
    const sample=page.getByRole('button',{name:'填入多场景示例'});await target(sample);await sample.focus();await page.keyboard.press('Enter');
    await expect(page.getByLabel('梦境叙述')).not.toHaveValue('');
    await page.getByLabel('梦境叙述').fill('  ');await page.getByRole('button',{name:'查阅梦象'}).click();
    const alert=page.getByRole('alert');await expect(alert).toContainText('请填写 2—500 字');expect(await contrast(alert)).toBeGreaterThanOrEqual(4.5);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await page.goto('/yearly-structure');
    const area=page.getByLabel('所属大运',{exact:true});
    for(const name of ['三命通会','神峰通考'])await target(area.getByRole('tab',{name,exact:true}));
    for(const name of ['男','女'])await target(area.getByRole('button',{name,exact:true}));
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    expect(await page.evaluate(()=>localStorage.getItem('tianji.profile.birth.v1'))).toBe(stored);
    expect(posts).toBe(0);expect(errors).toBe(0);
  });
}

for (const theme of ['night','paper']) for (const width of [180,195]) {
  test(`Bazi local actions reflow at 200% phone zoom ${theme}/${width}`, async ({page}) => {
    await page.setViewportSize({width,height:420});
    await page.addInitScript(t=>localStorage.setItem('tianji.theme',t),theme);
    let posts=0;
    await page.route('**/api/**',r=>{
      if(r.request().method()==='POST')posts++;
      return r.request().url().endsWith('/api/v1/ai/status')?r.fulfill({json:{ai_enabled:false}}):r.abort();
    });
    await page.goto('/bazi-profile');
    const actionNames=['填入示例','保存资料','清除本机资料','清除全部本机资料'];
    const check = async (b: Locator) => {
      await expect(b).toBeVisible();
      await target(b);
      expect(await b.evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    };
    for(const name of actionNames) await check(page.getByRole('button',{name,exact:true}));
    // The compact date/time layout must likewise reflow at extreme zoom.
    const form=page.locator('.bazi-input-card');
    for(const field of await form.locator('button,select,.time-unknown-check').all()){
      await expect(field).toBeVisible();await target(field);
    }
    const summary=page.locator('.bazi-hero-scope summary');
    await target(summary);await summary.focus();await page.keyboard.press('Enter');
    await expect(page.locator('.bazi-hero-scope p')).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await page.keyboard.press('Enter');
    await page.getByRole('button',{name:'填入示例',exact:true}).click();
    await page.getByRole('button',{name:'保存资料',exact:true}).click();
    const stored=await page.evaluate(()=>localStorage.getItem('tianji.profile.birth.v1'));
    expect(stored).not.toBeNull();
    const clear=page.getByRole('button',{name:'清除全部本机资料',exact:true});
    await clear.focus();
    await page.keyboard.press('Enter');
    const confirm=page.getByRole('group',{name:'确认清除全部本机资料'});
    await expect(confirm).toContainText('只影响本浏览器');
    for(const b of await confirm.getByRole('button').all()) await check(b);
    await page.getByRole('button',{name:'取消',exact:true}).click();
    expect(await page.evaluate(()=>localStorage.getItem('tianji.profile.birth.v1'))).toBe(stored);
    expect(posts).toBe(0);
  });
}
