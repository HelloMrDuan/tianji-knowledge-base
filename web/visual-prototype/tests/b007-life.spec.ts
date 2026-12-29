import { test, expect, type Page } from "@playwright/test";

/** TJ-025.3: REAL CHROMIUM with CONTROLLED HTTP fixtures.
 * This is a frontend journey/regression test, not real Scenario Engine math
 * or private Canonical/Evidence acceptance. API responses are synthetic.
 */
const apiEndpoint = "**/api/v1/scenarios/public";

function controlledLifeResponse(targetYear: number) {
  const gz = targetYear === 2027 ? "丁未" : "丙午";
  return {
    scenario_id: "life",
    status: "production_limited",
    public_release: false,
    deterministic: true,
    result: {
      release_scope: "deterministic_aggregate_only",
      target_year: targetYear,
      profile: {
        day_master: { stem: "甲" },
        pillars: [
          { name: "year", ganzhi: "庚辰", stem: { ten_god: "七杀" }, branch: { value: "辰" } },
          { name: "month", ganzhi: "丁丑", stem: { ten_god: "伤官" }, branch: { value: "丑" } },
          { name: "day", ganzhi: "甲子", stem: { ten_god: "日元" }, branch: { value: "子" } },
          { name: "hour", ganzhi: "庚午", stem: { ten_god: "七杀" }, branch: { value: "午" } },
        ],
      },
      yearly: { target_year: { year: targetYear, ganzhi: gz, stem_ten_god: "食神" } },
      romance: { target_year: { year: targetYear }, xianchi: { targets: { year_branch: "酉", day_branch: "酉" } },
        target_year_activation: {} },
      career: { structure_groups: {}, interpretation_cards: [], target_year: { year: targetYear, structure_group: "output" } },
      highlights: [],
    },
    evidence: {}, rule_matches: [], trace: [], warnings: [], limitations: [],
  };
}

async function interceptLife(page: Page, seen: number[]) {
  await page.route(apiEndpoint, async (route) => {
    const body = route.request().postDataJSON();
    expect(body.scenario_id).toBe("life");
    expect(body.input.birth_value).toBe("2000-01-07T12:00:00+08:00");
    const year = Number(body.input.target_year);
    seen.push(year);
    await route.fulfill({
      status: 200, contentType: "application/json",
      body: JSON.stringify(controlledLifeResponse(year)),
    });
  });
}

test("TJ-025.3 home → life → detail; year switch invalidates old result and re-requests", async ({ page }) => {
  const years: number[] = [];
  await interceptLife(page, years);

  await page.goto("/");
  const lifeLink = page.locator('a[href="/life-overview"]').first();
  await expect(lifeLink).toBeVisible();
  await lifeLink.click();
  await expect(page).toHaveURL(/\/life-overview$/);

  await page.getByRole("button", { name: "填入示例", exact: true }).click();
  await page.getByLabel("观察年份").fill("2026");
  await page.locator(".life-submit").click();
  await expect(page.locator(".life-result")).toBeVisible();
  expect(years).toHaveLength(1);
  await expect(page.locator(".life-result-head")).toContainText("丙午");
  for (const label of ["命盘基础", "流年结构", "桃花结构", "事业财运结构"]) {
    await expect(page.locator(".life-result")).toContainText(label);
  }

  await page.locator(".life-year input").fill("2027");
  await expect(page.locator(".life-result")).toHaveCount(0);
  expect(years).toHaveLength(1); // editing is NOT submitting
  await page.locator(".life-submit").click();
  await expect(page.locator(".life-result-head")).toContainText("丁未");
  expect(years).toEqual([years[0], 2027]);
  await expect(page.locator(".life-result-head")).not.toContainText("丙午");

  await page.locator('.life-next-actions a[href="/career-wealth-structure"]').click();
  await expect(page).toHaveURL(/\/career-wealth-structure$/);
  expect(years).toHaveLength(2); // navigation must not rerun life
});

