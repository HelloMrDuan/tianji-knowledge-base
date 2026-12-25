// Original-machine loopback acceptance: real Ziwei chart, real homepage and detail, no mocked API.
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const raw=process.env.TIANJI_ZERO_BASE_URL || "";
const origin=new URL(raw);
if (origin.protocol!=="http:" || origin.hostname!=="127.0.0.1" || !origin.port || origin.pathname!=="/" || origin.search || origin.hash || origin.username || origin.password) process.exit(1);
const url=origin.origin;
const cases=[
 {date:"2024-02-05",actual:"癸卯",reference:"甲辰",month:"丙寅",day:"己亥",hour:"庚午",lunar:[2023,12,26]},
 {date:"2023-01-23",actual:"癸卯",reference:"壬寅",month:"癸丑",day:"辛巳",hour:"甲午",lunar:[2023,1,2]},
 {date:"2024-02-03",actual:"癸卯",reference:"癸卯",month:"乙丑",day:"丁酉",hour:"丙午",lunar:[2023,12,24]},
 {date:"2024-02-10",actual:"甲辰",reference:"甲辰",month:"丙寅",day:"甲辰",hour:"庚午",lunar:[2024,1,1]}
];
const s={success:false,checks:0,home:0,detail:0,manual:0,http200:0,http422:0,palaces:0,major_stars:0,boundary_differences:0,controls:0,external:0,sockets:0,pageErrors:0,ai_before:null,ai_after:null,failure_check:null};
let tag="setup", browser;
const check=(ok,t)=>{tag=t;if(!ok)throw Error("check");s.checks++};
const equal=(a,b,t)=>{tag=t;assert.deepEqual(a,b);s.checks++};
const expectChart=(v,c)=>{
 check(v.domain==="ziwei" && v.variant==="quanshu-lunar-iztro-mutagen-v1" && v.mode==="production" && v.deterministic===true,"variant");
 const cal=v.calendar;
 equal(cal.ziwei_year_ganzhi,c.actual,"actual_year");
 equal(cal.year_ganzhi,c.reference,"reference_year");
 equal(cal.ziwei_year_boundary,"lunar-new-year","boundary");
 equal([cal.lunar_year,cal.lunar_month,cal.lunar_day],c.lunar,"lunar");
 equal([cal.month_ganzhi,cal.day_ganzhi,cal.hour_ganzhi],[c.month,c.day,c.hour],"pillars");
 check(v.chart && Object.keys(v.chart.palaces||{}).length===12 && Object.keys(v.chart.major_stars||{}).length===14,"chart_not_fixture");
 s.palaces+=12;s.major_stars+=14;
 return v.chart;
};
const postBody=(r)=>r.request().postDataJSON();
const target=(r)=>r.url()===url+"/api/v1/public/execute" && r.request().method()==="POST";
const readReal=async(r,c)=>{
 check(r.status()===200,"real_http200");s.http200++;
 const body=postBody(r);equal(body.domain,"ziwei","request_domain");equal(body.input.value,c.date+"T12:00:00+08:00","request_value");
 equal(body.input.year_boundary,"lunar-new-year","request_boundary");
 check(body.mode==="production" && body.explain===false,"request_mode");
 return {body,chart:expectChart(await r.json(),c)};
};
const ai=async(ctx,k)=>{
 tag=k; const r=await ctx.request.get(url+"/api/v1/ai/status",{maxRedirects:0});
 check(r.status()===200 && (await r.json()).ai_enabled===false,k);s[k]=false;
};
try{
 check(!!process.env.PROTOTYPE_CHROMIUM,"chromium_path");
 tag="chromium_launch";browser=await chromium.launch({executablePath:process.env.PROTOTYPE_CHROMIUM,headless:true});
 for(const c of cases){
  tag="context";const ctx=await browser.newContext({serviceWorkers:"block"});
  try{
   await ctx.route("**/*",async route=>{
    const u=new URL(route.request().url());
    if(u.origin===url || u.protocol==="data:" || u.protocol==="blob:")await route.continue();
    else{s.external++;await route.abort();}
   });
   await ctx.routeWebSocket("**/*",ws=>{s.sockets++;ws.close();});
   const page=await ctx.newPage();
   page.on("pageerror",()=>s.pageErrors++);
   if(s.ai_before===null)await ai(ctx,"ai_before");
   tag="home_navigation";await page.goto(url+"/ziwei");
   await page.getByRole("button",{name:"填入示例"}).click();
   await page.locator("#field-date").fill(c.date);await page.locator("#field-time").fill("12:00");
   tag="home_real_request";
   const [home]=await Promise.all([page.waitForResponse(target),page.getByRole("button",{name:"确认资料"}).click()]);
   const h=await readReal(home,c);s.home++;
   const text="春节安星年 "+c.actual+" · 立春参考年 "+c.reference+" · 月 "+c.month+" · 日 "+c.day+" · 时 "+c.hour;
   tag="home_real_display";await page.locator(".entry-result .dual-core").getByText(text,{exact:false}).first().waitFor({state:"visible"});s.checks++;
   tag="detail_real_request";
   const [detail]=await Promise.all([page.waitForResponse(target),page.locator(".entry-result").getByRole("link",{name:"查看完整结果页"}).click()]);
   const d=await readReal(detail,c);s.detail++;
   equal(d.body,h.body,"same_real_request");equal(d.chart,h.chart,"same_real_chart");
   tag="detail_real_display";await page.locator(".template-state .dual-core").waitFor();await page.getByRole("tab",{name:"专业详解"}).click();
   await page.locator(".result-field-slots > div").filter({has:page.getByRole("heading",{name:"排盘历法",exact:true})}).getByText(text,{exact:false}).first().waitFor({state:"visible"});s.checks++;
   // Manual lunar calculation with exactly the chart's prepared year, date and hour.
   tag="manual_reference";const m=await ctx.request.post(url+"/api/v1/public/execute",{maxRedirects:0,data:{...h.body,input:{year_ganzhi:c.actual,lunar_month:c.lunar[1],lunar_day:c.lunar[2],hour_branch:c.hour[1]}}});
   check(m.status()===200,"manual200");s.http200++;s.manual++;const mv=await m.json();equal(mv.chart,h.chart,"manual_actual_year_chart_equal");
   if(c.actual===c.reference)s.controls++;else s.boundary_differences++;
   if(c===cases[cases.length-1]){
    for(const input of [{value:c.date+"T12:00:00+08:00"},{value:c.date+"T12:00:00+08:00",year_boundary:"lunar-new-year",year_ganzhi:c.reference}]){
     tag="invalid_request";const bad=await ctx.request.post(url+"/api/v1/public/execute",{maxRedirects:0,data:{...h.body,input}});
     check(bad.status()===422,"expected422");s.http422++;const body=await bad.json();equal(body.detail.code,"invalid_input","invalid_input");
    }
    await ai(ctx,"ai_after");
   }
  } finally {await ctx.close();}
 }
 check(s.home===4&&s.detail===4&&s.manual===4&&s.http200===12&&s.http422===2&&s.palaces===96&&s.major_stars===112&&s.boundary_differences===2&&s.controls===2,"matrix");
 check(s.external===0&&s.sockets===0&&s.pageErrors===0&&s.ai_before===false&&s.ai_after===false,"no_external_or_ai");
 s.success=true;
}catch(e){s.failure_check=tag;}
finally{if(browser)await browser.close();}
console.log(JSON.stringify(s));process.exit(s.success?0:1);
