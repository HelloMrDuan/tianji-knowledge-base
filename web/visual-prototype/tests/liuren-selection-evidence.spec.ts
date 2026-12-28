import { expect,test } from "@playwright/test";

const branches=[..."子丑寅卯辰巳午未申酉戌亥"];
const methods=["贼克","比用","涉害","遥克","昴星","别责","八专","伏吟","返吟","返吟"];
function fixture(i=2):any {
 const method=methods[i],sky=Object.fromEntries(branches.map((v,n)=>[v,branches[(n+10)%12]]));
 const uppers=i===5?["亥","酉","未","亥"]:i===6||i===7?["亥","酉","亥","酉"]:["亥","酉","未","巳"];
 const selection:any={control_candidates:[],lower_controls_upper:false,distinct_uppers:new Set(uppers).size};
 const tx=["亥","酉","未"];
 if(i===0){Object.assign(selection,{control_candidates:["亥"],lower_controls_upper:true,selection_method:"贼克"});}
 if(i===1){Object.assign(selection,{control_candidates:["酉","亥"],selection_method:"比用",polarity_candidates:["亥"]});}
 if(i===2){Object.assign(selection,{control_candidates:["亥","酉","未"],lower_controls_upper:true,selection_method:"涉害",depths:{亥:3,酉:0},earth_positions:{亥:"丑",酉:"亥"}});}
 if(i===3){selection.remote_candidates=["亥","酉"];}
 if(i===6){tx[1]=tx[2]="酉";}
 if(i===8){Object.assign(selection,{control_candidates:["亥"],selection_method:"贼克"});}
 const match={rule_id:"R04",evidence_ids:["E03","E04","E05"],matched:true};
 return {domain:"liuren",variant:"daquan-nine-methods-lodged-stems-v1",mode:"production",deterministic:true,
 chart:{month_general:{name:"合成月将",branch:"亥",terms:["雨水"]},method,sky_plate:sky,
 four_lessons:uppers.map((upper,idx)=>({lesson:idx+1,upper,lower:idx===0?"甲":"子"})),
 transmissions:tx,selection,limitations:["天将未实现"]},
 evidence:{
 E01:{classic_title:"合成的其他步骤",original_text:"其他步骤，不属本法",evidence_level:"C",classic_title_excerpt:false,original_text_excerpt:false},
 E03:{classic_title:"合成本法典籍",original_text:"合成短引："+method,evidence_level:"C",classic_title_excerpt:false,original_text_excerpt:true},
 E04:{classic_title:"合成本法另一来源",original_text:"合成第二短引",evidence_level:"C",classic_title_excerpt:true,original_text_excerpt:false},
 E05:{classic_title:"测试D不可显示",original_text:"测试D短引",evidence_level:"D",classic_title_excerpt:false,original_text_excerpt:false}},
 rule_matches:[{rule_id:"R01",kind:"executed_calculation",matched:true,evidence_ids:["E01"]},{...match,kind:"executed_calculation"},{...match,kind:"algorithm_selection"}],
 trace:[{step:"计算步骤 01"}],warnings:[],limitations:["非预测"],explanation:null,explanation_status:"disabled"};
}
const detail="/liuren/result?value="+encodeURIComponent("2025-02-27T01:30:00+08:00");
const paneName="九宗门取传依据";

