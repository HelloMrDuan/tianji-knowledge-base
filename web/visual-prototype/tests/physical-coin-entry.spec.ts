import { expect, test, type Page } from "@playwright/test";

// Real Chromium input + transport contract with controlled backend response.
// A live sealed-engine acceptance must independently reuse this same route.
const EXEC = "/api/v1/public/execute";
const labels = ["初爻", "二爻", "三爻", "四爻", "五爻", "上爻"];
const fixture = (values: number[]) => ({
  domain: "liuyao", variant: "jingfang-eight-palaces-v1", deterministic: true, mode: "production",
  chart: {
    original: { name: "合成测试本卦", number: 2, lower: "坤", upper: "坤" },
    changed: { name: "合成测试变卦", number: 24 },
    palace: { palace: "坤", element: "土", shi: 6, ying: 3 },
    changing_lines: values.flatMap((n, i) => [6, 9].includes(n) ? [i + 1] : []),
    lines: values.map((n, i) => ({ position: i + 1, value: n, moving: [6, 9].includes(n), najia: "甲子", relative: "父母", spirit: "青龙", element: "水", empty: false, month_break: false, changed_najia: "乙丑", changed_relative_to_original_palace: "兄弟" })),
  },
  calendar: { month_ganzhi: "己丑", day_ganzhi: "甲子" },
  evidence: {}, rule_matches: [], trace: [], warnings: [], limitations: [], explanation: null, explanation_status: "disabled",
});
const ref = (yao_values: number[]) => ({
  domain: "liuyao", variant: "jingfang-eight-palaces-v1",
  input: { value: "2000-01-07T12:00:00+08:00", yao_values }, explain: false, mode: "production",
});
const faces = (page: Page) => [1, 2, 3].map(i => page.getByLabel(`第${i}枚实体铜钱`, { exact: true }));
const progress = (page: Page) => page.getByRole("progressbar", { name: "起卦进度" });
const submit = (page: Page) => page.getByRole("button", { name: "开始推演", exact: true });
async function open(page: Page) {
  await page.goto("/ask");
  await page.locator(".question-workspace textarea").fill("合成隐私测试事项，不应传给服务器");
  await page.getByLabel("起卦日期", { exact: true }).fill("2000-01-07");
  await page.getByLabel("起卦时间", { exact: true }).fill("12:00");
  const details = page.locator(".physical-coin-entry");
  await expect(details).not.toHaveAttribute("open", "");
  await details.locator("summary").focus();
  await page.keyboard.press("Enter");
  await expect(details).toHaveAttribute("open", "");
  await expect(details.locator("p").first()).toContainText("六次保持同一对应");
  return details;
}
async function record(page: Page, v: number[]) {
  for (const [i, value] of v.entries()) await faces(page)[i].selectOption(String(value));
}
async function install(page: Page) {
  const requests: any[] = [];
  await page.route("**/api/v1/ai/status", r => r.fulfill({ json: { ai_enabled: false } }));
  await page.route("**" + EXEC, r => {
    const body = r.request().postDataJSON();
    requests.push(body);
    return r.fulfill({ json: fixture(body.input.yao_values) });
  });
  return requests;
}

