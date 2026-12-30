import { test, expect } from "@playwright/test";
const pages = [
  { url: "/dream-culture", section: "已审核梦象示例", submit: "查阅梦象", path: "/api/v1/dream/culture", result: ".dream-culture-results" },
  { url: "/dream-interpret", section: "常见梦象快捷入口", submit: "解读梦境", path: "/api/v1/dream/interpret", result: ".dream-interpret-results" },
];
const isCulture = (r: {url():string,request():{method():string}}) => new URL(r.url()).pathname === "/api/v1/dream/culture" && r.request().method() === "POST";
for (const route of pages) {
  test(`${route.url} independent approved example reader does not replace current input, prior result or filter`, async ({page}) => {
    test.setTimeout(120000);
    await page.setViewportSize({width:390,height:844});
    await page.goto(route.url);
    const section = page.getByLabel(route.section);
    const input = page.getByLabel("梦境叙述");
    await input.fill("我梦见我捡到了钱");
    await Promise.all([
      page.waitForResponse(r=>new URL(r.url()).pathname===route.path && r.request().method()==="POST"),
      page.getByRole("button",{name:route.submit,exact:true}).click()
    ]);
    const result = page.locator(route.result);
    await expect(result).toBeVisible();
    await expect(result).toContainText("拾得钱物");
    const report = result.locator(route.url === "/dream-culture" ? ".dream-culture-match" : ".dream-interpret-symbol");
    const before = await report.textContent();
    await section.getByLabel("场景分类").selectOption("动物");
    await section.getByLabel("检索示例").fill("蛇");
    const opener = section.getByRole("button",{name:"独立查阅蛇咬人原典",exact:true});
    const [response] = await Promise.all([page.waitForResponse(isCulture),opener.click()]);
    expect(response.status()).toBe(200);
    expect(response.request().postDataJSON()).toEqual({dream_text:"我梦见一条蛇咬住我的手"});
    expect(response.headers()["cache-control"]).toBe("no-store");
    const actual = await response.json();
    expect(actual.matches).toHaveLength(1);
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading",{name:"蛇咬人",exact:true})).toBeVisible();
    await expect(dialog.locator("blockquote")).toHaveText(actual.matches[0].short_quote);
    await expect(dialog).toContainText(actual.matches[0].source_title);
    await expect(dialog).toContainText("版本、卷页未由本接口返回");
    await expect(dialog).toContainText("C级审核证据");
    await expect(dialog.getByRole("button",{name:"继续查阅虎入宅中原典"})).toBeVisible();
    const [follow] = await Promise.all([page.waitForResponse(isCulture),dialog.getByRole("button",{name:"继续查阅虎入宅中原典"}).click()]);
    expect(follow.status()).toBe(200);
    await expect(dialog.locator("blockquote")).toHaveText((await follow.json()).matches[0].short_quote);
    await page.keyboard.press("Escape");
    await expect(dialog).not.toBeVisible();
    await expect(opener).toBeFocused();
    await expect(input).toHaveValue("我梦见我捡到了钱");
    await expect(section.getByLabel("场景分类")).toHaveValue("动物");
    await expect(section.getByLabel("检索示例")).toHaveValue("蛇");
    expect(await report.textContent()).toBe(before);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  });
  test(`${route.url} refuses malformed and stale catalogue replies`,async ({page})=>{
    await page.route("**/api/v1/ai/status", r => r.fulfill({json:{api_version:"v1",ai_enabled:false,vendor_available:false,vendors:[],message:"AI 解读尚未启用"}}));
    await page.goto(route.url);
    const section = page.getByLabel(route.section);
    const opener=section.getByRole("button",{name:"独立查阅蛇咬人原典",exact:true});
    const match = { scene:"不相关", evidence_level:"C", cultural_reading:"不可显示", short_quote:"不可显示", source_title:"测试" };
    const base={api_version:"v1",status:"reviewed_cultural_matches",public_release:true,cultural_reference_only:true,ai_enabled:false,personal_prediction:false,matches:[match],unreviewed_topics:[],notice:"测试"};
    for (const bad of [base,{...base,matches:[]},{...base,matches:[{...match,scene:"蛇咬人",evidence_level:"A"}]},{...base,matches:[{...match,scene:"蛇咬人"},match]}]) {
      await page.route("**/api/v1/dream/culture",r=>r.fulfill({json:bad}));
      await opener.click();
      const dialog=page.getByRole("dialog");
      await expect(dialog.getByRole("alert")).toBeVisible();
      await expect(dialog.locator("blockquote")).toHaveCount(0);
      await dialog.getByRole("button",{name:"返回原查找"}).click();
      await expect(dialog).not.toBeVisible();
      await page.unroute("**/api/v1/dream/culture");
    }
    await page.route("**/api/v1/dream/culture",async r=>{
      await new Promise(resolve=>setTimeout(resolve,500));
      await r.fulfill({json:{...base,matches:[{...match,scene:"蛇咬人"}]}});
    });
    await opener.click();
    await page.getByRole("dialog").getByRole("button",{name:"返回原查找"}).click();
    await page.waitForTimeout(700);
    await expect(page.getByRole("dialog")).not.toBeVisible();
    await expect(page.locator("[data-testid=dream-scene-reader-entry]")).toHaveCount(0);
  });
}
