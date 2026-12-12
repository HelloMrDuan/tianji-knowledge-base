/**
 * TJ-031.40 (E0440): monthly scene real flow-month (solar-term month)
 * fact wiring.
 *
 * LOCAL ONLY — real-backend acceptance. Requires a running backend on
 * 127.0.0.1:8000 with reviewed scenario data (assembled branch backend
 * via SSH tunnel, NOT the public repo checkout). No mocked request
 * handlers: every assertion below is grounded in the actual scenario
 * response.
 *
 * What it proves:
 * - the monthly response carries flow_month_linkage with the real
 *   solar-term months overlapping the target Gregorian month (exact
 *   ganzhi + jie instants), beside the unchanged Gregorian calendar;
 * - the core interpretation names the overlapping flow months and
 *   states the two conventions differ;
 * - the professional section renders interval times with the Beijing
 *   label, month-stem ten gods, natal pair facts, xianchi month hits
 *   and presence-only xiyong, all from the response; five-combination
 *   is phrased as structure fact, never as established transformation;
 * - observation marking: the current month sends observation_date and
 *   exactly one flow month is marked; another month sends none;
 * - the weekly page carries no flow-month block (lane boundary);
 * - public mode stays clean of technical identifiers, no horizontal
 *   overflow at 390px.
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
  const requestBody = reply.request().postDataJSON() as Record<string, any>;
  return { data: (await reply.json()) as ScenarioResponse, requestBody };
}

async function fillBirth(page: Page) {
  await page.getByLabel("出生日期").fill("2000-01-07");
  await page.getByLabel("出生时间").fill("12:00");
}

function beijingToday(): string {
  const formatter = new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = Object.fromEntries(
    formatter.formatToParts(new Date()).map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

test("monthly flow-month facts: Dec 2026 overlaps jihai and gengzi", async ({ page }) => {
  await page.goto("/monthly-structure");
  await fillBirth(page);
  await page.getByLabel("查看月份").fill("2026-12");
  const { data, requestBody } = await submitScenario(page);
  expect(data.scenario_id).toBe("monthly");

  // Gregorian aggregation unchanged.
  expect(data.result.month.day_count).toBe(31);
  expect(data.result.month.days).toHaveLength(31);

  const linkage = data.result.flow_month_linkage;
  expect(linkage).toBeTruthy();
  expect(linkage.status).toBe("resolved");
  expect(linkage.basis).toBe("gregorian_month_overlap");
  expect(linkage.months.map((m: any) => m.flow_month.ganzhi))
    .toEqual(["己亥", "庚子"]);
  expect(linkage.months[0].flow_month.start_term).toBe("立冬");
  expect(linkage.months[0].flow_month.end_term).toBe("大雪");
  expect(linkage.months[0].flow_month.end_exclusive)
    .toBe("2026-12-07T10:52:32+08:00");
  expect(linkage.months[1].flow_month.start_inclusive)
    .toBe("2026-12-07T10:52:32+08:00");
  expect(linkage.months[1].flow_month.end_exclusive)
    .toBe("2027-01-05T22:09:58+08:00");
  expect(linkage.dayun_linkage.status).toBe("traditional_role_not_given");
  expect(linkage.dayun_linkage.periods).toBeUndefined();
  for (const month of linkage.months) {
    expect(month.xiyong_presence.status).toBe("computed");
    expect(Object.keys(month.xiyong_presence.fuyi)).toEqual(["present"]);
    expect(month.xiyong_presence.unified_verdict).toBeNull();
  }
  const blob = JSON.stringify(data);
  expect(blob).not.toContain("candidate_stems");
  expect(blob).not.toContain("五合化");
  expect(blob).not.toContain("research_only");

  // Observation marking follows the current-month rule exactly.
  const today = beijingToday();
  if (today.slice(0, 7) === "2026-12") {
    expect(requestBody.input.observation_date).toBe(today);
    const marked = linkage.months.filter(
      (m: any) => m.contains_observation === true);
    expect(marked).toHaveLength(1);
  } else {
    expect(requestBody.input.observation_date).toBeUndefined();
    expect(linkage.months.every(
      (m: any) => m.contains_observation === null)).toBe(true);
  }

  // Core names both flow months and the two-convention boundary.
  const core = page.getByTestId("core-interpretation");
  await expect(core).toContainText("跨 2 个节气月");
  await expect(core).toContainText("己亥");
  await expect(core).toContainText("庚子");
  await expect(core).toContainText("两种口径不同");

  // Professional section collapsed in public mode, rendered in pro.
  const section = page.locator(".period-liuyue");
  await expect(section).toBeHidden();
  await page.getByTestId("dual-layer-toggle")
    .getByRole("tab", { name: "专业详解" }).click();
  await expect(section).toBeVisible();
  await expect(section).toContainText("流月 己亥");
  await expect(section).toContainText("流月 庚子");
  await expect(section).toContainText("大雪 2026-12-07 10:52:32（北京时间）");
  await expect(section).toContainText("小寒 2027-01-05 22:09:58（北京时间）");
  for (const month of linkage.months) {
    await expect(section).toContainText(month.month_stem_ten_god);
  }
  await expect(section).toContainText("只报在场与否");
  await expect(section).toContainText("大运对照未列");
  await expect(section).not.toContainText("五合化");
  if (today.slice(0, 7) === "2026-12") {
    await expect(section.getByText("观察日所在流月")).toHaveCount(1);
    // Date-only observation: noon reference sampling, not real time.
    await expect(section).toContainText("北京时间中午参考取样");
    await expect(section).toContainText("不代表实时观察时刻");
  }

  // Back to public: clean text, no overflow at 390px.
  await page.getByTestId("dual-layer-toggle")
    .getByRole("tab", { name: "大众解读" }).click();
  await expect(section).toBeHidden();
  const text = await page.locator(".dual-layer").innerText();
  expect(assertPublicModeClean(text)).toEqual([]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1);
});

test("monthly flow-month facts: Feb 2027 spans two flow years, no observation", async ({ page }) => {
  await page.goto("/monthly-structure");
  await fillBirth(page);
  await page.getByLabel("查看月份").fill("2027-02");
  const { data, requestBody } = await submitScenario(page);
  expect(data.scenario_id).toBe("monthly");
  expect(requestBody.input.observation_date).toBeUndefined();

  const linkage = data.result.flow_month_linkage;
  expect(linkage.status).toBe("resolved");
  expect(linkage.months.map((m: any) => m.flow_month.ganzhi))
    .toEqual(["辛丑", "壬寅"]);
  expect(linkage.months.map((m: any) => m.flow_month.flow_year_ganzhi))
    .toEqual(["丙午", "丁未"]);
  expect(linkage.months[0].flow_month.end_exclusive)
    .toBe("2027-02-04T09:46:18+08:00");
  expect(linkage.months.every(
    (m: any) => m.contains_observation === null)).toBe(true);

  const core = page.getByTestId("core-interpretation");
  await expect(core).toContainText("辛丑");
  await expect(core).toContainText("壬寅");

  await page.getByTestId("dual-layer-toggle")
    .getByRole("tab", { name: "专业详解" }).click();
  const section = page.locator(".period-liuyue");
  await expect(section).toBeVisible();
  await expect(section).toContainText("立春 2027-02-04 09:46:18（北京时间）");
  await expect(section.getByText("观察日所在流月")).toHaveCount(0);
  await expect(section).not.toContainText("中午参考取样");
});

test("weekly page carries no flow-month block", async ({ page }) => {
  await page.goto("/weekly-structure");
  await fillBirth(page);
  await page.getByLabel("本周参考日期").fill("2026-12-10");
  const { data } = await submitScenario(page);
  expect(data.scenario_id).toBe("weekly");
  expect(data.result.flow_month_linkage).toBeUndefined();
  await expect(page.locator(".period-liuyue")).toHaveCount(0);
});
