import { test, expect } from "@playwright/test";

test("compass search modes, reviewed sector fields and invalid links", async ({ page }) => {
  const requests: Record<string, unknown>[] = [];
  await page.route("**/api/v1/public/execute", async (route) => {
    const req = route.request().postDataJSON();
    requests.push(req.input);
    const isSouth = req.input.mountain === "午" || req.input.degrees === 180;
    const north = { mountain: "子", element: "水", direction: "北", center_degrees: 0, start_degrees: 352.5, end_degrees: 7.5, wraps_zero: true };
    const south = { mountain: "午", element: "火", direction: "南", center_degrees: 180, start_degrees: 172.5, end_degrees: 187.5, wraps_zero: false };
    await route.fulfill({json: {domain: "fengshui", variant: "compass-half-open-explicit-epoch-v1",
      mode: "production", deterministic: true, explanation_status: "disabled", rule_matches: [], trace: [], evidence: {}, warnings: [], limitations: [],
      chart: {degrees: isSouth ? 180 : 0, mountain: isSouth ? "午" : "子", opposite: isSouth ? "子" : "午",
        mountain_element: isSouth ? "火" : "水", trigram: isSouth ? "离" : "坎", trigram_element: isSouth ? "火":"水",
        sector: isSouth ? south : north, opposite_sector: isSouth ? north : south, period: null}}});
  });
  await page.goto("/fengshui");
  await expect(page.locator("#field-bearing")).toBeVisible();
  await expect(page.locator("#field-mountain")).toHaveCount(0);
  await page.locator("#field-compassMode").selectOption("按山名查阅");
  await expect(page.locator("#field-mountain option")).toHaveCount(24);
  await expect(page.locator("#field-bearing")).toHaveCount(0);
  await page.locator("#field-mountain").selectOption("午");
  await page.locator('form button[type="submit"]').first().click();
  const result = page.locator(".entry-result");
  await expect(result).toContainText("[172.5°, 187.5°)");
  await expect(result).toContainText("[352.5°, 360°) ∪ [0°, 7.5°)");
  await expect(result).toContainText("绝对元运未接入生产");
  await expect(page.getByRole("link",{name:"查看完整结果页",exact:true})).toHaveAttribute("href","/fengshui/result?mountain="+encodeURIComponent("午"));
  await page.getByRole("link",{name:"查看完整结果页",exact:true}).click();
  await expect(page.locator(".template-chart")).toContainText("[172.5°, 187.5°)");
  expect(requests).toEqual([{mountain:"午"},{mountain:"午"}]);
  await page.goto("/fengshui");
  await page.locator("#field-bearing").fill("0");
  await page.locator('form button[type="submit"]').first().click();
  await expect(result).toContainText("本向角界：[352.5°, 360°) ∪ [0°, 7.5°)");
  expect(requests.at(-1)).toEqual({degrees:0});
  for (const query of ["mountain=无效","degrees=180&mountain=午","mountain=午&mountain=子","degrees=360","degrees=-1"]) {
    await page.goto("/fengshui/result?"+query);
    await expect(page.getByRole("alert")).toContainText("仅提供一个有效角度或山名");
  }
  expect(requests).toHaveLength(3);
  for (const width of [360,390,1280]) {
    await page.setViewportSize({width,height:844});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
  }
});
