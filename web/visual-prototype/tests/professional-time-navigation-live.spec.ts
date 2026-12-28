import {test,expect} from "@playwright/test";
import {timeResultHref,type TimeChartDomain} from "../src/public/professionalTimeNavigation";

// Trusted assembled backend only; deliberately not registered in public CI.
// No request stubbing; the actual backend must recalculate each selected hour.
for(const domain of ["qimen","liuren"] as TimeChartDomain[]){
  test(domain+" real adjacent-hour HTTP recalculation",async({page})=>{
    const start="2026-10-03T09:30:00+08:00", end="2026-10-03T11:30:00+08:00";
    const result=()=>page.waitForResponse(r=>r.url().includes("/api/v1/public/execute")&&r.request().method()==="POST");
    const nav=page.getByRole("navigation",{name:"占时连续查阅"});
    const initial=result();await page.goto(timeResultHref(domain,start));
    const r1=await initial;expect(r1.status()).toBe(200);
    const first=await r1.json();await expect(nav).toContainText(start.replace("T"," "));
    const adjacent=result();await nav.getByRole("link",{name:/后2小时/}).click();
    const r2=await adjacent;expect(r2.status()).toBe(200);
    const second=await r2.json();await expect(nav).toContainText(end.replace("T"," "));
    expect(r2.request().postDataJSON()).toEqual({...r1.request().postDataJSON(),input:{...r1.request().postDataJSON().input,value:end}});
    expect(second.domain).toBe(first.domain);
    expect(second.variant).toBe(first.variant);
    expect(second.calendar.hour_ganzhi).not.toEqual(first.calendar.hour_ganzhi);
    expect(second.chart).not.toEqual(first.chart);
    await expect(page.getByLabel("本次提交资料",{exact:true})).toContainText(end.replace("T"," "));
    const previous=result();await nav.getByRole("link",{name:/前2小时/}).click();
    const r3=await previous;expect(r3.status()).toBe(200);
    expect(r3.request().postDataJSON()).toEqual(r1.request().postDataJSON());
    const restored=await r3.json();
    expect(restored.calendar.hour_ganzhi).toEqual(first.calendar.hour_ganzhi);
    expect(restored.chart).toEqual(first.chart);
    await expect(nav).toContainText(start.replace("T"," "));
  });
}