test("all nine formal method shapes and two Fanyin paths bind only their own returned facts and C citations",async({page})=>{
 let f=fixture(),requests=0;
 await page.route("**/api/v1/public/execute",r=>{requests++;return r.fulfill({json:f});});
 for(let i=0;i<methods.length;i++){
  f=fixture(i);await page.goto(detail);
  const pane=page.getByRole("region",{name:paneName});await expect(pane.locator("[data-method]")).toHaveAttribute("data-method",methods[i]);
  await expect(pane.locator("[data-selection-distinct]")).toHaveText(String(f.chart.selection.distinct_uppers));
  await expect(pane.locator("[data-selection-lower]")).toHaveText(f.chart.selection.lower_controls_upper?"是":"否");
  await expect(pane.locator("[data-selection-candidates]")).toHaveText(f.chart.selection.control_candidates.join("、")||"本次无");
  for(const [field,attr] of [["selection_method","submethod"],["polarity_candidates","polarity"],["remote_candidates","remote"]]){
   const target=pane.locator("[data-selection-"+attr+"]"),value=f.chart.selection[field];
   if(value===undefined)await expect(target).toHaveCount(0);else await expect(target).toHaveText(Array.isArray(value)?value.join("、"):value);
  }
  if(i===8)await expect(pane).toContainText("返吟中的克候选选择法");
  for(const [candidate,depth] of Object.entries(f.chart.selection.depths||{})){
   const row=pane.locator("[data-depth-candidate='"+candidate+"']");
   await expect(row.locator("[data-depth-value]")).toHaveText(String(depth));
   await expect(row.locator("[data-depth-earth]")).toHaveText(f.chart.selection.earth_positions[candidate]);
  }
  await expect(pane.locator("[data-depth-candidate]")).toHaveCount(Object.keys(f.chart.selection.depths||{}).length);
  await expect(pane.locator("[data-selection-rule]")).toContainText("R04");
  await expect(pane.locator("[data-selection-evidence]")).toHaveCount(2);
  for(const id of ["E03","E04"]){
   const row=pane.locator("[data-selection-evidence='"+id+"']");
   await expect(row.locator("[data-citation-title]")).toHaveText(f.evidence[id].classic_title);
   await expect(row.locator("[data-citation-text]")).toHaveText(f.evidence[id].original_text);
  }
  await expect(pane).toContainText("原文截取");await expect(pane).toContainText("书名截取");
  await expect(pane).not.toContainText("其他步骤，不属本法");await expect(pane).not.toContainText("测试D短引");
  await expect(pane).not.toContainText("未完整返回");await expect(pane).toContainText("没有命断、应期或天将推演");
 }
 expect(requests).toBe(10);
});

test("home and detailed report preserve the same selected trace and no overflow in both themes",async({page})=>{
 const f=fixture(),requests:any[]=[];
 await page.route("**/api/v1/public/execute",r=>{requests.push(r.request().postDataJSON());return r.fulfill({json:f});});
 await page.goto("/liuren");
 await page.locator("#field-date").fill("2025-02-27");await page.locator("#field-time").fill("01:30");
 await page.locator('form button[type="submit"]').first().click();
 const pane=page.getByRole("region",{name:paneName});
 await expect(pane.locator("[data-depth-value]").last()).toHaveText("0");
 const content=await pane.innerText();
 await page.getByRole("link",{name:"查看完整结果页"}).click();
 await expect(pane.locator("[data-method]")).toHaveText("取传法：涉害");
 expect(await pane.innerText()).toEqual(content);
 expect(requests).toHaveLength(2);
 for(const theme of ["night","paper"]){
  if(theme==="paper")await page.getByRole("button",{name:"切换为米白宣纸主题"}).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme",theme);
  for(const width of [360,390,768,1280]){
    await page.setViewportSize({width,height:844});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    expect(await pane.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
    const minContrast=await pane.evaluate(el=>{
      const parse=(c:string)=>c.match(/[\d.]+/g)!.map(Number);
      const lum=(c:number[])=>c.slice(0,3).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;}).reduce((v,c,i)=>v+c*[.2126,.7152,.0722][i],0);
      return Math.min(...[...el.querySelectorAll("h3,h4,p,dt,dd,strong,span,b")].map(text=>{
        const stack:number[][]=[];let current:Element|null=text;
        while(current){stack.push(parse(getComputedStyle(current).backgroundColor));current=current.parentElement;}
        let bg=[255,255,255];for(const c of stack.reverse()){const a=c[3]??1;bg=bg.map((v,i)=>v*(1-a)+c[i]*a);}
        const a=lum(parse(getComputedStyle(text).color)),b=lum(bg);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
      }));
    });
    expect(minContrast).toBeGreaterThanOrEqual(4.5);
  }
 }
});

