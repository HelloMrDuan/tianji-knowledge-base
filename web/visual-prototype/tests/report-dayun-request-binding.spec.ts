/** Controlled browser responses exercise request ownership, not astrological calculations. */
import { expect, test, type Route } from "@playwright/test";
import { readFileSync } from "node:fs";

const profileFixture = JSON.parse(readFileSync(new URL("./fixtures/tj0173-q1-scenario.json", import.meta.url), "utf8"));
const envelope = { deterministic: true, warnings: [], limitations: [], evidence: {}, rule_matches: [], trace: [] };

function mainFixture(scenario: "career" | "life", year: number) {
  return {
    ...envelope, scenario_id: scenario, status: "production_limited", public_release: false,
    result: scenario === "career"
      ? { release_scope: "career_wealth_structure_only", target_year: { year }, natal: {}, structure_groups: {} }
      : { release_scope: "deterministic_aggregate_only", target_year: year, profile: {}, yearly: { target_year: { year } }, career: { target_year: { year } }, romance: { target_year: { year } } },
  };
}

function lazyFixture(marker: "乙卯" | "戊寅") {
  // Reuse the published full-8 shape (including notices, scope, limitations).
  // The first pair is a distinguishable synthetic response marker only.
  const dayun = structuredClone(profileFixture.result.dayun_presentation);
  for (const method of Object.values(dayun.methods) as any[]) {
    Object.assign(method.entries[0], { ganzhi: marker, stem: marker[0], branch: marker[1] });
  }
  return { ...envelope, scenario_id: "bazi-profile", status: "production", public_release: true, result: { dayun_presentation: dayun } };
}

for (const scenario of ["career", "life"] as const) {
  for (const edited of [false, true]) {
    for (const oldFailure of [false, true]) {
      test(`${scenario}: fresh lazy load after ${edited ? "changed" : "same"} input, old ${oldFailure ? "rejection" : "success"}`, async ({ page }) => {
        const pending: { route: Route; input: any; release: () => void }[] = [];
        const mainInputs: any[] = [];
        const errors: string[] = [];
        page.on("pageerror", error => errors.push(error.message));
        await page.route("**/api/v1/ai/status", route => route.fulfill({ json: { api_version: "v1", ai_enabled: false, vendor_available: false, vendors: [], message: "AI 解读尚未启用" } }));
        await page.route("**/api/v1/scenarios/public", async route => {
          const body = route.request().postDataJSON();
          if (body.scenario_id === scenario) {
            mainInputs.push(body.input);
            await route.fulfill({ json: mainFixture(scenario, body.input.target_year) });
          } else if (body.scenario_id === "bazi-profile") {
            await new Promise<void>((release) => pending.push({ route, input: body.input, release }));
          } else {
            await route.abort();
          }
        });
        await page.goto(scenario === "career" ? "/career-wealth-structure" : "/life-overview");
        const submit = page.getByRole("button", { name: scenario === "career" ? "查看事业财运结构" : "生成我的人生总览" });
        const lazy = page.getByRole("button", { name: "查看完整 8 运时间线", exact: true });
        const loading = page.getByRole("button", { name: "正在加载完整大运…", exact: true });
        const entries = page.locator(".slice-dayun-entries li");
        const lazyError = page.locator(".slice-dayun-error");
        async function openDayun() {
          if (scenario === "life") await page.getByRole("tab", { name: "③ 大运流年" }).click();
        }
        async function finish(index: number, failure: boolean) {
          const item = pending[index];
          const delivered = page.waitForEvent("requestfinished", request => request === item.route.request());
          await item.route.fulfill(failure ? { status: 422, json: { detail: "controlled rejection" } } : { json: lazyFixture(index === 0 ? "乙卯" : "戊寅") });
          item.release();
          await delivered;
          // Allow the fetch continuations and React paint to settle before checking ownership.
          await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))));
        }
        try {
          await page.getByRole("button", { name: "填入示例" }).click();
          await page.locator(`#${scenario}-dayun-role`).selectOption("male");
          await submit.click();
          await expect(page.locator(scenario === "career" ? ".career-result" : ".life-result")).toBeVisible();
          await openDayun();
          expect(pending).toHaveLength(0);
          await lazy.click();
          await expect(loading).toBeDisabled();
          await expect.poll(() => pending.length).toBe(1);
          if (edited) await page.getByLabel("出生时间").fill("13:30");
          await submit.click();
          await expect(page.locator(scenario === "career" ? ".career-result" : ".life-result")).toBeVisible();
          await openDayun();
          expect(mainInputs).toHaveLength(2);
          expect(pending).toHaveLength(1);
          if (edited) expect(mainInputs[1].birth_value).not.toBe(mainInputs[0].birth_value);
          else expect(mainInputs[1]).toEqual(mainInputs[0]);

          // Exercise both stale completion before the next lazy click and
          // completion while the newer lazy request is in flight.
          const oldSettlesFirst = !edited && !oldFailure;
          if (oldSettlesFirst) await finish(0, false);
          await expect(lazy).toBeEnabled({ timeout: 3000 });
          await lazy.click();
          await expect.poll(() => pending.length).toBe(2);
          expect(pending[1].input).toMatchObject({ value: mainInputs[1].birth_value, zone: mainInputs[1].birth_zone, traditional_role: mainInputs[1].traditional_role });
          if (!oldSettlesFirst) await finish(0, oldFailure);
          await expect(loading).toBeDisabled();
          await expect(entries).toHaveCount(0);
          await expect(lazyError).toHaveCount(0);
          await finish(1, false);
          await expect(entries).toHaveCount(8);
          await expect(entries.first()).toContainText("戊寅");
          await expect(entries.first()).not.toContainText("乙卯");
          await expect(lazyError).toHaveCount(0);
          expect(errors).toEqual([]);
        } finally {
          pending.forEach(item => item.release());
        }
      });
    }
  }
}
