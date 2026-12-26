/**
 * TJ-031.20 (E0428) Lane C — 夜景浅色录入卡内文字对比度回归。
 *
 * 缺陷（2026-11-29 实测，像素取证）：
 * - 场景页与专业工具页的录入卡在夜景下是浅色面（场景页 #fffdf6a8
 *   透过深色页底呈中灰，实测约 rgb(171,176,174)；工具页 .entry-workspace
 *   为实色 #fcfaf4），而 .sample-fill（填入示例等）沿用 var(--ink)，
 *   夜景为浅金 #f0d6a0，对比度仅约 1.4:1，几乎不可读。
 * - 八字页 .birth-calendar-tabs 未选中态（农历）继承白色文字，
 *   在浅色卡上约 2.2:1，几乎不可见；选中态（阳历，白字/深红底）
 *   约 10:1，本来就是对的。
 * - theme.css 夜景覆盖列表中的 .bazi-entry 无任何元素命中，
 *   八字页 .bazi-input-card / .bazi-boundary-card 与工具页
 *   .entry-workspace 的 h2/.eyebrow 同样以浅色墨显示在浅色卡上。
 *
 * 修复（仅两处，不改卡面、不改纸主题）：
 * - theme.css 夜景规则：容器补齐上述三类，目标补齐 .sample-fill，
 *   统一深墨 #24382e（中灰卡面约 5.7:1，实色浅卡约 12:1）。
 * - bazi-profile.css：未选中历法按钮显式 color #27483a（与卡内
 *   输入文字同色；纸主题下原已是深色，无视觉变化）。
 *
 * 本文件只做纯渲染断言，不依赖后端。
 */
import { expect, test, type Locator, type Page } from "@playwright/test";

