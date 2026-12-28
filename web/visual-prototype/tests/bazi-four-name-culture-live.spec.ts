import {expect,test} from "@playwright/test";

// Real deployed-on-test-machine backend. No intercepts, no mocked responses.
test("live: four names display only actual reviewed two-edition evidence and AI stays off",async({page,request})=>{
 const before=await request.get("/api/v1/ai/status");expect(before.ok()).toBeTruthy();expect((await before.json()).ai_enabled).toBe(false);
 await page.goto("/bazi-profile");
 const panel=page.locator("#bazi-four-name-culture");
 await panel.locator("summary").click();
 const select=page.getByLabel("名目",{exact:true}),button=page.getByRole("button",{name:"查阅名义",exact:true});
 const result=page.getByRole("region",{name:"印食官财原典结果"});
 const other:string[]=[];page.on("request",r=>{if(r.method()==="POST"&&r.url().includes("/api/v1/")&&!r.url().endsWith("/api/v1/bazi/four-name-culture"))other.push(r.url())});
 for(const name of ["印","食","官","財"]){
  await select.selectOption(name);await expect(result).toHaveCount(0);
  const [response]=await Promise.all([page.waitForResponse(r=>r.url().endsWith("/api/v1/bazi/four-name-culture")&&r.request().method()==="POST"),button.click()]);
  expect(response.status()).toBe(200);expect(response.request().postDataJSON()).toEqual({name});
  const data=await response.json();expect(data.key).toBe(name);expect(data.ai_enabled).toBe(false);
  expect(data.editions).toHaveLength(2);await expect(result).toContainText(data.gloss);
  for(let i=0;i<2;i++){
    const citation=result.locator("article").nth(i);expect(data.editions[i].grade).toBe("C");
    await expect(citation.locator("blockquote")).toHaveText(data.editions[i].text);
    await expect(citation).toContainText(data.editions[i].locator);
    await expect(citation).toContainText(data.editions[i].edition);
  }
 }
 expect(other).toEqual([]);
 const after=await request.get("/api/v1/ai/status");expect(after.ok()).toBeTruthy();expect((await after.json()).ai_enabled).toBe(false);
});
