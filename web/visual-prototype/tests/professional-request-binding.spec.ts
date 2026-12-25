import { expect, test, type Page, type Route } from "@playwright/test";

// Real Chromium, controlled synthetic API responses. Tests request/response
// binding and rendering only, not the sealed backend or calculation validity.
type Input = { bits?: string; changing_lines?: number[]; value?: string; year_boundary?: string; degrees?: number };
type Pending = { route: Route; domain: string; input: Input; marker: string };
const tools = [
  ["yijing", "周易"], ["liuren", "六壬"], ["ziwei", "紫微"],
  ["qimen", "奇门"], ["fengshui", "风水"],
] as const;

async function harness(page: Page, domain: string) {
  const pending: Pending[] = [];
  await page.route("**/api/v1/public/execute", async (route) => {
    const body = route.request().postDataJSON();
    pending.push({ route, domain: body.domain, input: body.input, marker: `受控响应第 ${pending.length + 1} 次` });
  });
  await page.route("**/api/v1/ai/status", route => route.fulfill({ status: 503, json: {} }));
  await page.goto("/" + domain);
  const submit = page.getByRole("button", { name: "确认资料" });
  async function request() {
    const count = pending.length + 1;
    await submit.click();
    await expect.poll(() => pending.length).toBe(count);
    return pending[count - 1];
  }
  async function release(item: Pending, ok = true) {
    const observed = page.waitForEvent("requestfinished", request => request === item.route.request());
    // Give each synthetic response a distinct value in its rendered core.
    // The Yijing and Liuren home pages do not render top-level warnings.
    const chart = {
      original: { name: item.marker, number: 1, lower: "乾", upper: "乾" },
      method: item.marker, life_palace: item.marker, dun: item.marker,
      mountain: item.marker, degrees: item.input.degrees,
    };
    await item.route.fulfill(ok ? {
      status: 200,
      json: {
        domain: item.domain, variant: "controlled-fixture", mode: "production",
        deterministic: true, chart,
        evidence: {}, rule_matches: [], trace: [], warnings: [item.marker],
        limitations: [], explanation: null, explanation_status: "disabled",
      },
    } : { status: 422, json: { detail: { message: "受控请求拒绝" } } });
    await observed;
    // Let fetch response parsing, React commit and browser paint finish.
    await page.evaluate(() => new Promise<void>(resolve =>
      requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    ));
  }
  return { pending, request, release, submit };
}
const loading = (page: Page) => page.getByText("正在计算……", { exact: true });
const result = (page: Page) => page.locator(".entry-result");
const alert = (page: Page) => page.locator(".entry-error");
async function seed(page: Page, domain: string) {
  await page.getByRole("button", { name: "填入示例" }).click();
  if (domain === "fengshui") await page.locator("#field-bearing").fill("180");
}
async function edit(page: Page, domain: string) {
  if (domain === "yijing") {
    await page.locator("#field-hexagram").selectOption("坤");
    await page.locator("#field-line").selectOption("二爻");
  } else if (domain === "fengshui") {
    await page.locator("#field-bearing").fill("90");
  } else if (domain === "ziwei") {
    await page.locator("#field-calendar").selectOption("农历");
    await page.locator("#field-date").fill("1996-04-02");
    await page.locator("#field-time").fill("12:30");
  } else {
    await page.locator("#field-time").fill("12:30");
  }
}
async function assertLink(page: Page, item: Pending) {
  const href = await result(page).getByRole("link", { name: "查看完整结果页" }).getAttribute("href");
  const url = new URL(href!, "http://example.test");
  expect(url.pathname).toBe(`/${item.domain}/result`);
  const expected = Object.fromEntries(Object.entries(item.input).map(([key, value]) =>
    [key, Array.isArray(value) ? value.join(",") : String(value)],
  ));
  expect(Object.fromEntries(url.searchParams)).toEqual(expected);
}
for (const [domain, label] of tools) {
  test(`${label}: latest response and detail input remain bound after reversed success`, async ({ page }) => {
    const h = await harness(page, domain);
    await seed(page, domain);
    const old = await h.request();
    expect(old.domain).toBe(domain);
    await edit(page, domain);
    await expect(loading(page)).toHaveCount(0);
    const latest = await h.request();
    expect(latest.input).not.toEqual(old.input);
    if (domain === "ziwei") expect(latest.input.value).toBe("1996-05-18T12:30:00+08:00");
    await h.release(latest);
    await expect(result(page)).toContainText(latest.marker);
    await assertLink(page, latest);
    await h.release(old);
    await expect(result(page)).toContainText(latest.marker);
    await expect(result(page)).not.toContainText(old.marker);
    await assertLink(page, latest);
    await expect(alert(page)).toHaveCount(0);
  });
}

