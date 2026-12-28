import { test, expect } from "@playwright/test";
const EXEC="/api/v1/public/execute", VALUES=[6,8,8,8,8,8], VALUE="2000-01-07T12:00:00+08:00";
const labels=["初爻","二爻","三爻","四爻","五爻","上爻"];
const ref=(value=VALUE,yao_values=VALUES)=>({domain:"liuyao",variant:"jingfang-eight-palaces-v1",input:{value,yao_values},explain:false,mode:"production"});
function href(value=VALUE,values=VALUES){return "/liuyao/result?"+new URLSearchParams({value,yao_values:values.join(",")});}
function fixture(values:number[]){
 // Synthetic test data only; not a claim about actual knowledge or inference.
 return {domain:"liuyao",variant:"jingfang-eight-palaces-v1",deterministic:true,mode:"production",chart:{
  original:{name:"测试本卦"+values.join(""),number:2,lower:"坤",upper:"坤"},changed:{name:"测试变卦",number:24},palace:{palace:"坤",element:"土",shi:6,ying:3},changing_lines:values.flatMap((v,i)=>[6,9].includes(v)?[i+1]:[]),empty_branches:["戌","亥"],
  lines:values.map((value,i)=>({position:i+1,value,moving:[6,9].includes(value),najia:"甲子",relative:"父母",spirit:"青龙",element:"水",empty:false,month_break:false,changed_najia:"乙丑",changed_relative_to_original_palace:"兄弟"}))
 },calendar:{month_ganzhi:"己丑",day_ganzhi:"甲子"},evidence:{},rule_matches:[],trace:[],warnings:[],limitations:["测试：结构非占断"],explanation:null,explanation_status:"disabled"};
}
async function fillHome(page:import("@playwright/test").Page,date:string,time:string,values:number[]){
 await page.locator("#field-date").fill(date);await page.locator("#field-time").fill(time);
 for(let i=0;i<6;i++)await page.locator("#line-"+i).selectOption(String(values[i]));
}
test("professional form requires six values, sends exact request, renders shared report, detail roundtrip and no static fallback",async({page})=>{
 const requests:any[]=[];let fail=false;
 await page.route("**"+EXEC,async r=>{const body=r.request().postDataJSON();requests.push(body);return r.fulfill({status:fail?503:200,json:fail?{}:fixture(body.input.yao_values)});});
 await page.route("**/api/v1/ai/status",r=>r.fulfill({status:200,json:{ai_enabled:false,vendor_available:false,vendors:[]}}));
 await page.goto("/liuyao");await fillHome(page,"2000-01-07","12:00",VALUES);await page.locator("#field-subject").fill("仅当前页面测试备注");
 await page.locator("#line-5").selectOption("");await page.getByRole("button",{name:"确认资料"}).click();await expect(page.getByRole("alert")).toContainText("全部六个爻值");expect(requests).toHaveLength(0);
 await page.locator("#line-5").selectOption("8");await page.getByRole("button",{name:"确认资料"}).click();
 const report=page.getByLabel("六爻真实计算结果");await expect(report).toBeVisible();await expect(report).toContainText("测试本卦688888");await expect(report.getByLabel("本次排盘输入")).toContainText("6 · 8 · 8 · 8 · 8 · 8");await expect(report.getByLabel("本次排盘输入")).toContainText("2000-01-07 12:00");expect(requests).toEqual([ref()]);
 await expect(page.getByLabel("输入资料摘要")).toHaveCount(0);await expect(report.locator("#liuyao-line-details article")).toHaveCount(6);await expect(report.locator("#liuyao-line-details article").first()).toContainText("本爻 阴 → 变爻 阳");
 for(const width of [360,390,1280]){await page.setViewportSize({width,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);}
 const link=page.getByRole("link",{name:"查看完整结果页"});await expect(link).toHaveAttribute("href",href());expect((await link.getAttribute("href"))!.includes("备注")).toBe(false);
 await link.click();await expect(report).toContainText("测试本卦688888");await expect(report).not.toContainText("仅当前页面测试备注");expect(requests).toEqual([ref(),ref()]);
 for(const bad of ["/liuyao/result?value=bad","/liuyao/result?value="+encodeURIComponent(VALUE)+"&yao_values=6,8,8,8,8,5",href("2000-02-30T12:00:00+08:00"),href().replace("%2B08%3A00","%2B09%3A00"),href()+"&value=duplicate",href()+"&subject=private"]){
  await page.goto(bad);await expect(page.getByRole("alert")).toContainText("参数不完整或无效");expect(requests).toHaveLength(2);await expect(page.locator(".sample-note")).toHaveCount(0);
 }
 fail=true;await page.goto(href());await expect(page.getByRole("alert")).toContainText("服务暂时繁忙");await expect(report).toHaveCount(0);await expect(page.locator(".sample-note")).toHaveCount(0);expect(requests).toHaveLength(3);
 fail=false;await page.getByRole("button",{name:"重新计算"}).click();await expect(report).toBeVisible();expect(requests).toHaveLength(4);
 await page.goto("/liuyao/result");await expect(page.getByText("静态视觉示例：时间与干支为展示资料，未进行真实排盘。")).toBeVisible();expect(requests).toHaveLength(4);
});
test("editing pending chart input prevents a stale result from appearing",async({page})=>{
 let release!:()=>void,entered!:()=>void;const held=new Promise<void>(r=>release=r),seen=new Promise<void>(r=>entered=r);let count=0;
 await page.route("**"+EXEC,async r=>{const body=r.request().postDataJSON();count++;if(count===1){entered();await held;}return r.fulfill({status:200,json:fixture(body.input.yao_values)});});
 await page.route("**/api/v1/ai/status",r=>r.fulfill({status:200,json:{ai_enabled:false,vendor_available:false,vendors:[]}}));await page.goto("/liuyao");await fillHome(page,"2000-01-07","12:00",VALUES);
 const firstResponse=page.waitForResponse(r=>new URL(r.url()).pathname===EXEC&&r.request().postDataJSON().input.yao_values[0]===6);
 await page.getByRole("button",{name:"确认资料"}).click();await seen;await page.locator("#line-0").selectOption("9");await page.getByRole("button",{name:"确认资料"}).click();const report=page.getByLabel("六爻真实计算结果");await expect(report).toContainText("测试本卦988888");
 release();await firstResponse;await page.evaluate(()=>new Promise<void>(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));await expect(report).toContainText("测试本卦988888");expect(count).toBe(2);
});
test("real trusted runtime: professional home, parameterized result, and life inquiry use the same chart input/results",async({page})=>{
 for(const e of [{date:"2000-01-07",time:"12:00",values:VALUES},{date:"2026-10-03",time:"09:30",values:[9,7,6,8,7,9]}]){
  const value=e.date+"T"+e.time+":00+08:00",expected=ref(value,e.values),wait=()=>page.waitForResponse(r=>new URL(r.url()).pathname===EXEC&&r.request().method()==="POST");
  await page.goto("/liuyao");await fillHome(page,e.date,e.time,e.values);let w=wait();await page.getByRole("button",{name:"确认资料"}).click();let r=await w;expect(r.status()).toBe(200);expect(r.request().postDataJSON()).toEqual(expected);const first=await r.json();
  const bits=e.values.map(v=>v===7||v===9?"1":"0").join(""),changed=e.values.map(v=>v===6||v===7?"1":"0").join("");
  expect(first.chart.original.binary).toBe(bits);expect(first.chart.changed.binary).toBe(changed);expect(first.chart.lines.map((row:any)=>row.value)).toEqual(e.values);expect(first.chart.zhouyi_classic.scope).toBe("verbatim_classical_excerpts_only");expect(first.chart.zhouyi_classic.original.judgment).toBeTruthy();expect(first.chart.palace.shi).toBeGreaterThan(0);expect(first.chart.palace.ying).toBeGreaterThan(0);expect(first.explanation_status).toBe("disabled");
  const report=page.getByLabel("六爻真实计算结果");await expect(report).toContainText(first.chart.original.name);await expect(report).toContainText(first.chart.changed.name);await expect(report.getByLabel("本次排盘输入")).toContainText(e.values.join(" · "));await expect(report.locator("#liuyao-line-details article")).toHaveCount(6);
  w=wait();await page.getByRole("link",{name:"查看完整结果页"}).click();r=await w;expect(r.status()).toBe(200);expect(r.request().postDataJSON()).toEqual(expected);expect((await r.json()).chart).toEqual(first.chart);await expect(report).toContainText(first.chart.original.name);
  await page.goto("/ask");await page.locator(".question-workspace textarea").fill("虚构测试事项");await page.getByLabel("起卦日期",{exact:true}).fill(e.date);await page.getByLabel("起卦时间",{exact:true}).fill(e.time);for(let i=0;i<6;i++)await page.getByLabel(labels[i]+"结果",{exact:true}).selectOption(String(e.values[i]));w=wait();await page.getByRole("button",{name:"开始推演"}).click();r=await w;expect(r.status()).toBe(200);expect(r.request().postDataJSON()).toEqual(expected);expect((await r.json()).chart).toEqual(first.chart);await expect(page.locator(".live-result")).toContainText(first.chart.original.name);
 }
});

test("professional detail contains long reviewed payload fields at narrow and desktop widths", async ({page}) => {
 const payload=fixture(VALUES) as any;
 const token="synthetic_long_reference_"+"x".repeat(1400);
 payload.chart.zhouyi_classic={scope:"verbatim_classical_excerpts_only",title:"合成典籍标题",original:{number:2,judgment:"合成卦辞",moving_line_texts:[{line:1,position:"初六",text:"合成爻辞"}]},changed:{number:24,judgment:"合成变卦辞"}};
 payload.rule_matches=[{rule_id:token,description:token}];
 payload.trace=[{rule_id:token,operation:"合成"}];
 payload.evidence={synthetic:{classic_title:token,original_text:token,evidence_level:"C"}};
 payload.limitations=["合成限制："+token];
 await page.route("**"+EXEC,r=>r.fulfill({status:200,json:payload}));
 await page.route("**/api/v1/ai/status",r=>r.fulfill({status:200,json:{ai_enabled:false,vendor_available:false,vendors:[]}}));
 await page.setViewportSize({width:390,height:844});await page.goto(href());
 const report=page.getByLabel("六爻真实计算结果");await expect(report).toBeVisible();
 for(const mode of ["大众解读","专业详解"]){
  await report.getByRole("tab",{name:mode,exact:true}).click();
  for(const width of [360,390,1280]){
   await page.setViewportSize({width,height:844});
   const geo=await page.evaluate(()=>({screen:innerWidth,document:document.documentElement.scrollWidth,overflow:[...document.querySelectorAll(".live-result *")].filter(e=>e.getBoundingClientRect().right>innerWidth+1&&e.getBoundingClientRect().height>0).slice(0,12).map(e=>({tag:e.tagName,class:e.className,rect:Math.round(e.getBoundingClientRect().right)}))}));
   console.log("Liuyao layout geometry",mode,JSON.stringify(geo));
   expect(geo.document).toBeLessThanOrEqual(width);
  }
 }
 await expect(report.locator(".live-rule")).toContainText(token);
 await expect(report.locator(".live-evidence strong")).toHaveText(token);
 await expect(report.locator(".live-limit")).toContainText(token);
});

test("life inquiry exact date/time controls preserve privacy note and submit six values",async({page})=>{
 const requests:any[]=[];
 await page.route("**"+EXEC,r=>{const body=r.request().postDataJSON();requests.push(body);return r.fulfill({json:fixture(body.input.yao_values)});});
 await page.route("**/api/v1/ai/status",r=>r.fulfill({json:{ai_enabled:false,vendor_available:false,vendors:[]}}));
 await page.goto("/ask");
 await page.locator(".question-workspace textarea").fill("合成测试事项");
 // The textarea help also contains 起卦时间; only the exact label identifies the real control.
 await expect(page.getByLabel("起卦时间")).toHaveCount(2);
 await expect(page.getByLabel("起卦时间",{exact:true})).toHaveAttribute("type","time");
 await page.getByLabel("起卦日期",{exact:true}).fill("2000-01-07");
 await page.getByLabel("起卦时间",{exact:true}).fill("12:00");
 for(let i=0;i<6;i++)await page.getByLabel(labels[i]+"结果",{exact:true}).selectOption(String(VALUES[i]));
 await page.getByRole("button",{name:"开始推演",exact:true}).click();
 await expect(page.locator(".live-result")).toBeVisible();
 expect(requests).toEqual([ref()]);
});

test("real trusted runtime: six-yao opens matching independent Zhouyi original without transmitting chart input",async({page,context})=>{
 const calls:any[]=[];context.on("request",req=>{if(new URL(req.url()).pathname===EXEC&&req.method()==="POST")calls.push(req.postDataJSON());});
 const response=page.waitForResponse(r=>new URL(r.url()).pathname===EXEC&&r.request().method()==="POST");
 await page.goto(href());const r=await response;expect(r.status()).toBe(200);const trueChart=(await r.json()).chart;
 expect(trueChart.original.number).toBe(2);expect(trueChart.original.binary).toBe("000000");expect(trueChart.changed.number).toBe(24);
 const report=page.getByLabel("六爻真实计算结果"),group=report.getByRole("group",{name:"独立周易原典馆"});
 await expect(group.locator("[data-study-link=original-judgment]")).toHaveAttribute("href","/yijing?study=2#yijing-study");
 await expect(group.locator("[data-study-link=changed-judgment]")).toHaveAttribute("href","/yijing?study=24#yijing-study");
 const open=context.waitForEvent("page");await group.locator("[data-study-link=line-1]").click();const library=await open;
 const index=library.getByRole("region",{name:"六十四卦原典索引",exact:true});
 await expect(index.getByLabel("原典查阅卦名")).toHaveValue("坤");
 expect(calls).toEqual([ref()]);await expect(index.getByTestId("yijing-study-record")).toHaveCount(0);
 const lookup=library.waitForResponse(x=>new URL(x.url()).pathname===EXEC&&x.request().method()==="POST");
 await index.getByRole("button",{name:"查阅本卦原文"}).click();const actual=await lookup;expect(actual.status()).toBe(200);
 expect(actual.request().postDataJSON()).toEqual({domain:"yijing",variant:"bottom-up-six-lines-v1",input:{bits:"000000",changing_lines:[1,2,3,4,5,6]},explain:false,mode:"production"});
 const source=(await actual.json()).chart.zhouyi_classic.original;
 const record=index.getByTestId("yijing-study-record");await expect(record.locator("[data-study-line='1']")).toBeFocused();
 await expect(record.locator("[data-study-line='1']")).toContainText(source.moving_line_texts[0].text);
 await expect(record.locator("[data-study-line='1']")).toContainText(trueChart.zhouyi_classic.original.moving_line_texts[0].text);
 await expect(record.locator("blockquote")).toHaveCount(8);expect(calls).toHaveLength(2);
 await expect(report).toContainText(trueChart.original.name);expect(page.url()).toContain(href());
 await library.close();
});

test("real trusted runtime: six-yao exports only the current returned report without another calculation",async({page},testInfo)=>{
 await page.setViewportSize({width:390,height:844});
 await page.addInitScript(()=>{window.print=()=>{};});
 const calls:any[]=[];page.on("request",request=>{if(new URL(request.url()).pathname===EXEC&&request.method()==="POST")calls.push(request.postDataJSON());});
 await page.goto("/liuyao");await fillHome(page,"2000-01-07","12:00",VALUES);
 await page.locator("#field-subject").fill("仅用于本次验收的合成备注");
 const waiting=page.waitForResponse(r=>new URL(r.url()).pathname===EXEC&&r.request().method()==="POST");
 await page.getByRole("button",{name:"确认资料"}).click();const response=await waiting;expect(response.status()).toBe(200);
 const actual=await response.json();expect(actual.chart.original.number).toBe(2);expect(actual.chart.changed.number).toBe(24);expect(actual.explanation_status).toBe("disabled");expect(calls).toEqual([ref()]);
 const report=page.getByLabel("六爻真实计算结果"),button=report.getByRole("button",{name:"打印当前解读或另存 PDF"});
 await expect(button).toBeVisible();
 page.once("dialog",dialog=>dialog.accept());await button.click();
 await page.emulateMedia({media:"print"});
 await expect(report.getByTestId("core-interpretation")).toContainText(actual.chart.original.name);
 await expect(report.getByTestId("core-interpretation")).toContainText(actual.chart.changed.name);
 await expect(report.getByLabel("本次排盘输入")).toBeVisible();
 await expect(report).toContainText("仅用于本次验收的合成备注");
 await expect(page.locator("#field-date")).not.toBeVisible();
 await expect(page.getByTestId("report-navigator")).not.toBeVisible();
 await page.pdf({path:testInfo.outputPath("real-six-yao-report.pdf"),format:"A4",displayHeaderFooter:false,printBackground:true});
 await page.evaluate(()=>window.dispatchEvent(new Event("afterprint")));await page.emulateMedia({media:"screen"});
 await expect(page.locator("#field-date")).toBeVisible();await expect(button).toBeVisible();
 await expect(page.locator("[data-tj-print-root],[data-tj-print-path],[data-tj-print-hidden]")).toHaveCount(0);
 expect(calls).toEqual([ref()]);
});
