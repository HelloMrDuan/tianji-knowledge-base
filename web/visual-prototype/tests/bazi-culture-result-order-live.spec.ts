import {expect,test} from "@playwright/test";

// Live sealed application: no intercepted API response, no real personal data.
for (const [theme,width] of [["night",360],["paper",1440]] as const) {
 test(`real Bazi result precedes independent source shelf (${theme}/${width})`,async({page})=>{
   await page.setViewportSize({width,height:width===360?800:900});
   await page.addInitScript(t=>localStorage.setItem("tianji.theme",t),theme);
   const posts:{path:string,body:unknown}[]=[];const replies:{path:string,status:number}[]=[];const errors:string[]=[];
   page.on("request",r=>{if(r.method()==="POST"&&r.url().includes("/api/v1/"))posts.push({path:new URL(r.url()).pathname,body:r.postDataJSON()})});
   page.on("pageerror",e=>errors.push(String(e)));
   page.on("response",r=>{if(r.request().method()==="POST"&&r.url().includes("/api/v1/"))replies.push({path:new URL(r.url()).pathname,status:r.status()})});
   await page.goto("/bazi-profile");
   await expect(page.locator(".bazi-empty")).toBeVisible();
   expect(posts).toHaveLength(0);
   await page.getByRole("button",{name:"填入示例",exact:true}).click();
   await page.getByRole("button",{name:"生成基础档案",exact:true}).click();
   const result=page.locator(".bazi-live-result");
   await expect(result.getByRole("table",{name:"四柱基础速览"})).toBeVisible();
   // Existing lookup panel present in both versions: old placement fails the actual DOM order.
   const independent=page.locator("#bazi-culture-lookup");
   expect(await independent.evaluate(e=>!!(document.querySelector(".bazi-live-result")!.compareDocumentPosition(e)&Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
   const actualCells=await result.getByRole("table",{name:"四柱基础速览"}).innerText();
   await expect.poll(()=>replies).toEqual([{path:"/api/v1/public/execute",status:200},{path:"/api/v1/scenarios/public",status:200}]);
   await expect(page.getByRole("button",{name:"生成基础档案",exact:true})).toBeEnabled();
   const profileRequests=posts.slice();
   expect(profileRequests.map(p=>p.path)).toEqual(["/api/v1/public/execute","/api/v1/scenarios/public"]);
   const jump=page.getByRole("link",{name:"独立查阅干支与十神原典"});
   await expect(jump).toHaveAttribute("href","#bazi-classical-library");
   await jump.focus(); await page.keyboard.press("Enter");
   await expect(page).toHaveURL(/#bazi-classical-library$/);
   const section=page.getByRole("region",{name:"传统原典查阅"});
   await expect(section.getByRole("heading",{name:"传统原典查阅"})).toBeInViewport();
   expect(posts).toEqual(profileRequests);
   await independent.locator("summary").click();
   await independent.getByLabel("干支",{exact:true}).selectOption("甲子");
   const pending=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/bazi/cultural-lookup"&&r.request().method()==="POST");
   await independent.getByRole("button",{name:"查阅典籍"}).click();
   const reply=await pending;expect(reply.status()).toBe(200);
   await expect(independent.getByRole("region",{name:"传统干支查阅结果"})).toContainText("甲子");
   expect(posts[posts.length-1]).toEqual({path:"/api/v1/bazi/cultural-lookup",body:{ganzhi:"甲子"}});
   expect(posts.slice(0,-1)).toEqual(profileRequests);
   expect(await result.getByRole("table",{name:"四柱基础速览"}).innerText()).toBe(actualCells);
   expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
   expect(errors).toEqual([]);
 });
}