test("TJ-025.3 clearing profile invalidates the result and never fabricates a verdict", async ({ page }) => {
  const years: number[] = [];
  await interceptLife(page, years);
  await page.goto("/life-overview");
  await page.getByRole("button", { name: "填入示例", exact: true }).click();
  await page.getByLabel("观察年份").fill("2026");
  await page.locator(".life-submit").click();
  await expect(page.locator(".life-result")).toBeVisible();
  await expect(page.locator(".life-boundary")).toContainText("不是完整人生预测");

  await page.getByRole("button", { name: "清除本机资料" }).click();
  await expect(page.locator(".life-result")).toHaveCount(0);
  await expect(page.locator('.life-entry input[type="date"]')).toHaveValue("");
  await expect(page.locator('.life-entry input[type="time"]')).toHaveValue("");
  expect(years).toHaveLength(1);
  await page.locator(".life-submit").click();
  expect(years).toHaveLength(1); // required fields reject request
});

test("TJ-025.3 controlled API: 360/390/768/1440px life result has no horizontal overflow", async ({ page }) => {
  const years: number[] = [];
  await interceptLife(page, years);
  for (const width of [360, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: width >= 768 ? 900 : 844 });
    await page.goto("/life-overview");
    await page.getByRole("button", { name: "填入示例", exact: true }).click();
    await page.getByLabel("观察年份").fill("2026");
    await page.locator(".life-submit").click();
    await expect(page.locator(".life-result")).toBeVisible();
    const diff = await page.evaluate(() =>
      document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(diff, `${width}px horizontal overflow`).toBeLessThanOrEqual(1);
  }
  expect(years).toHaveLength(4);
});

// Real Chromium with controlled life response. The user's explicit click
// belongs to the displayed report, not another tab's later year preference.
for (const entry of [
  { path: "/yearly-structure", group: ".life-next-actions", field: "目标年份", label: "yearly bottom" },
  { path: "/career-wealth-structure", group: ".life-next-actions", field: "观察年份", label: "career bottom" },
  { path: "/romance-structure", group: ".life-next-actions", field: "观察年份", label: "romance bottom" },
  { path: "/yearly-structure", group: ".slice-hub-cards", field: "目标年份", label: "yearly top control" },
]) {
  const variants = entry.group === ".life-next-actions" ? [true, false] : [true];
  for (const conflict of variants) {
    test(`mobile report detail year: ${entry.label} ${conflict ? "foreign" : "normal"}`, async ({ page, context }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      const other = await context.newPage();
      const readYear = () => other.evaluate(() => localStorage.getItem("tianji.scenario.target-year.v1"));
      const readProfile = () => other.evaluate(() => localStorage.getItem("tianji.profile.birth.v1"));
      const seen: number[] = [];
      await interceptLife(page, seen);
      try {
        await other.goto("/bazi-profile");
        await other.getByRole("button", { name: "填入示例", exact: true }).click();
        await other.getByRole("button", { name: "保存资料", exact: true }).click();
        await expect.poll(readProfile).not.toBeNull();
        const profile = await readProfile();
        await other.goto("/yearly-structure");
        const foreign = other.getByLabel("目标年份", { exact: true });
        await foreign.fill("2025");
        await foreign.fill("2026");
        await expect.poll(readYear).toBe("2026");
        await page.goto("/");
        await page.locator('[data-testid="home-layer-3"] a[href="/life-overview"]').click();
        await expect(page.getByLabel("出生日期", { exact: true })).toHaveValue("2000-01-07");
        await expect(page.getByLabel("观察年份", { exact: true })).toHaveValue("2026");
        await page.locator(".life-submit").click();
        await expect(page.locator(".life-result-head")).toContainText("2026");
        expect(seen).toEqual([2026]);
        if (conflict) {
          await foreign.fill("2027");
          await expect.poll(readYear).toBe("2027");
          await expect(page.locator(".life-result-head")).toContainText("2026");
        }
        await page.locator(`${entry.group} a[href="${entry.path}"]`).click();
        await expect(page).toHaveURL(new RegExp(entry.path + "$"));
        await expect(page.getByLabel(entry.field, { exact: true })).toHaveValue("2026");
        await expect(page.getByLabel("出生日期", { exact: true })).toHaveValue("2000-01-07");
        await expect(page.getByLabel("出生时间", { exact: true })).toHaveValue("12:00");
        await expect.poll(readYear).toBe("2026");
        expect(await readProfile()).toBe(profile);
        expect(seen).toEqual([2026]); // navigation alone does not start a calculation
      } finally {
        await other.close();
      }
    });
  }
}