test("older rejection and finally must not stop a newer pending request", async ({ page }) => {
  const h = await harness(page, "fengshui");
  await seed(page, "fengshui");
  const old = await h.request();
  await edit(page, "fengshui");
  const latest = await h.request();
  await h.release(old, false);
  await expect(alert(page)).toHaveCount(0);
  await expect(loading(page)).toBeVisible();
  await h.release(latest);
  await expect(result(page)).toContainText(latest.marker);
  await assertLink(page, latest);
});

test("old rejection after latest success cannot erase the current result", async ({ page }) => {
  const h = await harness(page, "fengshui");
  await seed(page, "fengshui");
  const old = await h.request();
  await edit(page, "fengshui");
  const latest = await h.request();
  await h.release(latest);
  await expect(result(page)).toContainText(latest.marker);
  await h.release(old, false);
  await expect(result(page)).toContainText(latest.marker);
  await expect(alert(page)).toHaveCount(0);
  await assertLink(page, latest);
});

for (const action of ["edit", "reset", "sample"] as const) {
  test(`${action} without resubmitting invalidates pending success`, async ({ page }) => {
    const h = await harness(page, "fengshui");
    await seed(page, "fengshui");
    const old = await h.request();
    if (action === "edit") await edit(page, "fengshui");
    else await page.getByRole("button", { name: action === "reset" ? "清空" : "填入示例" }).click();
    await expect(loading(page)).toHaveCount(0);
    await h.release(old);
    await expect(result(page)).toHaveCount(0);
    await expect(alert(page)).toHaveCount(0);
    expect(h.pending).toHaveLength(1);
  });
}
test("navigation away and back cannot resurrect pending response", async ({ page }) => {
  const h = await harness(page, "fengshui");
  await seed(page, "fengshui");
  const old = await h.request();
  await page.locator('.domain-switcher a[href="/ziwei"]').click();
  await page.locator('.domain-switcher a[href="/fengshui"]').click();
  await expect(page.locator("#field-bearing")).toHaveValue("");
  await h.release(old);
  await expect(result(page)).toHaveCount(0);
  await expect(loading(page)).toHaveCount(0);
});
test("current rejection stays visible when old success arrives", async ({ page }) => {
  const h = await harness(page, "fengshui");
  await seed(page, "fengshui");
  const old = await h.request();
  await edit(page, "fengshui");
  const latest = await h.request();
  await h.release(latest, false);
  await expect(alert(page)).toContainText("受控请求拒绝");
  await h.release(old);
  await expect(result(page)).toHaveCount(0);
  await expect(alert(page)).toContainText("受控请求拒绝");
  await expect(loading(page)).toHaveCount(0);
});
test("invalid lunar leap month sends no request and invalidates old success", async ({ page }) => {
  const h = await harness(page, "ziwei");
  await seed(page, "ziwei");
  const old = await h.request();
  await page.locator("#field-calendar").selectOption("农历");
  await page.locator("#field-leapMonth").selectOption("闰月");
  await h.submit.click();
  await expect(alert(page)).toContainText("闰月出生");
  await h.release(old);
  await expect(result(page)).toHaveCount(0);
  await expect(alert(page)).toContainText("闰月出生");
  expect(h.pending).toHaveLength(1);
});
test("same-input resubmission still binds to latest response", async ({ page }) => {
  const h = await harness(page, "fengshui");
  await seed(page, "fengshui");
  const old = await h.request();
  const latest = await h.request();
  expect(latest.input).toEqual(old.input);
  await h.release(old);
  await expect(result(page)).toHaveCount(0);
  await expect(loading(page)).toBeVisible();
  await h.release(latest);
  await expect(result(page)).toContainText(latest.marker);
  await assertLink(page, latest);
});
