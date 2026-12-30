import { expect, test, type Locator, type Page } from "@playwright/test";
import { professionalReportStatus } from "../src/public/professionalReportStatus";
import type { ExecuteResponse } from "../src/public/api";

// Browser rendering and submitted-input binding only; these deliberately
// synthetic API responses are not proof of sealed-engine calculations.
const palaces = { 命宫:"子",兄弟:"亥",夫妻:"戌",子女:"酉",财帛:"申",疾厄:"未",迁移:"午",仆役:"巳",官禄:"辰",田宅:"卯",福德:"寅",父母:"丑" };
const major_stars = { 紫微:"亥",天机:"戌",太阳:"申",武曲:"未",天同:"午",廉贞:"卯",天府:"巳",太阴:"午",贪狼:"未",巨门:"申",天相:"酉",天梁:"戌",七杀:"亥",破军:"卯" };
const auxiliary_stars = { 左辅:"未",右弼:"未",文昌:"巳",文曲:"酉",禄存:"巳",擎羊:"午",陀罗:"辰",天马:"寅",地劫:"辰",天空:"午" };
const fixtures: Record<string, object> = {
  ziwei:{life_palace:"子",body_palace:"戌",life_ganzhi:"庚子",bureau:{element:"土",number:5},palaces,major_stars,auxiliary_stars,four_transformations:{化禄:"天同",化权:"天机",化科:"文昌",化忌:"廉贞"},mutagen_variant:"iztro-default-v2",mutagen_evidence:"D implementation table; classical types are C; 壬府/辅 unresolved"},
  liuren:{method:"重审",month_general:{name:"神后",branch:"子"},transmissions:["子","丑","寅"]},
  qimen:{dun:"阳遁",bureau:1,yuan:"上元",chief_star:{names:["天蓬"],palace:1},chief_door:{name:"休门",palace:1}},
  fengshui:{degrees:90,mountain:"卯",mountain_element:"木",trigram:"震",trigram_element:"木",opposite:"酉"},
  yijing:{original:{name:"乾为天",number:1,lower:"乾",upper:"乾",binary:"111111"}},
};
const response = (domain: string) => ({domain,variant:"controlled-fixture",mode:"production",deterministic:true,chart:fixtures[domain],evidence:{},rule_matches:[],trace:[],warnings:[],limitations:[],explanation:null,explanation_status:"disabled"});
async function setup(page: Page) {
  const calls: any[] = [];
  await page.route("**/api/v1/ai/status",r=>r.fulfill({json:{ai_enabled:false}}));
  await page.route("**/api/v1/public/execute",r=>{const req=r.request().postDataJSON();calls.push(req);return r.fulfill({json:response(req.domain)});});
  return calls;
}
async function detail(page: Page, domain: string) {
  await page.goto("/"+domain);
  await page.getByRole("button",{name:"填入示例"}).click();
  if(domain==="fengshui") await page.locator("#field-bearing").fill("90");
  await page.getByRole("button",{name:"确认资料"}).click();
  await page.locator(".entry-result").getByRole("link",{name:"查看完整结果页",exact:true}).click();
  await expect(page.getByTestId("core-interpretation")).toBeVisible();
}
async function contrast(locator: Locator) {
  return locator.evaluate(el=>{
    const parse=(c:string)=>c.match(/[\d.]+/g)!.map(Number);
    const stack:number[][]=[]; let current:Element|null=el;
    while(current){stack.push(parse(getComputedStyle(current).backgroundColor));current=current.parentElement;}
    let bg=[255,255,255];for(const c of stack.reverse()){const a=c[3]??1;bg=bg.map((v,i)=>v*(1-a)+c[i]*a);}
    const lum=(c:number[])=>c.slice(0,3).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;}).reduce((v,c,i)=>v+c*[.2126,.7152,.0722][i],0);
    const a=lum(parse(getComputedStyle(el).color)),b=lum(bg);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
  });
}
for(const theme of ["night","paper"] as const) for(const width of [390,1280]) {
  test(`five actual detail screens: current input, no illustrative chart, readable real content ${theme}/${width}`,async({page})=>{
    await page.setViewportSize({width,height:844});
    await page.addInitScript(t=>localStorage.setItem("tianji.theme",t),theme);
    const calls=await setup(page),errors:string[]=[];page.on("pageerror",e=>errors.push(e.message));
    for(const domain of Object.keys(fixtures)){
      calls.length=0; await detail(page,domain);
      expect(calls).toHaveLength(2); expect(calls[1]).toEqual(calls[0]);
      await expect(page.locator(".template-result .breadcrumb")).toContainText("排盘结果");
      await expect(page.getByText("设计状态预览",{exact:true})).toHaveCount(0);
      await expect(page.getByLabel("结构摘要",{exact:true})).toContainText("已返回");
      await expect(page.getByLabel("规则与依据",{exact:true})).toContainText("无可核验记录");
      await expect(page.getByLabel("AI 解读",{exact:true})).toContainText("未启用");
      await expect(page.locator(".template-aside")).toContainText("本次排盘不会自动加入本站历史记录");
      await expect(page.locator(".template-result")).not.toContainText("暂无真实推演记录");
      await expect(page.locator(".template-chart-body > [aria-hidden]")).toHaveCount(0);
      const submitted=page.getByLabel("本次提交资料",{exact:true});await expect(submitted).toBeVisible();
      const input=calls[1].input;
      if(domain==="fengshui") await expect(submitted).toContainText(`${input.degrees}°`);
      else if(domain==="yijing") {await expect(submitted).toContainText("乾");await expect(submitted).toContainText(input.changing_lines.length? "初爻" : "无动爻");}
      else await expect(submitted).toContainText(input.value.replace("T"," "));
      if(domain==="ziwei") await expect(submitted).toContainText("春节安星年");
      await expect(page.locator(".result-basic")).toContainText(input.value ? "UTC"+input.value.slice(-6) : domain==="yijing" ? "卦象与动爻" : "方位参数");
      const body=(await page.locator(".template-chart-body").boundingBox())!;
      const result=(await page.locator(".template-state").boundingBox())!;
      expect(result.width).toBeGreaterThanOrEqual(body.width-1);
      if(width===390) {
        // Result should reach the first phone viewport rather than being below
        // the old fixed illustration (1029–1115px at this viewport).
        await page.evaluate(()=>window.scrollTo(0,0));
        expect((await page.getByTestId("core-interpretation").boundingBox())!.y).toBeLessThan(800);
      }
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
      for(const selector of [".template-result .basic-grid span", ".submitted-details dt", ".submitted-details dd", ".template-result .result-basic h2", ".template-result .template-chart h2"]){
        expect(await contrast(page.locator(selector).first()),selector).toBeGreaterThanOrEqual(4.5);
      }
    }
    expect(errors).toEqual([]);
  });
}

