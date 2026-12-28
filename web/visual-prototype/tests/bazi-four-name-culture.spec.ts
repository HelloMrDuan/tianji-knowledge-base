import {expect,test,type Page} from "@playwright/test";

// Controlled UI contract tests only. All quotation strings below are synthetic,
// not the admitted private source text; the live spec verifies actual responses.
const LOOKUP="/api/v1/bazi/four-name-culture";
const scope="仅《三命通会》卷五印、食、官、财四类传统名目的历史解释；不提供个人测算、现代性别关系判断、吉凶或完整十神规则。";
const names={印:"印綬",食:"食神",官:"官煞",財:"妻財"} as const;
type Key=keyof typeof names;
const keys=Object.keys(names) as Key[];
function fixture(key:Key){
  return {status:"reviewed_culture_lookup",scope,key,historical_name:names[key],
    gloss:"本句仅为界面受控测试说明，不是古籍原文。",
    edition_note:"测试模拟两版来源，不表示真实文献。",
    editions:["国图明万历刻本","哈佛燕京约1735补刊本"].map((edition,j)=>({
      edition,chapter:"卷五·論古人立印食官財名義",locator:"PDF 3R 正文右起第"+(j+1)+"栏",
      text:j?"模拟书影乙":"模拟书影甲",grade:"C",
    })),ai_enabled:false};
}
const panel=(p:Page)=>p.locator("#bazi-four-name-culture");
const field=(p:Page)=>p.getByLabel("名目",{exact:true});
const button=(p:Page)=>p.getByRole("button",{name:"查阅名义",exact:true});
const result=(p:Page)=>p.getByRole("region",{name:"印食官财原典结果"});
async function open(page:Page){
 await page.goto("/bazi-profile");
 await expect(panel(page)).not.toHaveAttribute("open","");
 await panel(page).locator("summary").click();
 await expect(field(page)).toHaveValue("");
 await expect(button(page)).toBeDisabled();
}
test("controlled: all four names explicitly selected; only name submitted; previous result cleared",async({page})=>{
 const submissions:unknown[]=[];const unrelated:string[]=[];
 await page.addInitScript(()=>localStorage.setItem("tianji.profile.birth.v1",JSON.stringify({calendarType:"solar",year:2000,month:1,day:7,isLeapMonth:false,time:"12:00",timeUnknown:false,region:"中国大陆"})));
 page.on("request",r=>{if(r.url().includes("/api/v1/")&&r.method()==="POST"&&!r.url().endsWith(LOOKUP))unrelated.push(r.url())});
 await page.route("**"+LOOKUP,r=>{const body=r.request().postDataJSON();submissions.push(body);return r.fulfill({json:fixture(body.name)})});
 await open(page);
 for(const key of keys){
   await field(page).selectOption(key);
   await expect(result(page)).toHaveCount(0);
   await button(page).click();
   await expect(result(page)).toContainText(names[key]);
   await expect(result(page).locator("article")).toHaveCount(2);
   await expect(result(page)).toContainText("C级");
 }
 expect(submissions).toEqual(keys.map(name=>({name})));
 expect(unrelated).toEqual([]);
});
test("controlled: malformed, missing source and unauthorized AI responses are not displayed",async({page})=>{
 let mode=0;
 await page.route("**"+LOOKUP,r=>{
   const key=r.request().postDataJSON().name as Key;const data=fixture(key);
   if(mode===0)return r.fulfill({status:503,json:{detail:"source missing"}});
   if(mode===1)return r.fulfill({json:{...data,ai_enabled:true}});
   if(mode===2)return r.fulfill({json:{...data,key:"財"}});
   if(mode===3)return r.fulfill({json:{...data,editions:[data.editions[0],data.editions[0]]}});
   return r.fulfill({json:{...data,editions:data.editions.map(x=>({...x,locator:"internal/source/path"}))}});
 });
 await open(page);await field(page).selectOption("印");
 for(mode=0;mode<5;mode++){
   await button(page).click();
   await expect(panel(page).getByRole("alert")).toContainText("暂无法核验");
   await expect(result(page)).toHaveCount(0);
   await expect(button(page)).toBeEnabled();
 }
});
test("controlled: late reply cannot overwrite a new choice",async({page})=>{
 let release!:()=>void;const pending=new Promise<void>(r=>{release=r});
 let seen=false;
 await page.route("**"+LOOKUP,async r=>{
   const key=r.request().postDataJSON().name as Key;
   if(key==="印"){seen=true;await pending;}
   return r.fulfill({json:fixture(key)});
 });
 await open(page);await field(page).selectOption("印");await button(page).click();
 await expect.poll(()=>seen).toBe(true);
 await field(page).selectOption("官");await button(page).click();
 await expect(result(page)).toContainText("官煞");
 const late=page.waitForResponse(r=>r.url().endsWith(LOOKUP)&&r.request().method()==="POST"&&r.request().postDataJSON().name==="印");
 release();await late;
 await expect(result(page)).not.toContainText("印綬");
 await expect(result(page)).toContainText("官煞");
});
for(const theme of ["night","paper"])test("controlled: four-name mobile and desktop readability "+theme,async({page})=>{
 await page.addInitScript(t=>localStorage.setItem("tianji.theme",t),theme);
 await page.route("**"+LOOKUP,r=>r.fulfill({json:fixture(r.request().postDataJSON().name)}));
 for(const width of [320,390,1280]){
  await page.setViewportSize({width,height:844});await open(page);
  await expect(page.locator("html")).toHaveAttribute("data-theme",theme);
  for(const el of [panel(page).locator("summary"),field(page),button(page)]){
   const b=(await el.boundingBox())!;expect(b.height).toBeGreaterThanOrEqual(44);
   expect(b.x).toBeGreaterThanOrEqual(0);expect(b.x+b.width).toBeLessThanOrEqual(width+1);
  }
  await field(page).selectOption("財");await button(page).click();
  await expect(result(page).locator("article")).toHaveCount(2);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
 }
});
