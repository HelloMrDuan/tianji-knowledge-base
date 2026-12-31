import {expect,test} from "@playwright/test";
// Actual sealed backend, no route interception. No protected quotation in public tests.
const endpoint="/api/v1/bazi/yin-daoshi-culture";
test("real yin daoshi lookup renders both returned source excerpts without a birth request",async({page})=>{
 const posts:string[]=[];
 page.on("request",r=>{if(r.method()==="POST"&&r.url().includes("/api/v1/"))posts.push(new URL(r.url()).pathname)});
 await page.goto("/bazi-profile");
 const panel=page.locator("#bazi-yin-daoshi-culture");
 await expect(panel).not.toHaveAttribute("open","");
 await panel.locator("summary").click();
 const field=panel.getByLabel("印绶倒食名目",{exact:true});
 const button=panel.getByRole("button",{name:"查阅印绶倒食名义"});
 const result=panel.getByRole("region",{name:"印绶倒食原典结果"});
 await expect(button).toBeDisabled();
 for(const name of ["印绶","倒食"]){
   await field.selectOption(name);await expect(result).toHaveCount(0);
   const pending=page.waitForResponse(r=>new URL(r.url()).pathname===endpoint&&r.request().method()==="POST");
   await button.click();
   const reply=await pending;expect(reply.status()).toBe(200);expect(reply.request().postDataJSON()).toEqual({name});
   const body=await reply.json();expect(body.key).toBe(name);expect(body.ai_enabled).toBe(false);expect(body.editions[0].text.length).toBe(name==="印绶"?25:7);
   await expect(result.locator("article")).toHaveCount(2);
   for(let j=0;j<2;j++){
     await expect(result.locator("article").nth(j)).toContainText(body.editions[j].text);
     await expect(result.locator("article").nth(j)).toContainText(body.editions[j].locator);
     await expect(result.locator("article").nth(j)).toContainText("C级");
   }
 }
 expect(posts).toEqual(Array(2).fill(endpoint));
});
