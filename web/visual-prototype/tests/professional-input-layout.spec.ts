import { expect, test } from "@playwright/test";

const key="tianji.profile.birth.v1";
const cases=[
 {id:"bazi-profile",scope:".bazi-input-card",first:"[role=tab]",max:1150},
 {id:"ziwei",scope:".entry-workspace",first:"#field-calendar",max:1050},
 {id:"qimen",scope:".entry-workspace",first:"#field-date",max:880},
 {id:"liuren",scope:".entry-workspace",first:"#field-date",max:880},
];
for(const theme of ["night","paper"])for(const width of [360,390,1440]){
 test(`four input paths, no overflow or fixed substitute ${theme}/${width}`,async({page})=>{
  await page.addInitScript(t=>localStorage.setItem("tianji.theme",t),theme);
  await page.setViewportSize({width,height:844});
  let posts=0; page.on("request",r=>{if(r.method()==="POST")posts++});
  for(const c of cases){
   await page.goto("/"+c.id);const root=page.locator(c.scope),first=root.locator(c.first).first(),submit=root.locator("button[type=submit]");
   await expect(first).toBeVisible(); await expect(submit).toBeVisible();
   await page.evaluate(()=>window.scrollTo(0,0));
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
   if(width<=390){expect((await first.boundingBox())!.y).toBeLessThan(590);expect((await submit.boundingBox())!.y).toBeLessThan(c.max);}
   for(const el of await root.locator("button,select,input:not([type=checkbox]),textarea").all())if(await el.isVisible())expect((await el.boundingBox())!.height).toBeGreaterThanOrEqual(44);
   await root.getByRole("button",{name:"填入示例",exact:true}).click();expect(posts).toBe(0);
   if(c.id==="bazi-profile"){
    expect(await page.evaluate(k=>localStorage.getItem(k),key)).toBe(null);
    expect((await root.getByRole("button",{name:"保存资料",exact:true}).boundingBox())!.y).toBeGreaterThan((await submit.boundingBox())!.y);
   }else{
    await expect(root.locator("#field-timezone")).toHaveAttribute("readonly","");
    await root.getByRole("button",{name:"清空",exact:true}).click();
    await expect(root.locator("#field-date")).toHaveValue("");
   }
  }
 });
}
test("archive unknown-time save, restore, valid payload, cancel and clear",async({page})=>{
 await page.setViewportSize({width:390,height:844});
 const requests:any[]=[];
 await page.route("**/api/v1/public/execute",async r=>{requests.push(r.request().postDataJSON());await r.fulfill({status:422,json:{detail:{message:"受控计算拒绝"}}});});
 await page.goto("/bazi-profile");
 const form=page.locator(".bazi-input-card"),submit=form.getByRole("button",{name:"生成基础档案"}),saved=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)||"null"),key);
 await submit.click();await expect(form.getByRole("alert").first()).toBeVisible();
 await form.getByRole("button",{name:"填入示例"}).click();
 await form.getByLabel("不知道出生时间").check();await submit.click();expect(requests).toHaveLength(0);
 await form.getByRole("button",{name:"保存资料",exact:true}).click();expect(await saved()).toMatchObject({year:2000,timeUnknown:true,time:""});
 await page.reload();await expect(form.getByLabel("不知道出生时间")).toBeChecked();
 await form.getByRole("button",{name:"填入示例"}).click();await submit.click();
 await expect(form.getByRole("alert")).toContainText("受控计算拒绝");
 expect(requests).toHaveLength(1);expect(requests[0]).toMatchObject({domain:"bazi",input:{value:"2000-01-07T12:00:00+08:00",zone:"Asia/Shanghai",strength_variant:"ditiansui-root-visibility-v1"},explain:false});
 expect(await saved()).toMatchObject({timeUnknown:true});
 await form.getByRole("button",{name:"清除全部本机资料",exact:true}).click();await form.getByRole("button",{name:"取消",exact:true}).click();expect(await saved()).not.toBeNull();
 await form.getByRole("button",{name:"清除本机资料",exact:true}).click();expect(await saved()).toBeNull();await expect(form.locator(".birth-date-row select").first()).toHaveValue("");
 await form.getByRole("button",{name:"填入示例"}).click();await form.getByRole("button",{name:"保存资料",exact:true}).click();
 await form.getByRole("button",{name:"清除全部本机资料",exact:true}).click();await form.getByRole("button",{name:"确认清除",exact:true}).click();expect(await saved()).toBeNull();
});
for(const id of ["ziwei","qimen","liuren"]){
 test(`${id} validated request exact and local reset/no personal data`,async({page})=>{
  const reqs:any[]=[];await page.route("**/api/v1/public/execute",async r=>{reqs.push(r.request().postDataJSON());await r.fulfill({status:422,json:{detail:{message:"受控计算拒绝"}}});});
  await page.goto("/"+id);const f=page.locator(".entry-workspace"),submit=f.getByRole("button",{name:"确认资料"});
  await submit.click();expect(reqs).toHaveLength(0);
  await f.getByRole("button",{name:"填入示例"}).click();
  if(id==="ziwei"){
   for(const field of ["gender","school","ratHour"])await expect(f.locator("#field-"+field)).toBeDisabled();
   await f.locator("#field-calendar").selectOption("农历");await f.locator("#field-leapMonth").selectOption("闰月");await submit.click();
   await expect(f.getByRole("alert")).toContainText("暂不支持闰月");expect(reqs).toHaveLength(0);
   await f.getByRole("button",{name:"填入示例"}).click();
  }else await f.locator("#field-subject").fill("合成备注不外传");
  await submit.click();await expect(f.getByRole("alert")).toContainText("受控计算拒绝");
  expect(reqs).toHaveLength(1);expect(reqs[0].input).toEqual(id==="ziwei"?{value:"1996-05-18T09:30:00+08:00",year_boundary:"lunar-new-year"}:{value:"2026-10-03T09:30:00+08:00"});
  expect(await page.evaluate(k=>localStorage.getItem(k),key)).toBeNull();
  await f.getByRole("button",{name:"清空",exact:true}).click();await expect(f.locator("#field-date")).toHaveValue("");await expect(f.getByRole("alert")).toHaveCount(0);
 });
}