test("eight physical combinations map to the exact six-line values without any request before submit", async ({ page }) => {
  const requests = await install(page);
  const panel = await open(page);
  const line = page.getByLabel("实体铜钱爻位", { exact: true });
  await expect(line).toHaveValue("0");
  const storage = await page.evaluate(() => [JSON.stringify(localStorage), JSON.stringify(sessionStorage)]);
  await faces(page)[0].selectOption("2");
  await faces(page)[1].selectOption("2");
  await expect(panel.getByRole("status")).toHaveText("初爻：实体落面已录入 2 / 3 枚");
  await expect(page.getByLabel("初爻结果", { exact: true })).toHaveValue("");
  await expect(progress(page)).toHaveAttribute("aria-valuenow", "0");
  await expect(submit(page)).toBeDisabled();
  await expect(panel.getByRole("button", { name: "录入下一爻" })).toBeDisabled();

  for (const a of [2, 3]) for (const b of [2, 3]) for (const c of [2, 3]) {
    await record(page, [a, b, c]);
    const total = a + b + c;
    const text = ({ 6: "老阴 · 动", 7: "少阳 · 静", 8: "少阴 · 静", 9: "老阳 · 动" } as Record<number, string>)[total];
    await expect(page.getByLabel("初爻结果", { exact: true })).toHaveValue(String(total));
    await expect(panel.getByRole("status")).toHaveText(`初爻：${a} + ${b} + ${c} = ${total} · ${text}`);
    await expect(page.locator(".yao-cast-value small").first()).toHaveText(`实体铜钱：${a} + ${b} + ${c} = ${total}`);
    await expect(progress(page)).toHaveAttribute("aria-valuenow", "1");
  }
  // Record six distinct, visible real-face choices in bottom-to-top order.
  const real = [[2, 2, 2], [3, 2, 2], [3, 2, 3], [3, 3, 3], [2, 3, 2], [2, 3, 3]];
  const values = [6, 7, 8, 9, 7, 8];
  for (const [i, coins] of real.entries()) {
    await expect(line).toHaveValue(String(i));
    if (i > 0) for (const face of faces(page)) await expect(face).toHaveValue("");
    await record(page, coins);
    await expect(progress(page)).toHaveAttribute("aria-valuenow", String(i + 1));
    await expect(page.getByLabel(labels[i] + "结果", { exact: true })).toHaveValue(String(values[i]));
    if (i < 5) await panel.getByRole("button", { name: "录入下一爻" }).click();
  }
  await expect(panel.getByRole("button", { name: "录入下一爻" })).toBeDisabled();
  await expect(page.locator(".yao-cast-value small")).toHaveCount(6);
  expect(requests).toHaveLength(0);
  await submit(page).click();
  await expect(page.locator(".live-result")).toContainText("合成测试本卦");
  expect(requests).toEqual([ref(values)]);
  expect(JSON.stringify(requests)).not.toContain("合成隐私测试事项");
  // No physical faces or entered question in persistent storage.
  expect(await page.evaluate(() => [JSON.stringify(localStorage), JSON.stringify(sessionStorage)])).toEqual(storage);

  // A change with the same total is still invalidated if the individual record changes.
  await line.selectOption("1");
  await faces(page)[0].selectOption("");
  await expect(page.locator(".live-result")).toHaveCount(0);
  await expect(page.getByLabel("二爻结果", { exact: true })).toHaveValue("");
  await expect(progress(page)).toHaveAttribute("aria-valuenow", "5");
  await expect(submit(page)).toBeDisabled();
  expect(requests).toHaveLength(1);
  await faces(page)[0].selectOption("3");
  await expect(submit(page)).toBeEnabled();
  await submit(page).click();
  await expect(page.locator(".live-result")).toBeVisible();
  expect(requests).toEqual([ref(values), ref(values)]);
});

test("manual partials never borrow random/direct faces; overwrite, reset and navigation preserve old flows", async ({ page }) => {
  const requests = await install(page);
  const panel = await open(page);
  const line = page.getByLabel("实体铜钱爻位", { exact: true });
  const first = page.getByLabel("初爻结果", { exact: true });
  await faces(page)[1].selectOption("3");
  await expect(progress(page)).toHaveAttribute("aria-valuenow", "0");
  const reset = page.getByRole("button", { name: "重新起卦", exact: true });
  await expect(reset).toBeEnabled();
  await reset.click();
  await expect(reset).toBeDisabled();
  for (const face of faces(page)) await expect(face).toHaveValue("");

  await first.selectOption("9");
  await expect(progress(page)).toHaveAttribute("aria-valuenow", "1");
  // Viewing physical input does not overwrite an existing total. First real input does.
  await expect(first).toHaveValue("9");
  await faces(page)[2].selectOption("2");
  await expect(first).toHaveValue("");
  await expect(progress(page)).toHaveAttribute("aria-valuenow", "0");
  await expect(faces(page)[0]).toHaveValue("");
  await expect(faces(page)[1]).toHaveValue("");
  await expect(panel.getByRole("status")).toContainText("1 / 3 枚");
  // Direct sum clears stale physical history.
  await first.selectOption("8");
  for (const face of faces(page)) await expect(face).toHaveValue("");
  await expect(page.locator(".yao-cast-value small")).toHaveCount(0);
  await expect(first).toHaveValue("8");

  await page.getByRole("button", { name: "掷第 2 次铜钱 · 二爻" }).click();
  await expect(page.getByLabel("二爻结果", { exact: true })).toHaveValue(/^[6789]$/);
  await line.selectOption("1");
  for (const face of faces(page)) await expect(face).toHaveValue("");
  await faces(page)[0].selectOption("3");
  await expect(page.getByLabel("二爻结果", { exact: true })).toHaveValue("");
  await expect(faces(page)[1]).toHaveValue("");
  await expect(faces(page)[2]).toHaveValue("");
  await expect(progress(page)).toHaveAttribute("aria-valuenow", "1");
  // Single random action replaces precisely the incomplete line; manual selection resets.
  await page.getByRole("button", { name: "掷第 2 次铜钱 · 二爻" }).click();
  await expect(first).toHaveValue("8");
  for (const face of faces(page)) await expect(face).toHaveValue("");
  await expect(progress(page)).toHaveAttribute("aria-valuenow", "2");
  await record(page, [2, 2, 3]);
  await page.getByRole("button", { name: "一次投完六次" }).click();
  await expect(progress(page)).toHaveAttribute("aria-valuenow", "6");
  await expect(page.locator(".yao-cast-value small")).toHaveCount(6);
  await expect(page.locator(".yao-cast-value small").filter({ hasText: "实体铜钱" })).toHaveCount(0);
  for (const face of faces(page)) await expect(face).toHaveValue("");
  await reset.click();
  await expect(line).toHaveValue("0");
  await expect(progress(page)).toHaveAttribute("aria-valuenow", "0");
  await expect(page.locator(".yao-cast-value small")).toHaveCount(0);
  await expect(submit(page)).toBeDisabled();
  expect(requests).toHaveLength(0);
  await faces(page)[0].selectOption("2");
  await page.getByRole("link", { name: /前往专业六爻录入/ }).click();
  await expect(page).toHaveURL(/\/liuyao$/);
  await expect(page.locator("#line-0")).toHaveValue("");
  await page.goBack();
  await expect(page).toHaveURL(/\/ask$/);
  await expect(page.locator(".physical-coin-entry")).not.toHaveAttribute("open", "");
  await expect(progress(page)).toHaveAttribute("aria-valuenow", "0");
});

