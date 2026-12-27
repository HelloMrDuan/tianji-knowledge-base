import { test, expect } from "@playwright/test";

// Candidate discovery: real reviewed APIs only. The original 24 exact-quote
// checks remain elsewhere. No new classical text is embedded in this spec.
const newExamples = [
  ["猫捉老鼠", "猫捉老鼠", "梦见猫捉老鼠"],
  ["猫吞活鱼", "猫吞活鱼", "梦见猫吞下一条活鱼"],
  ["狗咬人", "狗咬人", "梦见狗咬我"],
  ["两狗互咬", "两狗互咬", "梦见两只狗互相咬"],
  ["狗说人话", "狗说人话", "梦见狗竟然口吐人言"],
  ["母猪生小猪", "母猪生小猪", "梦见母猪生下小猪"],
  ["小孩骑马", "小孩骑马", "梦见一个小孩骑马"],
  ["燕子梁间飞舞", "燕子梁间飞舞", "梦见燕子在房梁间飞舞"],
  ["燕子林木筑巢", "燕子林木筑巢", "梦见燕子在林间树上筑巢"],
  ["钓得大鱼", "钓得大鱼", "梦见钓到一条大鱼"],
  ["鱼飞在天", "鱼飞在天", "梦见鱼在天空飞"],
  ["怕雷捂耳", "怕雷捂耳", "梦见怕雷声而捂住耳朵"],
  ["露中行走衣鞋湿", "露中行走衣鞋湿", "梦见在露水中走路衣服和鞋都湿了"],
  ["雪落身上", "雪落身上", "梦见雪落在我身上"],
  ["卧在雪地", "卧在雪地", "梦见自己躺在雪地上"],
  ["卧在椅上", "卧在椅上", "梦见自己躺在椅子上"],
  ["铺设被褥", "铺设被褥", "梦见铺被褥"],
  ["堂屋倾塌", "堂屋倾塌", "梦见堂屋倾塌"],
  ["外人端坐堂屋主位", "外人端坐堂屋主位", "梦见外人端坐在自家堂屋主位像主人一样"],
] as const;

for (const route of [
  { url: "/dream-culture", section: "已审核梦象示例", submit: "查阅梦象", api: "/api/v1/dream/culture", field: "matches" },
  { url: "/dream-interpret", section: "常见梦象快捷入口", submit: "解读梦境", api: "/api/v1/dream/interpret", field: "symbols" },
] as const) {
  test(`${route.url} verifies all 19 newly admitted catalogue entries against real APIs`, async ({ page }) => {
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