async function effectiveContrast(page: Page, locator: Locator) {
  return locator.evaluate((el) => {
    const parse = (c: string): [number, number, number, number] => {
      const m = c.match(/[\d.]+/g);
      if (!m) return [0, 0, 0, 1];
      const n = m.map(Number);
      return [n[0], n[1], n[2], n.length > 3 ? n[3] : 1];
    };
    const lum = (r: number, g: number, b: number) => {
      const f = (v: number) => {
        v /= 255;
        return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
      };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    // 自元素向外逐层合成背景色（修复点：rgb() 无 alpha 时按 1 处理；
    // 线性渐变取第一个色标，背景图不参与计算）。
    let rgb: [number, number, number] = [11, 28, 35]; // 夜景页底兜底
    const chain: Element[] = [];
    let n: Element | null = el;
    while (n && n !== document.documentElement) {
      chain.push(n);
      n = n.parentElement;
    }
    for (let i = chain.length - 1; i >= 0; i--) {
      const cs = getComputedStyle(chain[i]);
      const [r, g, b, a] = parse(cs.backgroundColor);
      if (a > 0) {
        rgb = [r * a + rgb[0] * (1 - a), g * a + rgb[1] * (1 - a), b * a + rgb[2] * (1 - a)];
      } else {
        const grad = cs.backgroundImage.match(/linear-gradient\([^,]+,\s*(#[0-9a-fA-F]{6}|rgba?\([^)]+\))/);
        if (grad) {
          const [gr, gg, gb, ga] = parse(grad[1].startsWith("#") ? grad[1] : grad[1]);
          const hex = grad[1].startsWith("#")
            ? [parseInt(grad[1].slice(1, 3), 16), parseInt(grad[1].slice(3, 5), 16), parseInt(grad[1].slice(5, 7), 16), 1] as [number, number, number, number]
            : [gr, gg, gb, ga];
          rgb = [hex[0] * hex[3] + rgb[0] * (1 - hex[3]), hex[1] * hex[3] + rgb[1] * (1 - hex[3]), hex[2] * hex[3] + rgb[2] * (1 - hex[3])];
        }
      }
    }
    const fg = parse(getComputedStyle(el).color);
    const l1 = lum(fg[0], fg[1], fg[2]);
    const l2 = lum(rgb[0], rgb[1], rgb[2]);
    return {
      color: getComputedStyle(el).color,
      bg: `rgb(${rgb.map((v) => Math.round(v)).join(", ")})`,
      ratio: (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05),
    };
  });
}

async function expectContrastAtLeast(
  page: Page,
  locator: Locator,
  min: number,
  label: string,
) {
  const c = await effectiveContrast(page, locator);
  expect(
    c.ratio,
    `${label}: color=${c.color} on ${c.bg} = ${c.ratio.toFixed(2)}:1, want >= ${min}:1`,
  ).toBeGreaterThanOrEqual(min);
}

const SAMPLE_FILL_PAGES = [
  "/bazi-profile",
  "/career-wealth-structure",
  "/daily-structure",
  "/yearly-structure",
  "/romance-structure",
  "/life-overview",
  "/compatibility-structure",
  "/ziwei", // Bazi now has its own shared-calculation CTA, not a duplicate form.
];
// 合盘页的提交行按钮落在深色页底上（透明网格，无浅色卡），浅金字
// 本来就是对的；其余路由的按钮在浅色卡上，须为深墨。
const SAMPLE_FILL_EXPECTED_COLOR: Record<string, string> = {
  "/compatibility-structure": "rgb(240, 214, 160)",
};
const DEFAULT_SAMPLE_FILL_COLOR = "rgb(36, 56, 46)";

test.describe("TJ-0428 夜景录入卡文字对比度", () => {
  // 逐路由独立用例：任一路由偶发加载失败不掩盖其余路由。
  for (const route of SAMPLE_FILL_PAGES) {
    test(`sample-fill 在夜景下可读（>= 4.5:1） ${route}`, async ({ page }) => {
      await page.goto(route, { waitUntil: "domcontentloaded" });
      await expect(page.locator("html")).toHaveAttribute("data-theme", "night");
      const buttons = page.locator(".sample-fill");
      await expect(buttons.first()).toBeVisible();
      const count = await buttons.count();
      expect(count, `${route} 应有 sample-fill 按钮`).toBeGreaterThan(0);
      for (let i = 0; i < count; i++) {
        const btn = buttons.nth(i);
        if (!(await btn.isVisible())) continue;
        await expectContrastAtLeast(page, btn, 4.5, `${route} sample-fill #${i}`);
        await expect(btn).toHaveCSS(
          "color",
          SAMPLE_FILL_EXPECTED_COLOR[route] ?? DEFAULT_SAMPLE_FILL_COLOR,
        );
      }
    });
  }

  test("一事占问铜钱盒 outlined 按钮深色可读，首页 hero outlined 按钮仍浅色", async ({ page }) => {
  // 问页：浅色铜钱盒内的“一次投完六次”（启用态）此前仅约 1.6:1。
  await page.goto("/ask");
  const coin = page.locator(".coin-casting-actions .button.outlined").first();
  await expect(coin).toBeVisible();
  await expect(coin).toHaveCSS("color", "rgb(36, 56, 46)");
  await expectContrastAtLeast(page, coin, 4.5, "问页铜钱盒 outlined（启用态）");
  // 守卫：首页 hero 深色面上的 outlined 按钮必须保持浅金，不得被同规则改深。
  await page.goto("/");
  const hero = page.locator(".scenario-hero-actions .button.outlined").first();
  await expect(hero).toBeVisible();
  await expect(hero).toHaveCSS("color", "rgb(240, 214, 160)");
});

test("解梦页清空按钮（深色表单内）仍浅色", async ({ page }) => {
  await page.goto("/dream-interpret");
  const clear = page.locator(".dream-interpret-actions .button.outlined").first();
  await expect(clear).toBeVisible();
  await expect(clear).toHaveCSS("color", "rgb(240, 214, 160)");
});

test("梦象查阅页语义面板标题与 label 在双主题下可读", async ({ page }) => {
  await page.goto("/dream-culture");
  for (const theme of ["night", "paper"] as const) {
    await page.evaluate(t => localStorage.setItem("tianji.theme",t),theme);
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme",theme);
    const night=theme==="night";
    const panel=night?"rgb(16, 38, 46)":"rgb(255, 253, 246)";
    await expect(page.locator(".dream-culture-form")).toHaveCSS("background-color",panel);
    await expect(page.locator(".dream-culture-aside")).toHaveCSS("background-color",panel);
    for (const sel of [".dream-culture-form label",".dream-culture-aside h2",".dream-culture-aside .eyebrow"]) {
      const el = page.locator(sel).first();
      await expect(el).toBeVisible();
      // TJ-031.104: semantic panel in each theme; original contrast threshold retained.
      const color=sel.endsWith(".eyebrow")?(night?"rgb(226, 187, 121)":"rgb(134, 97, 46)"):(night?"rgb(240, 214, 160)":"rgb(36, 56, 46)");
      await expect(el).toHaveCSS("color",color);
      await expectContrastAtLeast(page,el,4.5,`/dream-culture ${theme} ${sel}`);
    }
    await expect(page.locator(".dream-culture-form-bottom > span")).toContainText("内容仅用于本次查阅，不在本站保存");
    await expect(page.locator(".dream-culture-aside")).toContainText("并非对个人未来的判断");
  }
  // 守卫：解梦页（深色表单）的同名 label 必须保持浅金。
  await page.evaluate(()=>localStorage.setItem("tianji.theme","night"));
  await page.goto("/dream-interpret");
  const interpLabel = page.locator(".dream-interpret-form label").first();
  await expect(interpLabel).toBeVisible();
  await expect(interpLabel).toHaveCSS("color", "rgb(240, 214, 160)");
});

test("八字页“不知道出生时间”复选框标签在夜景下深色可读", async ({ page }) => {
  await page.goto("/bazi-profile");
  const check = page.locator(".time-unknown-check");
  await expect(check).toBeVisible();
  await expect(check).toHaveCSS("color", "rgb(36, 56, 46)");
  await expectContrastAtLeast(page, check, 4.5, "八字页 time-unknown-check");
});

test("八字页历法切换两态在夜景下可读", async ({ page }) => {
    await page.goto("/bazi-profile", { waitUntil: "domcontentloaded" });
    const solar = page.locator(".birth-calendar-tabs button", { hasText: "阳历" });
    const lunar = page.locator(".birth-calendar-tabs button", { hasText: "农历" });
    await expect(solar).toBeVisible();
    await expect(lunar).toBeVisible();
    // 选中态：白字 / 深红底，本来就是对的，锁定不回归。
    await expectContrastAtLeast(page, solar, 4.5, "阳历（选中）");
    await expect(solar).toHaveCSS("color", "rgb(255, 255, 255)");
    // 未选中态：显式深墨，不再继承白色。
    await expect(lunar).toHaveCSS("color", "rgb(39, 72, 58)");
    await expectContrastAtLeast(page, lunar, 4.5, "农历（未选中）");
    // 切换到农历后两态互换，仍须可读。
    await lunar.click();
    await expect(lunar).toHaveCSS("color", "rgb(255, 255, 255)");
    await expectContrastAtLeast(page, lunar, 4.5, "农历（选中后）");
    await expect(solar).toHaveCSS("color", "rgb(39, 72, 58)");
    await expectContrastAtLeast(page, solar, 4.5, "阳历（未选中后）");
  });

  test("八字录入卡与工具录入区标题在夜景下是深墨", async ({ page }) => {
    await page.goto("/bazi-profile", { waitUntil: "domcontentloaded" });
    for (const sel of [
      ".bazi-input-card h2",
      ".bazi-input-card .eyebrow",
      ".bazi-boundary-card h2",
      ".bazi-boundary-card .eyebrow",
    ]) {
      const el = page.locator(sel).first();
      await expect(el).toBeVisible();
      await expect(el).toHaveCSS("color", "rgb(36, 56, 46)");
      await expectContrastAtLeast(page, el, 4.5, `/bazi-profile ${sel}`);
    }
    await page.goto("/bazi", { waitUntil: "domcontentloaded" });
    const toolH2 = page.locator(".entry-workspace h2").first();
    await expect(toolH2).toBeVisible();
    await expect(toolH2).toHaveCSS("color", "rgb(36, 56, 46)");
    await expectContrastAtLeast(page, toolH2, 4.5, "/bazi .entry-workspace h2");
    await page.goto("/compatibility-structure", { waitUntil: "domcontentloaded" });
    // 合盘双人卡内的 eyebrow 在浅色卡上，须为深墨；提交行按钮在深色页底
    // 上，保持浅金（见 SAMPLE_FILL_EXPECTED_COLOR）。
    const compatEyebrow = page.locator(".compat-person-input .eyebrow").first();
    await expect(compatEyebrow).toBeVisible();
    await expect(compatEyebrow).toHaveCSS("color", "rgb(36, 56, 46)");
    await expectContrastAtLeast(page, compatEyebrow, 4.5, "/compatibility-structure .compat-person-input .eyebrow");
  });

  // 问页单独成例：本文件曾把 /ask 作为第 4 次连续整页加载，低配 VM 上
  // 偶发资源不足导致页面未挂载（与首页导航用例的 ERR_INSUFFICIENT_RESOURCES
  // 同源），与修复本身无关；逐路由独立可避免一次偶发掩盖其余断言。
  test("一事占问录入卡标题在夜景下是深墨", async ({ page }) => {
    await page.goto("/ask", { waitUntil: "domcontentloaded" });
    const askH2 = page.locator(".question-form-card h2").first();
    await expect(askH2).toBeVisible();
    await expect(askH2).toHaveCSS("color", "rgb(36, 56, 46)");
    await expectContrastAtLeast(page, askH2, 4.5, "/ask .question-form-card h2");
  });

  for (const route of ["/bazi-profile", "/daily-structure"]) {
    test(`手机 390 下 sample-fill 在夜景下可读 ${route}`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(route, { waitUntil: "domcontentloaded" });
      const btn = page.locator(".sample-fill").first();
      await expect(btn).toBeVisible();
      await expect(btn).toHaveCSS("color", "rgb(36, 56, 46)");
      await expectContrastAtLeast(page, btn, 4.5, `${route} mobile sample-fill`);
    });
  }

  // TJ-031.20 Lane 2：录入卡内 label span 另有显式中深色（各场景页
  // #506356、合盘页 #5c6d60、桃花页 #5d6058、问页爻序 #758271），显式色
  // 优先于继承，不受 Lane C 的 label 规则影响，在半透明 #fffdf6a8 /
  // #fdfbf5a8 卡面上仅 1.83–2.99:1。修复：theme.css 夜景规则目标补
  // label span，统一深墨 #24382e（中灰卡面 5.64–5.83:1）。
  const LABEL_SPAN_PAGES = [
    "/daily-structure",
    "/weekly-structure",
    "/monthly-structure",
    "/yearly-structure",
    "/romance-structure",
    "/career-wealth-structure",
    "/compatibility-structure",
    "/life-overview",
    "/bazi-profile",
    "/ask",
  ];
  for (const route of LABEL_SPAN_PAGES) {
    test(`录入卡 label span 在夜景下深色可读（>= 4.5:1） ${route}`, async ({ page }) => {
      await page.goto(route, { waitUntil: "domcontentloaded" });
      await expect(page.locator("html")).toHaveAttribute("data-theme", "night");
      const spans = page.locator("label span");
      await expect(spans.first()).toBeVisible();
      const count = await spans.count();
      expect(count, `${route} 应有 label span`).toBeGreaterThan(0);
      for (let i = 0; i < count; i++) {
        const span = spans.nth(i);
        if (!(await span.isVisible())) continue;
        await expect(span).toHaveCSS("color", "rgb(36, 56, 46)");
        await expectContrastAtLeast(page, span, 4.5, `${route} label span #${i}`);
      }
    });
  }

  test("工具页必填“*”标记仍为原色（修复只覆盖场景录入卡）", async ({ page }) => {
    for (const route of ["/ziwei", "/liuyao"]) {
      await page.goto(route, { waitUntil: "domcontentloaded" });
      const star = page.locator(".entry-field label span").first();
      await expect(star).toBeVisible();
      await expect(star).toHaveCSS("color", "rgb(153, 101, 71)");
      await expectContrastAtLeast(page, star, 4.5, `${route} 必填星号`);
    }
  });

  test("纸主题下 label span 仍为原色（修复只影响夜景）", async ({ page }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem("tianji.theme", "paper");
    });
    await page.goto("/daily-structure", { waitUntil: "domcontentloaded" });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "paper");
    const span = page.locator("label span").first();
    await expect(span).toBeVisible();
    await expect(span).toHaveCSS("color", "rgb(80, 99, 86)");
    await expectContrastAtLeast(page, span, 4.5, "/daily-structure paper label span");
  });

  test("手机 390 下 label span 在夜景下可读", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/daily-structure", { waitUntil: "domcontentloaded" });
    const span = page.locator("label span").first();
    await expect(span).toBeVisible();
    await expect(span).toHaveCSS("color", "rgb(36, 56, 46)");
    await expectContrastAtLeast(page, span, 4.5, "/daily-structure mobile label span");
  });
});
