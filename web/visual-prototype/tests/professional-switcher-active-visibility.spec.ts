/** Original visual audit: mobile selected professional tool must actually
 * be inside the scrollport, not merely DOM-visible. No calculation required.
 * Keep the accepted one-row behavior and never move focus or document scroll.
 */
import {expect,test,type Page} from "@playwright/test";

const tools=["bazi","liuyao","qimen","ziwei","liuren","yijing","fengshui"];

async function geometry(page: Page) {
  return page.locator(".domain-switcher").evaluate(nav => {
    const active=nav.querySelector<HTMLElement>('a[aria-current="page"]')!;
    const box=nav.getBoundingClientRect(), r=active.getBoundingClientRect();
    const left=box.left+nav.clientLeft, right=left+nav.clientWidth;
    return {
      fullyVisible:r.left>=left-1&&r.right<=right+1,
      activePath:active.getAttribute("href"),
      rows:new Set([...nav.querySelectorAll("a")].map(a=>Math.round(a.getBoundingClientRect().top))).size,
      total:nav.querySelectorAll("a").length,
      scrollable:nav.scrollWidth>nav.clientWidth,
      scrollLeft:nav.scrollLeft,
      pageOverflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,
      scrollY:window.scrollY,
    };
  });
}

for (const width of [360,390]) for (const theme of ["paper","night"] as const) {
  test(`professional switcher: selected tool fully visible at ${width}px ${theme}`,async({page},info)=>{
    let posts=0;
    page.on("request",r=>{if(r.method()==="POST")posts++;});
    await page.addInitScript(t=>localStorage.setItem("tianji.theme",t),theme);
    await page.setViewportSize({width,height:844});
    for(const tool of tools){
      await page.goto("/"+tool);
      await page.locator(".domain-switcher").waitFor();
      await expect.poll(async()=>geometry(page)).toMatchObject({fullyVisible:true,activePath:"/"+tool,rows:1,total:7,pageOverflow:0,scrollY:0});
      if((tool==="yijing"||tool==="fengshui")&&width===360&&theme==="paper"){
        await page.screenshot({path:info.outputPath(tool+"-current-visible.png"),animations:"disabled"});
      }
    }
    expect(posts).toBe(0);
  });
}

test("professional switcher: resize reveals active tab, then preserves a manual swipe during form edits",async({page})=>{
  await page.setViewportSize({width:1440,height:1000});
  await page.goto("/fengshui");
  await expect.poll(async()=>geometry(page)).toMatchObject({fullyVisible:true,activePath:"/fengshui",scrollable:false,scrollLeft:0});
  await page.setViewportSize({width:360,height:844});
  await expect.poll(async()=>geometry(page)).toMatchObject({fullyVisible:true,activePath:"/fengshui",scrollable:true,rows:1,pageOverflow:0});
  await page.locator(".domain-switcher").evaluate(nav=>nav.scrollLeft=0);
  await page.locator("#field-bearing").fill("90");
  await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  expect((await geometry(page)).scrollLeft).toBe(0);
  // A deliberate navigation starts a new route and reveals that route's tab.
  await page.locator('.domain-switcher a[href="/yijing"]').click();
  await expect.poll(async()=>geometry(page)).toMatchObject({fullyVisible:true,activePath:"/yijing",rows:1,pageOverflow:0});
});
