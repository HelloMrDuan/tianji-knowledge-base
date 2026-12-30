import {test,expect,type Locator} from "@playwright/test";

// Actual CSS computed by the user's browser, not a mocked colour fixture.
async function ratio(text:Locator,surface:Locator){
 const fg=await text.evaluate(e=>getComputedStyle(e).color);
 const bg=await surface.evaluate(e=>getComputedStyle(e).backgroundColor);
 const rgb=(s:string)=>{
  const v=s.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*(1))?\)$/);
  if(!v)throw Error("expected opaque RGB colour: "+s);
  return v.slice(1,4).map(Number);
 };
 const lum=(s:string)=>rgb(s).map(v=>v/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4).reduce((a,v,i)=>a+v*[0.2126,0.7152,0.0722][i],0);
 const a=lum(fg),b=lum(bg);return (Math.max(a,b)+0.05)/(Math.min(a,b)+0.05);
}
for(const width of [360,1440])test("night library and sample card readable "+width,async({page})=>{
 await page.addInitScript(()=>localStorage.setItem("tianji.theme","night"));
 await page.setViewportSize({width,height:900});
 const writes:string[]=[];
 page.on("request",r=>{if(r.method()==="POST"&&r.url().includes("/api/v1/"))writes.push(r.url())});
 for(const route of ["/history","/favorites"]){
  await page.goto(route);const panel=page.getByTestId("library-empty");
  await expect(panel).toBeVisible();
  for(const sel of ["h2","p"])expect(await ratio(panel.locator(sel),panel)).toBeGreaterThanOrEqual(4.5);
  if(route==="/favorites"){
   const label=page.locator(".library-toolbar label"),input=page.getByLabel("搜索记录"),select=page.getByLabel("工具筛选");
   await input.fill("未匹配示例");
   expect(await ratio(input,label)).toBeGreaterThanOrEqual(4.5);
   expect(await ratio(select,select)).toBeGreaterThanOrEqual(4.5);
   await expect(panel).toContainText("演示卦例");
  }
 }
 await page.goto("/liuyao/result");
 const sample=page.locator(".result-page--sample");await expect(sample).toBeVisible();
 await expect(sample.locator(".result-basic")).toContainText("静态视觉示例");
 for(const [card,selectors] of [[".result-basic",["h2",".basic-grid span",".basic-grid strong",".sample-note"]],[".chart-panel",["h2",".chart-summary h3",".line-position"]]] as const){
  const surface=sample.locator(card);
  for(const sel of selectors)expect(await ratio(surface.locator(sel).first(),surface)).toBeGreaterThanOrEqual(4.5);
 }
 if(width===1440){
  const toc=sample.locator(".result-toc");await expect(toc).toBeVisible();
  expect(await ratio(toc.locator("h3"),toc)).toBeGreaterThanOrEqual(4.5);
 }
 expect(writes).toEqual([]);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});
test("paper theme and example data boundaries preserved",async({page})=>{
 await page.addInitScript(()=>localStorage.setItem("tianji.theme","paper"));
 await page.goto("/history");await expect(page.getByTestId("library-empty")).toContainText("暂无真实推演历史");
 await expect(page.getByTestId("library-empty")).toHaveCSS("background-color","rgb(255, 253, 247)");
 await page.goto("/liuyao/result");await expect(page.locator(".result-page--sample .result-basic")).toContainText("静态视觉示例");
});

test("mobile saved-tools and example status visible without removing controls",async({page})=>{
 await page.addInitScript(()=>localStorage.setItem("tianji.theme","night"));
 await page.setViewportSize({width:390,height:844});
 await page.goto("/favorites");
 const tools=page.getByTestId("tool-bookmarks");
 const status=page.getByTestId("library-empty").locator("h2");
 await expect(tools).toContainText("不保存输入、命盘、梦境或测算结果");
 await expect(tools.getByText("管理工具收藏")).toBeVisible();
 await expect(status).toContainText("还没有收藏任何演示卦例");
 // The baseline screenshot has the empty-state heading below the fixed
 // 60px bottom navigation. Require the entire real heading above it.
 expect(await status.evaluate(e=>e.getBoundingClientRect().bottom<=innerHeight-64)).toBeTruthy();
 const summary=tools.locator("summary");
 expect(await summary.evaluate(e=>e.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
 await summary.click();
 const option=tools.getByRole("button",{name:/收藏工具：/}).first();
 await expect(option).toBeVisible();
 await option.click();
 await expect(tools.getByRole("status")).toContainText("已收藏工具入口");
 await expect(tools.getByRole("list",{name:"已收藏的工具"})).toBeVisible();
 await tools.getByRole("button",{name:/移除工具收藏：/}).click();
 await expect(tools.getByRole("status")).toContainText("已取消工具收藏");
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});
