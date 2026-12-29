import { test, expect } from "@playwright/test";

test("forty-eight verified dream example cards populate inputs without canned answers", async ({ page }) => {
  const calls: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" &&
        new URL(request.url()).pathname === "/api/v1/dream/culture") {
      calls.push(request.postData() || "");
    }
  });
  await page.goto("/dream-culture");
  const library = page.getByLabel("已审核梦象示例");
  await expect(library.getByRole("button", { name: /^填入.*梦境示例$/ })).toHaveCount(48);
    await expect(library.getByRole("button", { name: /^独立查阅.*原典$/ })).toHaveCount(48);
  expect(calls).toHaveLength(0);

  await page.getByRole("button", { name: "填入蛇咬梦境示例" }).click();
  await expect(page.getByLabel("梦境叙述")).toHaveValue("我梦见一条蛇咬住我的手");
  await expect(page.getByRole("button", { name: "填入蛇咬梦境示例" })).toHaveAttribute("aria-pressed", "true");
  expect(calls).toHaveLength(0);

  await page.getByRole("button", { name: "查阅梦象" }).click();
  await expect(page.locator(".dream-culture-match")).toContainText("蛇咬人主得大财");
  expect(calls).toHaveLength(1);

  await page.getByRole("button", { name: "填入拾钱梦境示例" }).click();
  await expect(page.locator(".dream-culture-match")).toHaveCount(0);
  await expect(page.getByLabel("梦境叙述")).toHaveValue("我梦见我捡到了钱");
  expect(calls).toHaveLength(1);

  await page.getByRole("button", { name: "查阅梦象" }).click();
  await expect(page.locator(".dream-culture-match")).toContainText("拾得钱物皆大吉");
  expect(calls).toHaveLength(2);
  expect(JSON.parse(calls[1])).toEqual({ dream_text: "我梦见我捡到了钱" });
});

test("verified scene cards remain readable and accessible on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 844 });
  await page.goto("/dream-culture");
  await expect(page.getByLabel("已审核梦象示例").getByRole("button", { name: /^填入.*梦境示例$/ })).toHaveCount(48);
    await expect(page.getByLabel("已审核梦象示例").getByRole("button", { name: /^独立查阅.*原典$/ })).toHaveCount(48);
  await page.getByRole("button", { name: "填入游鱼梦境示例" }).click();
  await expect(page.getByLabel("梦境叙述")).toHaveValue("我梦见一群鱼在水里游");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

// This spec requires the assembled reviewed runtime, not a stub. Each
// button sends the displayed synthetic narrative through the public API.
// Expected short excerpts are already published in DREAM_KNOWLEDGE_BATCH_01/02/03/05 and Golden tests.
const reviewedQuotes = ["蛇咬人主得大财","自在水中大吉利","身在火中贵人扶","飞上天富贵大吉","身坠井中疾病凶","乘龙入水有贵位","群鱼游水主有财","屋宅更新主大吉","兄弟相打大吉利","拾得钱物皆大吉","见人死自死皆吉","死人复活主有信","齿自落者父母凶","虎入宅中官职重","将棺入宅禄位至","行路逢雨有酒食","天火烧门主凶事","蛇行水内主迁荣","橋跨大河","夢應會試","結姻稱賀","忽起大風","簷水滴成冰","凡夢已故者或懷思所感"] as const;
const allScenes = [
  ["蛇咬", "蛇咬人"], ["入水", "自在水中"], ["火中", "身在火中"],
  ["飞天", "人飞上天"], ["坠井", "人坠井中"], ["乘龙", "乘龙入水"],
  ["游鱼", "群鱼游水"], ["新屋", "屋宅更新"], ["兄弟", "兄弟相打"], ["拾钱", "拾得钱物"],
  ["死亡", "见人死自死"], ["复活", "死人复活"], ["掉牙", "齿自落"],
  ["虎入宅", "虎入宅中"], ["棺入宅", "将棺入宅"], ["路遇雨", "行路逢雨"],
  ["天火烧门", "天火烧门"], ["蛇游水", "蛇行水内"],
  ["桥跨大河", "桥跨大河"], ["古代会试", "古代会试"],
  ["婚礼称贺", "婚礼称贺"],
  ["忽起大风", "忽起大风"], ["檐水滴成冰", "檐水滴成冰"], ["亡故亲人和思念", "亡故亲人和思念"],
] as const;

for (const entry of [
  { url: "/dream-culture", section: "已审核梦象示例", submit: "查阅梦象", api: "/api/v1/dream/culture", field: "matches" },
  { url: "/dream-interpret", section: "常见梦象快捷入口", submit: "解读梦境", api: "/api/v1/dream/interpret", field: "symbols" },
] as const) {
  test(`${entry.url} all twenty-four discoverable scenarios match real reviewed API and no bare entity overmatch`, async ({ page }) => {
    // Six additional real request/render cycles must not consume the historical 30s whole-test budget. Each assertion remains unchanged.
    test.setTimeout(90_000);
    await page.goto(entry.url);
    const explorer = page.getByLabel(entry.section);
    for (const [index, [label, expected]] of allScenes.entries()) {
      await explorer.getByRole("button", { name: `填入${label}梦境示例` }).click();
      const response = page.waitForResponse(r => new URL(r.url()).pathname === entry.api && r.request().method() === "POST");
      await page.getByRole("button", { name: entry.submit, exact: true }).click();
      const actual = await response;
      expect(actual.status()).toBe(200);
      const body = await actual.json();
      expect(body[entry.field]).toHaveLength(1);
      expect(body[entry.field][0].scene).toBe(expected);
      expect(body[entry.field][0].source_title).toBeTruthy();
      expect(body[entry.field][0].short_quote).toBeTruthy();
      expect(body[entry.field][0].short_quote).toBe(reviewedQuotes[index]);
      expect(body[entry.field][0].evidence_level).toBe("C");
      const result = page.locator(entry.field === "matches" ? ".dream-culture-match" : ".dream-interpret-symbol");
      await expect(result).toHaveCount(1);
      await expect(result).toContainText(expected);
    }
    for (const unsupported of ["我梦见老虎", "我梦见结婚了", "我没有梦见自己掉牙齿"]) {
      await page.getByLabel("梦境叙述").fill(unsupported);
      const response = page.waitForResponse(r => new URL(r.url()).pathname === entry.api && r.request().method() === "POST");
      await page.getByRole("button", { name: entry.submit, exact: true }).click();
      const actual = await response;
      expect(actual.status()).toBe(200);
      expect((await actual.json())[entry.field]).toHaveLength(0);
      await expect(page.getByRole("heading", { name: "暂无可核验的对应条目" })).toBeVisible();
    }
  });
}
