import { expect, test, type Page, type Route } from "@playwright/test";

// Actual Chromium link clicks create the history entries. CDP's native history
// entry selection models choosing the older page in the browser Back menu;
// no pushState, fabricated entries, or manual URL mutation are used.
// Responses are controlled synthetic fixtures, not real sealed computations.
type Body = { domain: string; input: Record<string, unknown> };
type Pending = { route: Route; body: Body; marker: string };
const domains = ["yijing", "liuren", "ziwei", "qimen", "fengshui"] as const;
type Domain = typeof domains[number];
const result = (page: Page) => page.locator(".template-state");
const entry = (page: Page) => page.locator(".entry-result");
async function harness(page: Page, domain: Domain) {
  const pending: Pending[] = [];
  await page.route("**/api/v1/public/execute", route => {
    pending.push({ route, body: route.request().postDataJSON(), marker: `受控排盘 ${pending.length + 1}` });
  });
  await page.route("**/api/v1/ai/status", route => route.fulfill({ status: 503, json: {} }));
  await page.goto("/" + domain);
  const cdp = await page.context().newCDPSession(page);
  async function current() {
    const h = await cdp.send("Page.getNavigationHistory");
    return h.entries[h.currentIndex];
  }
  async function jump(historyEntry: Awaited<ReturnType<typeof current>>) {
    await cdp.send("Page.navigateToHistoryEntry", { entryId: historyEntry.id });
    await page.waitForURL(historyEntry.url);
  }
  async function next(action: () => Promise<unknown>) {
    const count = pending.length + 1;
    await action();
    await expect.poll(() => pending.length).toBe(count);
    return pending[count - 1];
  }
  async function release(item: Pending, ok = true) {
    const done = page.waitForEvent("requestfinished", request => request === item.route.request());
    await item.route.fulfill(ok ? { status: 200, json: {
      domain, variant: "controlled-fixture", mode: "production", deterministic: true,
      chart: { original: { name: item.marker, number: 1, lower: "乾", upper: "乾" },
        method: item.marker, life_palace: item.marker, dun: item.marker,
        mountain: item.marker, degrees: item.body.input.degrees },
      rule_matches: [], trace: [], evidence: {}, warnings: [item.marker], limitations: [],
      explanation: null, explanation_status: "disabled",
    } } : { status: 422, json: { detail: { message: "受控请求拒绝" } } });
    await done;
    await page.evaluate(() => new Promise<void>(resolve =>
      requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    ));
  }
  async function open(second = false, hold = false) {
    await page.getByRole("button", { name: "填入示例" }).click();
    if (domain === "fengshui") await page.locator("#field-bearing").fill(second ? "90" : "180");
    else if (second && domain === "yijing") {
      await page.locator("#field-hexagram").selectOption("坤");
      await page.locator("#field-line").selectOption("二爻");
    } else if (second) await page.locator("#field-time").fill("12:30");
    const form = await next(() => page.getByRole("button", { name: "确认资料" }).click());
    await release(form);
    await expect(entry(page)).toContainText(form.marker);
    const detail = await next(() => entry(page).getByRole("link", { name: "查看完整结果页" }).click());
    expect(detail.body).toEqual(form.body);
    if (!hold) {
      await release(detail);
      await expect(result(page)).toContainText(detail.marker);
    }
    return { detail, history: await current() };
  }
  return { pending, current, jump, next, release, open };
}
const reenter = (page: Page) => page.getByRole("link", { name: "重新录入" }).click();
for (const domain of domains) {
  test(`${domain}: native history jump directly between two result URL queries`, async ({ page }) => {
    const h = await harness(page, domain);
    const a = await h.open();
    await reenter(page);
    const b = await h.open(true);
    expect(a.detail.body).not.toEqual(b.detail.body);
    const aNext = await h.next(() => h.jump(a.history));
    expect(aNext.body).toEqual(a.detail.body);
    await expect(result(page)).toContainText("等待计算结果");
    await expect(result(page)).not.toContainText(b.detail.marker);
    await h.release(aNext);
    await expect(result(page)).toContainText(aNext.marker);
    const bNext = await h.next(() => h.jump(b.history));
    expect(bNext.body).toEqual(b.detail.body);
    await expect(result(page)).not.toContainText(aNext.marker);
    await h.release(bNext);
    await expect(result(page)).toContainText(bNext.marker);
    expect(h.pending).toHaveLength(6);
  });
}

test("same-result query navigation cancels an old pending success", async ({ page }) => {
  const h = await harness(page, "fengshui");
  const a = await h.open();
  await reenter(page);
  const b = await h.open(true, true);
  const aNext = await h.next(() => h.jump(a.history));
  await expect(result(page)).toContainText("等待计算结果");
  await h.release(b.detail);
  await expect(result(page)).toContainText("等待计算结果");
  await expect(result(page)).not.toContainText(b.detail.marker);
  await h.release(aNext);
  await expect(result(page)).toContainText(aNext.marker);
});

test("old pending refusal cannot replace the new successful history result", async ({ page }) => {
  const h = await harness(page, "fengshui");
  const a = await h.open();
  await reenter(page);
  const b = await h.open(true, true);
  const aNext = await h.next(() => h.jump(a.history));
  await h.release(aNext);
  await expect(result(page)).toContainText(aNext.marker);
  await h.release(b.detail, false);
  await expect(result(page)).toContainText(aNext.marker);
  await expect(result(page)).not.toContainText("计算未完成");
});

test("real result to actual no-parameter preview history entry resets without a request", async ({ page }) => {
  const h = await harness(page, "fengshui");
  await page.locator("a.entry-example").click();
  await expect(page.getByText("设计状态预览")).toBeVisible();
  const preview = await h.current();
  expect(h.pending).toHaveLength(0);
  await reenter(page);
  const a = await h.open();
  await h.jump(preview);
  await expect(page.getByText("设计状态预览")).toBeVisible();
  await expect(result(page)).toContainText("这里将呈现你的盘面");
  await expect(result(page)).not.toContainText(a.detail.marker);
  expect(h.pending).toHaveLength(2);
  const returned = await h.next(() => h.jump(a.history));
  await expect(page.getByText("设计状态预览")).toHaveCount(0);
  expect(returned.body).toEqual(a.detail.body);
  await h.release(returned, false);
  await expect(result(page)).toContainText("计算未完成");
  await expect(result(page)).not.toContainText(a.detail.marker);
});

test("equal query history entry does not repeat the computation", async ({ page }) => {
  const h = await harness(page, "fengshui");
  const a = await h.open();
  await reenter(page);
  const b = await h.open();
  expect(b.detail.body).toEqual(a.detail.body);
  await h.jump(a.history);
  await expect(result(page)).toContainText(b.detail.marker);
  expect(h.pending).toHaveLength(4);
});

test("ordinary one-step back and forward continue to render the entry and result", async ({ page }) => {
  const h = await harness(page, "fengshui");
  const a = await h.open();
  await page.goBack();
  await expect(page.locator("#field-bearing")).toBeVisible();
  const forward = await h.next(() => page.goForward());
  expect(forward.body).toEqual(a.detail.body);
  await h.release(forward);
  await expect(result(page)).toContainText(forward.marker);
});
