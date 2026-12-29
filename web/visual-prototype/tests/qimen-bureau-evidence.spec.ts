import { expect, test, type Locator } from "@playwright/test";
import { readQimenBureauEvidence } from "../src/public/qimenBureauEvidence";

const input="2026-10-03T09:30:00+08:00";
const detail="/qimen/result?value="+encodeURIComponent(input);
const panelLabel="本次定局依据";
const variant="qfdk-exact-term-midnight-v2";
const fields=["dun","bureau","yuan","solar_term","futou_branch"];
const quote="合成甲  乙\n合成丙\n丁";
const citation=(title:string,text:string,grade="C",titleExcerpt=false,textExcerpt=false)=>({
  classic_title:title,original_text:text,evidence_level:grade,classic_title_excerpt:titleExcerpt,original_text_excerpt:textExcerpt
});

// Controlled synthetic chart and rule/evidence joins. This is NOT a
// sampled private runtime or an independent validation of Qimen computation.
function controlledQimen():any {
  const calendar={solar_term:"秋分",day_ganzhi:"庚戌",hour_ganzhi:"辛巳"};
  const executed=(rule_id:string,evidence_ids:string[])=>({rule_id,evidence_ids,kind:"executed_calculation",matched:true});
  const matches=[executed("R11",["E01"]),executed("R42",["E13","E23","E17"]),executed("R70",["E05"]),
    executed("R73",["E07"]),executed("R90",["E10"])];
  return {
    domain:"qimen",variant,mode:"production",deterministic:true,explanation_status:"disabled",explanation:null,
    chart:{variant,ruleset:variant,dun:"阴",bureau:7,yuan:"上元",futou_branch:"酉",solar_term:"秋分",
      day_ganzhi:"庚戌",hour_ganzhi:"辛巳",calendar:{...calendar},
      earth_plate:{"7":"戊","6":"己","5":"庚","4":"辛","3":"壬","2":"癸","1":"丁","9":"丙","8":"乙"},
      sky_plate:{"9":"丁","2":"乙","7":"壬","6":"辛","1":"丙","8":"癸","3":"戊","4":"己","5":"庚"},
      star_positions:{天蓬:"9",天任:"2",天冲:"7",天辅:"6",天英:"1",天禽:"8",天芮:"8",天柱:"3",天心:"4"},
      door_positions:{休门:"3",生门:"4",伤门:"9",杜门:"2",景门:"7",死门:"6",惊门:"1",开门:"8"},
      deity_positions:{六合:"1",九地:"2",腾蛇:"3",值符:"4",白虎:"6",玄武:"7",太阴:"8",九天:"9"},
      chief_star:{name:"天心",names:["天心"],origin:"6",palace:"4"},chief_star_origin:"6",chief_star_palace:"4",
      chief_door:{name:"开门",palace:"8"},chief_door_raw:"8",chief_door_palace:"8"},
    calendar:{...calendar},
    rule_matches:[...matches,{...matches[1],evidence_ids:[...matches[1].evidence_ids],kind:"algorithm_selection"}],
    trace:matches.map((_,i)=>({step:"计算步骤 "+String(i+1).padStart(2,"0")})),
    evidence:{
      E01:citation("其他步骤来源","合成其他历法短引"),E05:citation("地盘来源","合成地盘短引"),
      E07:citation("值符来源","合成值符短引"),E10:citation("盘面来源","合成盘面短引"),
      E13:{...citation("合成定局第一来源",quote,"C",true,true),source_id:"private-id-not-for-display",locator:"private-location-not-for-display"},
      E23:citation("其他证据等级","合成D，不展示","D"),
      E17:citation("合成定局第二来源","第二条原样短引")
    },
    warnings:[],limitations:["仅计算本次盘面，不作吉凶推断"]
  };
}
const lookup=(f:any)=>readQimenBureauEvidence(f)!;

