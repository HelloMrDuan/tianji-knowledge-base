import { test, expect } from "@playwright/test";

const PAGES = [
  { url: "/dream-culture", section: "已审核梦象示例", submit: "查阅梦象", api: "/api/v1/dream/culture" },
  { url: "/dream-interpret", section: "常见梦象快捷入口", submit: "解读梦境", api: "/api/v1/dream/interpret" },
] as const;

const CHECKED_EXAMPLES = [
  ["死亡", "我梦见自己死了"],
  ["复活", "我梦见死人复活了"],
  ["掉牙", "我梦见自己掉牙齿"],
  ["虎入宅", "我梦见一只老虎跑进我家"],
  ["棺入宅", "我梦见棺材被抬进我家"],
  ["路遇雨", "我梦见在路上遇到雨"],
  ["天火烧门", "我梦见天火烧了我家门"],
  ["蛇游水", "我梦见一条蛇在水里游"],
  ["桥跨大河", "我梦见一座桥横跨大河"],
  ["古代会试", "我梦见我在古代参加科举会试"],
  ["婚礼称贺", "我梦见自己举行婚礼并受到宾客祝贺"],
  ["科举看榜", "梦见自己查看古代科举榜单"],
  ["自家屋内起火", "梦见我家屋内起火"],
  ["邻火延烧自家", "梦见邻居家起火蔓延到我家房子"],
  ["持火把行路", "梦见自己举着火把在路上行走"],
  ["盗贼入室后离开", "梦见小偷进入我家房间后又离开"],
  ["与人对坐流泪", "梦见和人对坐流泪"],
  ["放声大哭且流泪", "梦见自己放声大哭泪流满面"],
  ["屋内乘船", "梦见我在房间里坐船"],
  ["乘船看日月", "梦见我乘船看日月"],
  ["登舟渡关津", "梦见登舟渡关津"],
  ["船中饮酒", "梦见我在船上喝酒"],
  ["身卧小舟", "梦见我躺在小船里"],
  ["船舱漏水沾衣", "梦见船舱漏水弄湿我的衣服"],
  ["江中覆舟获另一船救上岸", "梦见我在江里翻船后被另一艘船救上岸"],
  ["顺帆达岸", "梦见顺帆达岸"],
] as const;

for (const route of PAGES) {
  test(`${route.url} discovers all 50 reviewed scenes, filters and submits without canned results`, async ({ page }) => {
    const posted: string[] = [];
    await page.route("**/api/v1/ai/status", r => r.fulfill({json:{api_version:"v1",ai_enabled:false,vendor_available:false,vendors:[],message:"AI 解读尚未启用"}}));
    // Simulated unavailable backend: proves only the frontend request and
    // honest failure state, not knowledge coverage or inference.
    await page.route("**" + route.api, async (r) => {
      posted.push(r.request().postDataJSON().dream_text);
      await r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ detail: { message: "服务暂不可用" } }) });
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(route.url);
    const section = page.getByLabel(route.section);
    await expect(section.getByRole("button", { name: /^填入.*梦境示例$/ })).toHaveCount(58);
    await expect(section.getByRole("button", { name: /^独立查阅.*原典$/ })).toHaveCount(58);
    await expect(section.getByRole("status")).toHaveText("显示 58 / 58 项");
    const inputBox = await page.getByLabel("梦境叙述").boundingBox();
    const sectionBox = await section.boundingBox();
    expect(inputBox!.y).toBeLessThan(sectionBox!.y);
    expect(inputBox!.y).toBeLessThan(844);
    console.log("mobile input top", route.url, Math.round(inputBox!.y));
    for (const [label, example] of CHECKED_EXAMPLES) {
      await section.getByRole("button", { name: `填入${label}梦境示例` }).click();
      await expect(page.getByLabel("梦境叙述")).toHaveValue(example);
      await expect(page.getByLabel("梦境叙述")).toBeFocused();
    }
    expect(posted).toEqual([]);
    await section.getByLabel("场景分类").selectOption("动物");
    await expect(section.getByRole("button", { name: /^填入.*梦境示例$/ })).toHaveCount(16);
    await expect(section.getByRole("button", { name: /^独立查阅.*原典$/ })).toHaveCount(16);
    await section.getByLabel("检索示例").fill("蛇");
    await expect(section.getByRole("button", { name: /^填入.*梦境示例$/ })).toHaveCount(2);
    await expect(section.getByRole("button", { name: /^独立查阅.*原典$/ })).toHaveCount(2);
    await section.getByLabel("检索示例").fill("考试");
    await expect(section.getByRole("button", { name: /^填入.*梦境示例$/ })).toHaveCount(0);
    await expect(section.getByRole("button", { name: /^独立查阅.*原典$/ })).toHaveCount(0);
    await expect(section.getByText("没有对应的已审示例。", { exact: false })).toBeVisible();
    await section.getByLabel("检索示例").fill("蛇");
    await section.getByRole("button", { name: "填入蛇游水梦境示例" }).click();
    await page.getByRole("button", { name: route.submit, exact: true }).click();
    await expect(page.getByRole("alert")).toBeVisible();
    expect(posted).toEqual(["我梦见一条蛇在水里游"]);
    // Category and query remain usable at phone widths.
    for (const width of [360, 390, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      await section.getByLabel("场景分类").selectOption("全部");
      await section.getByLabel("检索示例").fill("");
      await expect(section.getByRole("button", { name: /^填入.*梦境示例$/ })).toHaveCount(58);
    await expect(section.getByRole("button", { name: /^独立查阅.*原典$/ })).toHaveCount(58);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
  });
}
