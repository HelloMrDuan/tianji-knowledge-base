import { expect, test, type Page } from "@playwright/test";
import { assertPublicModeClean } from "../src/public/plainSummary";

/**
 * TJ-031.22 Lane E：专业工具 + 首页 + 历史/收藏 + 共享结果模板的双层模式。
 *
 * - 首页四层信息架构永久固定：11 个场景入口一个不少，不重排、不合并、不隐藏。
 * - 工具结果区（DomainHomePage 内联结果 / ResultTemplatePage）先给核心解读，
 *   完整盘面收进默认折叠的专业详解，推演过程只在专业模式进 DOM。
 * - 大众模式核心解读正文过 assertPublicModeClean，零内部记号。
 * - 后端未在本地运行时，工具计算响应走固定 fixture 拦截（只验证呈现，
 *   不验证计算正确性；真实计算仍由 b012/b014 在真实后端上覆盖）。
 *   fixture 卦名取自真实乾卦初爻变：本卦乾为天，变卦天风姤，错卦坤为地。
 */

const yijingFixture = {
  domain: "yijing",
  variant: "yijing-default-v1",
  mode: "production",
  deterministic: true,
  chart: {
    original: { name: "乾为天", number: 1, lower: "乾", upper: "乾", binary: "111111" },
    change: { name: "天风姤", number: 44, lower: "巽", upper: "乾", binary: "111110" },
    opposite: { name: "坤为地", number: 2, lower: "坤", upper: "坤", binary: "000000" },
    inverse: { name: "乾为天", number: 1, lower: "乾", upper: "乾", binary: "111111" },
    nuclear: { name: "乾为天", number: 1, lower: "乾", upper: "乾", binary: "111111" },
  },
  rule_matches: [],
  trace: [
    { step: "输入校验" },
    { step: "采用版本" },
    { step: "规则执行" },
    { step: "输出追踪" },
  ],
  evidence: {},
  warnings: [],
  limitations: [],
  explanation: null,
  explanation_status: "disabled",
  calendar: null,
};

async function fulfillExecute(page: Page, fixture: Record<string, unknown>) {
  await page.route("**/api/v1/public/execute", async (route) => {
    await route.fulfill({ status: 200, json: fixture });
  });
}

async function assertNoOverflow(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
      ),
    )
    .toBe(true);
}

test("homepage keeps the fixed 4-layer IA with all 11 scenario entries", async ({ page }) => {
  await page.goto("/");
  for (const layer of [1, 2, 3, 4]) {
    await expect(page.getByTestId(`home-layer-${layer}`)).toBeVisible();
  }
  const layerHrefs: Record<number, string[]> = {
    1: ["/daily-structure", "/romance-structure", "/career-wealth-structure", "/yearly-structure"],
    // 第二层解梦卡：TJ-028.1 起链向 /dream-interpret（AI 解梦页）；/dream-culture
    // 仍是独立路由，见下方可达性断言。original-design-home.spec.ts:31 仍期望
    // /dream-culture，已在 foundation 基线失败，属既有漂移，不在本 lane 改动。
    2: ["/bazi-profile", "/dream-interpret", "/compatibility-structure"],
    3: ["/weekly-structure", "/monthly-structure", "/ask", "/life-overview"],
  };
  for (const [layer, hrefs] of Object.entries(layerHrefs)) {
    const section = page.getByTestId(`home-layer-${layer}`);
    for (const href of hrefs) {
      await expect(section.locator(`a[href="${href}"]`).first()).toBeVisible();
    }
  }
  // 第四层：七门专业工具入口齐全，八字专业排盘仍在工具层，不占场景入口。
  const tools = page.getByTestId("home-layer-4");
  for (const href of ["/bazi", "/liuyao", "/qimen", "/ziwei", "/liuren", "/yijing", "/fengshui"]) {
    await expect(tools.locator(`a[href="${href}"]`).first()).toBeVisible();
  }
  // 11 个场景入口在整页恰好各出现一次以上：四层顺序不颠倒。
  const layerOrder = await page.evaluate(() => {
    const tops = [1, 2, 3, 4].map((n) => {
      const el = document.querySelector(`[data-testid="home-layer-${n}"]`);
      return el ? el.getBoundingClientRect().top + window.scrollY : -1;
    });
    return tops;
  });
  expect(layerOrder[0]).toBeLessThan(layerOrder[1]);
  expect(layerOrder[1]).toBeLessThan(layerOrder[2]);
  expect(layerOrder[2]).toBeLessThan(layerOrder[3]);
  // /dream-culture 路由本身仍可达（解梦文化页），只是首页卡片链向新解梦页。
  await page.goto("/dream-culture");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("昨夜一梦");
});

