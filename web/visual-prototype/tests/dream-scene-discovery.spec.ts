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
] as const;

for (const route of PAGES) {
  test(`${route.url} discovers all 43 reviewed scenes, filters and submits without canned results`, async ({ page }) => {
    const posted: string[] = [];
    // Simulated unavailable backend: proves only the frontend request and
    // honest failure state, not knowledge coverage or inference.
    await page.route("**" + route.api, async (r) => {
      posted.push(r.request().postDataJSON().dream_text);
      await r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ detail: { message: "服务暂不可用" } }) });
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(route.url);
    const section = page.getByLabel(route.section);
    await expect(section.getByRole("button", { name: /^填入.*梦境示例$/ })).toHaveCount(43);
    await expect(section.getByRole("button", { name: /^独立查阅.*原典$/ })).toHaveCount(43);
    await expect(section.getByRole("status")).toHaveText("显示 43 / 43 项");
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
      await expect(section.getByRole("button", { name: /^填入.*梦境示例$/ })).toHaveCount(43);
    await expect(section.getByRole("button", { name: /^独立查阅.*原典$/ })).toHaveCount(43);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
  });
}
