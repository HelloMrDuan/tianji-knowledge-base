/**
 * TJ-031.22 Lane A (E0430): dual-layer fortune pages — daily, weekly,
 * monthly (both served by PeriodStructurePage), yearly.
 *
 * LOCAL ONLY — real-backend acceptance. Requires a running backend on
 * 127.0.0.1:8000 with reviewed scenario data (production via the SSH tunnel
 * to tj-core-01, NOT the public repo checkout). No mocked request handlers:
 * every assertion below is grounded in the actual scenario response.
 *
 * Run locally with:
 *   npx playwright test --config=playwright.lane.config.ts tests/dual-layer-fortune.spec.ts
 *
 * What it proves per page:
 * - the dual-layer toggle exists, defaults to public, and flips data-mode;
 * - the core interpretation is visible in public mode and is composed only
 *   from fields of the real API response (ganzhi / day master / ten god /
 *   pillars / branch hits / counts);
 * - professional + evidence sections are collapsed by default in public
 *   mode and expandable, and open by default in pro mode;
 * - public-mode result text passes assertPublicModeClean (zero hits) and
 *   carries no technical identifiers (rule ids, scope tokens, trace);
 * - no horizontal overflow at 390px;
 * - AI-off readability: deterministic content is shown, no AI
 *   interpretation section is rendered (Lane F wires AI later).
 */
import { test, expect, type Page } from "@playwright/test";
import { assertPublicModeClean } from "../src/public/plainSummary";

type ScenarioResponse = {
  scenario_id: string;
  result: Record<string, any>;
  rule_matches: Array<Record<string, any>>;
  trace: Array<Record<string, any>>;
  evidence: Record<string, Record<string, any>>;
  warnings: string[];
  limitations: string[];
};

async function submitScenario(page: Page) {
  const responsePromise = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/v1/scenarios/public" &&
      r.request().method() === "POST",
  );
  await page.locator('form button[type="submit"]').click();
  const reply = await responsePromise;
  expect(reply.ok()).toBe(true);
  return (await reply.json()) as ScenarioResponse;
}

async function detailsOpenStates(page: Page, testId: string): Promise<boolean[]> {
  return page.evaluate((id) => {
    // Direct-child details only: in pro mode the trace <details> nests
    // inside the professional section and must not be counted here.
    const sections = [...document.querySelectorAll(`[data-testid="${id}"] > details`)];
    return sections.map((d) => (d as HTMLDetailsElement).open);
  }, testId);
}

async function assertDualLayer(page: Page, resultSelector: string) {
  const result = page.locator(resultSelector);
  await expect(result).toBeVisible();
  const layer = page.locator(".dual-layer");
  await expect(layer).toBeVisible();

  // Toggle exists, defaults to public.
  const toggle = page.getByTestId("dual-layer-toggle");
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute("data-mode", "public");
  await expect(layer).toHaveAttribute("data-mode", "public");

  // Core interpretation visible in public mode.
  const core = page.getByTestId("core-interpretation");
  await expect(core).toBeVisible();
  await expect(core.locator("p").first()).not.toBeEmpty();

  // Professional + evidence sections exist and are collapsed by default.
  const professional = page.getByTestId("professional-section");
  await expect(professional).toHaveCount(1);
  const evidence = page.getByTestId("evidence-section");
  await expect(evidence).toHaveCount(1);
  expect(await detailsOpenStates(page, "professional-section")).toEqual([false]);
  expect(await detailsOpenStates(page, "evidence-section")).toEqual([false]);

  // A collapsed professional section is expandable by the reader.
  await professional.locator("summary").first().click();
  expect(await detailsOpenStates(page, "professional-section")).toEqual([true]);
  await professional.locator("summary").first().click();
  expect(await detailsOpenStates(page, "professional-section")).toEqual([false]);

  // Public-mode text is clean of technical identifiers.
  const text = await layer.innerText();
  expect(assertPublicModeClean(text)).toEqual([]);
  await expect(layer).not.toContainText("bazi.scenario");
  await expect(layer).not.toContainText("structure_only");
  await expect(layer).not.toContainText("production_limited");
  await expect(layer).not.toContainText("deterministic steps");
  await expect(layer).not.toContainText("Trace");

  // AI-off readability: deterministic content, no AI section rendered.
  await expect(page.getByTestId("ai-interpretation-section")).toHaveCount(0);

  // Switch to pro: sections open by default and technical content appears.
  await toggle.getByRole("tab", { name: "专业详解" }).click();
  await expect(toggle).toHaveAttribute("data-mode", "pro");
  await expect(layer).toHaveAttribute("data-mode", "pro");
  expect(await detailsOpenStates(page, "professional-section")).toEqual([true]);
  expect(await detailsOpenStates(page, "evidence-section")).toEqual([true]);
  await expect(core).toBeVisible();

  // Switch back to public: technical content leaves the DOM again.
  await toggle.getByRole("tab", { name: "大众解读" }).click();
  await expect(toggle).toHaveAttribute("data-mode", "public");
  expect(await detailsOpenStates(page, "professional-section")).toEqual([false]);
  expect(await detailsOpenStates(page, "evidence-section")).toEqual([false]);
}

async function assertNoOverflowAt390(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(
    overflow.scrollWidth,
    `horizontal overflow at 390px (scrollWidth ${overflow.scrollWidth} > clientWidth ${overflow.clientWidth})`,
  ).toBeLessThanOrEqual(overflow.clientWidth + 1);
}

