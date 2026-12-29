import {test,expect,type Page} from "@playwright/test";
import {shiftedTimeValue,timeNavigationValue,timeResultHref,type TimeChartDomain} from "../src/public/professionalTimeNavigation";

const before="2026-12-28T22:28:00+08:00", after="2026-12-29T00:28:00+08:00";
const domains:TimeChartDomain[]=["qimen","liuren"];
const nav=(page:Page)=>page.getByRole("navigation",{name:"占时连续查阅"});
const next=(page:Page)=>nav(page).getByRole("link",{name:/后2小时/});
async function stub(page:Page,deny=false) {
  const calls:any[]=[];
  await page.route("**/api/v1/ai/status",r=>r.fulfill({json:{ai_enabled:false}}));
  await page.route("**/api/v1/public/execute",r=>{
    const req=r.request().postDataJSON();calls.push(req);
    if(deny&&req.input.value===after) return r.fulfill({status:422,json:{detail:{message:"受控占时拒绝"}}});
    const changed=req.input.value===after;
    const chart=req.domain==="qimen"?
      {dun:"阳遁",bureau:changed?2:1,yuan:"上元",chief_star:{names:["天蓬"],palace:1},chief_door:{name:"休门",palace:1}}:
      {method:changed?"元首":"重审",month_general:{name:"神后",branch:"子"},transmissions:["子","丑","寅"]};
    return r.fulfill({json:{domain:req.domain,variant:req.variant,mode:"production",deterministic:true,chart,evidence:{},rule_matches:[],trace:[],warnings:[],limitations:[],explanation:null,explanation_status:"disabled"}});
  });
  return calls;
}
test("fixed civil arithmetic: rollover, limits, ambiguous and invalid queries reject",()=>{
  const cases=[
    [before,1,after],
    [after,-1,before],
    ["2026-12-31T23:30+08:00",1,"2027-01-01T01:30:00+08:00"],
    ["2024-03-01T00:25:10+08:00",-1,"2024-02-29T22:25:10+08:00"],
    ["2023-03-01T00:25+08:00",-1,"2023-02-28T22:25:00+08:00"],
    ["1900-01-01T00:00+08:00",-1,null],
    ["2099-12-31T23:00+08:00",1,null],
  ] as const;
  for(const [value,dir,expected] of cases)expect(shiftedTimeValue(value,dir)).toBe(expected);
  for(const value of ["2026-02-29T10:00+08:00","2026-04-31T10:00+08:00","2026-12-29T24:00+08:00","2026-12-29T00:60+08:00","2026-12-29T00:00:60+08:00","2026-12-29T00:00+09:00","2026-12-29T00:00Z","1899-12-31T23:00+08:00","2100-01-01T00:00+08:00"]){
    expect(shiftedTimeValue(value,1)).toBeNull();
    expect(timeNavigationValue("value="+encodeURIComponent(value))).toBeNull();
  }
  const value="value="+encodeURIComponent(before);
  expect(timeNavigationValue(value)).toBe(before);
  for(const query of ["",value+"&"+value,value+"&extra=1","value="+before])expect(timeNavigationValue(query)).toBeNull();
});
for(const domain of domains){
  test(domain+" step and back issue exact new request; preserve variant, no explanation",async({page})=>{
    const calls=await stub(page);
    await page.setViewportSize({width:360,height:844});
    await page.goto(timeResultHref(domain,before));
    const core=page.getByTestId("core-interpretation");
    await expect(core).toBeFocused();
    await expect.poll(()=>core.evaluate(e=>{
      const nav=e.closest(".dual-layer")?.querySelector(".report-navigator")?.getBoundingClientRect();
      const heading=e.querySelector("h2")!.getBoundingClientRect();
      const bottom=document.querySelector(".mobile-bottom-nav")?.getBoundingClientRect();
      return e.getBoundingClientRect().top>=Math.max(0,nav?.bottom??0) && heading.bottom<=Math.min(innerHeight,bottom&&bottom.height&&bottom.top>0?bottom.top:innerHeight);
    })).toBe(true);
    await expect(nav(page)).toContainText(before.replace("T"," "));
    const first=calls[0]; expect(first.domain).toBe(domain);
    await next(page).click();
    await expect(core).toBeFocused();
    await expect(nav(page)).toContainText(after.replace("T"," "));
    await expect(page.getByLabel("本次提交资料",{exact:true})).toContainText(after.replace("T"," "));
    expect(calls).toHaveLength(2);
    expect(calls[1]).toEqual({...first,input:{...first.input,value:after}});
    expect(calls[1].explain).toBe(false);
    await page.goBack();
    await expect(nav(page)).toContainText(before.replace("T"," "));
    expect(calls).toHaveLength(3);expect(calls[2]).toEqual(first);
  });
  test(domain+" explicit previous control restores the previous civil date via a fresh request",async({page})=>{
    const calls=await stub(page);
    await page.goto(timeResultHref(domain,after));
    await expect(nav(page)).toContainText(after.replace("T"," "));
    await nav(page).getByRole("link",{name:/前2小时/}).click();
    await expect(nav(page)).toContainText(before.replace("T"," "));
    await expect(page.getByLabel("本次提交资料",{exact:true})).toContainText(before.replace("T"," "));
    expect(calls).toHaveLength(2);
    expect(calls[1]).toEqual({...calls[0],input:{...calls[0].input,value:before}});
    await next(page).click();
    await expect(nav(page)).toContainText(after.replace("T"," "));
    expect(calls).toHaveLength(3);expect(calls[2]).toEqual(calls[0]);
  });
  test(domain+" entry uses completed timestamp; edits invalidate controls",async({page})=>{
    const calls=await stub(page);
    await page.goto("/"+domain);
    await page.getByRole("button",{name:"填入示例"}).click();
    await page.locator("#field-date").fill("2026-12-28");
    await page.locator("#field-time").fill("22:28");
    await page.getByRole("button",{name:"确认资料"}).click();
    await expect(nav(page)).toContainText(before.replace("T"," "));
    await expect(next(page)).toHaveAttribute("href",timeResultHref(domain,after));
    expect(calls[0].input.value).toBe(before);
    await page.locator("#field-time").fill("22:29");
    await expect(nav(page)).toHaveCount(0);
    expect(calls).toHaveLength(1);
  });
  test(domain+" refusal clears old result, back retries original",async({page})=>{
    const calls=await stub(page,true);
    await page.goto(timeResultHref(domain,before));await expect(nav(page)).toBeVisible();
    await next(page).click();
    await expect(page.locator(".template-state").getByRole("alert")).toHaveText("受控占时拒绝");
    await expect(nav(page)).toHaveCount(0);
    await expect(page.getByTestId("core-interpretation")).toHaveCount(0);
    await page.goBack();await expect(nav(page)).toContainText(before.replace("T"," "));
    expect(calls.map(c=>c.input.value)).toEqual([before,after,before]);
  });
  test(domain+" preview, ambiguous query, offset and bounds",async({page})=>{
    const calls=await stub(page);
    await page.goto("/"+domain+"/result");await expect(nav(page)).toHaveCount(0);
    for(const href of [timeResultHref(domain,before)+"&value="+encodeURIComponent(after),timeResultHref(domain,before)+"&extra=1"]){
      await page.goto(href);
      await expect(page.locator(".template-state").getByRole("alert")).toContainText("歧义");
      await expect(page.getByTestId("core-interpretation")).toHaveCount(0);
      await expect(nav(page)).toHaveCount(0);
    }
    expect(calls).toHaveLength(0);
    const otherOffset="2026-12-28T22:28:00+09:00";
    await page.goto(timeResultHref(domain,otherOffset));
    await expect(page.getByTestId("core-interpretation")).toBeVisible();
    await expect(nav(page)).toHaveCount(0);
    expect(calls.map(c=>c.input.value)).toEqual([otherOffset]);
    await page.goto(timeResultHref(domain,"2099-12-31T23:30:00+08:00"));
    await expect(nav(page).getByRole("button",{name:/后2小时/})).toBeDisabled();
    await expect(nav(page).getByRole("link",{name:/前2小时/})).toBeVisible();
    for(const width of [320,390,1280]){
      await page.setViewportSize({width,height:844});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
      expect((await nav(page).getByRole("link").boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
  });
}
