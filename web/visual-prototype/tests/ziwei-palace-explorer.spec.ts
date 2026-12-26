import { expect, test } from "@playwright/test";
const ZIWEI_WARNING="C类型；四化实施D口径";
const fixture = {
  domain: "ziwei",
  variant: "quanshu-lunar-iztro-mutagen-v1",
  mode: "production",
  deterministic: true,
  chart: {
    life_palace: "子",
    body_palace: "戌",
    life_ganzhi: "庚子",
    bureau: { element: "土", number: 5 },
    palaces: {
      命宫: "子", 兄弟: "亥", 夫妻: "戌", 子女: "酉", 财帛: "申", 疾厄: "未",
      迁移: "午", 仆役: "巳", 官禄: "辰", 田宅: "卯", 福德: "寅", 父母: "丑",
    },
    major_stars: {
      紫微: "亥", 天机: "戌", 太阳: "申", 武曲: "未", 天同: "午", 廉贞: "卯",
      天府: "巳", 太阴: "午", 贪狼: "未", 巨门: "申", 天相: "酉", 天梁: "戌",
      七杀: "亥", 破军: "卯",
    },
    auxiliary_stars: {
      左辅: "未", 右弼: "未", 文昌: "巳", 文曲: "酉", 禄存: "巳",
      擎羊: "午", 陀罗: "辰", 天马: "寅", 地劫: "辰", 天空: "午",
    },
    auxiliary_variant: "quanshu-kongjie-tiankong-v1",
    four_transformations: { 化禄: "天同", 化权: "天机", 化科: "文昌", 化忌: "廉贞" },
    mutagen_variant: "iztro-default-v2",
    mutagen_evidence: "D implementation table; classical types are C; 壬府/辅 unresolved",
    input_scope: "显式非闰月农历；年干支由调用方按约定年界提供；无大限流年或庙旺吉凶",
  },
  rule_matches: [],
  trace: [],
  evidence: {},
  warnings: [ZIWEI_WARNING],
  limitations: ["非闰月农历输入的基本安星链；年界与换日由调用方明确提供。"],
  explanation: null,
  explanation_status: "disabled",
  calendar: {
    local_datetime: "1996-05-18T09:30:00+08:00",
    solar_term: "立夏",
    year_ganzhi: "丙子",
    month_ganzhi: "癸巳",
    day_ganzhi: "乙卯",
    hour_ganzhi: "辛巳",
    day_boundary: "midnight",
    calendar_provider: "lunar-python==1.4.8",
    lunar_year: 1996,
    lunar_month: 4,
    lunar_day: 2,
    tz_name: "Asia/Shanghai",
    ziwei_year_boundary: "lunar-new-year",
  },
};