test("daily dual-layer: core from real response, clean public mode, pro reveals trace", async ({ page }) => {
  await page.goto("/daily-structure");
  await page.getByRole("button", { name: "填入示例" }).click();
  const data = await submitScenario(page);
  expect(data.scenario_id).toBe("daily");
  const day = data.result.target_day || {};
  const natal = data.result.natal || {};
  expect(day.ganzhi).toBeTruthy();
  expect(natal.day_master?.stem).toBeTruthy();

  const core = page.getByTestId("core-interpretation");
  await expect(core).toContainText(day.ganzhi);
  await expect(core).toContainText(natal.day_master.stem);
  if (day.stem_ten_god) await expect(core).toContainText(day.stem_ten_god);
  await expect(core).toContainText("咸池查表");

  await assertDualLayer(page, ".daily-result");
  // In pro mode the gated trace is back in the DOM; in public it is not.
  await expect(page.locator(".daily-trace")).toHaveCount(0);
  await page.getByTestId("dual-layer-toggle").getByRole("tab", { name: "专业详解" }).click();
  await expect(page.locator(".daily-trace")).toHaveCount(1);
  await expect(page.locator(".daily-trace")).toContainText("deterministic steps");
  await page.getByTestId("dual-layer-toggle").getByRole("tab", { name: "大众解读" }).click();
  await expect(page.locator(".daily-trace")).toHaveCount(0);

  await assertNoOverflowAt390(page);
});

for (const entry of [
  {
    mode: "weekly",
    path: "/weekly-structure",
    anchorLabel: "本周参考日期",
    anchorValue: "2026-10-04",
    submitName: "查看本周结构",
  },
  {
    mode: "monthly",
    path: "/monthly-structure",
    anchorLabel: "查看月份",
    anchorValue: "2026-10",
    submitName: "查看本月结构",
  },
] as const) {
  test(`${entry.mode} dual-layer: core from real response, clean public mode`, async ({ page }) => {
    await page.goto(entry.path);
    await page.getByLabel("出生日期").fill("2000-01-07");
    await page.getByLabel("出生时间").fill("12:00");
    await page.getByLabel(entry.anchorLabel).fill(entry.anchorValue);
    await expect(page.getByRole("button", { name: entry.submitName })).toBeEnabled();
    const data = await submitScenario(page);
    expect(data.scenario_id).toBe(entry.mode);
    const period = entry.mode === "weekly" ? data.result.week || {} : data.result.month || {};
    const days = Array.isArray(period.days) ? period.days : [];
    expect(days.length).toBeGreaterThan(0);

    const core = page.getByTestId("core-interpretation");
    await expect(core).toContainText(`共 ${days.length} 天`);
    await expect(core).toContainText("十神结构分布");
    await expect(core).toContainText("咸池查表命中");
    if (entry.mode === "monthly") {
      await expect(page.locator(".period-days article")).toHaveCount(31);
    }

    await assertDualLayer(page, ".period-result");
    await expect(page.locator(".period-trace")).toHaveCount(0);
    await page.getByTestId("dual-layer-toggle").getByRole("tab", { name: "专业详解" }).click();
    await expect(page.locator(".period-trace")).toHaveCount(1);
    await page.getByTestId("dual-layer-toggle").getByRole("tab", { name: "大众解读" }).click();
    await expect(page.locator(".period-trace")).toHaveCount(0);

    await assertNoOverflowAt390(page);
  });
}

test("yearly dual-layer: core from real response, rule ids gated to pro mode", async ({ page }) => {
  await page.goto("/yearly-structure");
  await page.getByRole("button", { name: "填入示例" }).click();
  const data = await submitScenario(page);
  expect(data.scenario_id).toBe("yearly");
  const annual = data.result.target_year || {};
  const natal = data.result.natal || {};
  const pillars = Array.isArray(natal.pillars) ? natal.pillars : [];
  expect(annual.ganzhi).toBeTruthy();
  expect(pillars.length).toBe(4);

  const core = page.getByTestId("core-interpretation");
  await expect(core).toContainText(annual.ganzhi);
  for (const pillar of pillars) {
    await expect(core).toContainText(pillar.ganzhi);
  }
  if (annual.stem_ten_god) await expect(core).toContainText(annual.stem_ten_god);

  // Rule ids are technical: absent from the public DOM, present in pro.
  await expect(page.locator(".yearly-rule:not(.yearly-branch-section) article strong")).toHaveCount(0);
  await assertDualLayer(page, ".yearly-result");
  await page.getByTestId("dual-layer-toggle").getByRole("tab", { name: "专业详解" }).click();
  const ruleIds = page.locator(".yearly-rule:not(.yearly-branch-section) article strong");
  await expect(ruleIds).not.toHaveCount(0);
  for (const id of await ruleIds.allTextContents()) {
    expect(data.rule_matches.map((r) => r.rule_id)).toContain(id);
  }
  await expect(page.locator(".yearly-trace")).toHaveCount(1);
  await page.getByTestId("dual-layer-toggle").getByRole("tab", { name: "大众解读" }).click();
  await expect(page.locator(".yearly-rule:not(.yearly-branch-section) article strong")).toHaveCount(0);
  await expect(page.locator(".yearly-trace")).toHaveCount(0);

  await assertNoOverflowAt390(page);
});