test("preview stays honest; malformed detail is not a design preview and does not request", async({page})=>{
  const calls=await setup(page);
  await page.goto("/ziwei/result");
  await expect(page.getByText("设计状态预览",{exact:true})).toBeVisible();
  await expect(page.locator(".template-chart-body > [aria-hidden]")).toHaveCount(1);
  await expect(page.getByTestId("core-interpretation")).toHaveCount(0);
  await page.getByRole("button",{name:"计算中",exact:true}).click();
  await expect(page.locator(".template-state")).toContainText("没有发起计算请求");
  for(const href of ["/yijing/result?bits=000", "/ziwei/result?value=2024-01-01T00:00:00%2B08:00&year_boundary=bad", "/liuren/result?other=1", "/qimen/result?other=1", "/fengshui/result?degrees=90&mountain=子"]){
    await page.goto(href);
    await expect(page.locator(".template-state").getByRole("alert")).toBeVisible();
    await expect(page.getByText("设计状态预览",{exact:true})).toHaveCount(0);
    await expect(page.locator(".template-chart-body > [aria-hidden]")).toHaveCount(0);
    await expect(page.locator(".result-basic")).toContainText("资料无效");
    await expect(page.locator(".result-basic")).toContainText("未发出请求");
    await expect(page.getByTestId("core-interpretation")).toHaveCount(0);
  }
  expect(calls).toHaveLength(0);
});