test("editing actual faces while a previous request is in flight rejects the stale result", async ({ page }) => {
  const requests: any[] = [];
  let release: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/v1/ai/status", r => r.fulfill({ json: { ai_enabled: false } }));
  await page.route("**" + EXEC, async r => {
    const body = r.request().postDataJSON();
    requests.push(body);
    if (requests.length === 1) await held;
    await r.fulfill({ json: fixture(body.input.yao_values) });
  });
  await open(page);
  for (const label of labels) await page.getByLabel(label + "结果", { exact: true }).selectOption("7");
  const response = page.waitForResponse(r => new URL(r.url()).pathname === EXEC);
  await submit(page).click();
  await expect.poll(() => requests.length).toBe(1);
  await faces(page)[0].selectOption("3");
  await expect(page.getByLabel("初爻结果", { exact: true })).toHaveValue("");
  await expect(submit(page)).toBeDisabled();
  release!();
  await response;
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  await expect(page.locator(".live-result")).toHaveCount(0);
  for (const face of faces(page).slice(1)) await face.selectOption("3");
  await expect(page.getByLabel("初爻结果", { exact: true })).toHaveValue("9");
  await expect(submit(page)).toBeEnabled();
  await submit(page).click();
  await expect(page.locator(".live-result")).toContainText("合成测试本卦");
  expect(requests).toEqual([ref([7, 7, 7, 7, 7, 7]), ref([9, 7, 7, 7, 7, 7])]);
});

for (const theme of ["night", "paper"]) test(`collapsed and expanded physical recorder fits narrow and desktop geometry (${theme})`, async ({ page }) => {
  await page.addInitScript(t => localStorage.setItem("tianji.theme", t), theme);
  await install(page);
  for (const width of [320, 360, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/ask");
    const panel = page.locator(".physical-coin-entry");
    const summary = panel.locator("summary");
    await expect(panel).not.toHaveAttribute("open", "");
    expect((await summary.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await summary.focus();
    await page.keyboard.press("Enter");
    await expect(panel).toHaveAttribute("open", "");
    for (const e of await panel.locator("select, button").all()) {
      const rect = (await e.boundingBox())!;
      expect(rect.height).toBeGreaterThanOrEqual(44);
      expect(rect.width).toBeGreaterThanOrEqual(44);
      expect(rect.x).toBeGreaterThanOrEqual(0);
      expect(rect.x + rect.width).toBeLessThanOrEqual(width + 1);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    // Physical recording can be fully controlled with keyboard.
    const first = faces(page)[0];
    await first.focus();
    await page.keyboard.press("ArrowDown");
    await expect(first).toHaveValue("2");
    await summary.focus();
    await page.keyboard.press("Enter");
    await expect(panel).not.toHaveAttribute("open", "");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});
