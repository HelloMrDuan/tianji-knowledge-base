import { test, expect } from "@playwright/test";

// Fourth-batch candidate discovery: real reviewed APIs only. The preceding 43 reviewed scene
// checks remain elsewhere. No new classical text is embedded in this spec.
const newExamples = [
  ["科举看榜", "科举看榜", "梦见自己查看古代科举榜单"],
  ["自家屋内起火", "自家屋内起火", "梦见我家屋内起火"],
  ["邻火延烧自家", "邻火延烧自家", "梦见邻居家起火蔓延到我家房子"],
  ["持火把行路", "持火把行路", "梦见自己举着火把在路上行走"],
  ["盗贼入室后离开", "盗贼入室后离开", "梦见小偷进入我家房间后又离开"],
] as const;

for (const route of [
  { url: "/dream-culture", section: "已审核梦象示例", submit: "查阅梦象", api: "/api/v1/dream/culture", field: "matches" },
  { url: "/dream-interpret", section: "常见梦象快捷入口", submit: "解读梦境", api: "/api/v1/dream/interpret", field: "symbols" },
] as const) {
  test(`${route.url} verifies all 5 fourth-batch catalogue entries against real APIs`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({width:390,height:844});
    await page.goto(route.url);
    const explorer=page.getByLabel(route.section);
    const input=page.getByLabel("梦境叙述");
    const dialog=page.getByRole("dialog");
    const matchesPath=(r: {url():string,request():{method():string}}, path: string) =>
      new URL(r.url()).pathname===path && r.request().method()==="POST";
    const submit=page.getByRole("button",{name:route.submit,exact:true});
    for (const [label,scene,example] of newExamples) {
      const opener=explorer.getByRole("button",{name:`独立查阅${scene}原典`,exact:true});
      await input.fill("我梦见我捡到了钱");
      const [resp]=await Promise.all([page.waitForResponse(r=>matchesPath(r,"/api/v1/dream/culture")),opener.click()]);
      expect(resp.status()).toBe(200);
      expect(resp.request().postDataJSON()).toEqual({dream_text:example});
      expect(resp.headers()["cache-control"]).toBe("no-store");
      const body=await resp.json();
      expect(body.matches).toHaveLength(1);
      const match=body.matches[0];
      expect(match.scene).toBe(scene);
      expect(match.evidence_level).toBe("C");
      expect(match.source_title).toBeTruthy();
      expect(match.short_quote).toBeTruthy();
      await expect(dialog.getByRole("heading",{name:scene,exact:true})).toBeVisible();
      await expect(dialog.locator("blockquote")).toHaveText(match.short_quote);
      await expect(input).toHaveValue("我梦见我捡到了钱");
      await dialog.getByRole("button",{name:"返回原查找"}).click();
      await expect(dialog).not.toBeVisible();
      await expect(opener).toBeFocused();
      await explorer.getByRole("button",{name:`填入${label}梦境示例`,exact:true}).click();
      await expect(input).toHaveValue(example);
      const [selected]=await Promise.all([page.waitForResponse(r=>matchesPath(r,route.api)),submit.click()]);
      expect(selected.status()).toBe(200);
      const value=await selected.json();
      expect(value[route.field]).toHaveLength(1);
      expect(value[route.field][0].scene).toBe(scene);
      expect(value[route.field][0].short_quote).toBe(match.short_quote);
      expect(value[route.field][0].source_title).toBe(match.source_title);
      expect(value[route.field][0].evidence_level).toBe("C");
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    }
  });
}