test("ambiguous professional links never silently calculate a different input", async({page})=>{
  const calls=await setup(page);
  const a=encodeURIComponent("2026-10-03T09:30:00+08:00");
  const b=encodeURIComponent("2026-10-03T11:30:00+08:00");
  const qimen="/qimen/result?value="+a;
  const liuren="/liuren/result?value="+a;
  const ziwei="/ziwei/result?value="+a+"&year_boundary=lunar-new-year";
  const yijing="/yijing/result?bits=111111&changing_lines=1,3";
  const fengshui="/fengshui/result?degrees=90";
  for(const [valid,malformed] of [
    [qimen,[qimen+"&value="+b,qimen+"&value="+a,qimen+"&extra=1"]],
    [liuren,[liuren+"&value="+b,liuren+"&value="+a,liuren+"&extra=1"]],
    [ziwei,[ziwei+"&value="+b,ziwei+"&year_boundary=lunar-new-year",ziwei+"&year_boundary=other",ziwei+"&extra=1"]],
    [yijing,[yijing+"&bits=000000",yijing+"&changing_lines=2",yijing+"&extra=1"]],
    [fengshui,[fengshui+"&degrees=180",fengshui+"&mountain=子",fengshui+"&extra=1"]],
  ] as const){
    const start=calls.length;
    await page.goto(valid);
    await expect(page.getByTestId("core-interpretation")).toBeVisible();
    expect(calls).toHaveLength(start+1);
    const original=calls[start];
    for(const href of malformed){
      await page.goto(href);
      await expect(page.locator(".template-state").getByRole("alert")).toBeVisible();
      await expect(page.locator(".result-basic")).toContainText("未发出请求");
      await expect(page.getByTestId("core-interpretation")).toHaveCount(0);
      await expect(page.getByLabel("本次提交资料",{exact:true})).toHaveCount(0);
      expect(calls).toHaveLength(start+1);
    }
    await page.goto(valid);
    await expect(page.getByTestId("core-interpretation")).toBeVisible();
    expect(calls).toHaveLength(start+2);
    expect(calls[start+1]).toEqual(original);
  }
});

test("backend loading and denial have honest status and no fake or old chart",async({page})=>{
  let release!:()=>void;
  const hold=new Promise<void>(resolve=>release=resolve);
  await page.route("**/api/v1/public/execute",async r=>{await hold;await r.fulfill({status:422,json:{detail:{message:"受控输入拒绝"}}});});
  await page.goto("/fengshui/result?degrees=90");
  await expect(page.locator(".result-basic")).toContainText("真实后端请求中");
  await expect(page.locator(".template-state")).toContainText("等待计算结果");
  await expect(page.locator(".template-chart-body > [aria-hidden]")).toHaveCount(0);
  release();
  await expect(page.locator(".template-state").getByRole("alert")).toHaveText("受控输入拒绝");
  await expect(page.locator(".result-basic")).toContainText("请求未取得结果");
  await expect(page.locator(".result-basic")).not.toContainText("真实后端请求中");
  await expect(page.getByTestId("core-interpretation")).toHaveCount(0);
});

