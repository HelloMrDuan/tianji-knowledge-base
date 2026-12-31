import { expect, test } from "@playwright/test";
const QIMEN_WARNING="合成警告：既有口径边界";
const qimenFixture = {
  domain: "qimen",
  variant: "qfdk-exact-term-midnight-v2",
  mode: "production",
  deterministic: true,
  chart: {
    dun: "阴",
    bureau: 7,
    yuan: "上元",
    futou_branch: "酉",
    day_ganzhi: "庚戌",
    hour_ganzhi: "辛巳",
    scope: "基础符号盘；不含置闰、超神接气、暗干、格局占断与其他流派。",
    earth_plate: { "7": "戊", "6": "己", "5": "庚", "4": "辛", "3": "壬", "2": "癸", "1": "丁", "9": "丙", "8": "乙" },
    sky_plate: { "9": "丁", "2": "乙", "7": "壬", "6": "辛", "1": "丙", "8": "癸", "3": "戊", "4": "己", "5": "庚" },
    star_positions: { 天蓬: "9", 天任: "2", 天冲: "7", 天辅: "6", 天英: "1", 天禽: "8", 天芮: "8", 天柱: "3", 天心: "4" },
    door_positions: { 休门: "3", 生门: "4", 伤门: "9", 杜门: "2", 景门: "7", 死门: "6", 惊门: "1", 开门: "8" },
    deity_positions: { 六合: "1", 九地: "2", 腾蛇: "3", 值符: "4", 白虎: "6", 玄武: "7", 太阴: "8", 九天: "9" },
    chief_star: { name: "天心", names: ["天心"], origin: "6", palace: "4" },
    chief_door: { name: "开门", palace: "8" },
    center_star_policy: "天禽随天芮同宫（禽芮）；保留所选qfdk转盘约定",
    calendar: {
      solar_term: "秋分",
      day_ganzhi: "庚戌",
      hour_ganzhi: "辛巳",
    },
  },
  rule_matches: [],
  trace: [],
  evidence: {},
  warnings: [QIMEN_WARNING],
  limitations: ["单一精确节气转盘；午夜换日配套五鼠遁时干；天禽寄坤。"],
  explanation: null,
  explanation_status: "disabled",
  calendar: {
    local_datetime: "2026-10-03T09:30:00+08:00",
    solar_term: "秋分",
    year_ganzhi: "丙午",
    month_ganzhi: "丁酉",
    day_ganzhi: "庚戌",
    hour_ganzhi: "辛巳",
    lunar_year: 2026,
    lunar_month: 8,
    lunar_day: 23,
  },
};
const names:Record<string,string>={"4":"巽","9":"离","2":"坤","3":"震","5":"中","7":"兑","8":"艮","1":"坎","6":"乾"};
test("nine palace lookup renders full returned earth sky star door spirit facts on both pages",async({page})=>{
 const requests:any[]=[];
 await page.route("**/api/v1/public/execute",r=>{
  const body=r.request().postDataJSON();requests.push(body);
  const payload=structuredClone(qimenFixture) as any;
  payload.evidence={E01:{classic_title:"合成C来源",original_text:"合成C短引",evidence_level:"C"},E02:{classic_title:"D测试",original_text:"不能混作C",evidence_level:"D"}};
  return r.fulfill({json:payload});
 });
 await page.goto("/qimen");await page.locator("#field-date").fill("2026-10-03");await page.locator("#field-time").fill("09:30");await page.locator('form button[type="submit"]').first().click();
 const panel=page.getByRole("region",{name:"九宫查阅"});
 await expect(panel).toBeVisible();await expect(panel.locator("[data-palace]")).toHaveCount(9);
 await expect(panel).toContainText("地盘 9宫 · 天盘 9宫 · 星 9星/8宫 · 门 8门 · 神 8神");
 expect(await panel.locator("[data-palace]").evaluateAll(nodes=>nodes.map(n=>n.getAttribute("data-palace")))).toEqual(["4","9","2","3","5","7","8","1","6"]);
 const chart=qimenFixture.chart;
 for(const [id, name] of Object.entries(names)){
  const cell=panel.getByRole("button",{name:"查阅"+name+id+"宫",exact:true});
  await expect(cell).toContainText("地盘干："+chart.earth_plate[id as keyof typeof chart.earth_plate]);
  await expect(cell).toContainText("天盘干："+chart.sky_plate[id as keyof typeof chart.sky_plate]);
  for(const [map,kind] of [[chart.star_positions,"星"],[chart.door_positions,"门"],[chart.deity_positions,"神"]] as const){
   const found=Object.entries(map).filter(([,v])=>v===id).map(([k])=>k).join("、");
   await expect(cell).toContainText(kind+"："+(found||"本口径中宫未布"+kind));
  }
  await cell.click();await expect(panel.getByRole("region",{name:"所选九宫资料"})).toContainText(name+" · "+id+"宫");
 }
 await expect(panel.getByRole("button",{name:"查阅艮8宫"})).toContainText("天禽、天芮");
 await expect(panel.getByRole("button",{name:"查阅艮8宫"})).toContainText("值使门");
 await expect(panel.getByRole("button",{name:"查阅巽4宫"})).toContainText("值符星");
 await panel.locator("summary").click();await expect(panel.locator("blockquote")).toHaveCount(1);await expect(panel.locator("blockquote")).toContainText("合成C短引");await expect(panel).not.toContainText("不能混作C");
 expect(requests).toHaveLength(1);
 for(const width of [360,390,1280]){
  await page.setViewportSize({width,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  if(process.env.QIMEN_SYNTHETIC_SCREENSHOT_DIR&&width!==360) await panel.screenshot({path:process.env.QIMEN_SYNTHETIC_SCREENSHOT_DIR+"/qimen-after-home-"+width+".png"});
 }
 await page.getByRole("link",{name:"查看完整结果页",exact:true}).click();
 await expect(panel.locator("[data-palace]")).toHaveCount(9);expect(requests).toHaveLength(2);
 await panel.getByRole("button",{name:"查阅中5宫"}).click();await expect(panel.getByRole("region",{name:"所选九宫资料"})).toContainText("地盘干：庚");await expect(panel.getByRole("region",{name:"所选九宫资料"})).toContainText("天盘干：庚");
 for(const width of [390,1280]){await page.setViewportSize({width,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  if(process.env.QIMEN_SYNTHETIC_SCREENSHOT_DIR)await panel.screenshot({path:process.env.QIMEN_SYNTHETIC_SCREENSHOT_DIR+"/qimen-after-detail-"+width+".png"});
 }
});
test("incomplete or inconsistent plate layers never invent palace contents",async({page})=>{
 await page.route("**/api/v1/public/execute",r=>{
  const f=structuredClone(qimenFixture) as any;delete f.chart.earth_plate["5"];f.chart.star_positions["天禽"]="3";delete f.chart.door_positions["开门"];
  return r.fulfill({json:f});
 });
 await page.goto("/qimen/result?value="+encodeURIComponent("2026-10-03T09:30:00+08:00"));
 const pane=page.getByRole("region",{name:"九宫查阅"});await expect(pane.locator("[data-palace]")).toHaveCount(9);
 await expect(pane).toContainText("地盘资料未完整返回");await expect(pane).toContainText("星资料未完整返回");await expect(pane).toContainText("门资料未完整返回");
 await expect(pane).not.toContainText("本口径中宫未布星");await expect(pane.getByRole("button",{name:"查阅中5宫"})).toContainText("天盘干：庚");
});

for(const theme of ["night","paper"] as const){
 test("professional source retains literal whitespace and excerpt boundaries ("+theme+")",async({page})=>{
  const quote="合成甲  乙\n合成丙\n丁";
  await page.route("**/api/v1/public/execute",r=>{
   const f=structuredClone(qimenFixture) as any;f.evidence={E01:{classic_title:"合成来源",original_text:quote,evidence_level:"C",classic_title_excerpt:true,original_text_excerpt:true},E02:{classic_title:"不应展示",original_text:"D级合成",evidence_level:"D"}};
   return r.fulfill({json:f});
  });
  await page.goto("/qimen/result?value="+encodeURIComponent("2026-10-03T09:30:00+08:00"));
  if(theme==="paper")await page.getByRole("button",{name:"切换为米白宣纸主题"}).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme",theme);
  const source=page.locator(".qimen-palace-source");await expect(source).toBeVisible();await source.locator("summary").click();
  const text=source.locator('blockquote p');await expect(text).toBeVisible();
  expect(await text.textContent()).toBe(quote);
  expect(await text.innerText()).toBe(quote);
  expect(await text.evaluate(el=>getComputedStyle(el).whiteSpace)).toBe("pre-wrap");
  await expect(source.locator("blockquote")).toContainText("书名截取");await expect(source.locator("blockquote")).toContainText("原文截取");await expect(source).not.toContainText("D级合成");
  for(const width of [360,390,1280]){
   await page.setViewportSize({width,height:844});
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }
 });
}

test("mobile real detail opens the existing nine-palace grid without recalculation",async({page})=>{
 let requests=0;
 await page.route("**/api/v1/public/execute",r=>{requests++;return r.fulfill({json:qimenFixture});});
 await page.setViewportSize({width:360,height:844});
 await page.goto("/qimen/result");
 const jump=page.getByRole("button",{name:"查看九宫盘面资料",exact:true});
 await expect(jump).toHaveCount(0);
 expect(requests).toBe(0);
 await page.goto("/qimen/result?value="+encodeURIComponent("2026-10-03T09:30:00+08:00"));
 const fits=async (loc: import("@playwright/test").Locator) => loc.evaluate(e=>{
  const r=e.getBoundingClientRect();const top=e.closest(".dual-layer")?.querySelector(".report-navigator")?.getBoundingClientRect();
  const bottom=document.querySelector(".mobile-bottom-nav")?.getBoundingClientRect();
  return r.top>=Math.max(0,top?.bottom??0) && r.bottom<=Math.min(innerHeight,bottom&&bottom.height&&bottom.top>0?bottom.top:innerHeight) && r.left>=0 && r.right<=innerWidth;
 });
 const core=page.getByTestId("core-interpretation");
 await expect(core).toBeFocused();
 await expect(core.getByRole("heading",{level:2})).toContainText("值符 天心");
 await expect.poll(()=>fits(jump)).toBe(true);
 await expect(jump).toHaveAttribute("aria-controls","professional-current-chart");
 await jump.focus();await page.keyboard.press("Enter");
 const target=page.locator("#professional-current-chart");
 await expect(target).toBeFocused();
 const cell=target.getByRole("button",{name:"查阅巽4宫",exact:true});
 await expect.poll(()=>fits(cell.locator("strong"))).toBe(true);
 await expect(cell).toContainText("地盘干：辛");
 await expect(cell).toContainText("值符星");
 expect(requests).toBe(1);
 await cell.click();
 await expect(page.getByRole("region",{name:"所选九宫资料"})).toContainText("巽 · 4宫");
 expect(requests).toBe(1);
});

test("controlled Qimen chart contrast on both routes and themes",async({page})=>{
 const {effectiveContrast}=await import("./fixtures/effective-contrast");const calls:unknown[]=[];await page.route("**/api/v1/public/execute",r=>{calls.push(r.request().postDataJSON());return r.fulfill({json:qimenFixture})});const rows:{path:string,theme:string,width:number,text:number}[]=[];
 for(const theme of ["night","paper"]){
  await page.addInitScript(t=>localStorage.setItem("tianji.theme",t),theme);await page.goto("/qimen");await page.locator("#field-date").fill("2026-10-03");await page.locator("#field-time").fill("09:30");await page.locator('form button[type="submit"]').first().click();const panel=page.getByRole("region",{name:"九宫查阅"});await expect(panel.locator("[data-palace]")).toHaveCount(9);
  for(const path of ["entry","detail"]){if(path==="detail"){await page.getByRole("link",{name:"查看完整结果页",exact:true}).click();await expect(panel.locator("[data-palace]")).toHaveCount(9)}
   for(const width of [360,1440]){await page.setViewportSize({width,height:844});await expect(page.locator("html")).toHaveAttribute("data-theme",theme);const measurements=await Promise.all([effectiveContrast(panel.getByRole("heading",{name:"本次九宫实盘",exact:true})),effectiveContrast(panel.locator("p").first()),effectiveContrast(panel.locator("[data-palace] strong").first()),effectiveContrast(panel.getByRole("region",{name:"所选九宫资料"}).locator("h4")),effectiveContrast(panel.locator("summary"))]);const row={path,theme,width,text:Math.min(...measurements.map(m=>m.ratio))};console.log("CONTRAST",JSON.stringify(row));rows.push(row);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)}
  }
 }
 expect(calls).toHaveLength(4);expect(rows).toHaveLength(8);for(const r of rows)expect(r.text,JSON.stringify(r)).toBeGreaterThanOrEqual(4.5)
});
