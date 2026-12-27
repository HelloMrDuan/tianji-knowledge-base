import { expect, test, type Page } from "@playwright/test";

// Controlled UI response tests, distinct from the sealed-runtime real script.
const LOOKUP = "/api/v1/fengshui/bazhai-culture";
const EXEC = "/api/v1/public/execute";
const symbols = ["坎","离","震","巽","乾","坤","艮","兑"];
const scope = "仅两部不同古籍的八卦历史分组名目查阅，不推导住宅、出生、命宅、方位、吉凶或布局。";
function fixture(trigram:string) {
  const east = ["坎","离","震","巽"].includes(trigram);
  return {status:"reviewed_bazhai_culture_lookup",scope,trigram,ai_enabled:false,citations:[
    {work:"八宅明鏡",edition:"清上海掃葉山房合刊",locator:"卷上二十一 · PDF 31",
      label:east?"東四宅":"西四宅",text:east?"坎離震巽東四宅":"乾坤艮兌西四宅",grade:"C",
      context:"本书卷上正文涉及宅、命；这里只抄东／西四宅名称，不据此判断人或住宅。"},
    {work:"新刻東海王先生纂輯陽宅十書",edition:"明萬曆刻本",locator:east?"上卷三十六 · PDF 41":"上卷四十四 · PDF 49",
      label:east?"東四位":"西四位",text:east?"震巽坎離宮為東四位":"乾坤艮兌宮為西四位",grade:"C",
      context:"原书用福元／生人历史名目，并非实际住宅坐向；不同著作不合并为统一宅法判断。"},
  ]};
}
function compassFixture(){
 const north={mountain:"子",element:"水",direction:"北",center_degrees:0,start_degrees:352.5,end_degrees:7.5,wraps_zero:true};
 const south={mountain:"午",element:"火",direction:"南",center_degrees:180,start_degrees:172.5,end_degrees:187.5,wraps_zero:false};
 return {domain:"fengshui",variant:"compass-half-open-explicit-epoch-v1",mode:"production",deterministic:true,
   explanation_status:"disabled",rule_matches:[],trace:[],evidence:{},warnings:[],limitations:[],
   chart:{degrees:0,mountain:"子",opposite:"午",mountain_element:"水",trigram:"坎",trigram_element:"水",sector:north,opposite_sector:south,period:null}};
}
const panel = (page:Page)=>page.locator(".fengshui-bazhai-culture");
const select = (page:Page)=>page.getByLabel("查阅卦名",{exact:true});
const button = (page:Page)=>page.getByRole("button",{name:"查阅两部古籍",exact:true});
const result = (page:Page)=>page.getByRole("region",{name:"八宅历史名目查阅结果"});
async function setup(page:Page) {
  await page.route("**/api/v1/ai/status",r=>r.fulfill({json:{ai_enabled:false,vendor_available:false,vendors:[]}}));
}
async function open(page:Page) {
  await page.goto("/fengshui");
  await expect(panel(page)).not.toHaveAttribute("open","");
  await panel(page).locator("summary").focus();
  await page.keyboard.press("Enter");
  await expect(panel(page)).toHaveAttribute("open","");
  await expect(select(page)).toHaveValue("");
  await expect(button(page)).toBeDisabled();
}
test("all eight explicitly chosen names retain two different historical labels and never use the compass input",async({page})=>{
  const requests:any[]=[];const compass:any[]=[];
  await setup(page);
  await page.route("**"+LOOKUP,r=>{const data=r.request().postDataJSON();requests.push(data);return r.fulfill({json:fixture(data.trigram)});});
  await page.route("**"+EXEC,r=>{compass.push(r.request().postDataJSON());return r.fulfill({json:compassFixture()});});
  await open(page);
  expect(await select(page).locator("option").evaluateAll(options=>options.map(e=>(e as HTMLOptionElement).value))).toEqual(["",...symbols]);
  await expect(select(page).locator('option[value="离"]')).toHaveText("离（離）");
  await expect(select(page).locator('option[value="兑"]')).toHaveText("兑（兌）");
  await page.locator("#field-bearing").fill("135");
  expect(requests).toHaveLength(0);expect(compass).toHaveLength(0);
  const storage=await page.evaluate(()=>[JSON.stringify(localStorage),JSON.stringify(sessionStorage)]);
  for(const [i,s] of symbols.entries()){
    await select(page).selectOption(s);
    await expect(result(page)).toHaveCount(0);
    expect(requests).toHaveLength(i);
    await button(page).click();
    await expect(result(page)).toContainText(s+" · 原文分组名目");
    const expected=fixture(s);
    const cards=result(page).locator("article");
    await expect(cards).toHaveCount(2);
    for(const [j,c] of expected.citations.entries()){
      await expect(cards.nth(j).locator("h4")).toHaveText("《"+c.work+"》");
      await expect(cards.nth(j).locator(".fengshui-bazhai-label")).toHaveText(c.label);
      await expect(cards.nth(j).locator("blockquote")).toHaveText(c.text);
      await expect(cards.nth(j)).toContainText(c.locator+" · C级");
      await expect(cards.nth(j)).toContainText(c.edition);
      await expect(cards.nth(j)).toContainText(c.context);
    }
    await expect(result(page)).toContainText("不推导住宅、出生、命宅、方位、吉凶或布局");
    await expect(page.locator("#field-bearing")).toHaveValue("135");
    expect(requests.at(-1)).toEqual({trigram:s});
    expect(compass).toHaveLength(0);
  }
  expect(requests).toEqual(symbols.map(trigram=>({trigram})));
  expect(await page.evaluate(()=>[JSON.stringify(localStorage),JSON.stringify(sessionStorage)])).toEqual(storage);
  // The existing actual compass request contract and result still operate independently.
  await page.locator("#field-bearing").fill("0");
  await page.locator(".entry-workspace form button[type=submit]").first().click();
  await expect(page.locator(".entry-result")).toContainText("[352.5°, 360°) ∪ [0°, 7.5°)");
  await expect(result(page)).toContainText("兑 · 原文分组名目");
  expect(compass).toHaveLength(1);
  expect(compass[0].input).toEqual({degrees:0});
  expect(requests).toHaveLength(8);
  await select(page).selectOption("坎");await button(page).click();
  await expect(result(page)).toContainText("坎 · 原文分组名目");
  await expect(page.locator(".entry-result")).toContainText("[352.5°, 360°) ∪ [0°, 7.5°)");
  expect(compass).toHaveLength(1);
});

