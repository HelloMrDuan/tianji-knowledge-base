/**
 * Controlled browser replay of existing public fixtures for visual layout;
 * not a claim of additional computation, sealed acceptance or deployment.
 */
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const fixture = (name: string) => JSON.parse(readFileSync(new URL("./fixtures/" + name + ".json", import.meta.url), "utf8"));
const daily = fixture("dual-layer-fortune-daily");
const yearly = fixture("dual-layer-fortune-yearly");
const romance = fixture("tj031109-romance-reviewed-public").hit;
// Minimal *synthetic* career response for the existing rendering contract:
// use the already stored natal and annual facts; no new rules or conclusions.
const career = {
  scenario_id: "career", status: "production_limited", public_release: false, deterministic: true,
  result: {
    release_scope: "career_wealth_structure_only",
    natal: yearly.result.natal, target_year: yearly.result.target_year,
    structure_groups: {}, interpretation_cards: [], annual_reading: null,
  },
  rule_matches: [], trace: [], evidence: {}, warnings: [], limitations: [],
};
const weekly = fixture("dual-layer-fortune-weekly");
const aiOff = { api_version: "v1", ai_enabled: false, vendor_available: false, vendors: [], message: "AI 解读尚未启用" };
const cases = [
  { id: "daily", path: "/daily-structure", art: "sunrise", response: daily, size: [380, 480], field: "查看日期", value: "2026-12-03" },
  { id: "romance", path: "/romance-structure", art: "peach", response: romance, size: [380, 480], field: "观察年份", value: "2026" },
  { id: "career", path: "/career-wealth-structure", art: "horse", response: career, size: [490, 510], field: "观察年份", value: "2026" },
  { id: "yearly", path: "/yearly-structure", art: "mountains", response: yearly, size: [490, 510], field: "目标年份", value: "2026" },
] as const;

async function submit(page: Page, item: { id: string; path: string; response: unknown; field?: string; value?: string }) {
  const posts: any[] = [];
  const unexpected: string[] = [];
  await page.addInitScript(() => localStorage.setItem("tianji.theme", "night"));
  await page.route("**/api/**", async route => {
    const url = new URL(route.request().url()).pathname;
    if (url === "/api/v1/ai/status") return route.fulfill({ json: aiOff });
    if (url === "/api/v1/scenarios/public" && route.request().method() === "POST") {
      const body = route.request().postDataJSON();
      expect(body.scenario_id).toBe(item.id);
      posts.push(body);
      return route.fulfill({ json: item.response });
    }
    unexpected.push(url);
    await route.abort();
  });
  await page.goto(item.path);
  await expect(page.getByTestId("core-interpretation")).toHaveCount(0);
  const sample = page.getByRole("button", { name: "填入示例", exact: true });
  if (await sample.count()) await sample.click();
  else {
    await page.getByLabel("出生日期", { exact: true }).fill("2000-01-07");
    await page.getByLabel("出生时间", { exact: true }).fill("12:00");
  }
  if (item.field && item.value) await page.getByLabel(item.field, { exact: true }).fill(item.value);
  await page.locator("form button[type=submit]").first().click();
  const core = page.getByTestId("core-interpretation");
  await expect(core).toHaveCount(1);
  await expect(core).toBeVisible();
  await expect(core).toBeFocused();
  return { core, posts, unexpected };
}