test("pure Qimen bureau public association validates facts, membership, order, omissions and refuses forged joins",()=>{
  const source=controlledQimen();
  const initial=lookup(source);
  expect(initial?.facts).toEqual({
    dun:{state:"available",value:"阴"},bureau:{state:"available",value:7},yuan:{state:"available",value:"上元"},
    solar_term:{state:"available",value:"秋分"},futou_branch:{state:"available",value:"酉"}
  });
  expect(initial?.sources).toEqual({state:"confirmed",citations:[
    {title:"合成定局第一来源",text:quote,titleExcerpt:true,textExcerpt:true},
    {title:"合成定局第二来源",text:"第二条原样短引",titleExcerpt:false,textExcerpt:false}
  ]});
  expect(JSON.stringify(initial)).not.toMatch(/private-id|private-location|合成其他历法|合成D|R42|E13/);
  for(const mutate of [
    (f:any)=>f.variant="unreviewed",
    (f:any)=>f.domain="liuren",
    (f:any)=>f.mode="research",
    (f:any)=>f.deterministic=false,
    (f:any)=>f.explanation_status="succeeded",
    (f:any)=>f.chart.ruleset="other",
    (f:any)=>f.chart.variant="other",
    (f:any)=>f.chart=null,
  ]){
    const f=controlledQimen();mutate(f);expect(readQimenBureauEvidence(f)).toBeNull();
  }
  const validOptional=controlledQimen();delete validOptional.chart.calendar;delete validOptional.calendar;
  expect(lookup(validOptional)).toEqual(initial);
  const brokenFacts:Array<[(f:any)=>void,string,"missing"|"invalid"]>=[
    [f=>delete f.chart.dun,"dun","missing"],
    [f=>f.chart.dun="阴遁","dun","invalid"],
    [f=>f.chart.bureau="7","bureau","invalid"],
    [f=>f.chart.bureau=0,"bureau","invalid"],
    [f=>f.chart.bureau=9.5,"bureau","invalid"],
    [f=>f.chart.yuan="上","yuan","invalid"],
    [f=>f.chart.solar_term="不明","solar_term","invalid"],
    [f=>delete f.chart.solar_term,"solar_term","missing"], // calendar was NOT used as fallback
    [f=>f.chart.calendar.solar_term="夏至","solar_term","invalid"],
    [f=>f.calendar.solar_term="夏至","solar_term","invalid"],
    [f=>f.calendar.solar_term=null,"solar_term","invalid"],
    [f=>f.chart.calendar=[],"solar_term","invalid"],
    [f=>delete f.chart.futou_branch,"futou_branch","missing"],
    [f=>f.chart.futou_branch="甲","futou_branch","invalid"]
  ];
  for(const [mutate,key,state] of brokenFacts){
    const f=controlledQimen();mutate(f);const projected=lookup(f);
    expect(projected.facts[key as keyof typeof projected.facts]).toEqual({state});
    expect(projected.sources).toEqual({state:"unavailable"});
    for(const other of fields.filter(k=>k!==key))
      expect(projected.facts[other as keyof typeof projected.facts]).toEqual(initial.facts[other as keyof typeof initial.facts]);
  }
  // The wire values are never recomputed/corrected even if a synthetic
  // otherwise well-shaped combination has a different yuan.
  const nonCalculated=controlledQimen();nonCalculated.chart.yuan="下元";
  expect(lookup(nonCalculated).facts.yuan).toEqual({state:"available",value:"下元"});

  const malformed:Array<(f:any)=>void>=[
    f=>f.rule_matches=[],
    f=>f.trace.pop(),
    f=>f.trace[1].step="wrong",
    f=>f.rule_matches[5].matched=false,
    f=>f.rule_matches[1].matched=false,
    f=>f.rule_matches[1].rule_id=f.rule_matches[5].rule_id="qimen.phase2.bureau",
    f=>f.rule_matches[5].rule_id="R00",
    f=>f.rule_matches[1].rule_id=f.rule_matches[5].rule_id="R042",
    f=>f.rule_matches[1].rule_id=f.rule_matches[5].rule_id="R42\n",
    f=>f.rule_matches[5].rule_id="R91",
    f=>f.rule_matches[5].evidence_ids.reverse(),
    f=>f.rule_matches[1].evidence_ids=[],
    f=>f.rule_matches[5].evidence_ids=["E01"],
    f=>f.rule_matches[1].evidence_ids=f.rule_matches[5].evidence_ids=["E13","E13"],
    f=>f.rule_matches[1].evidence_ids=f.rule_matches[5].evidence_ids=["E99"],
    f=>f.rule_matches[1].evidence_ids=f.rule_matches[5].evidence_ids=["private-id"],
    f=>f.rule_matches.push({...f.rule_matches[1],matched:false}),
    f=>f.rule_matches[2].rule_id=f.rule_matches[1].rule_id,
    f=>f.rule_matches.push({...f.rule_matches[5]}),
    f=>{f.rule_matches[5]={...f.rule_matches[0],kind:"algorithm_selection"};}, // other executed step
    f=>{[f.rule_matches[0],f.rule_matches[1]]=[f.rule_matches[1],f.rule_matches[0]];}, // changed source step order
    f=>delete f.evidence.E13,
    f=>delete f.evidence.E13.original_text_excerpt,
    f=>f.evidence.E13.classic_title_excerpt="true",
    f=>f.evidence.E13.original_text=" \n ",
    f=>f.evidence.E13.original_text="长".repeat(121),
    f=>f.evidence.E23.evidence_level="UNKNOWN",
    f=>{f.evidence.E13.title=f.evidence.E13.classic_title;delete f.evidence.E13.classic_title;},
  ];
  for(const mutate of malformed){
    const f=controlledQimen();mutate(f);const projected=lookup(f);
    expect(projected.facts).toEqual(initial.facts); // real-looking facts kept separate, citations withheld
    expect(projected.sources).toEqual({state:"unavailable"});
  }
  const noC=controlledQimen();noC.evidence.E13.evidence_level="A";noC.evidence.E17.evidence_level="B";
  expect(lookup(noC).sources).toEqual({state:"no_c"});
});

