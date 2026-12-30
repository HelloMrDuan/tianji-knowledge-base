/**
 * TJ-031.22 Lane F (E0430, fix #7): dual-layer fortune pages — daily,
 * weekly, monthly (both served by PeriodStructurePage), yearly.
 *
 * STUBBED variant of dual-layer-fortune.spec.ts, for public CI.
 *
 * Honesty label — this is a **rendering contract test**, not real-backend
 * acceptance. Every /api reply is the spec's own test double: the four
 * scenario responses are real backend responses recorded once from the
 * production runtime via the SSH tunnel (2026-12-03, sample birth
 * 2000-01-07 12:00 Asia/Shanghai; daily target 2026-12-03, weekly anchor
 * 2026-10-04, monthly 2026-10, yearly target 2026) and replayed here via
 * page.route — see tests/fixtures/dual-layer-fortune-{daily,weekly,
 * monthly,yearly}.json. No backend runs in CI, no model is called, and
 * nothing here proves backend computation; the live-backend version
 * (dual-layer-fortune.spec.ts) stays LOCAL ONLY and is never wired to CI.
 *
 * Date pinning, stated plainly: the daily fixture is pinned to
 * 2026-12-03 — explicitly submit the recorded date, assert the actual
 * request matches it, and read expected values from the recorded response.
 * A mismatched request/response date is not a valid rendering replay.
 * This does not prove the live daily computation for any other date.
 *
 * What it proves per page (same contract as the live spec):
 * - the dual-layer toggle exists, defaults to public, and flips data-mode;
 * - the core interpretation is visible in public mode and is composed only
 *   from fields of the recorded API response (ganzhi / day master / ten
 *   god / pillars / branch hits / counts);
 * - the core EXPLAINS each datum in plain Chinese (日主代表本人, 十神是
 *   相对日主的关系类别, 咸池命中只是查表相等, 六合/六害/六冲只是已审核
 *   的结构关系), never a fortune verdict;
 * - professional + evidence sections are collapsed by default in public
 *   mode and expandable, and open by default in pro mode;
 * - the remediation-collapsed blocks (detail cards, branch evidence,
 *   boundary sections) are hidden in public mode and present in pro mode,
 *   with one short public boundary line per page;
 * - public-mode result text passes assertPublicModeClean (zero hits) and
 *   carries no technical identifiers (rule ids, scope tokens, trace);
 * - no horizontal overflow at 390px;
 * - AI-off readability (TJ-031.36/E0446 wired the AI section onto these
 *   four pages): deterministic content is shown and the AI section
 *   renders its honest not_enabled state from the stubbed status reply,
 *   with no generate button and zero interpret calls.
 * - no un-stubbed /api/v1/ fetch escapes: every API request the page
 *   makes is the stubbed POST /api/v1/scenarios/public or the stubbed
 *   GET /api/v1/ai/status (asserted per test).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test, expect, type Page } from "@playwright/test";
import { assertPublicModeClean } from "../src/public/plainSummary";

const here = path.dirname(fileURLToPath(import.meta.url));

function loadFixture(name: string) {
  return JSON.parse(
    readFileSync(path.join(here, "fixtures", name), "utf-8"),
  );
}

const FIXTURES: Record<string, any> = {
  daily: loadFixture("dual-layer-fortune-daily.json"),
  weekly: loadFixture("dual-layer-fortune-weekly.json"),
  monthly: loadFixture("dual-layer-fortune-monthly.json"),
  yearly: loadFixture("dual-layer-fortune-yearly.json"),
};

type ScenarioResponse = {
  scenario_id: string;
  result: Record<string, any>;
  rule_matches: Array<Record<string, any>>;
  trace: Array<Record<string, any>>;
  evidence: Record<string, Record<string, any>>;
  warnings: string[];
  limitations: string[];
};

/** Replay the recorded scenario responses; record every /api call so the
 * test can prove nothing un-stubbed escaped to a (nonexistent) backend. */