for (const item of cases) test(`core art ${item.id}: local motif, full-width facts, two themes, three viewports, zoom and print`, async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  const { core, posts, unexpected } = await submit(page, item);
  // Natural arrival: the heading AND the first factual line remain above
  // bottom navigation and below the visible sticky report directory.
  await expect.poll(() => core.evaluate(el => {
    const h = el.querySelector("h2")!.getBoundingClientRect();
    const lead = el.querySelector(".dual-core-lead")!.getBoundingClientRect();
    const nav = el.closest(".dual-layer")?.querySelector(".report-navigator")?.getBoundingClientRect();
    const bottom = document.querySelector(".mobile-bottom-nav")?.getBoundingClientRect();
    const cap = bottom && bottom.top > 0 && bottom.height > 0 ? Math.min(innerHeight, bottom.top) : innerHeight;
    return h.top >= Math.max(0, nav?.bottom ?? 0) && h.bottom <= cap && lead.top + 16 <= cap;
  })).toBe(true);
  const originalText = await core.innerText();
  const originalLead = await core.locator(".dual-core-lead").innerText();
  expect(originalLead.trim()).not.toBe("");
  // The illustration is a purely decorative CSS layer, never a DOM image,
  // link, focus stop, text value or generated prediction.
  await expect(core.locator(":scope > .eyebrow")).toHaveCount(1);
  await expect(core.locator(":scope > h2")).toHaveCount(1);
  await expect(core.locator(":scope > .dual-core-body")).toHaveCount(1);
  await expect(core.locator(":scope > img, :scope > button, :scope > a")).toHaveCount(0);

  for (const theme of ["night", "paper"]) {
    if (await page.locator("html").getAttribute("data-theme") !== theme) await page.locator(".theme-toggle").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    for (const mode of ["大众解读", "专业详解"]) {
      await page.getByTestId("dual-layer-toggle").getByRole("tab", { name: mode, exact: true }).click();
      for (const width of [360, 390, 1280]) {
        await page.setViewportSize({ width, height: 844 });
        const m = await core.evaluate(async el => {
          const rect = el.getBoundingClientRect();
          const style = getComputedStyle(el);
          const art = getComputedStyle(el, "::before");
          const heading = el.querySelector("h2")!.getBoundingClientRect();
          const eyebrow = el.querySelector(".eyebrow")!.getBoundingClientRect();
          const body = el.querySelector(".dual-core-body")!.getBoundingClientRect();
          const lead = el.querySelector(".dual-core-lead")!.getBoundingClientRect();
          const contentLeft = rect.left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft);
          const contentRight = rect.right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight);
          const artWidth = parseFloat(art.width);
          // Grid's second column ends at the core's content edge.
          const artLeft = contentRight - artWidth;
          const url = art.backgroundImage.match(/^url\("?(.+?)"?\)$/)?.[1];
          if (!url) throw new Error("Missing core artwork URL");
          const img = new Image();
          img.src = url;
          await img.decode();
          return {
            content: art.content, url, imageSize: [img.naturalWidth, img.naturalHeight],
            artWidth, artHeight: parseFloat(art.height), artLeft, headingRight: heading.right,
            eyebrowRight: eyebrow.right, fullBodyWidth: Math.abs(body.left-contentLeft) < 2 && Math.abs(body.right-contentRight) < 2,
            bodyBelowArt: body.top >= rect.top + parseFloat(style.borderTopWidth) + parseFloat(style.paddingTop) + parseFloat(art.height) - 1,
            headlineToLead: lead.top - heading.top, grid: style.display, overflow: document.documentElement.scrollWidth - innerWidth,
          };
        });
        expect(m.content).toBe('""');
        expect(m.url).toContain(`art-${item.art}`);
        expect(m.imageSize).toEqual(item.size);
        expect(m.grid).toBe("grid");
        expect(m.artWidth).toBeGreaterThan(48);
        expect(m.artWidth).toBeLessThanOrEqual(104);
        expect(m.artHeight).toBeGreaterThanOrEqual(48);
        expect(m.artHeight).toBeLessThanOrEqual(72);
        expect(m.headingRight).toBeLessThanOrEqual(m.artLeft + 1);
        expect(m.eyebrowRight).toBeLessThanOrEqual(m.artLeft + 1);
        expect(m.fullBodyWidth).toBe(true);
        expect(m.bodyBelowArt).toBe(true);
        // At most two wrapped heading lines plus original spacing; the art
        // must not turn the first factual paragraph into a below-fold hero.
        expect(m.headlineToLead).toBeLessThanOrEqual(100);
        expect(m.overflow).toBeLessThanOrEqual(1);
        expect(await core.innerText()).toBe(originalText);
        expect(await core.locator(".dual-core-lead").innerText()).toBe(originalLead);
      }
    }
  }

  // Existing directory still reaches/focuses the same core, when present;
  // no artwork-driven route change, request, or new focus target.
  await page.setViewportSize({ width: 390, height: 844 });
  const jump = page.getByRole("button", { name: "跳转到核心解读" });
  if (await jump.count()) {
    await jump.click();
    await expect(core).toBeFocused();
  }
  // Narrow layout equivalent to 200% page zoom on a 390 CSS-px device:
  // the optional art disappears and the untouched text-first layout returns.
  await page.setViewportSize({ width: 195, height: 844 });
  const noArt = () => core.evaluate(el => ({
    layout: getComputedStyle(el).display, background: getComputedStyle(el, "::before").backgroundImage,
    content: getComputedStyle(el, "::before").content,
  }));
  expect(await noArt()).toEqual({ layout: "block", background: "none", content: "none" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ forcedColors: "active" });
  expect(await noArt()).toEqual({ layout: "block", background: "none", content: "none" });
  await page.emulateMedia({ forcedColors: "none", media: "print" });
  expect(await noArt()).toEqual({ layout: "block", background: "none", content: "none" });
  await page.emulateMedia({ forcedColors: "none", media: "screen" });
  expect(await core.innerText()).toBe(originalText);
  expect(posts).toHaveLength(1);
  expect(unexpected).toEqual([]);
  expect(errors).toEqual([]);
});

test("other reports retain their previous text-first core layout", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { core, posts, unexpected } = await submit(page, { id: "weekly", path: "/weekly-structure", response: weekly, field: "本周参考日期", value: "2026-10-04" });
  expect(await core.evaluate(el => ({ layout: getComputedStyle(el).display, background: getComputedStyle(el, "::before").backgroundImage, content: getComputedStyle(el, "::before").content }))).toEqual({ layout: "block", background: "none", content: "none" });
  await expect(core.locator(".dual-core-lead")).not.toBeEmpty();
  expect(posts).toHaveLength(1);
  expect(unexpected).toEqual([]);
});
