import {expect,test} from "@playwright/test";
// Actual sealed backend, no route interception. No protected quotation in public tests.
const endpoint="/api/v1/bazi/officer-wealth-culture";
test("real officer/wealth lookup renders both returned source excerpts without a birth request",async({page})=>{
 const posts:string[]=[];
 page.on("request",r=>{if(r.method()==="POST"&&r.url().includes("/api/v1/"))posts.push(new URL(r.url()).pathname)});
 await page.goto("/bazi-profile");
 const panel=page.locator("#bazi-officer-wealth-culture");
 await expect(panel).not.toHaveAttribute("open","");
 await panel.locator("summary").click();
 const field=panel.getByLabel("官财名目",{exact:true});
 const button=panel.getByRole("button",{name:"查阅官财名义"});
 const result=panel.getByRole("region",{name:"官财正偏原典结果"});
 await expect(button).toBeDisabled();
 for(const name of ["正官","偏官","正财","偏财"]){
   await field.selectOption(name);await expect(result).toHaveCount(0);
   const pending=page.waitForResponse(r=>new URL(r.url()).pathname===endpoint&&r.request().method()==="POST");
   await button.click();
   const reply=await pending;expect(reply.status()).toBe(200);expect(reply.request().postDataJSON()).toEqual({name});
   const body=await reply.json();expect(body.key).toBe(name);expect(body.ai_enabled).toBe(false);
   await expect(result.locator("article")).toHaveCount(2);
   for(let j=0;j<2;j++){
     await expect(result.locator("article").nth(j)).toContainText(body.editions[j].text);
     await expect(result.locator("article").nth(j)).toContainText(body.editions[j].locator);
     await expect(result.locator("article").nth(j)).toContainText("C级");
   }
 }
 expect(posts).toEqual(Array(4).fill(endpoint));
});
