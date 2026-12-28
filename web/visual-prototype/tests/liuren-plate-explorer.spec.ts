import { expect,test } from "@playwright/test";
const branches=[..."子丑寅卯辰巳午未申酉戌亥"];
function fixture(repeated=false){
 const sky=Object.fromEntries(branches.map((v,i)=>[v,branches[(i+(repeated?11:0))%12]]));
 return {domain:"liuren",variant:"daquan-nine-methods-lodged-stems-v1",mode:"production",deterministic:true,
 chart:{month_general:{name:"登明",branch:"亥",terms:["雨水"]},method:repeated?"八专":"伏吟",sky_plate:sky,
 four_lessons:repeated?[{lesson:1,upper:"午",lower:"丁"},{lesson:2,upper:"巳",lower:"午"},{lesson:3,upper:"午",lower:"未"},{lesson:4,upper:"巳",lower:"午"}]:[{lesson:1,upper:"寅",lower:"甲"},{lesson:2,upper:"寅",lower:"寅"},{lesson:3,upper:"子",lower:"子"},{lesson:4,upper:"子",lower:"子"}],
 transmissions:repeated?["卯","午","午"]:["寅","巳","申"],limitations:["天将未实现：不含天将（贵人）排布"]},
 evidence:{E01:{classic_title:"合成C来源",original_text:"合成C短引",evidence_level:"C"},E02:{classic_title:"测试D来源",original_text:"不能作为已审C",evidence_level:"D"}},rule_matches:[],trace:[],warnings:[],limitations:["非预测"],explanation_status:"disabled"};
}
test("four lessons and each transmission locate the exact returned sky branch, preserve duplicate transmissions",async({page})=>{
 const requests:any[]=[];
 await page.route("**/api/v1/public/execute",r=>{const body=r.request().postDataJSON();requests.push(body);return r.fulfill({json:fixture(body.input.value.startsWith("2021"))});});
 await page.goto("/liuren");
 await page.locator("#field-date").fill("2021-02-28");await page.locator("#field-time").fill("00:30");
 await page.locator('form button[type="submit"]').first().click();
 const pane=page.getByRole("region",{name:"四课三传天地盘查阅"});
 await expect(pane.locator("[data-lesson]")).toHaveCount(4);await expect(pane.locator("[data-transmission]")).toHaveCount(3);await expect(pane.locator("[data-earth]")).toHaveCount(12);
 const f=fixture(true).chart;
 for(const [earth,sky] of Object.entries(f.sky_plate))await expect(pane.getByRole("button",{name:"查阅地盘"+earth,exact:true})).toHaveAttribute("data-sky",sky);
 for(const [i,l] of f.four_lessons.entries()){
  const button=pane.locator("[data-lesson='"+(i+1)+"']");await expect(button).toContainText("上神："+l.upper);await expect(button).toContainText("下神："+l.lower);
  await button.click();const earth=Object.keys(f.sky_plate).find(k=>f.sky_plate[k]===l.upper);
  await expect(pane.getByRole("region",{name:"所选天地盘"})).toContainText("地盘 "+earth+" · 天盘 "+l.upper);
 }
 for(const [i,v] of f.transmissions.entries()){
  const card=pane.locator("[data-transmission='"+(i+1)+"']");await card.click();const earth=Object.keys(f.sky_plate).find(k=>f.sky_plate[k]===v);
  await expect(pane.getByRole("region",{name:"所选天地盘"})).toContainText("地盘 "+earth+" · 天盘 "+v);
 }
 await expect(pane.getByRole("region",{name:"所选天地盘"})).toContainText("中传、末传");
 await expect(pane).toContainText("天将未实现");
 await pane.locator("summary").click();await expect(pane.locator("blockquote")).toHaveCount(1);await expect(pane.locator("blockquote")).toContainText("合成C短引");await expect(pane).not.toContainText("不能作为已审C");
 expect(requests).toHaveLength(1);await page.getByRole("link",{name:"查看完整结果页"}).click();await expect(pane.locator("[data-earth]")).toHaveCount(12);expect(requests).toHaveLength(2);
 await page.goto("/liuren/result?value="+encodeURIComponent("2025-02-24T21:30:00+08:00"));await expect(pane).toContainText("伏吟");await pane.getByRole("button",{name:"查阅中传"}).click();
 await expect(pane.getByRole("region",{name:"所选天地盘"})).toContainText("地盘 巳 · 天盘 巳");
 for(const width of [360,390,1280]){await page.setViewportSize({width,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);}
 expect(requests).toHaveLength(3);
});
test("incomplete sky or malformed lessons/transmissions do not fabricate positions",async({page})=>{
 await page.route("**/api/v1/public/execute",r=>{
  const f=fixture() as any;delete f.chart.sky_plate["子"];f.chart.four_lessons[0].lesson=2;f.chart.transmissions[1]="未知";return r.fulfill({json:f});
 });
 await page.goto("/liuren/result?value="+encodeURIComponent("2025-02-24T21:30:00+08:00"));
 const pane=page.getByRole("region",{name:"四课三传天地盘查阅"});await expect(pane).toContainText("本次四课资料未完整返回");await expect(pane).toContainText("本次三传资料未完整返回");await expect(pane).toContainText("本次天地盘资料未完整返回");
 await expect(pane.locator("[data-earth]")).toHaveCount(0);
});

for(const theme of ["night","paper"] as const){
 test("professional source retains literal whitespace and excerpt boundaries ("+theme+")",async({page})=>{
  const quote="合成甲  乙\n合成丙\n丁";
  await page.route("**/api/v1/public/execute",r=>{
   const f=fixture() as any;f.evidence={E01:{classic_title:"合成来源",original_text:quote,evidence_level:"C",classic_title_excerpt:true,original_text_excerpt:true},E02:{classic_title:"不应展示",original_text:"D级合成",evidence_level:"D"}};
   return r.fulfill({json:f});
  });
  await page.goto("/liuren/result?value="+encodeURIComponent("2025-02-24T21:30:00+08:00"));
  if(theme==="paper")await page.getByRole("button",{name:"切换为米白宣纸主题"}).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme",theme);
  const source=page.locator(".liuren-plate-source");await expect(source).toBeVisible();await source.locator("summary").click();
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
