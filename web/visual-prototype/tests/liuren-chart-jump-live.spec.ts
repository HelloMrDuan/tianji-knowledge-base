/** Genuine backend only. No mock or route fulfillment. */
import {test,expect,type Locator} from "@playwright/test";
const fits=(loc:Locator)=>loc.evaluate(e=>{const r=e.getBoundingClientRect();const top=e.closest(".dual-layer")?.querySelector(".report-navigator")?.getBoundingClientRect(),bottom=document.querySelector(".mobile-bottom-nav")?.getBoundingClientRect();return r.top>=Math.max(0,top?.bottom??0)&&r.bottom<=Math.min(innerHeight,bottom&&bottom.height&&bottom.top>0?bottom.top:innerHeight)&&r.left>=0&&r.right<=innerWidth;});
test("live Liuren core jumps to actual returned four lessons without another request",async({page},info)=>{
 await page.setViewportSize({width:360,height:844});let posts=0;
 page.on("request",req=>{if(new URL(req.url()).pathname==="/api/v1/public/execute"&&req.method()==="POST")posts++;});
 const value="2026-10-03T09:30:00+08:00";const pending=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/public/execute"&&r.request().method()==="POST");
 await page.goto("/liuren/result?value="+encodeURIComponent(value));const response=await pending;expect(response.status()).toBe(200);
 expect(response.request().postDataJSON()).toMatchObject({domain:"liuren",input:{value}});const body=await response.json();expect(body.domain).toBe("liuren");expect(body.chart.four_lessons).toHaveLength(4);expect(body.chart.transmissions).toHaveLength(3);
 const core=page.getByTestId("core-interpretation"),jump=core.getByRole("button",{name:"查看四课三传盘面资料",exact:true});await expect(core).toBeFocused();await expect.poll(()=>fits(jump)).toBe(true);await jump.focus();await page.keyboard.press("Enter");
 const target=page.locator("#professional-current-chart");await expect(target).toBeFocused();const first=target.locator("[data-lesson='1']");await expect.poll(()=>fits(first.locator("strong"))).toBe(true);
 for(const lesson of body.chart.four_lessons){const card=target.locator(`[data-lesson="${lesson.lesson}"]`);await expect(card).toContainText("上神："+lesson.upper);await expect(card).toContainText("下神："+lesson.lower);}
 const pane=page.getByRole("region",{name:"四课三传天地盘查阅"});for(const [i,v] of body.chart.transmissions.entries())await expect(pane.locator(`[data-transmission="${i+1}"]`)).toContainText(v);
 await expect(pane.locator("[data-earth]")).toHaveCount(12);expect(posts).toBe(1);await page.screenshot({path:info.outputPath("actual-liuren-chart-jump.png"),animations:"disabled"});
});
