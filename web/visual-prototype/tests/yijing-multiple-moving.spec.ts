import { test, expect } from "@playwright/test";

const PUBLIC = "/api/v1/public/execute";
const MASK = [1, 3, 6];
const labels = ["初爻", "二爻", "三爻", "四爻", "五爻", "上爻"];

test("multi-moving selection sends exact sorted mask; invalid input and URL never silently run", async ({ page }) => {
  const sent: Record<string, unknown>[] = [];
  await page.route("**" + PUBLIC, async (r) => {
    sent.push(r.request().postDataJSON());
    await r.fulfill({ status: 503, contentType: "application/json", body: "{}" });
  });
  await page.goto("/yijing");
  await page.locator("#field-hexagram").selectOption("乾");
  await page.locator("#field-line").selectOption("多动爻（自选）");
  const group = page.getByRole("group", { name: "多动爻选择" });
  await expect(group.getByRole("checkbox")).toHaveCount(6);
  await group.getByRole("checkbox", {name: "上爻"}).check();
  await page.getByRole("button", {name: "确认资料"}).click();
  await expect(page.getByRole("alert")).toContainText("至少选择两个");
  expect(sent).toEqual([]);
  await group.getByRole("checkbox", {name: "初爻"}).check();
  await group.getByRole("checkbox", {name: "三爻"}).check();
  await page.getByRole("button", {name: "确认资料"}).click();
  await expect(page.getByRole("alert")).toBeVisible();
  expect(sent[0]).toMatchObject({domain: "yijing", input:{bits: "111111", changing_lines: MASK}, mode:"production", explain: false});
  await page.setViewportSize({width:360,height:844});
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("button", {name:"清空"}).click();
  await page.locator("#field-line").selectOption("多动爻（自选）");
  await expect(group.locator("input:checked")).toHaveCount(0);
  for (const invalid of ["1,7","1,1","1,,2","1.5,2","1x,2","1&changing_lines=2"]) {
    await page.goto("/yijing/result?bits=111111&changing_lines="+invalid);
    await expect(page.getByRole("alert")).toContainText("动爻参数无效");
    expect(sent).toHaveLength(1);
  }
});

test("real controlled runtime: mixed and complete multi-moving masks round-trip with accurate transform", async ({ page }) => {
  // Requires assembled approved backend. No intercepted or stubbed responses.
  for (const mask of [MASK, [1, 2, 3, 4, 5, 6]]) {
    await page.goto("/yijing");
    await page.locator("#field-hexagram").selectOption("乾");
    await page.locator("#field-line").selectOption("多动爻（自选）");
    const group = page.getByRole("group", {name:"多动爻选择"});
    for (const n of [...mask].reverse()) await group.getByRole("checkbox", {name:labels[n-1]}).check();
    const waiting = page.waitForResponse(r => new URL(r.url()).pathname===PUBLIC && r.request().method()==="POST");
    await page.getByRole("button", { name: "确认资料" }).click();
    const reply = await waiting;
    expect(reply.status()).toBe(200);
    const sent = reply.request().postDataJSON();
    expect(sent.input).toEqual({bits:"111111", changing_lines:mask});
    const body = await reply.json();
    const expected = [..."111111"].map((bit,i)=>mask.includes(i+1) ? (bit==="1"?"0":"1") : bit).join("");
    expect(body.chart.original.binary).toBe("111111");
    expect(body.chart.change.binary).toBe(expected);
    expect(body.explanation_status).toBe("disabled");
    await expect(page.locator(".entry-result")).toContainText(mask.map(n=>labels[n-1]).join("、"));
    await expect(page.locator(".entry-result")).toContainText(body.chart.change.name);
    const link = page.getByRole("link", {name:"查看完整结果页"});
    await expect(link).toHaveAttribute("href", "/yijing/result?bits=111111&changing_lines="+mask.join(","));
    const again = page.waitForResponse(r=>new URL(r.url()).pathname===PUBLIC && r.request().method()==="POST");
    await link.click();
    const detail = await again;
    expect(detail.status()).toBe(200);
    expect(detail.request().postDataJSON().input).toEqual(sent.input);
    expect((await detail.json()).chart.change.binary).toBe(expected);
    await expect(page.locator(".template-chart")).toContainText(body.chart.change.name);
  }
});
