/**
 * TJ-031.20 (E0428) Lane C — 全站真实浏览器验收（渲染层，无需后端）。
 *
 * 覆盖：首页 + 导航、11 个场景页、7 个专业工具页、17 个管理页，
 * 各在 desktop 1280 / tablet 768 / mobile 390 三档视口下：
 * h1 出现、无横向溢出、无页面异常（pageerror）、无控制台错误、
 * 全页截图存档。
 *
 * 截图目录：$TJ0428_SHOTS_DIR 或
 * ~/workspace/tj-batch6-site-check/screenshots/acceptance。
 * 真实后端流程见 tj0428_site_backend.spec.ts（需 TJ0428_REAL_BACKEND=1）。
 */
import { expect, test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import path from "node:path";

const SHOTS =
  process.env.TJ0428_SHOTS_DIR ||
  "/home/hatch/workspace/tj-batch6-site-check/screenshots/acceptance";
mkdirSync(SHOTS, { recursive: true });

// 真实后端可用时才断言“无失败 API 请求”：无后端时 /api/* 的 503/404
// 是后端缺席的信号，不是页面缺陷（例如 /api/v1/ai/status 在 Lane B
// 新代码中存在，但旧进程启动时尚未加载）。JS 异常始终零容忍。
const REAL_BACKEND = process.env.TJ0428_REAL_BACKEND === "1";

const PAGES: Array<[string, string]> = [
  ["/", "home"],
  ["/daily-structure", "daily"],
  ["/weekly-structure", "weekly"],
  ["/monthly-structure", "monthly"],
  ["/yearly-structure", "yearly"],
  ["/romance-structure", "romance"],
  ["/career-wealth-structure", "career"],
  ["/compatibility-structure", "compatibility"],
  ["/life-overview", "life"],
  ["/bazi-profile", "bazi-profile"],
  ["/ask", "ask"],
  ["/dream-culture", "dream-culture"],
  ["/dream-interpret", "dream-interpret"],
  ["/history", "history"],
  ["/favorites", "favorites"],
  ["/bazi", "tool-bazi"],
  ["/liuyao", "tool-liuyao"],
  ["/qimen", "tool-qimen"],
  ["/ziwei", "tool-ziwei"],
  ["/liuren", "tool-liuren"],
  ["/yijing", "tool-yijing"],
  ["/fengshui", "tool-fengshui"],
  ["/admin", "admin-dashboard"],
  ["/admin/providers", "admin-providers"],
  ["/admin/prompts", "admin-prompts"],
  ["/admin/scenarios", "admin-scenarios"],
  ["/admin/dream-review", "admin-dream-review"],
  ["/admin/dream-research", "admin-dream-research"],
  ["/admin/drafts", "admin-drafts"],
  ["/admin/rules", "admin-rules"],
  ["/admin/evidence", "admin-evidence"],
  ["/admin/conflicts", "admin-conflicts"],
  ["/admin/classics", "admin-classics"],
  ["/admin/chapters", "admin-chapters"],
  ["/admin/terms", "admin-terms"],
  ["/admin/sources", "admin-sources"],
  ["/admin/layers", "admin-layers"],
  ["/admin/algorithms", "admin-algorithms"],
  ["/admin/write-probe", "admin-write-probe"],
];
const VIEWPORTS = [
  { name: "desktop-1280", width: 1280, height: 900 },
  { name: "tablet-768", width: 768, height: 1024 },
  { name: "mobile-390", width: 390, height: 844 },
];

test.describe("TJ-0428 全站渲染验收", () => {
  for (const [route, slug] of PAGES) {
    for (const vp of VIEWPORTS) {
      test(`${slug} @ ${vp.name}`, async ({ page }) => {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        const errors: string[] = [];
        const failedRequests: string[] = [];
        page.on("pageerror", (e) => errors.push(String(e).slice(0, 300)));
        page.on("console", (m) => {
          if (m.type() === "error") errors.push(m.text().slice(0, 300));
        });
        page.on("response", (r) => {
          if (r.status() >= 400)
            failedRequests.push(`${r.status()} ${r.url().slice(0, 160)}`);
        });
        await page.goto(route, { waitUntil: "domcontentloaded" });
        await expect(page.locator("h1").first()).toBeVisible({ timeout: 10000 });
        await page.waitForTimeout(600);
        const overflow = await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        );
        expect(overflow, `${route} @ ${vp.name} 横向溢出`).toBeLessThanOrEqual(1);
        await page.screenshot({
          path: path.join(SHOTS, `${slug}-${vp.name}.png`),
          fullPage: true,
        });
        // 资源加载失败（如 favicon/字体）不计入 JS 异常；只看页面是否抛错。
        const jsErrors = errors.filter((e) => !e.startsWith("Failed to load resource"));
        expect(jsErrors, `${route} @ ${vp.name} 页面 JS 异常`).toEqual([]);
        if (REAL_BACKEND) {
          // /api/v1/ai/status 是 Lane B 本批新增端点，尚未合并部署到
          // 受信机器的 main 运行时上；其 404 是“端点未部署”，不是页面缺陷。
          const unexpected = failedRequests.filter(
            (r) => !r.includes("/api/v1/ai/status"),
          );
          expect(
            unexpected,
            `${route} @ ${vp.name} 失败请求（真实后端）`,
          ).toEqual([]);
          if (failedRequests.length > unexpected.length) {
            console.log(
              `${route} @ ${vp.name} 已知未部署端点 404（仅记录）: ${failedRequests.filter((r) => r.includes("/api/v1/ai/status")).join("; ")}`,
            );
          }
        } else if (failedRequests.length) {
          console.log(
            `${route} @ ${vp.name} 无后端模式下的失败请求（仅记录）: ${failedRequests.join("; ")}`,
          );
        }
      });
    }
  }

  test("首页场景卡片可导航到全部 11 个场景", async ({ page }) => {
    // 首页含多张大图，同一渲染器内连续整页重载会在本受限环境触发
    // net::ERR_INSUFFICIENT_RESOURCES（第 4 次重载起，实测）；因此只加载
    // 一次首页，之后用客户端路由往返（点击 → goBack），同样验证 11 条
    // 链接可达，且不反复重载大图。
    test.setTimeout(60000);
    await page.goto("/", { waitUntil: "networkidle" });
    await expect(page.locator("h1").first()).toBeVisible();
    const routes = [
      "/daily-structure",
      "/romance-structure",
      "/career-wealth-structure",
      "/yearly-structure",
      "/bazi-profile",
      "/dream-interpret",
      "/compatibility-structure",
      "/weekly-structure",
      "/monthly-structure",
      "/ask",
      "/life-overview",
    ];
    for (const route of routes) {
      await page.locator(`a[href="${route}"]`).first().click();
      await expect(page).toHaveURL(new RegExp(route.replace("/", "\\/") + "$"));
      await expect(page.locator("h1").first()).toBeVisible();
      await page.goBack();
      await expect(page).toHaveURL(/\/$/);
      await expect(page.locator("h1").first()).toBeVisible();
    }
  });

  test("主题切换夜景 ⇄ 宣纸往返正常", async ({ page }) => {
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "night");
    await page.getByRole("button", { name: "切换为米白宣纸主题" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "paper");
    await expect(page.locator("h1").first()).toBeVisible();
    await page.getByRole("button", { name: "切换为深青夜景主题" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "night");
  });
});
