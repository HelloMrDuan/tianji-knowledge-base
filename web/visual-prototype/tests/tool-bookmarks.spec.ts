import {test,expect,type Page} from '@playwright/test';
const key='tianji.product.tool-bookmarks.v1';
// Privacy clearing intentionally remounts the other tab. Do not read the
// discarded document: require the real reload, empty rendered list, and a
// successful storage assertion in the replacement document.
async function assertClearedAfterReload(page:Page){
 const card=page.getByTestId('tool-bookmarks');
 await expect(card.getByText('还没有收藏工具。',{exact:false})).toBeVisible();
 await expect.poll(async()=>{
  try{return await page.evaluate(k=>localStorage.getItem(k),key);}
  catch(error){
   if(error instanceof Error && error.message.includes('Execution context was destroyed'))return 'navigation-pending';
   throw error;
  }
 }).toBeNull();
 await expect(card.getByRole('list',{name:'已收藏的工具'})).toHaveCount(0);
 await page.reload();
 await expect(card.getByText('还没有收藏工具。',{exact:false})).toBeVisible();
 expect(await page.evaluate(k=>localStorage.getItem(k),key)).toBeNull();
}

test('bookmark explicit tool only, never save reading or query, persist and reopen',async({page})=>{
 await page.goto('/favorites'); const card=page.getByTestId('tool-bookmarks');
 await expect(card).toContainText('只收藏入口，不保存输入、命盘、梦境或测算结果');
 await card.getByText('管理工具收藏',{exact:true}).click();
 await expect(card.getByRole('button',{name:/^收藏工具：/})).toHaveCount(18);
 await card.getByRole('button',{name:'收藏工具：今日运势 · 结构版'}).click();
 await card.getByRole('button',{name:'收藏工具：紫微斗数专业工具'}).click();
 await expect.poll(()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)||'[]'),key)).toEqual(['scene:daily','domain:ziwei']);
 await page.reload();
 const list=card.getByRole('list',{name:'已收藏的工具'});
 await expect(list.getByRole('link',{name:'紫微斗数专业工具'})).toHaveAttribute('href','/ziwei');
 await list.getByRole('link',{name:'紫微斗数专业工具'}).click();await expect(page).toHaveURL(/\/ziwei$/);
 await page.goto('/history');await expect(page.getByRole('heading',{name:'暂无真实推演历史'})).toBeVisible();
 await page.goto('/favorites'); await card.getByRole('button',{name:'移除工具收藏：紫微斗数专业工具'}).click();
 await expect.poll(()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)||'[]'),key)).toEqual(['scene:daily']);
});
test('stored malformed input and external paths never appear; cross-tab removal does not resurrect',async({page,context})=>{
 await page.goto('/favorites');await page.evaluate(k=>localStorage.setItem(k,JSON.stringify(['scene:daily','scene:daily','https://example.invalid',{birth:'private'},'domain:unknown','domain:yijing'])),key);await page.reload();
 const card=page.getByTestId('tool-bookmarks'); const list=card.getByRole('list',{name:'已收藏的工具'});await expect(list.getByRole('link')).toHaveCount(2);await expect(card).not.toContainText('example.invalid');await expect(card).not.toContainText('private');
 const other=await context.newPage();await other.goto('/favorites');
 const replacement=page.waitForEvent('load');
 await other.evaluate(k=>localStorage.removeItem(k),key);
 await replacement;
 await assertClearedAfterReload(page);
 await other.close();
});
for(const width of [360,1440])test(`bookmark page layout and controls ${width}`,async({page})=>{
 await page.setViewportSize({width,height:900});await page.goto('/favorites');const card=page.getByTestId('tool-bookmarks');await card.getByText('管理工具收藏',{exact:true}).click();await expect(card.getByRole('button',{name:'收藏工具：梦象文化查阅'})).toBeVisible();await card.getByRole('button',{name:'收藏工具：梦象文化查阅'}).click();await expect(card.getByRole('link',{name:'梦象文化查阅'})).toHaveAttribute('href','/dream-culture');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBeTruthy();
});
test('real clear-all removes only registered local preferences and refreshes an open bookmarks tab',async({page,context})=>{
 await page.goto('/favorites');const card=page.getByTestId('tool-bookmarks');
 await card.getByText('管理工具收藏',{exact:true}).click();
 await card.getByRole('button',{name:'收藏工具：今日运势 · 结构版'}).click();
 await expect(card.getByRole('list',{name:'已收藏的工具'})).toBeVisible();
 const other=await context.newPage();await other.goto('/bazi-profile');
 await other.evaluate(()=>localStorage.setItem('unrelated.fixture','retain'));
 await other.getByRole('button',{name:'清除全部本机资料',exact:true}).click();
 await expect(other.locator('.bazi-clear-all-confirm')).toContainText('常用工具收藏');
 const replacement=page.waitForEvent('load');
 await other.locator('.bazi-clear-all-confirm').getByRole('button',{name:'确认清除',exact:true}).click();
 await expect(other.getByRole('status')).toContainText('常用工具收藏');
 await replacement;
 await assertClearedAfterReload(page);
 await expect.poll(()=>other.evaluate(()=>localStorage.getItem('unrelated.fixture'))).toBe('retain');
 await other.close();
});