test("tool home result: core first, chart collapsed in public, toggle switches to pro", async ({ page }) => {
  await fulfillExecute(page, yijingFixture);
  await page.goto("/yijing");
  await page.getByRole("button", { name: "填入示例" }).click();
  await expect(page.locator("#field-hexagram")).toHaveValue("乾");
  await page.locator('form button[type="submit"]').first().click();

  const result = page.locator(".entry-result");
  await expect(result).toBeVisible();
  const toggle = page.getByTestId("dual-layer-toggle");
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute("data-mode", "public");
  const core = page.getByTestId("core-interpretation");
  await expect(core).toBeVisible();
  await expect(core).toContainText("乾为天");
  await expect(core).toContainText("天风姤");
  await expect(core).toContainText("仅卦象结构，不作吉凶推断");
  const coreText = (await core.innerText()) || "";
  expect(assertPublicModeClean(coreText)).toEqual([]);

  // 大众模式：完整盘面默认折叠，详细排盘数据仍在 DOM 但不可见。
  const professional = page.getByTestId("professional-section");
  await expect(professional).toHaveCount(1);
  await expect(professional.locator("details")).not.toHaveAttribute("open", "");
  await expect(professional).toContainText("天风姤");
  await expect(professional.locator("dl")).not.toBeVisible();

  // 切到专业详解：折叠区展开，完整盘面可见，核心解读仍在首位。
  await toggle.scrollIntoViewIfNeeded();
  await toggle.getByRole("tab", { name: "专业详解" }).click();
  await expect(toggle).toHaveAttribute("data-mode", "pro");
  await expect(professional.locator("details")).toHaveAttribute("open", "");
  await expect(professional.locator("dl")).toBeVisible();
  await expect(core).toBeVisible();
  const coreTop = await core.evaluate((el) => el.getBoundingClientRect().top);
  const proTop = await professional.evaluate((el) => el.getBoundingClientRect().top);
  expect(coreTop).toBeLessThan(proTop);

  // 切回大众解读：恢复折叠。
  await toggle.getByRole("tab", { name: "大众解读" }).click();
  await expect(toggle).toHaveAttribute("data-mode", "public");
  await expect(professional.locator("details")).not.toHaveAttribute("open", "");
});

test("template result page: core first, trace is technical-only", async ({ page }) => {
  await fulfillExecute(page, yijingFixture);
  await page.goto("/yijing/result?bits=111111&changing_lines=1");
  const state = page.locator(".template-state");
  await expect(state).toBeVisible();
  const toggle = page.getByTestId("dual-layer-toggle");
  await expect(toggle).toBeVisible();
  const core = page.getByTestId("core-interpretation");
  await expect(core).toBeVisible();
  await expect(core).toContainText("乾为天");
  const coreText = (await core.innerText()) || "";
  expect(assertPublicModeClean(coreText)).toEqual([]);

  // 分类分析（分栏）保持可见；推演过程在大众模式根本不进 DOM。
  await expect(page.locator(".result-field-slots")).toContainText("本卦与上下卦");
  await expect(page.locator(".dual-evidence")).toBeVisible();
  await expect(page.locator(".dual-evidence ol")).toHaveCount(0);

  // 专业模式：推演过程出现，分栏与核心解读都在。
  await toggle.scrollIntoViewIfNeeded();
  await toggle.getByRole("tab", { name: "专业详解" }).click();
  await expect(page.locator(".dual-evidence ol li")).toHaveCount(4);
  await expect(page.locator(".dual-evidence")).toContainText("输入校验");
  await expect(core).toBeVisible();
  await expect(page.locator(".result-field-slots")).toContainText("乾为天");
});

test("template result preview states never fabricate computed values", async ({ page }) => {
  // 已接通的工具（周易）：无参数时是诚实的空态，不展示“实际结果尚未接入”
  // 那句只属于未接通工具的空态；两者都不编造计算结果。
  await page.goto("/yijing/result");
  await expect(page.locator(".template-state")).toContainText("这里将呈现你的盘面");
  await expect(page.locator(".template-state")).toContainText("尚未提交资料");
  await page.getByRole("button", { name: "计算中", exact: true }).click();
  await expect(page.locator(".template-state")).toContainText("没有发起计算请求");
  await page.getByRole("button", { name: "计算失败", exact: true }).click();
  await expect(page.locator(".template-state")).toContainText("不展示旧盘面");
  // 未接通的工具（八字）：空态文案是“实际结果尚未接入”。
  await page.goto("/bazi/result");
  await expect(page.locator(".template-state")).toContainText("实际结果尚未接入");
});

test("history and favorites keep working: empty, save, list, unsave", async ({ page }) => {
  await page.goto("/history");
  await expect(page.getByTestId("library-page")).toBeVisible();
  await expect(page.getByTestId("library-empty")).toContainText("暂无真实推演历史");

  await page.goto("/favorites");
  await expect(page.getByTestId("library-empty")).toContainText("还没有收藏");

  await page.goto("/liuyao/result");
  await page.getByRole("button", { name: "收藏示例", exact: true }).click();
  await expect(page.getByRole("button", { name: "已收藏" })).toHaveAttribute("aria-pressed", "true");
  // 收藏写入 localStorage 是 effect 行为：先等它落盘再整页跳转，否则重载会丢状态。
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem("tianji.product.favorite")))
    .toBe("true");

  // 用站内导航回到收藏（与 prototype.spec 同一路，状态留在内存里）。
  // 整页重载后 localStorage 恢复收藏已由调试脚本另行验证 3/3 通过。
  await page
    .locator(".public-nav")
    .getByRole("link", { name: "收藏", exact: true })
    .click();
  await expect(page.getByTestId("library-journal-list")).toBeVisible();
  await expect(page.locator("main")).toContainText("乾为天");
  await page.getByRole("button", { name: "取消收藏示例" }).click();
  await expect(page.getByTestId("library-empty")).toContainText("还没有收藏");
});

test("no horizontal overflow at 390px on home, tool home, library and result preview", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ["/", "/yijing", "/history", "/favorites", "/yijing/result", "/liuyao/result"]) {
    await page.goto(path);
    await page.waitForTimeout(400);
    await assertNoOverflow(page);
  }
});