test("Ziwei wide perimeter and narrow complete list preserve every branch/star and selection without new requests",async({page})=>{
  await page.setViewportSize({width:1440,height:1000});
  const calls=await setup(page); await detail(page,"ziwei");
  const panel=page.getByRole("region",{name:"十二宫查阅"});
  const grid=panel.locator(".ziwei-palace-grid");
  await expect(grid).toHaveAttribute("data-layout","chart");
  const positions: Record<string,[number,number]>={巳:[1,1],午:[1,2],未:[1,3],申:[1,4],辰:[2,1],酉:[2,4],卯:[3,1],戌:[3,4],寅:[4,1],丑:[4,2],子:[4,3],亥:[4,4]};
  for(const [name,branch] of Object.entries(palaces)){
    const cell=panel.getByRole("button",{name:"查阅"+name,exact:true});
    await expect(cell).toHaveAttribute("data-branch",branch);
    expect(await cell.evaluate(el=>[(el as HTMLElement).style.gridRow,(el as HTMLElement).style.gridColumn])).toEqual(positions[branch].map(String));
    for(const [star,where] of Object.entries({...major_stars,...auxiliary_stars})) if(where===branch) await expect(cell).toContainText(star);
  }
  await panel.getByRole("button",{name:"查阅夫妻",exact:true}).click();
  await expect(panel.getByRole("region",{name:"所选宫位星曜"})).toContainText("化权→天机");
  await page.setViewportSize({width:360,height:844});
  await expect(grid).toHaveAttribute("data-layout","list");
  await expect(panel.getByRole("button",{name:"查阅夫妻",exact:true})).toHaveAttribute("aria-pressed","true");
  for(const cell of await panel.locator(".ziwei-palace-cell").all()) expect((await cell.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await panel.getByRole("button",{name:"地支盘面",exact:true}).click();
  await expect(grid).toHaveAttribute("data-layout","chart");
  const scroll=panel.getByRole("region",{name:"可横向查阅的十二宫盘面"});
  await expect(scroll).toHaveAttribute("tabindex","0");
  expect(await scroll.evaluate(el=>el.scrollWidth>el.clientWidth)).toBe(true);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await panel.getByRole("button",{name:"查阅官禄",exact:true}).click();
  await expect(panel.getByRole("region",{name:"所选宫位星曜"})).toContainText("官禄 · 辰");
  await panel.getByRole("button",{name:"宫位列表",exact:true}).click();
  await expect(grid).toHaveAttribute("data-layout","list");
  await expect(panel.getByRole("button",{name:"查阅官禄",exact:true})).toHaveAttribute("aria-pressed","true");
  expect(calls).toHaveLength(2);
});


test("professional result print retains visible chart facts and excludes page navigation", async({page},testInfo)=>{
  await page.setViewportSize({width:1280,height:900});
  await page.addInitScript(()=>{window.print=()=>{};});
  const calls=await setup(page);
  await detail(page,"ziwei");
  const button=page.getByRole("button",{name:"打印当前解读或另存 PDF"});
  await expect(button).toBeVisible();
  const submitted=page.getByLabel("本次提交资料",{exact:true});
  await expect(submitted).toBeVisible();
  const chartJump=page.getByRole("button",{name:"查看十二宫盘面资料"});
  await expect(chartJump).toBeVisible();
  await expect(page.locator("[data-tj-print-root],[data-tj-print-path],[data-tj-print-hidden]")).toHaveCount(0);
  const count=calls.length;
  page.once("dialog",dialog=>dialog.accept());
  await button.click();
  await page.emulateMedia({media:"print"});
  await expect(submitted).toBeVisible();
  await expect(page.getByTestId("core-interpretation")).toBeVisible();
  await expect(page.locator(".template-result .breadcrumb")).not.toBeVisible();
  await expect(page.getByTestId("report-navigator")).not.toBeVisible();
  await expect(page.locator(".ziwei-palace-cell").first()).toBeVisible();
  await expect(page.locator(".ziwei-palace-views").first()).not.toBeVisible();
  await expect(chartJump).not.toBeVisible();
  await expect(page.locator(".template-result .text-action").first()).not.toBeVisible();
  await page.pdf({path:testInfo.outputPath("ziwei-report.pdf"),format:"A4",displayHeaderFooter:false,printBackground:true});
  await page.evaluate(()=>window.dispatchEvent(new Event("afterprint")));
  await page.emulateMedia({media:"screen"});
  await expect(page.locator(".template-result .breadcrumb")).toBeVisible();
  await expect(chartJump).toBeVisible();
  await expect(page.locator("[data-tj-print-root],[data-tj-print-path],[data-tj-print-hidden]")).toHaveCount(0);
  expect(calls).toHaveLength(count);
});

// Exact matching is important: a future or unregistered variant must never
// receive the name of another calculation method. Original limits are retained.
test("professional method names match exact response variants and preserve boundaries", async({page})=>{
  const methods: Record<string, [string,string]> = {
    yijing:["bottom-up-six-lines-v1","周易六爻卦象结构（自下而上）"],
    liuren:["daquan-nine-methods-lodged-stems-v1","大六壬九宗门取传口径"],
    ziwei:["quanshu-lunar-iztro-mutagen-v1","紫微斗数农历安星口径"],
    qimen:["qfdk-exact-term-midnight-v2","奇门时家转盘（节气、午夜换日）"],
    fengshui:["compass-half-open-explicit-epoch-v1","二十四山方位扇区口径"],
  };
  let unknown = false;
  await page.route("**/api/v1/ai/status",r=>r.fulfill({json:{ai_enabled:false}}));
  await page.route("**/api/v1/public/execute",r=>{
    const {domain}=r.request().postDataJSON();
    const data=response(domain);
    return r.fulfill({json:{...data,variant:unknown?"future-variant":methods[domain][0],limitations:["本次边界甲","本次边界乙"],chart:{...data.chart,...(domain==="liuren"?{limitations:["本次边界甲","六壬独有限界"]}:{})}}});
  });
  await page.setViewportSize({width:390,height:844});
  for(const [domain,[variant,name]] of Object.entries(methods)){
    await detail(page,domain);
    await expect(page.locator(".basic-grid strong").filter({hasText:name})).toBeVisible();
    await expect(page.locator(".professional-method-id")).toHaveText("版本："+variant);
    const scope=page.getByLabel("本次计算范围与限制",{exact:true});
    await expect(scope.getByText("本次边界甲",{exact:true})).toHaveCount(1);
    await expect(scope.getByText("本次边界乙",{exact:true})).toBeVisible();
    if(domain==="liuren")await expect(scope.getByText("六壬独有限界",{exact:true})).toBeVisible();
    if(domain==="yijing")await expect(scope.getByText("仅卦象结构，不作吉凶推断。",{exact:true})).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }
  unknown=true;await detail(page,"qimen");
  await expect(page.locator(".basic-grid")).toContainText("服务返回口径（未登记名称）");
  await expect(page.locator(".professional-method-id")).toHaveText("版本：future-variant");
  await expect(page.locator(".basic-grid")).not.toContainText(methods.qimen[1]);
});


test("professional status reports only actual returned record counts and AI state", () => {
  const base=response("qimen") as ExecuteResponse;
  const evidence={E1:{classic_title:"测试书名",original_text:"测试短引",evidence_level:"C"},
    E2:{classic_title:"",original_text:"残缺",evidence_level:"C"},
    E3:{classic_title:"实现",original_text:"实现表",evidence_level:"D"}};
  const value={...base,rule_matches:[{rule_id:"R1",matched:true},{rule_id:"R2",matched:false},{rule_id:"invalid"}],evidence};
  const report=professionalReportStatus(value,"preview","测试口径",true);
  expect(report[1].status).toBe("已返回记录");
  expect(report[1].note).toContain("2 条可核验规则记录、1 条含书名及原文短引的 C 级依据");
  expect(report[1].note).toContain("其余规则记录格式无法核验");
  expect(report[1].note).not.toContain("测试短引");
  expect(report[1].note).not.toContain("invalid");
  expect(report[2].status).toBe("未启用");
  expect(professionalReportStatus({...base,explanation_status:"failed"},"preview")[2].status).toBe("未生成");
  expect(professionalReportStatus({...base,explanation_status:"succeeded"},"preview")[2].status).toBe("本页不展示");
  expect(professionalReportStatus({...base,explanation_status:undefined} as unknown as ExecuteResponse,"preview")[2].status).toBe("状态未确认");
  for(const [state,status] of [["preview","尚未计算"],["pending","等待结果"],["failed","未生成"]] as const) {
    const empty=professionalReportStatus(null,state);
    expect(empty.slice(0,2).map(x=>x.status)).toEqual([status,status]);
    expect(empty[1].note).not.toContain("条可核验规则记录");
  }
});