async function stubFortuneApis(page: Page) {
  const apiCalls: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/api/")) {
      apiCalls.push(`${request.method()} ${new URL(request.url()).pathname}`);
    }
  });
  // STUB: AI status reports not enabled (TJ-031.36 section wiring).
  await page.route("**/api/v1/ai/status", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        api_version: "v1",
        ai_enabled: false,
        vendor_available: false,
        vendors: [],
        message: "AI 解读尚未启用。",
      }),
    }),
  );
  await page.route("**/api/v1/scenarios/public", async (route) => {
    const body = route.request().postDataJSON() as { scenario_id?: string };
    const fixture = FIXTURES[body?.scenario_id ?? ""];
    if (!fixture) {
      await route.abort();
      return;
    }
    await route.fulfill({ status: 200, json: fixture });
  });
  return apiCalls;
}

async function assertOnlyStubbedCalls(apiCalls: string[]) {
  expect(apiCalls.length).toBeGreaterThan(0);
  for (const call of apiCalls) {
    expect(
      ["POST /api/v1/scenarios/public", "GET /api/v1/ai/status"],
      `un-stubbed API fetch escaped the stub: ${call}`,
    ).toContain(call);
  }
}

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
  // Remediation added more ProfessionalSections per page (detail cards,
  // branch evidence, boundaries), so assert on ALL of them, not a count.
  const professional = page.getByTestId("professional-section");
  await expect(professional).not.toHaveCount(0);
  const proCount = await professional.count();
  const evidence = page.getByTestId("evidence-section");
  await expect(evidence).toHaveCount(1);
  expect(await detailsOpenStates(page, "professional-section")).toEqual(new Array(proCount).fill(false));
  expect(await detailsOpenStates(page, "evidence-section")).toEqual([false]);

  // A collapsed professional section is expandable by the reader.
  await professional.locator("summary").first().click();
  expect((await detailsOpenStates(page, "professional-section"))[0]).toBe(true);
  await professional.locator("summary").first().click();
  expect(await detailsOpenStates(page, "professional-section")).toEqual(new Array(proCount).fill(false));

  // Public-mode text is clean of technical identifiers.
  const text = await layer.innerText();
  expect(assertPublicModeClean(text)).toEqual([]);
  await expect(layer).not.toContainText("bazi.scenario");
  await expect(layer).not.toContainText("structure_only");
  await expect(layer).not.toContainText("production_limited");
  await expect(layer).not.toContainText("deterministic steps");
  await expect(layer).not.toContainText("Trace");

  // AI-off readability: deterministic content shown; the AI section
  // (wired by TJ-031.36) shows the honest not_enabled state, offers no
  // generate button, and renders no interpreted text.
  const aiSection = page.getByTestId("ai-interpretation-section");
  await expect(aiSection).toBeVisible();
  await expect(aiSection).toHaveAttribute("data-ai-status", "not_enabled");
  await expect(aiSection).toContainText("AI 解读尚未启用");
  await expect(page.getByRole("button", { name: "生成 AI 解读" })).toHaveCount(0);
  await expect(page.locator(".ai-interpretation-text")).toHaveCount(0);

  // Switch to pro: sections open by default and technical content appears.
  await toggle.getByRole("tab", { name: "专业详解" }).click();
  await expect(toggle).toHaveAttribute("data-mode", "pro");
  await expect(layer).toHaveAttribute("data-mode", "pro");
  expect(await detailsOpenStates(page, "professional-section")).toEqual(new Array(proCount).fill(true));
  expect(await detailsOpenStates(page, "evidence-section")).toEqual([true]);
  await expect(core).toBeVisible();

  // Switch back to public: technical content leaves the DOM again.
  await toggle.getByRole("tab", { name: "大众解读" }).click();
  await expect(toggle).toHaveAttribute("data-mode", "public");
  expect(await detailsOpenStates(page, "professional-section")).toEqual(new Array(proCount).fill(false));
  expect(await detailsOpenStates(page, "evidence-section")).toEqual([false]);
}

/** Remediation contract for one collapsed block: summary line visible and
 * content hidden in public mode; content visible in pro mode. */
