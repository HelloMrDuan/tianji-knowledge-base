import {expect,test} from "@playwright/test";
import {effectiveContrast} from "./fixtures/effective-contrast";
// Trusted sealed application only: no route interception or synthetic response.
for (const domain of ["fengshui","ziwei"] as const){
 test(`real ${domain} entry and full report readable against actual surface`,async({page})=>{
  const posts:{domain:string,status:number}[]=[];const errors:string[]=[];
  page.on("response",r=>{if(r.request().method()==="POST"&&new URL(r.url()).pathname==="/api/v1/public/execute")posts.push({domain:r.request().postDataJSON().domain,status:r.status()})});page.on("pageerror",e=>errors.push(String(e)));
  const response=()=>page.waitForResponse(r=>r.request().method()==="POST"&&new URL(r.url()).pathname==="/api/v1/public/execute");
  for(const theme of ["night","paper"]){
   await page.goto("/"+domain);await page.evaluate(t=>{localStorage.setItem("tianji.theme",t);document.documentElement.dataset.theme=t},theme);
   if(domain==="fengshui") await page.locator("#field-bearing").fill("90");
   else {await page.locator("#field-date").fill("1996-05-18");await page.locator("#field-time").fill("09:30")}
   const rr=response();await page.locator('form button[type="submit"]').first().click();const initial=await rr;expect(initial.status()).toBe(200);const initialBody=await initial.json();
   for(const path of ["entry","detail"]){
    let body=initialBody;
    if(path==="detail"){const rr=response();await page.getByRole("link",{name:"查看完整结果页",exact:true}).click();const resp=await rr;expect(resp.status()).toBe(200);body=await resp.json();expect(body.chart).toEqual(initialBody.chart)}
    const panel=domain==="fengshui"?page.getByRole("figure",{name:"本次返回的二十四山测向方位图"}):page.getByRole("region",{name:"十二宫查阅"});await expect(panel).toBeVisible();
    if(domain==="fengshui"){await expect(panel.locator('[data-angle]')).toHaveAttribute("data-angle",String(body.chart.degrees));await expect(panel).toContainText("本向 "+body.chart.mountain)}else{await expect(panel.locator('[data-palace]')).toHaveCount(12);for(const [name,star] of Object.entries(body.chart.four_transformations)){await expect(panel.locator(`[data-mutagen="${name}"]`)).toContainText(String(star))}}
    for(const width of [360,1440]){await page.setViewportSize({width,height:844});await expect(page.locator("html")).toHaveAttribute("data-theme",theme);
     const targets=domain==="fengshui"?[await effectiveContrast(panel.locator("figcaption")),await effectiveContrast(panel.locator(".compass-cardinal").first(),"fill"),await effectiveContrast(panel.locator(".fengshui-compass-legend strong").first())]:[await effectiveContrast(panel.locator(".ziwei-star-index h4").first()),await effectiveContrast(panel.locator(".ziwei-star-index p").first()),await effectiveContrast(panel.locator("[data-mutagen] strong").first()),await effectiveContrast(panel.locator("[data-palace] strong").first())];
     const minimum=Math.min(...targets.map(t=>t.ratio));console.log("LIVE_CONTRAST",JSON.stringify({domain,path,theme,width,minimum}));expect(minimum).toBeGreaterThanOrEqual(4.5);if(domain==="fengshui")expect((await effectiveContrast(panel.locator(".compass-measurement"),"stroke")).ratio).toBeGreaterThanOrEqual(3);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    }
   }
  }
  expect(posts).toEqual(Array(4).fill({domain,status:200}));expect(errors).toEqual([]);
 });
}
