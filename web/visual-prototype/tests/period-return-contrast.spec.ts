/** Recorded response UI replay, not new calculation. WCAG text contrast against
 * every concrete gradient endpoint or solid background on the return cards.
 */
import { expect,test } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here=path.dirname(fileURLToPath(import.meta.url));
const load=(n:string)=>JSON.parse(readFileSync(path.join(here,"fixtures","dual-layer-fortune-"+n+".json"),"utf8"));
for(const theme of ["night","paper"]){
 for(const row of [
  {id:"daily",card:".daily-return",url:"/daily-structure"},
  {id:"weekly",card:".period-return",url:"/weekly-structure",label:"本周参考日期",value:"2026-10-04"},
  {id:"monthly",card:".period-return",url:"/monthly-structure",label:"查看月份",value:"2026-10"}
 ]){
  test(`${theme} ${row.id} return card readable at both mobile and desktop sizes`,async({page})=>{
   await page.addInitScript(t=>localStorage.setItem("tianji.theme",t),theme);
   await page.route("**/api/v1/ai/status",r=>r.fulfill({json:{api_version:"v1",ai_enabled:false,vendor_available:false,vendors:[]}}));
   const fixture=load(row.id);
   await page.route("**/api/v1/scenarios/public",r=>{
    if(row.id==="daily")expect(r.request().postDataJSON().input.target_date).toBe(fixture.result.target_day.date);
    return r.fulfill({json:fixture});
   });
   await page.goto(row.url);
   if(row.label){
    await page.getByLabel("出生日期").fill("2000-01-07");await page.getByLabel("出生时间").fill("12:00");await page.getByLabel(row.label).fill(row.value!);
   }else await page.getByRole("button",{name:"填入示例"}).click();
   if(row.id==="daily")await page.getByLabel("查看日期").fill(fixture.result.target_day.date);
   await page.locator('form button[type="submit"]').click();
   const card=page.locator(row.card);await expect(card).toBeVisible();
   await expect(page.locator("html")).toHaveAttribute("data-theme",theme);
   for(const width of [360,390,1280]){
    await page.setViewportSize({width,height:844});
    const result=await card.locator(".eyebrow,h2,p,a").evaluateAll(nodes=>{
     const rgb=(s:string)=>Array.from(s.matchAll(/rgba?\((\d+(?:\.\d+)?)[,\s]+(\d+(?:\.\d+)?)[,\s]+(\d+(?:\.\d+)?)(?:[,\s/]+(\d+(?:\.\d+)?))?\)/g),m=>[+m[1],+m[2],+m[3],m[4]===undefined?1:+m[4]]);
     const lum=(rgb:number[])=>rgb.slice(0,3).map(v=>v/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
     const ratio=(a:number[],b:number[])=>{const x=lum(a),y=lum(b);return(Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
     return nodes.map(n=>{
      const color=rgb(getComputedStyle(n).color)[0];let bgs:number[][]=[];
      for(let el:Element|null=n;el&&!bgs.length;el=el.parentElement){
       const s=getComputedStyle(el);bgs=rgb(s.backgroundImage).filter(c=>c[3]===1);
       if(!bgs.length)bgs=rgb(s.backgroundColor).filter(c=>c[3]===1);
      }
      return {tag:n.tagName,kind:n.classList.contains("eyebrow")?"eyebrow":n.className||n.tagName,ratio:color&&bgs.length?Math.min(...bgs.map(bg=>ratio(color,bg))):0,foreground:getComputedStyle(n).color,backgrounds:bgs};
     });
    });
    console.log("CONTRAST",theme,row.id,width,JSON.stringify(result));
    expect(result.length).toBeGreaterThanOrEqual(7);
    for(const item of result)expect.soft(item.ratio,`${theme} ${row.id} ${item.kind}`).toBeGreaterThanOrEqual(4.5);
    expect(await card.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
   }
  });
 }
}