async function assertCollapsedBlock(page: Page, contentSelector: string) {
  const content = page.locator(contentSelector);
  await expect(content).toBeHidden();
  await page.getByTestId("dual-layer-toggle").getByRole("tab", { name: "专业详解" }).click();
  await expect(content).toBeVisible();
  await page.getByTestId("dual-layer-toggle").getByRole("tab", { name: "大众解读" }).click();
  await expect(content).toBeHidden();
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

test("daily dual-layer (stubbed): core from recorded response, clean public mode, pro reveals trace", async ({ page }) => {
  const apiCalls = await stubFortuneApis(page);
  await page.goto("/daily-structure");
  await page.getByRole("button", { name: "填入示例" }).click();
  const recordedDate = FIXTURES.daily.result.target_day.date;
  expect(recordedDate).toBe("2026-12-03");
  await page.getByLabel("查看日期").fill(recordedDate);
  const requestPromise = page.waitForRequest((r) =>
    new URL(r.url()).pathname === "/api/v1/scenarios/public" && r.method() === "POST");
  const data = await submitScenario(page);
  const request = (await requestPromise).postDataJSON();
  expect(request.scenario_id).toBe("daily");
  expect(request.input.target_date).toBe(recordedDate);
  expect(data.scenario_id).toBe("daily");
  const day = data.result.target_day || {};
  expect(day.date).toBe(recordedDate);
  const natal = data.result.natal || {};
  expect(day.ganzhi).toBeTruthy();
  expect(natal.day_master?.stem).toBeTruthy();

  const core = page.getByTestId("core-interpretation");
  await expect(core).toContainText(day.ganzhi);
  await expect(core).toContainText(natal.day_master.stem);
  if (day.stem_ten_god) await expect(core).toContainText(day.stem_ten_god);
  await expect(core).toContainText("咸池查表");
  // Remediation fix #1: the core explains what the data mean, in plain words.
  await expect(core).toContainText("代表本人");
  await expect(core).toContainText("只表示关系命中");
  await expect(core).toContainText("不等于桃花或感情事件一定发生");
  // Remediation fix #2/#3: detail cards + branch detail + full boundary are
  // collapsed in public mode; only one short boundary line stays visible.
  await expect(page.locator(".daily-main-card")).toBeHidden();
  const dailyBranch = page.locator(".daily-branch-structure");
  const hasDailyBranch = (await dailyBranch.count()) > 0;
  if (hasDailyBranch) await expect(dailyBranch).toBeHidden();
  await expect(page.locator(".daily-boundary")).toBeHidden();
  await expect(page.locator(".daily-boundary-line")).toBeVisible();
  await expect(page.locator(".daily-boundary-line")).toContainText("不作今日吉凶判断");

  await assertDualLayer(page, ".daily-result");
  // Same collapsed blocks present in pro mode.
  await assertCollapsedBlock(page, ".daily-main-card");
  if (hasDailyBranch) await assertCollapsedBlock(page, ".daily-branch-structure");
  await assertCollapsedBlock(page, ".daily-boundary");
  // In pro mode the gated trace is back in the DOM; in public it is not.
  await expect(page.locator(".daily-trace")).toHaveCount(0);
  await page.getByTestId("dual-layer-toggle").getByRole("tab", { name: "专业详解" }).click();
  await expect(page.locator(".daily-trace")).toHaveCount(1);
  await expect(page.locator(".daily-trace")).toContainText("deterministic steps");
  await page.getByTestId("dual-layer-toggle").getByRole("tab", { name: "大众解读" }).click();
  await expect(page.locator(".daily-trace")).toHaveCount(0);

  await assertNoOverflowAt390(page);
  await assertOnlyStubbedCalls(apiCalls);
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
  test(`${entry.mode} dual-layer (stubbed): core from recorded response, clean public mode`, async ({ page }) => {
    const apiCalls = await stubFortuneApis(page);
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
    // Remediation fix #1: plain-language explanations in the core.
    await expect(core).toContainText("代表本人");
    await expect(core).toContainText("只数分布");
    await expect(core).toContainText("不等于感情事件一定发生");
    // Remediation fix #2/#3: distribution grid, branch evidence and the
    // full boundary are collapsed in public mode; one short line stays.
    await expect(page.locator(".period-summary")).toBeHidden();
    await expect(page.locator(".period-boundary")).toBeHidden();
    await expect(page.locator(".period-boundary-line")).toBeVisible();
    const branch = page.locator(".period-branch-evidence");
    const hasBranch = (await branch.count()) > 0;
    if (hasBranch) await expect(branch).toBeHidden();
    if (entry.mode === "monthly") {
      await expect(page.locator(".period-days article")).toHaveCount(31);
    }

    await assertDualLayer(page, ".period-result");
    await assertCollapsedBlock(page, ".period-summary");
    await assertCollapsedBlock(page, ".period-boundary");
    if (hasBranch) await assertCollapsedBlock(page, ".period-branch-evidence");
    await expect(page.locator(".period-trace")).toHaveCount(0);
    await page.getByTestId("dual-layer-toggle").getByRole("tab", { name: "专业详解" }).click();
    await expect(page.locator(".period-trace")).toHaveCount(1);
    await page.getByTestId("dual-layer-toggle").getByRole("tab", { name: "大众解读" }).click();
    await expect(page.locator(".period-trace")).toHaveCount(0);

    await assertNoOverflowAt390(page);
    await assertOnlyStubbedCalls(apiCalls);
  });
}

test("yearly dual-layer (stubbed): core from recorded response, rule ids gated to pro mode", async ({ page }) => {
  const apiCalls = await stubFortuneApis(page);
  await page.goto("/yearly-structure");
  await page.getByRole("button", { name: "填入示例" }).click();
  await page.getByLabel("目标年份").fill(String(FIXTURES.yearly.result.target_year.year));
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
  // Remediation fix #1: plain-language explanations in the core.
  await expect(core).toContainText("代表本人");
  await expect(core).toContainText("只表示关系命中");
  await expect(core).toContainText("四柱就是年、月、日、时四组干支");
  // Remediation fix #2/#3: flow/natal cards, branch detail, limits and the
  // "what's missing" block are collapsed in public mode; one short line stays.
  await expect(page.locator(".yearly-core")).toBeHidden();
  await expect(page.locator(".yearly-branch-section")).toBeHidden();
  await expect(page.locator(".yearly-limits")).toBeHidden();
  await expect(page.locator(".yearly-future")).toBeHidden();
  await expect(page.locator(".yearly-boundary-line")).toBeVisible();
  await expect(page.locator(".yearly-boundary-line")).toContainText("不作全年吉凶判断");
  // Remediation: the dayun-location section now lives inside the DualLayer
  // flow (same honest six-status rendering, still visible in public mode).
  await expect(page.locator(".dual-layer .yearly-dayun-location")).toHaveCount(1);
  await expect(page.locator(".yearly-dayun-location")).toBeVisible();

  // Rule ids are technical: absent from the public DOM, present in pro.
  await expect(page.locator(".yearly-rule:not(.yearly-branch-section) article strong")).toHaveCount(0);
  await assertDualLayer(page, ".yearly-result");
  await assertCollapsedBlock(page, ".yearly-core");
  await assertCollapsedBlock(page, ".yearly-branch-section");
  await assertCollapsedBlock(page, ".yearly-limits");
  await assertCollapsedBlock(page, ".yearly-future");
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
  await assertOnlyStubbedCalls(apiCalls);
});

// TJ-031.78: deterministic Chromium request-ownership checks, not a
// calculation oracle. For the additional years use a minimal synthetic
// response with distinct display facts; no fabricated evidence is asserted.
function stepperYearFixture(year: number) {
  const response = structuredClone(FIXTURES.yearly);
  const markers: Record<number, string> = { 2026: "丙午", 2027: "丁未", 2028: "戊申" };
  const ganzhi = markers[year];
  if (!ganzhi) throw new Error(`unexpected fixture year ${year}`);
  if (year !== 2026) {
    response.result.target_year = { ...response.result.target_year, year, ganzhi, stem: ganzhi[0], branch: ganzhi[1], stem_ten_god: year === 2027 ? "伤官" : "偏财" };
    delete response.result.annual_branch_interactions;
    response.rule_matches = [];
    response.trace = [];
    response.evidence = {};
  }
  return response;
}

for (const oldStatus of [200, 500]) {
  test(`yearly stepper latest selection survives delayed ${oldStatus}`, async ({ page }) => {
    await stubFortuneApis(page);
    const years: number[] = [];
    let oldCaptured!: () => void;
    let releaseOld!: () => void;
    const captured = new Promise<void>(resolve => { oldCaptured = resolve; });
    const released = new Promise<void>(resolve => { releaseOld = resolve; });
    await page.route("**/api/v1/scenarios/public", async route => {
      const body = route.request().postDataJSON();
      expect(body.scenario_id).toBe("yearly");
      const year = body.input.target_year;
      years.push(year);
      if (year === 2027) {
        oldCaptured();
        await released;
        await route.fulfill({ status: oldStatus, json: oldStatus === 200 ? stepperYearFixture(year) : { detail: "旧年份模拟失败" } });
      } else await route.fulfill({ status: 200, json: stepperYearFixture(year) });
    });
    try {
      await page.goto("/yearly-structure");
      await page.getByRole("button", { name: "填入示例" }).click();
      const year = page.getByLabel("目标年份");
      await year.fill("2026");
      await page.getByRole("button", { name: /查看 2026 流年结构/ }).click();
      const result = page.locator(".yearly-result-head");
      await expect(result).toContainText("2026 丙午");
      const next = page.getByRole("button", { name: "下一年" });
      await next.click();
      await captured;
      await expect(year).toHaveValue("2027");
      await next.click();
      await expect(year).toHaveValue("2028");
      await expect.poll(() => years).toEqual([2026, 2027, 2028]);
      await expect(result).toContainText("2028 戊申");
      const stale = page.waitForResponse(r => new URL(r.url()).pathname === "/api/v1/scenarios/public" && r.request().postDataJSON()?.input?.target_year === 2027);
      releaseOld();
      await stale;
      await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
      await expect(year).toHaveValue("2028");
      await expect(result).toContainText("2028 戊申");
      await expect(page.locator(".yearly-seal strong")).toHaveText("戊申");
      await expect(page.locator(".yearly-entry .question-error")).toHaveCount(0);
      expect(await page.evaluate(() => localStorage.getItem("tianji.scenario.target-year.v1"))).toBe("2028");
    } finally { releaseOld(); }
  });
}

test("yearly stepper starts a fresh report for initial pending calculation but remains draft-only before submission", async ({ page }) => {
  await stubFortuneApis(page);
  const years: number[] = [];
  let oldCaptured!: () => void;
  let releaseOld!: () => void;
  const captured = new Promise<void>(resolve => { oldCaptured = resolve; });
  const released = new Promise<void>(resolve => { releaseOld = resolve; });
  await page.route("**/api/v1/scenarios/public", async route => {
    const body = route.request().postDataJSON();
    expect(body.scenario_id).toBe("yearly");
    const year = body.input.target_year;
    years.push(year);
    if (year === 2027) {
      oldCaptured();
      await released;
    }
    await route.fulfill({ status: 200, json: stepperYearFixture(year) });
  });
  try {
    await page.goto("/yearly-structure");
    await page.getByRole("button", { name: "填入示例" }).click();
    const year = page.getByLabel("目标年份");
    await year.fill("2026");
    const next = page.getByRole("button", { name: "下一年" });
    await next.click();
    await expect(year).toHaveValue("2027");
    expect(years).toEqual([]);
    await page.getByRole("button", { name: /查看 2027 流年结构/ }).click();
    await captured;
    await next.click();
    await expect.poll(() => years).toEqual([2027, 2028]);
    await expect(page.locator(".yearly-result-head")).toContainText("2028 戊申");
    const stale = page.waitForResponse(r => new URL(r.url()).pathname === "/api/v1/scenarios/public" && r.request().postDataJSON()?.input?.target_year === 2027);
    releaseOld();
    await stale;
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    await expect(year).toHaveValue("2028");
    await expect(page.locator(".yearly-result-head")).toContainText("2028 戊申");
    expect(await page.evaluate(() => localStorage.getItem("tianji.scenario.target-year.v1"))).toBe("2028");
  } finally { releaseOld(); }
});

test("yearly stepper clears a completed older-year error without auto-submitting a draft", async ({ page }) => {
  await stubFortuneApis(page);
  const years: number[] = [];
  await page.route("**/api/v1/scenarios/public", async route => {
    const year = route.request().postDataJSON().input.target_year;
    years.push(year);
    if (year === 2026) await route.fulfill({ status: 500, json: { detail: "旧年份模拟失败" } });
    else await route.fulfill({ status: 200, json: stepperYearFixture(year) });
  });
  await page.goto("/yearly-structure");
  await page.getByRole("button", { name: "填入示例" }).click();
  const year = page.getByLabel("目标年份");
  await year.fill("2026");
  await page.getByRole("button", { name: /查看 2026 流年结构/ }).click();
  await expect(page.locator(".yearly-entry .question-error")).toBeVisible();
  await page.getByRole("button", { name: "下一年" }).click();
  await expect(year).toHaveValue("2027");
  await expect(page.locator(".yearly-entry .question-error")).toHaveCount(0);
  expect(years).toEqual([2026]);
  await expect(page.getByRole("button", { name: /查看 2027 流年结构/ })).toBeEnabled();
});

// Synthetic two-tab ownership probe: an explicit local save in the second
// tab must not be replaced by a late successful calculation in the first.
for (const entry of [
  { path: "/daily-structure", scenario: "daily", result: ".daily-result" },
  { path: "/yearly-structure", scenario: "yearly", result: ".yearly-result" },
]) {
  for (const variant of ["unchanged-foreign", "edited-foreign", "edited-normal", "edited-foreign-restore", "edited-explicit-same"] as const) {
  test(`cross-tab birth save ownership: ${entry.scenario} ${variant}`, async ({ page, context }) => {
    const settings = await context.newPage();
    const storage = "tianji.profile.birth.v1";
    const read = () => settings.evaluate((key) => JSON.parse(localStorage.getItem(key) || "null"), storage);
    const apiCalls = await stubFortuneApis(page);
    const secondCalls = await stubFortuneApis(settings);
    let captured!: () => void;
    let release!: () => void;
    const requestCaptured = new Promise<void>(r => { captured = r; });
    const released = new Promise<void>(r => { release = r; });
    const posted: any[] = [];
    await page.route("**/api/v1/scenarios/public", async route => {
      const body = route.request().postDataJSON();
      expect(body.scenario_id).toBe(entry.scenario);
      posted.push(body.input);
      captured();
      await released;
      await route.fulfill({ status: 200, json: FIXTURES[entry.scenario] });
    });
    try {
      await settings.goto("/bazi-profile");
      await settings.getByRole("button", { name: "填入示例", exact: true }).click();
      await settings.getByRole("button", { name: "保存资料", exact: true }).click();
      await expect.poll(read).toMatchObject({ year: 2000, month: 1, day: 7, time: "12:00" });
      await page.goto(entry.path);
      await expect(page.getByLabel("出生日期", { exact: true })).toHaveValue("2000-01-07");
      if (entry.scenario === "yearly") {
        await page.getByLabel("目标年份").fill("2026");
      } else {
        await page.getByLabel("查看日期").fill(FIXTURES.daily.result.target_day.date);
      }
      const edited = variant !== "unchanged-foreign";
      if (edited) await page.getByLabel("出生日期", { exact: true }).fill("2000-01-08");
      const response = page.waitForResponse(r => new URL(r.url()).pathname === "/api/v1/scenarios/public");
      await page.locator('form button[type="submit"]').click();
      await requestCaptured;
      expect(posted).toHaveLength(1);
      if (entry.scenario === "daily") expect(posted[0].target_date).toBe(FIXTURES.daily.result.target_day.date);
      expect(posted[0].birth_value).toContain(edited ? "2000-01-08T12:00" : "2000-01-07T12:00");
      expect(JSON.stringify(posted[0])).not.toContain("_saveRevision");
      const initialSaved = await read();
      if (variant === "edited-explicit-same") {
        await settings.getByRole("button", { name: "保存资料", exact: true }).click();
      } else if (variant !== "edited-normal") {
        await settings.locator(".birth-date-row select").first().selectOption("2001");
        await settings.getByRole("button", { name: "保存资料", exact: true }).click();
        await expect.poll(read).toMatchObject({ year: 2001, month: 1, day: 7, time: "12:00" });
        if (variant === "edited-foreign-restore") {
          await settings.locator(".birth-date-row select").first().selectOption("2000");
          await settings.getByRole("button", { name: "保存资料", exact: true }).click();
          await expect.poll(read).toMatchObject({ year: 2000, month: 1, day: 7, time: "12:00" });
        }
      }
      const newSaved = await read();
      if (variant !== "edited-normal") {
        expect(newSaved._saveRevision).toMatch(/^[0-9a-f]{32}$/);
        expect(newSaved._saveRevision).not.toBe(initialSaved._saveRevision);
      }
      expect(secondCalls.filter(x => x.startsWith("POST "))).toEqual([]);
      release();
      expect((await response).status()).toBe(200);
      await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
      await expect(page.locator(entry.result)).toBeVisible();
      await expect(page.getByLabel("出生日期", { exact: true })).toHaveValue(edited ? "2000-01-08" : "2000-01-07");
      if (variant === "edited-normal") {
        expect(await read()).toMatchObject({ year: 2000, month: 1, day: 8, time: "12:00" });
      } else {
        expect(await read()).toEqual(newSaved);
      }
      expect(posted).toHaveLength(1);
      await assertOnlyStubbedCalls(apiCalls);
    } finally {
      release();
      await settings.close();
    }
  });
  }
}


// A successful calculation of an unchanged profile must not itself count
// as a competing write. An opaque marker belongs only to local storage,
// including the existing profile clear operations.
test("unchanged Bazi calculation preserves save revision and local deletion removes it",async({page})=>{
 const key="tianji.profile.birth.v1";
 const read=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)||"null"),key);
 const posts:any[]=[];
 await stubFortuneApis(page);
 await page.route("**/api/v1/public/execute",async route=>{
  posts.push(route.request().postDataJSON());
  await route.fulfill({json:loadFixture("tj0133-strength-presented-strong-domain.json")});
 });
 await page.route("**/api/v1/scenarios/public",async route=>{
  posts.push(route.request().postDataJSON());
  await route.fulfill({json:loadFixture("tj0133-strength-presented-strong-scenario.json")});
 });
 await page.goto("/bazi-profile");
 await page.getByRole("button",{name:"填入示例",exact:true}).click();
 await page.getByRole("button",{name:"保存资料",exact:true}).click();
 const original=await read();
 expect(original._saveRevision).toMatch(/^[0-9a-f]{32}$/);
 expect(posts).toHaveLength(0);
 await page.getByRole("button",{name:"生成基础档案",exact:true}).click();
 await expect(page.locator(".bazi-pillars article")).toHaveCount(4);
 await expect.poll(()=>posts.length).toBe(2);
 await expect(page.getByRole("button",{name:"生成基础档案",exact:true})).toBeEnabled();
 expect(await read()).toEqual(original);
 expect(JSON.stringify(posts)).not.toContain("_saveRevision");
 await page.getByRole("button",{name:"清除本机资料",exact:true}).click();
 expect(await read()).toBeNull();
 await page.reload();
 expect(await read()).toBeNull();
 expect(posts).toHaveLength(2);
});