test("malformed selection never fabricates missing candidates, booleans, depths or references",async({page})=>{
 const mutations:Array<(f:any)=>void>=[
  f=>delete f.chart.selection,
  f=>f.chart.selection.lower_controls_upper="false",
  f=>f.chart.selection.distinct_uppers=3,
  f=>f.chart.selection.control_candidates=["亥","亥"],
  f=>f.chart.selection.control_candidates=["子","酉"],
  f=>f.chart.selection.selection_method="比用",
  f=>delete f.chart.selection.depths,
  f=>f.chart.selection.depths.亥=-1,
  f=>f.chart.selection.depths.亥="3",
  f=>f.chart.selection.earth_positions.亥="子",
  f=>f.chart.selection.earth_positions.未="酉",
  f=>f.chart.selection.hidden_verdict="绝对不显示",
  f=>f.chart.transmissions[0]="子",
  f=>f.mode="research",
  f=>f.variant="unreviewed",
 ];
 let f=fixture();
 await page.route("**/api/v1/public/execute",r=>r.fulfill({json:f}));
 for(const mutate of mutations){
  f=fixture();mutate(f);await page.goto(detail);
  const pane=page.getByRole("region",{name:paneName});
  await expect(pane).toContainText("本次取传条件未完整返回或资料不一致");
  await expect(pane.locator("[data-method],[data-selection-distinct],[data-depth-candidate],[data-selection-evidence]")).toHaveCount(0);
  await expect(pane).not.toContainText("绝对不显示");
 }
});

test("missing, dangling, duplicate or unbound rule evidence is withheld without hiding verified selection facts",async({page})=>{
 const mutations:Array<(f:any)=>void>=[
  f=>f.rule_matches=[],
  f=>f.rule_matches[2].matched=false,
  f=>f.rule_matches[2].rule_id="internal.private.id",
  f=>f.rule_matches[2].evidence_ids=["E99"],
  f=>f.rule_matches[2].evidence_ids=["E03","E03"],
  f=>f.rule_matches[2].evidence_ids=["E01"],
  f=>f.rule_matches.push(f.rule_matches[2]),
  f=>delete f.evidence.E03.original_text,
  f=>delete f.evidence.E03.original_text_excerpt,
  f=>f.evidence.E03.evidence_level=f.evidence.E04.evidence_level="D",
 ];
 let f=fixture();
 await page.route("**/api/v1/public/execute",r=>r.fulfill({json:f}));
 for(const mutate of mutations){
  f=fixture();mutate(f);await page.goto(detail);
  const pane=page.getByRole("region",{name:paneName});
  await expect(pane.locator("[data-method]")).toHaveAttribute("data-method","涉害");
  await expect(pane.locator("[data-depth-candidate]")).toHaveCount(2);
  await expect(pane).toContainText("本次响应未返回可完整匹配该选法的C级短引");
  await expect(pane.locator("[data-selection-rule],[data-selection-evidence]")).toHaveCount(0);
  await expect(pane).not.toContainText("internal.private.id");
 }
});

for(const theme of ["night","paper"] as const){
 test("professional source retains literal whitespace and excerpt boundaries ("+theme+")",async({page})=>{
  const quote="合成甲  乙\n合成丙\n丁";
  await page.route("**/api/v1/public/execute",r=>{
   const f=fixture() as any;f.evidence.E03={...f.evidence.E03,original_text:quote};
   return r.fulfill({json:f});
  });
  await page.goto("/liuren/result?value="+encodeURIComponent("2025-02-27T01:30:00+08:00"));
  if(theme==="paper")await page.getByRole("button",{name:"切换为米白宣纸主题"}).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme",theme);
  const source=page.locator(".liuren-selection-citations");await expect(source).toBeVisible();
  const text=source.locator('[data-selection-evidence="E03"] [data-citation-text]');await expect(text).toBeVisible();
  expect(await text.textContent()).toBe(quote);
  expect(await text.innerText()).toBe(quote);
  expect(await text.evaluate(el=>getComputedStyle(el).whiteSpace)).toBe("pre-wrap");
  await expect(source.locator("blockquote").first()).toContainText("原文截取");
  for(const width of [360,390,1280]){
   await page.setViewportSize({width,height:844});
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }
 });
}