async function verifyPanel(panel:Locator,f:any){
  await expect(panel).toBeVisible();
  for(const key of fields)await expect(panel.locator('[data-qimen-bureau-fact="'+key+'"]')).toHaveText(String(f.chart[key]));
  await panel.locator("summary").click();
  const records=panel.locator("[data-qimen-bureau-citation]");await expect(records).toHaveCount(2);
  for(const [i,id] of ["E13","E17"].entries()){
    expect(await records.nth(i).locator("[data-qimen-bureau-title]").textContent()).toBe(f.evidence[id].classic_title);
    const text=records.nth(i).locator("[data-qimen-bureau-text]");
    expect(await text.textContent()).toBe(f.evidence[id].original_text);
    expect(await text.innerText()).toBe(f.evidence[id].original_text);
    expect(await text.evaluate(el=>getComputedStyle(el).whiteSpace)).toBe("pre-wrap");
  }
  await expect(records.first()).toContainText("书名截取");await expect(records.first()).toContainText("原文截取");
  await expect(records.last()).toContainText("短引");
  await expect(panel).not.toContainText("合成其他历法短引");
  await expect(panel).not.toContainText("合成D，不展示");
  expect(await panel.innerHTML()).not.toMatch(/private-id|private-location|R42|E13/);
}
async function assertContrast(panel:Locator){
  const min=await panel.evaluate(el=>{
    const parse=(s:string)=>s.match(/[\d.]+/g)!.map(Number);
    const luminance=(c:number[])=>c.slice(0,3).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4}).reduce((v,c,i)=>v+c*[.2126,.7152,.0722][i],0);
    return Math.min(...[...el.querySelectorAll("h3,p,dt,dd,summary,strong,small")].map(text=>{
      const colors:number[][]=[];let element:Element|null=text;
      while(element){colors.push(parse(getComputedStyle(element).backgroundColor));element=element.parentElement;}
      let bg=[255,255,255];for(const c of colors.reverse()){const a=c[3]??1;bg=bg.map((v,i)=>v*(1-a)+c[i]*a);}
      const a=luminance(parse(getComputedStyle(text).color)),b=luminance(bg);
      return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
    }));
  });
  expect(min).toBeGreaterThanOrEqual(4.5);
}

