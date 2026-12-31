import {test,expect,type Page,type Locator} from "@playwright/test";
import {effectiveContrast} from "./fixtures/effective-contrast";
const API="**/api/v1/public/execute";
const BIT="100010", MASK=[1,3,6];
const names=["original","change","opposite","inverse","nuclear"] as const;
const labels=["初爻","二爻","三爻","四爻","五爻","上爻"];
// Synthetic transport fixture, not authentic knowledge or calculation evidence.
const base={original:"100010",change:"001011",opposite:"011101",inverse:"010001",nuclear:"000001"};
function response(moving:number[]=MASK){
 const rows={...base,change:moving.length===0?BIT:moving.length===6?"011101":base.change};
 const chart=Object.fromEntries(names.map((k,i)=>[k,{number:i+1,name:"合成卦名"+i,binary:rows[k],upper:"合成上卦",lower:"合成下卦"}]));
 return {domain:"yijing",variant:"bottom-up-six-lines-v1",mode:"production",deterministic:true,chart,evidence:{},rule_matches:[],trace:[],warnings:[],limitations:[],explanation_status:"disabled",explanation:null};
}
const figure=(page:Page)=>page.getByRole("figure",{name:"本次返回的卦象图"});
async function submit(page:Page, mask:number[]=MASK){await page.goto("/yijing");await page.locator("#field-hexagram").selectOption("屯");await page.locator("#field-line").selectOption(mask.length===0?"全卦":"多动爻（自选）");if(mask.length)for(const n of [...mask].reverse())await page.getByRole("group",{name:"多动爻选择"}).getByRole("checkbox",{name:labels[n-1],exact:true}).check();await page.getByRole("button",{name:"确认资料",exact:true}).click();await expect(figure(page)).toBeVisible();}
async function assertDrawing(v:Locator,chart:ReturnType<typeof response>["chart"],mask:number[]){
 for(const key of names){const card=v.locator(`[data-hex=${key}]`),data=chart[key];await expect(card).toContainText(data.name);await expect(card).toContainText(`第${data.number}卦`);await expect(card).toContainText(data.upper);await expect(card).toContainText(data.lower);
  const lines=card.locator("[data-line]");await expect(lines).toHaveCount(6);expect(await lines.evaluateAll(rows=>rows.map(r=>Number(r.getAttribute("data-line"))))).toEqual([6,5,4,3,2,1]);
  for(let n=1;n<=6;n++){const line=card.locator(`[data-line='${n}']`);await expect(line).toHaveAttribute("data-bit",data.binary[n-1]);await expect(line.locator(".yj-hex-ink i")).toHaveCount(data.binary[n-1]==="1"?1:2);await expect(line.locator(".yj-hex-moving")).toHaveText((key==="original"||key==="change")&&mask.includes(n)?"动":"");}
  const top=await card.locator('[data-line="6"]').boundingBox(),bottom=await card.locator('[data-line="1"]').boundingBox();expect(top!.y).toBeLessThan(bottom!.y);await expect(card.getByRole("img")).toHaveAttribute("aria-label",/自下而上/);
 }
}
test("controlled returned six-line glyphs, exact submission and original-before-excerpts on both routes",async({page},ti)=>{
 const calls:any[]=[];await page.route(API,r=>{calls.push(r.request().postDataJSON());return r.fulfill({json:response()})});
 await submit(page);await assertDrawing(figure(page),response().chart,MASK);expect(await figure(page).evaluate(e=>!!(e.compareDocumentPosition(document.querySelector('.yijing-classical-excerpts')!) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
 await page.getByRole("link",{name:"查看完整结果页",exact:true}).click();await assertDrawing(figure(page),response().chart,MASK);
 await page.setViewportSize({width:360,height:844});const jump=page.getByRole('button',{name:'查看本次卦象图'});await jump.click();await expect(figure(page)).toBeFocused();await expect.poll(()=>figure(page).locator('figcaption').evaluate(e=>{const box=e.getBoundingClientRect(),nav=document.querySelector('.report-navigator')?.getBoundingClientRect(),bottom=document.querySelector('.mobile-bottom-nav')?.getBoundingClientRect();return box.top>=Math.max(0,nav?.bottom??0)&&box.bottom<=Math.min(innerHeight,bottom&&bottom.height&&bottom.top>0?bottom.top:innerHeight)})).toBe(true);
 await page.screenshot({path:ti.outputPath("mobile-chart-jump.png")});
 for(const key of names){const heading=figure(page).locator(`[data-hex=${key}] h4`);await heading.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));await expect.poll(()=>heading.evaluate(e=>{const box=e.getBoundingClientRect(),nav=document.querySelector('.report-navigator')?.getBoundingClientRect(),bottom=document.querySelector('.mobile-bottom-nav')?.getBoundingClientRect();return box.top>=Math.max(0,nav?.bottom??0)&&box.bottom<=Math.min(innerHeight,bottom&&bottom.height&&bottom.top>0?bottom.top:innerHeight)})).toBe(true);}

 expect(await figure(page).evaluate(e=>!!(e.compareDocumentPosition(document.querySelector('.yijing-classical-excerpts')!) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
 const tail=figure(page).locator('.yj-hex-legend').last();await tail.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));await expect.poll(()=>tail.evaluate(e=>{const box=e.getBoundingClientRect(),nav=document.querySelector('.report-navigator')?.getBoundingClientRect(),bottom=document.querySelector('.mobile-bottom-nav')?.getBoundingClientRect();return box.top>=Math.max(0,nav?.bottom??0)&&box.bottom<=Math.min(innerHeight,bottom&&bottom.height&&bottom.top>0?bottom.top:innerHeight)})).toBe(true);
 await page.screenshot({path:ti.outputPath("mobile-chart-tail.png")});
 expect(calls).toHaveLength(2);expect(calls[0]).toEqual(calls[1]);expect(calls[0].input).toEqual({bits:BIT,changing_lines:MASK});
});
test("controlled zero, full, malformed and mismatched results never invent a missing glyph",async({page})=>{
 let mode="normal";await page.route(API,r=>{const body=r.request().postDataJSON(), res=response(body.input.changing_lines) as any;switch(mode){case "wrong-original":res.chart.original.binary="111111";break;case "wrong-change":res.chart.change.binary="111111";break;case "missing-change":delete res.chart.change;break;case "missing-other":delete res.chart.inverse;res.chart.opposite.binary="010";break;case "bad-number":res.chart.original.number=0;break;case "bad-variant":res.variant="unregistered";break;case "bad-request":return r.fulfill({status:503,json:{}});}return r.fulfill({json:res})});
 for(const mask of [[],[1,2,3,4,5,6]]){await page.goto(`/yijing/result?bits=${BIT}&changing_lines=${mask.join(',')}`);await assertDrawing(figure(page),response(mask).chart,mask);}
 for(mode of ["wrong-original","wrong-change","bad-number","bad-variant"]){await page.goto(`/yijing/result?bits=${BIT}&changing_lines=${MASK.join(',')}`);await expect(figure(page).getByRole("note")).toContainText("暂不绘制卦象图");await expect(figure(page).locator("[data-line]")).toHaveCount(0);}
 mode="missing-change";await page.goto(`/yijing/result?bits=${BIT}&changing_lines=${MASK.join(',')}`);await expect(figure(page).locator('[data-hex="change"]')).toContainText("暂不绘制");await expect(figure(page).locator('[data-line]')).toHaveCount(24);await expect(figure(page)).toContainText("暂不标示动爻");await expect(figure(page).locator('.yj-hex-moving')).toHaveText(Array(24).fill(''));
 mode="missing-other";await page.goto(`/yijing/result?bits=${BIT}&changing_lines=${MASK.join(',')}`);await expect(figure(page).locator('[data-hex="inverse"]')).toContainText("暂不绘制");await expect(figure(page).locator('[data-hex="opposite"]')).toContainText("暂不绘制");await expect(figure(page).locator('[data-line]')).toHaveCount(18);
 mode="bad-request";await page.goto(`/yijing/result?bits=${BIT}&changing_lines=${MASK.join(',')}`);await expect(page.getByRole("alert")).toBeVisible();await expect(figure(page)).toHaveCount(0);
});
test("controlled two themes and five screen widths on entry/full result; no stale diagram after editing",async({page},ti)=>{
 const calls:any[]=[];await page.route(API,r=>{calls.push(r.request().postDataJSON());return r.fulfill({json:response()})});
 for(const theme of ["night","paper"]){await page.addInitScript(t=>localStorage.setItem("tianji.theme",t),theme);await submit(page);for(const path of ["entry","detail"]){if(path==="detail")await page.getByRole("link",{name:"查看完整结果页",exact:true}).click();const v=figure(page);await expect(v).toBeVisible();await expect(page.locator("html")).toHaveAttribute("data-theme",theme);const text=await v.innerText();for(const width of [320,360,390,768,1440]){await page.setViewportSize({width,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(await v.evaluate(e=>e.scrollWidth<=e.clientWidth)).toBe(true);expect(await v.innerText()).toBe(text);const c=await effectiveContrast(v.locator(".yj-hex-ink").first());const t=await effectiveContrast(v.locator(".yj-hex-name").first());const paint=await v.locator(".yj-hex-ink i").first().evaluate(e=>[getComputedStyle(e).backgroundColor,getComputedStyle(e).color]);expect(paint[0]).toEqual(paint[1]);expect(c.ratio).toBeGreaterThanOrEqual(3);expect(t.ratio).toBeGreaterThanOrEqual(4.5);console.log("CONTRAST",JSON.stringify({path,theme,width,graphic:c.ratio,text:t.ratio}));if(width===360||width===1440)await v.screenshot({path:ti.outputPath(`yijing-${path}-${theme}-${width}.png`)});}}}
 expect(calls).toHaveLength(4);await submit(page);await page.locator("#field-hexagram").selectOption("乾");await expect(figure(page)).toHaveCount(0);
});