test("twelve palace grouping reads the returned stars, both pages, no additional request",async({page})=>{
 const requests: unknown[]=[];
 await page.route("**/api/v1/public/execute",r=>{
  const req=r.request().postDataJSON();requests.push(req);
  const payload=structuredClone(fixture) as any;
  if(req.input.value.startsWith("1996")) payload.evidence={
    E01:{classic_title:"合成C级来源",original_text:"合成C级短引",evidence_level:"C"},
    E02:{classic_title:"合成D级来源",original_text:"不应当作已审C",evidence_level:"D"},
    E03:{classic_title:"缺短引",evidence_level:"C"}
  };
  // Same fixture's maps, relocate the separate body marker only in the second birth input.
  if(req.input.value.startsWith("1999")) payload.chart.body_palace=payload.chart.life_palace;
  return r.fulfill({json:payload});
 });
 const input={value:"1996-05-18T09:30:00+08:00",year_boundary:"lunar-new-year"};
 await page.goto("/ziwei");
 await page.locator("#field-date").fill("1996-05-18");
 await page.locator("#field-time").fill("09:30");
 await page.locator('form button[type="submit"]').first().click();
 const panel=page.getByRole("region",{name:"十二宫查阅"});
 await expect(panel).toBeVisible();
 await expect(panel.locator("[data-palace]")).toHaveCount(12);
 await expect(panel).toContainText("12宫；主星 14；辅星 10");
 for(const [name,branch] of Object.entries(fixture.chart.palaces)){
  const cell=panel.getByRole("button",{name:"查阅"+name,exact:true});
  await expect(cell).toHaveAttribute("data-branch",branch);
  for(const [star,location] of Object.entries(fixture.chart.major_stars)) {
   if(location===branch)await expect(cell).toContainText(star);
  }
  for(const [star,location] of Object.entries(fixture.chart.auxiliary_stars)) {
   if(location===branch)await expect(cell).toContainText(star);
  }
  await cell.click();
  await expect(panel.getByRole("region",{name:"所选宫位星曜"})).toContainText(name+" · "+branch);
 }
 await panel.getByRole("button",{name:"查阅夫妻"}).click();
 await expect(panel.getByRole("region",{name:"所选宫位星曜"})).toContainText("化权→天机");
 await expect(panel.getByRole("region",{name:"所选宫位星曜"})).toContainText("D级实施口径");
 await panel.locator("summary").click();
 await expect(panel.locator(".ziwei-palace-source blockquote")).toHaveCount(1);
 await expect(panel.locator(".ziwei-palace-source blockquote")).toContainText("合成C级短引");
 await expect(panel).not.toContainText("不应当作已审C");
 expect(requests).toHaveLength(1);
 await page.getByRole("link",{name:"查看完整结果页",exact:true}).click();
 await expect(panel.locator("[data-palace]")).toHaveCount(12);expect(requests).toHaveLength(2);
 await page.goto("/ziwei/result?value="+encodeURIComponent("1999-02-16T00:00:00+08:00")+"&year_boundary=lunar-new-year");
 await expect(panel.getByRole("button",{name:"查阅命宫"})).toContainText("命宫 身宫");
 await panel.locator("summary").click();await expect(panel).toContainText("本次响应未返回可核验的C级短引");
 for(const width of [360,390,1280]) {await page.setViewportSize({width,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);}
 expect(requests).toHaveLength(3);
});

test("malformed or incomplete star maps never invent empty palaces",async({page})=>{
 let mode=0;
 await page.route("**/api/v1/public/execute",r=>{
  const payload=structuredClone(fixture) as any;
  if(mode===0)delete payload.chart.major_stars.紫微;
  else payload.chart.palaces["兄弟"]=payload.chart.palaces["夫妻"];
  return r.fulfill({json:payload});
 });
 const href="/ziwei/result?value="+encodeURIComponent("1996-05-18T09:30:00+08:00")+"&year_boundary=lunar-new-year";
 await page.goto(href);const panel=page.getByRole("region",{name:"十二宫查阅"});
 await expect(panel.locator("[data-palace]")).toHaveCount(12);
 await expect(panel).toContainText("主星资料未完整返回");
 await expect(panel).not.toContainText("本次已返回的主星中未见落此宫");
 mode=1;await page.goto(href);await expect(panel).toContainText("资料不完整，暂不组合宫位与星曜");
 await expect(panel.locator("[data-palace]")).toHaveCount(0);
});

test("real evidence DOM preserves whitespace, exact binding and visibility", async ({page}) => {
 const {matchesZiweiEvidence}=await import("../../../scripts/trusted_daily/ziwei_evidence_assertion.mjs");
 const rows = [
  {classic_title:"合成  来源\n甲",original_text:"第一行\n第二行\t  末尾",evidence_level:"C"},
  {title:"合成\t乙",quote:"  原始  短引\n续行  ",evidence_level:"C"},
 ];
 await page.route("**/api/v1/public/execute",r=>r.fulfill({json:{...fixture,evidence:{E01:rows[0],E02:rows[1]}}}));
 await page.goto("/ziwei/result?value="+encodeURIComponent("1996-05-18T09:30:00+08:00")+"&year_boundary=lunar-new-year");
 const panel=page.getByRole("region",{name:"十二宫查阅"});
 await panel.locator("summary").click();
 const blocks=panel.locator(".ziwei-palace-source blockquote");
 await expect(blocks).toHaveCount(2);
 for(const [i,row] of rows.entries())expect(await matchesZiweiEvidence(blocks.nth(i),row)).toBe(true);
 // Old aggregate substring gate actually fails when Chromium collapses whitespace.
 expect((await blocks.nth(0).innerText()).includes(rows[0].original_text!)).toBe(false);
 expect(await matchesZiweiEvidence(blocks.nth(0),rows[1])).toBe(false);
 const p=blocks.nth(0).locator("p");
 await p.evaluate(el=>{el.textContent="第一行 第二行  末尾";});
 expect(await matchesZiweiEvidence(blocks.nth(0),rows[0])).toBe(false);
 await p.evaluate((el,raw)=>{el.textContent=raw;el.style.visibility="hidden";},rows[0].original_text!);
 expect(await matchesZiweiEvidence(blocks.nth(0),rows[0])).toBe(false);
});