test("controlled entry and detail agree, scoped C quotes remain literal, dual-theme geometry and prior evidence stay intact",async({page})=>{
  const f=controlledQimen(),requests:any[]=[],errors:string[]=[],aiPosts:string[]=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("request",r=>{if(r.method()==="POST"&&r.url().includes("/api/v1/ai/"))aiPosts.push(r.url())});
  await page.addInitScript(()=>localStorage.setItem("tianji.theme","night"));
  await page.route("**/api/v1/ai/status",r=>r.fulfill({json:{ai_enabled:false}}));
  await page.route("**/api/v1/public/execute",r=>{requests.push(r.request().postDataJSON());return r.fulfill({json:f});});
  await page.setViewportSize({width:390,height:844});
  await page.goto("/qimen");await page.locator("#field-date").fill(input.slice(0,10));await page.locator("#field-time").fill(input.slice(11,16));
  await page.locator('form button[type="submit"]').first().click();
  const pane=page.getByRole("region",{name:panelLabel});
  await verifyPanel(pane,f);await assertContrast(pane);
  const content=await pane.innerText();
  // Original nine-palace evidence content and old single summary are untouched.
  const original=page.getByRole("region",{name:"九宫查阅"});
  await expect(original.locator("summary")).toHaveCount(1);await original.locator("summary").click();
  await expect(original.locator("blockquote")).toHaveCount(6);await expect(original).toContainText("合成其他历法短引");
  await page.getByRole("link",{name:"查看完整结果页",exact:true}).click();
  await verifyPanel(pane,f);expect(await pane.innerText()).toEqual(content);
  expect(requests).toHaveLength(2);expect(requests[1]).toEqual(requests[0]);
  for(const theme of ["night","paper"]){
    if(theme==="paper")await page.getByRole("button",{name:"切换为米白宣纸主题"}).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme",theme);
    for(const width of [360,390,1280]){
      await page.setViewportSize({width,height:844});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
      expect(await pane.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
      expect((await pane.locator("summary").boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await assertContrast(pane);
    }
  }
  expect(requests).toHaveLength(2);expect(errors).toEqual([]);expect(aiPosts).toEqual([]);
});

test("controlled incomplete inputs and forged or non-C attribution show precise refusal, not unrelated citations",async({page})=>{
  let f=controlledQimen(),requests=0;
  await page.route("**/api/v1/public/execute",r=>{requests++;return r.fulfill({json:f});});
  const panel=page.getByRole("region",{name:panelLabel});
  const badCases:Array<[(f:any)=>void,string,string]>=[
    [f=>delete f.chart.solar_term,"solar_term","本次未返回"],
    [f=>f.chart.calendar.solar_term="夏至","solar_term","资料不符，暂不呈现"],
    [f=>f.chart.bureau=0,"bureau","资料不符，暂不呈现"],
    [f=>f.rule_matches[5].rule_id="R99","bureau","7"],
    [f=>f.rule_matches[5].evidence_ids.reverse(),"bureau","7"],
    [f=>f.rule_matches[1].evidence_ids=f.rule_matches[5].evidence_ids=["E13","E13"],"bureau","7"],
    [f=>delete f.evidence.E13.original_text_excerpt,"bureau","7"]
  ];
  for(const [mutate,key,value] of badCases){
    f=controlledQimen();mutate(f);await page.goto(detail);
    await expect(panel.locator('[data-qimen-bureau-fact="'+key+'"]')).toHaveText(value);
    await panel.locator("summary").click();
    await expect(panel.locator('[data-qimen-bureau-source-state="unavailable"]')).toBeVisible();
    await expect(panel.locator("[data-qimen-bureau-citation]")).toHaveCount(0);
    await expect(panel).not.toContainText("合成其他历法短引");
  }
  f=controlledQimen();f.evidence.E13.evidence_level="A";f.evidence.E17.evidence_level="B";await page.goto(detail);
  await expect(panel.locator('[data-qimen-bureau-fact="bureau"]')).toHaveText("7");
  await panel.locator("summary").click();
  await expect(panel.locator('[data-qimen-bureau-source-state="no_c"]')).toBeVisible();
  await expect(panel.locator("[data-qimen-bureau-citation]")).toHaveCount(0);
  expect(requests).toBe(badCases.length+1);
});
