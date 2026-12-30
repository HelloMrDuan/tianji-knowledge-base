import {expect,test,type Page} from "@playwright/test";
// Synthetic contract responses only; the live companion verifies actual sealed excerpts.
const endpoint="/api/v1/bazi/officer-wealth-culture";
const names={正官:"正官",偏官:"偏官",正财:"正財",偏财:"偏財"} as const;
type Name=keyof typeof names;
const scope="仅《三命通会》卷五正官、偏官、正财、偏财四篇传统名目与原典所举天干示例；不提供个人测算、十神完整规则、职业财富预测或吉凶。";
function fixture(key:Name){
 return {status:"reviewed_culture_lookup",scope,key,historical_name:names[key],gloss:"受控测试说明",edition_note:"受控测试，不是原典。",ai_enabled:false,
  editions:["国图明万历刻本","哈佛燕京约1735补刊本"].map((edition,j)=>({edition,chapter:"卷五·論"+names[key],locator:"PDF "+(j+1)+"L，論"+names[key]+"题名后正文首句",text:"甲乙丙",grade:"C"}))};
}
function panel(p:Page){return p.locator("#bazi-officer-wealth-culture")}
async function open(p:Page){await p.goto("/bazi-profile");await panel(p).locator("summary").click();}
function field(p:Page){return panel(p).getByLabel("官财名目",{exact:true})}
function button(p:Page){return panel(p).getByRole("button",{name:"查阅官财名义"})}
function result(p:Page){return panel(p).getByRole("region",{name:"官财正偏原典结果"})}
test("controlled officer wealth sends exactly selected names and renders two labelled editions",async({page})=>{
 const posts:unknown[]=[];await page.route("**"+endpoint,r=>{const body=r.request().postDataJSON();posts.push(body);return r.fulfill({json:fixture(body.name as Name)})});
 await open(page);await expect(button(page)).toBeDisabled();
 for(const name of Object.keys(names) as Name[]){
  await field(page).selectOption(name);await expect(result(page)).toHaveCount(0);await button(page).click();
  await expect(result(page).locator("article")).toHaveCount(2);
  await expect(result(page).locator("h3")).toContainText(name);
  await expect(result(page)).toContainText("甲乙丙");
 }
 expect(posts).toEqual(Object.keys(names).map(name=>({name})));
});
test("controlled officer wealth rejects unavailable and mutated response",async({page})=>{
 const valid=fixture("正官");let mode=0;
 await page.route("**"+endpoint,r=>{
   if(mode===0)return r.fulfill({status:503,json:{detail:"unavailable"}});
   const variants=[{...valid,key:"偏官"},{...valid,ai_enabled:true},{...valid,editions:[valid.editions[0]]},{...valid,editions:valid.editions.map((e,i)=>i?{...e,text:"甲乙丁"}:e)},{...valid,editions:valid.editions.map(e=>({...e,grade:"A"}))}];
   return r.fulfill({json:variants[mode-1]});
 });
 await open(page);await field(page).selectOption("正官");
 for(mode=0;mode<=5;mode++){
   await button(page).click();await expect(panel(page).getByRole("alert")).toContainText("暂无法核验");
   await expect(result(page)).toHaveCount(0);await expect(button(page)).toBeEnabled();
 }
});
test("controlled officer wealth stale result cannot overwrite newer selection",async({page})=>{
 let release!:()=>void;const wait=new Promise<void>(r=>{release=r});let requested=false;
 await page.route("**"+endpoint,async r=>{const name=r.request().postDataJSON().name as Name;if(name==="正官"){requested=true;await wait}await r.fulfill({json:fixture(name)})});
 await open(page);await field(page).selectOption("正官");await button(page).click();await expect.poll(()=>requested).toBeTruthy();
 await field(page).selectOption("偏财");await button(page).click();await expect(result(page).locator("h3")).toContainText("偏财");
 const late=page.waitForResponse(r=>r.url().endsWith(endpoint)&&r.request().postDataJSON().name==="正官");release();await late;
 await expect(result(page).locator("h3")).toContainText("偏财");
});