test("missing sources, wrong-topic and tampered responses refuse all result cards",async({page})=>{
  const requests:any[]=[];let mode=-1;
  const variants:Array<(data:any)=>void>=[
    x=>{x.trigram="乾"},x=>{x.scope="错误"},x=>{x.ai_enabled=true},
    x=>{x.citations.pop()},x=>{x.citations[0].label="西四宅"},
    x=>{x.citations[1].text="乾坤艮兌宮為東四位"},
    x=>{x.citations[1].grade="B"},x=>{x.citations[0].locator="/private/data"},
    x=>{x.citations[0].source_id="PRIVATE-ID"},x=>{x.citations[1].work="八宅明鏡"},
    x=>{x.citations.reverse()},
  ];
  await setup(page);
  await page.route("**"+LOOKUP,r=>{const body=r.request().postDataJSON();requests.push(body);const data=fixture(body.trigram);
    if(mode===-1)return r.fulfill({status:503,json:{detail:{code:"runtime_unavailable",message:"internal source"}}});
    variants[mode](data);return r.fulfill({json:data});
  });
  await open(page);
  for(let i=-1;i<variants.length;i++){
    mode=i;
    await select(page).selectOption("坎");
    await button(page).click();
    await expect(panel(page).getByRole("alert")).toContainText("资料核验或服务不可用");
    await expect(result(page)).toHaveCount(0);
    await expect(panel(page)).not.toContainText("PRIVATE-ID");
    await expect(panel(page)).not.toContainText("/private/data");
    await select(page).selectOption("");
    await expect(panel(page).getByRole("alert")).toHaveCount(0);
    await expect(button(page)).toBeDisabled();
  }
  expect(requests).toHaveLength(12);
});

test("late result after selection change or navigation never restores the previous name",async({page})=>{
  let release:()=>void;const held=new Promise<void>(r=>{release=r;});const requests:string[]=[];
  await setup(page);
  await page.route("**"+LOOKUP,async r=>{const s=r.request().postDataJSON().trigram;requests.push(s);if(s==="坎")await held;
    await r.fulfill({json:fixture(s)});});
  await open(page);
  await select(page).selectOption("坎");await button(page).click();
  await expect.poll(()=>requests).toEqual(["坎"]);
  await select(page).selectOption("乾");await expect(result(page)).toHaveCount(0);
  await button(page).click();await expect(result(page)).toContainText("乾 · 原文分组名目");
  const old=page.waitForResponse(r=>new URL(r.url()).pathname===LOOKUP&&r.request().postDataJSON().trigram==="坎");
  release!();await old;
  await page.evaluate(()=>new Promise<void>(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
  await expect(result(page)).toContainText("乾 · 原文分组名目");await expect(result(page)).not.toContainText("坎 · 原文分组名目");
  expect(requests).toEqual(["坎","乾"]);
  await page.goto("/yijing");await expect(panel(page)).toHaveCount(0);
  await open(page);await expect(result(page)).toHaveCount(0);
});

for(const theme of ["night","paper"]) test(`eight-name culture panel is usable at narrow and desktop widths (${theme})`,async({page})=>{
  await page.addInitScript(t=>localStorage.setItem("tianji.theme",t),theme);
  await setup(page);await page.route("**"+LOOKUP,r=>r.fulfill({json:fixture(r.request().postDataJSON().trigram)}));
  for(const width of [320,360,390,1280]){
    await page.setViewportSize({width,height:844});await open(page);
    expect((await panel(page).locator("summary").boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await expect(page.locator("html")).toHaveAttribute("data-theme",theme);
    for(const el of [select(page),button(page)]){
      const g=(await el.boundingBox())!;
      expect(g.height).toBeGreaterThanOrEqual(44);expect(g.width).toBeGreaterThanOrEqual(44);
      expect(g.x).toBeGreaterThanOrEqual(0);expect(g.x+g.width).toBeLessThanOrEqual(width+1);
    }
    await select(page).selectOption("兑");await button(page).click();
    await expect(result(page).locator("article")).toHaveCount(2);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }
});
