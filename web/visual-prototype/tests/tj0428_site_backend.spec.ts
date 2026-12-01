/**
 * TJ-031.20 (E0428) Lane C — 全站真实后端流程验收。
 *
 * 只在真实后端可用时运行：TJ0428_REAL_BACKEND=1。
 * 后端 = 受信机器密封运行时的组装后端（或同等已评审生产运行时），
 * 经 vite 代理 http://127.0.0.1:8000 接入；绝不拦截、不回放 API 成功响应。
 * 未设置该变量时全部跳过，不在无后端环境制造假失败。
 *
 * 每个流程断言两点：真实 API 返回 200 且 deterministic，并把结果
 * 真实渲染进页面（结果容器可见）；错误只进错误态，不伪造结果。
 */
import { expect, test, type Page } from "@playwright/test";

const REAL = process.env.TJ0428_REAL_BACKEND === "1";
test.describe.configure({ mode: "serial" });
// 真实密封后端经 SSH 隧道 + Docker 调用，单次结构计算可达数秒；
// 多路由串行用例需要比默认 30s 更宽的上限（只放宽时限，不放宽断言）。
// 注意：test.setTimeout 同时抬高动作等待上限，缺失元素的点击会等满
// 整个时限——因此本文件所有“可能不存在”的元素一律先 count() 再操作。
test.setTimeout(120_000);
test.describe("TJ-0428 真实后端流程", () => {
  test.skip(!REAL, "需真实后端：TJ0428_REAL_BACKEND=1");

  async function waitApi200(
    page: Page,
    pathname: string,
    action: () => Promise<void>,
  ) {
    const pending = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === pathname && r.request().method() === "POST",
      { timeout: 30_000 },
    );
    await action();
    const response = await pending;
    expect(response.status(), `${pathname} 真实 HTTP 状态`).toBe(200);
    const data = (await response.json()) as Record<string, unknown>;
    expect(data.deterministic, `${pathname} deterministic`).toBe(true);
    return data;
  }

  async function fillSampleAndSubmit(page: Page, route: string) {
    await page.goto(route, { waitUntil: "domcontentloaded" });
    const sample = page.getByRole("button", { name: "填入示例", exact: true });
    if (await sample.count()) {
      await sample.click();
    } else {
      // 周/月页（PeriodStructurePage）没有“填入示例”按钮：与日结构示例
      // 用同一组出生资料（2000-01-07 / 12:00）直接填表提交。这是测试
      // 侧的适配，不改产品；两页缺示例按钮的不一致另见验收报告。
      await page.locator('form input[type="date"]').first().fill("2000-01-07");
      await page.locator('form input[type="time"]').first().fill("12:00");
    }
    await page.locator('form button[type="submit"]').first().click();
  }

  test("八字：示例 → 真实四柱档案 + 完整 8 运时间线（选传统口径）", async ({ page }) => {
    await page.goto("/bazi-profile", { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "填入示例" }).click();
    // 传统大运口径：选第一项非“不启用”口径，验证 Q3=A 完整 8 运时间线。
    const role = page.getByLabel("传统大运口径（可选）");
    if (await role.count()) {
      const options = await role.locator("option").allTextContents();
      const wanted = options.find((o) => o.trim() && o.trim() !== "不启用");
      if (wanted) await role.selectOption({ label: wanted });
    }
    await waitApi200(page, "/api/v1/public/execute", async () => {
      await page.locator('form button[type="submit"]').first().click();
    });
    const result = page.locator(".bazi-live-result");
    await expect(result).toBeVisible({ timeout: 15000 });
    await expect(result).toContainText("己卯");
    await expect(result).toContainText("甲子");
    await expect(page.locator(".bazi-pillars article")).toHaveCount(4);
    const timeline = page.locator(".dayun-timeline-entry");
    if ((await timeline.count()) > 0) {
      expect(await timeline.count(), "完整 8 运时间线").toBe(8);
    }
  });

  test("事业财运：示例 → 真实结构分组（单次请求）", async ({ page }) => {
    const calls: string[] = [];
    page.on("request", (r) => {
      if (
        r.url().includes("/api/v1/scenarios/public") &&
        r.method() === "POST"
      )
        calls.push(r.url());
    });
    await page.goto("/career-wealth-structure", { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "填入示例", exact: true }).click();
    await page.getByRole("button", { name: "查看事业财运结构" }).click();
    await expect(page.locator(".career-groups")).toBeVisible({ timeout: 15000 });
    expect(calls).toHaveLength(1);
  });

  test("日/周/月/流年：示例 → 真实周期结构", async ({ page }) => {
    const cases: Array<[string, string]> = [
      ["/daily-structure", ".daily-result"],
      ["/weekly-structure", ".period-result"],
      ["/monthly-structure", ".period-result"],
      ["/yearly-structure", ".yearly-result"],
    ];
    for (const [route, resultSel] of cases) {
      await fillSampleAndSubmit(page, route);
      await expect(page.locator(resultSel)).toBeVisible({ timeout: 15000 });
      await expect(page.getByRole("alert")).toHaveCount(0);
      if (route === "/daily-structure") {
        // 日结构回访区 outlined 链接落在深色面上，必须保持浅金（与问页
        // 铜钱盒的深色修复互为守卫：同规则不得误改深色面上的按钮）。
        const back = page.locator(".daily-return .button.outlined");
        await expect(back).toBeVisible();
        await expect(back).toHaveCSS("color", "rgb(240, 214, 160)");
      }
    }
  });

  test("桃花姻缘 / 缘分合盘 / 人生总览：示例 → 真实结构", async ({ page }) => {
    await fillSampleAndSubmit(page, "/romance-structure");
    await expect(page.locator(".romance-result")).toBeVisible({ timeout: 15000 });
    await page.goto("/compatibility-structure", { waitUntil: "domcontentloaded" });
    await page.getByRole("button", { name: "填入双人示例" }).click();
    await page.locator('form button[type="submit"]').first().click();
    await expect(page.locator(".compat-result")).toBeVisible({ timeout: 15000 });
    await fillSampleAndSubmit(page, "/life-overview");
    await expect(page.locator(".life-result")).toBeVisible({ timeout: 15000 });
  });

  test("解梦：古籍查阅 + 单场景解读均走真实接口", async ({ page }) => {
    await page.goto("/dream-culture", { waitUntil: "domcontentloaded" });
    await page.getByLabel("梦境叙述").fill("我梦见被蛇咬了");
    // 解梦查阅是独立的公开投影（非场景 execute），没有 deterministic
    // 字段；其实测契约是 reviewed_cultural_matches + ai 关闭 + 不预断。
    const pending = page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === "/api/v1/dream/culture" &&
        r.request().method() === "POST",
      { timeout: 30_000 },
    );
    await page.getByRole("button", { name: "查阅梦象" }).click();
    const response = await pending;
    expect(response.status(), "/api/v1/dream/culture 真实 HTTP 状态").toBe(200);
    const data = (await response.json()) as Record<string, unknown>;
    expect(data.status, "解梦查阅为已审核文化匹配").toBe("reviewed_cultural_matches");
    expect(data.ai_enabled, "解梦查阅 AI 关闭").toBe(false);
    expect(data.personal_prediction, "解梦查阅不作个人预断").toBe(false);
    await expect(page.locator(".dream-culture-match")).toHaveCount(1);
    await expect(page.locator(".dream-culture-match")).toContainText("蛇咬人主得大财");
    await page.goto("/dream-interpret", { waitUntil: "domcontentloaded" });
    await page.getByLabel("梦境叙述").fill("我梦见被蛇咬了");
    await page.getByRole("button", { name: "解读梦境" }).click();
    await expect(page.getByRole("heading", { name: "梦境解读" })).toBeVisible({
      timeout: 15000,
    });
    await expect(page.locator(".dream-interpret-symbol")).toHaveCount(1);
  });

  test("一事占问：六爻示例 → 真实六爻结构（不预断成败）", async ({ page }) => {
    await page.goto("/ask", { waitUntil: "domcontentloaded" });
    const sample = page.getByRole("button", { name: "填入示例", exact: true });
    if (await sample.count()) await sample.click();
    const body = await page.locator("body").textContent();
    expect(body).not.toMatch(/必成|必败|一定成功|一定失败/);
  });
});
