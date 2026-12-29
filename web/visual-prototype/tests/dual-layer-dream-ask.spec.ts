import { test, expect, type Page } from "@playwright/test";
import { assertPublicModeClean } from "../src/public/plainSummary";

/**
 * TJ-031.22 Lane D (dream + ask) dual-layer presentation contract.
 *
 * FRONTEND RENDERING CONTRACT ONLY, following the B008 precedent:
 * API responses below are contract-shaped stubs (same shapes the
 * reviewed backend returns), so what this proves is presentation —
 * dual-layer order, collapse behaviour, public-mode cleanliness and
 * the fail-closed dream matching display — NOT real backend
 * computation. Real-backend verification still needs the trusted
 * machine runtime (see the lane report).
 *
 * The trusted-machine backend was cooling down while this spec was
 * written, so the live-API assertions from dream-interpret.spec.ts /
 * public-dream-culture.spec.ts / guided-coin-casting.spec.ts must be
 * re-run against the real backend separately.
 *
 * TJ-031.22 remediation (Lane D): cores now explain what each datum
 * means; the classical report + summary board on /ask and the
 * unreviewed-topic detail on both dream pages are collapsed into
 * ProfessionalSection/EvidenceSection in public mode; dream match
 * cards are compact <details> rows (full quote on expand) and the
 * core shows only the first match's meaning + quote.
 */

const AI_STATUS_OFF = {
  api_version: "v1",
  ai_enabled: false,
  vendor_available: false,
  vendors: [],
  message: "AI 解读尚未启用。",
};

const DREAM_MATCH = {
  api_version: "v1",
  status: "reviewed_cultural_matches",
  public_release: true,
  cultural_reference_only: true,
  ai_enabled: false,
  personal_prediction: false,
  matches: [
    {
      scene: "蛇咬人",
      matched_texts: ["蛇咬住我的手"],
      cultural_reading: "传统典籍中蛇咬多与得财相关，此处仅作文化参考，不预测现实得失。",
      short_quote: "蛇咬人主得大财",
      source_title: "周公解梦",
      evidence_level: "已审核",
    },
  ],
  unreviewed_topics: [],
  notice: "以上为传统文化参考，不构成对现实的预测。",
};

const DREAM_EMPTY_EXAM = {
  api_version: "v1",
  status: "no_reviewed_interpretation",
  public_release: true,
  cultural_reference_only: true,
  ai_enabled: false,
  personal_prediction: false,
  matches: [],
  unreviewed_topics: [{ label: "考试", matched_texts: ["考试迟到"] }],
  notice: "以上为传统文化参考，不构成对现实的预测。",
};

const DREAM_EMPTY_PLAIN = {
  ...DREAM_EMPTY_EXAM,
  unreviewed_topics: [],
};

const INTERPRET_MATCH = {
  api_version: "v1",
  status: "reviewed_cultural_matches",
  public_release: true,
  cultural_reference_only: true,
  ai_enabled: false,
  personal_prediction: false,
  symbols: [
    {
      symbol: "蛇",
      scene: "蛇咬人",
      matched_texts: ["蛇咬住我的手"],
      cultural_reading: "传统典籍中蛇咬多与得财相关，此处仅作文化参考，不预测现实得失。",
      short_quote: "蛇咬人主得大财",
      source_title: "周公解梦",
      evidence_level: "已审核",
    },
  ],
  relations: [],
  unreviewed_topics: [],
  boundaries: [
    "传统文本可能含有吉凶措辞，这些都只是历史文化记载，并非对个人未来的判断。",
    "AI 解读尚未启用，本页不生成 AI 内容。",
  ],
  notice: "以上为传统文化参考，不构成对现实的预测。",
  ai_interpretation: {
    status: "not_enabled",
    enabled: false,
    message: "AI 解读尚未启用。",
  },
};

const INTERPRET_EMPTY_EXAM = {
  ...INTERPRET_MATCH,
  status: "no_reviewed_interpretation",
  symbols: [],
  unreviewed_topics: [{ label: "考试", matched_texts: ["考试迟到"] }],
};

// Liuyao execute stub: deterministic 初爻动 chart (9,7,7,7,7,7) —
// 乾为天 → 天风姤. The rule/trace ids deliberately carry a TJ-
// style token so the test proves <TechnicalOnly> keeps them out of
// the public-mode DOM; they are stub ids, not real rule ids.
const LIUYAO_EXECUTE = {
  domain: "liuyao",
  variant: "jingfang-eight-palaces-v1",
  mode: "production",
  deterministic: true,
  chart: {
    original: { name: "乾为天", number: 1, lower: "天", upper: "天" },
    changed: { name: "天风姤", number: 44 },
    palace: { palace: "乾", sequence: "本宫", element: "金" },
    changing_lines: [1],
    empty_branches: ["戌", "亥"],
    lines: [
      { position: 6, spirit: "玄武", relative: "父母", najia: "壬戌土", element: "土", moving: false, empty: true, month_break: false },
      { position: 5, spirit: "白虎", relative: "兄弟", najia: "壬申金", element: "金", moving: false, empty: false, month_break: false },
      { position: 4, spirit: "螣蛇", relative: "官鬼", najia: "壬午火", element: "火", moving: false, empty: false, month_break: false },
      { position: 3, spirit: "勾陈", relative: "父母", najia: "甲辰土", element: "土", moving: false, empty: false, month_break: false },
      { position: 2, spirit: "朱雀", relative: "妻财", najia: "甲寅木", element: "木", moving: false, empty: false, month_break: false },
      { position: 1, spirit: "青龙", relative: "子孙", najia: "甲子水", element: "水", moving: true, empty: false, month_break: false },
    ],
    zhouyi_classic: {
      scope: "verbatim_classical_excerpts_only",
      title: "周易",
      source_level: "C",
      original: {
        number: 1,
        name: "乾为天",
        judgment: "元亨利贞。",
        image: "天行健，君子以自强不息。",
        moving_line_texts: [{ line: 1, position: "初九", text: "潜龙勿用。" }],
      },
      changed: { number: 44, name: "天风姤", judgment: "姤，女壮，勿用取女。" },
    },
  },
  rule_matches: [{ rule_id: "TJ-031-test-rule", note: "测试规则命中" }],
  trace: [{ rule_id: "TJ-031-test-trace", step: "读取六个爻值" }],
  evidence: {
    "ev-1": {
      classic_title: "增删卜易",
      original_text: "六爻不動則不變，動則必變。",
      evidence_level: "C",
    },
  },
  warnings: [],
  limitations: ["完整的用神、旺衰、应期与个人解释仍需进一步审核。"],
  explanation: null,
  explanation_status: "disabled",
};

async function stubAiStatusOff(page: Page) {
  await page.route("**/api/v1/ai/status", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(AI_STATUS_OFF),
    });
  });
}

async function stubDreamCulture(page: Page) {
  await page.route("**/api/v1/dream/culture", async (route) => {
    const body = JSON.parse(route.request().postData() || "{}") as { dream_text?: string };
    const text = body.dream_text || "";
    const affirmed = text.includes("蛇咬") && !text.includes("没有");
    const payload = affirmed
      ? DREAM_MATCH
      : text.includes("考试")
        ? DREAM_EMPTY_EXAM
        : DREAM_EMPTY_PLAIN;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(payload),
    });
  });
}

async function stubDreamInterpret(page: Page) {
  await page.route("**/api/v1/dream/interpret", async (route) => {
    const body = JSON.parse(route.request().postData() || "{}") as { dream_text?: string };
    const text = body.dream_text || "";
    const affirmed = text.includes("蛇咬") && !text.includes("没有");
    const payload = affirmed
      ? INTERPRET_MATCH
      : text.includes("考试")
        ? INTERPRET_EMPTY_EXAM
        : { ...INTERPRET_EMPTY_EXAM, unreviewed_topics: [] };
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(payload),
    });
  });
}

async function expectNoHorizontalOverflow(page: Page) {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
  ).toBe(true);
}

async function expectSectionsCollapsed(page: Page) {
  for (const section of await page
    .locator('[data-testid="professional-section"] details, [data-testid="evidence-section"] details')
    .all()) {
    await expect(section).toHaveJSProperty("open", false);
  }
}

async function switchToPro(page: Page) {
  await page.getByRole("tab", { name: "专业详解" }).click();
  await expect(page.locator(".dual-layer")).toHaveAttribute("data-mode", "pro");
}

test("dream-culture: dual-layer order, fail-closed matching, clean public mode", async ({ page }) => {
  await stubDreamCulture(page);
  await stubAiStatusOff(page);
  await page.goto("/dream-culture");
  await page.getByLabel("梦境叙述").fill("梦见蛇咬人");
  await page.getByRole("button", { name: "查阅梦象" }).click();

  await expect(page.getByTestId("dual-layer-toggle")).toBeVisible();
  const core = page.getByTestId("core-interpretation");
  await expect(core).toBeVisible();
  await expect(core).toContainText("本次查阅命中 1 条已审核梦象。");
  await expect(core).toContainText("蛇咬人主得大财");
  await expect(core).toContainText("周公解梦");
  await expect(page.locator(".dream-culture-match")).toHaveCount(1);

  // Remediation: the core explains what a matched entry is, and shows
  // only the first match's meaning + quote (the full card list below
  // is compact rows now).
  await expect(core).toContainText("已经人工审核的传统梦象条目");
  await expect(core).toContainText("不是对现实的预测");
  await expect(core).toContainText("第一条“蛇咬人”");
  await expect(core).toContainText("传统典籍中蛇咬多与得财相关");
  await expect(core).toContainText("古籍短引：“蛇咬人主得大财”");

  // Match card is a compact row in public mode: the scene heading is
  // visible, the full quote/detail is hidden until expanded.
  const match = page.locator(".dream-culture-match").first();
  await expect(match.locator("summary")).toBeVisible();
  await expect(match.locator("summary")).toContainText("蛇咬人");
  await expect(match.locator("blockquote")).toBeHidden();
  await match.locator("summary").click();
  await expect(match.locator("blockquote")).toBeVisible();
  await expect(match).toContainText("蛇咬人主得大财");
  await expect(match).toContainText("对应梦中原话");

  // TJ-031.22 integration wires the dream scene here (Lane F handoff
  // §2.2): the AI section is present and honestly not_enabled — no
  // interpret call, no generated text.
  const ai = page.getByTestId("ai-interpretation-section");
  await expect(ai).toHaveCount(1);
  await expect(ai).toHaveAttribute("data-ai-status", "not_enabled");
  await expect(ai).toContainText("未启用");
  await expect(ai).toContainText("AI 解读尚未启用");
  await expect(page.getByRole("button", { name: "生成 AI 解读" })).toHaveCount(0);

  // Evidence section collapsed by default in public mode, expandable.
  const evidence = page.getByTestId("evidence-section");
  await expect(evidence).toHaveCount(1);
  await expect(evidence.locator("details")).toHaveJSProperty("open", false);
  await expect(evidence).toContainText("典籍依据");
  await evidence.locator("summary").click();
  await expect(evidence.locator("details")).toHaveJSProperty("open", true);
  await expect(evidence).toContainText("蛇咬人主得大财");

  // Public-mode visible text is clean of technical tokens.
  const publicText = await page.locator(".dream-culture-results").innerText();
  expect(assertPublicModeClean(publicText)).toEqual([]);

  // Fail-closed: exam dream and negated dream both get 0 hits plus an
  // explicit no-interpretation, never a fabricated meaning.
  await page.getByLabel("梦境叙述").fill("梦见考试迟到");
  await page.getByRole("button", { name: "查阅梦象" }).click();
  await expect(page.getByRole("heading", { name: "暂无可核验的对应条目" })).toBeVisible();
  await expect(page.locator(".dream-culture-match")).toHaveCount(0);
  await expect(page.getByTestId("undecided-note")).toContainText("不会猜测或编造含义");
  // Remediation: the core explains what the empty state means, and the
  // unreviewed detail is collapsed in public mode (one summary line).
  await expect(core).toContainText("“暂无可核验的对应条目”只说明现有知识库尚未审核");
  const unreviewed = page.getByLabel("未获审核的梦境主题");
  await expect(unreviewed).toContainText("有些梦境细节尚无审核解释");
  await expect(unreviewed.locator("li").first()).toBeHidden();
  // Pro mode opens it: the topic row is complete and visible.
  await switchToPro(page);
  await expect(unreviewed.locator("li").first()).toBeVisible();
  await expect(unreviewed).toContainText("考试");
  await page.getByRole("tab", { name: "大众解读" }).click();

  await page.getByLabel("梦境叙述").fill("我梦见没有被蛇咬");
  await page.getByRole("button", { name: "查阅梦象" }).click();
  await expect(page.locator(".dream-culture-match")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "暂无可核验的对应条目" })).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoHorizontalOverflow(page);
});

test("dream-interpret: core first, AI after core, honest not_enabled, clean public mode", async ({ page }) => {
  await stubAiStatusOff(page);
  await stubDreamInterpret(page);
  await page.goto("/dream-interpret");
  await expect(page.getByText("AI 解读：未启用")).toBeVisible();
  await page.getByLabel("梦境叙述").fill("我梦见一条蛇咬住我的手");
  await page.getByRole("button", { name: "解读梦境" }).click();

  await expect(page.getByTestId("dual-layer-toggle")).toBeVisible();
  const core = page.getByTestId("core-interpretation");
  await expect(core).toBeVisible();
  await expect(core).toContainText("本次解读识别出 1 个有据可查的梦象。");
  await expect(core).toContainText("蛇咬人主得大财");

  // Remediation: the core explains what a matched entry is, and shows
  // only the first match's meaning + quote.
  await expect(core).toContainText("已经人工审核的传统梦象条目");
  await expect(core).toContainText("不是对现实的预测");
  await expect(core).toContainText("第一条“蛇咬人”");
  await expect(core).toContainText("传统典籍中蛇咬多与得财相关");
  await expect(core).toContainText("古籍短引：“蛇咬人主得大财”");

  // AI section sits directly after the core interpretation.
  const ai = page.getByTestId("ai-interpretation-section");
  await expect(ai).toBeVisible();
  await expect(ai).toHaveAttribute("data-ai-status", "not_enabled");
  await expect(ai).toContainText("未启用");
  const order = await page.locator(".dream-interpret-results").evaluate((el) => {
    const coreEl = el.querySelector('[data-testid="core-interpretation"]');
    const aiEl = el.querySelector('[data-testid="ai-interpretation-section"]');
    const symbolsEl = el.querySelector(".dream-interpret-symbols");
    if (!coreEl || !aiEl || !symbolsEl) return false;
    const coreBeforeAi =
      (coreEl.compareDocumentPosition(aiEl) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    const aiBeforeSymbols =
      (aiEl.compareDocumentPosition(symbolsEl) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    return coreBeforeAi && aiBeforeSymbols;
  });
  expect(order).toBe(true);
  await expect(page.locator(".dream-interpret-symbol")).toHaveCount(1);

  // Remediation: the symbol card is a compact row in public mode — the
  // scene heading is visible, the full quote/detail is hidden until
  // expanded.
  const symbol = page.locator(".dream-interpret-symbol").first();
  await expect(symbol.locator("summary")).toBeVisible();
  await expect(symbol.locator("summary")).toContainText("蛇 · 蛇咬人");
  await expect(symbol.locator("blockquote")).toBeHidden();
  await symbol.locator("summary").click();
  await expect(symbol.locator("blockquote")).toBeVisible();
  await expect(symbol).toContainText("蛇咬人主得大财");
  await expect(symbol).toContainText("对应梦中原话");

  await expectSectionsCollapsed(page);
  const publicText = await page.locator(".dream-interpret-results").innerText();
  expect(assertPublicModeClean(publicText)).toEqual([]);

  // Pro mode opens the collapsed sections.
  await switchToPro(page);
  for (const section of await page
    .locator('[data-testid="professional-section"] details, [data-testid="evidence-section"] details')
    .all()) {
    await expect(section).toHaveJSProperty("open", true);
  }
  await expect(page.getByTestId("evidence-section")).toContainText("周公解梦");

  // Fail-closed empty case still shows the explicit no-interpretation.
  await page.getByRole("tab", { name: "大众解读" }).click();
  await page.getByLabel("梦境叙述").fill("梦见考试迟到");
  await page.getByRole("button", { name: "解读梦境" }).click();
  await expect(page.getByRole("heading", { name: "暂无可核验的对应条目" })).toBeVisible();
  await expect(page.locator(".dream-interpret-symbol")).toHaveCount(0);
  await expect(page.getByTestId("undecided-note")).toContainText("不会猜测或编造含义");
  // Remediation: the core explains the empty state, and the unreviewed
  // detail is collapsed in public mode (one summary line).
  await expect(core).toContainText("“暂无可核验的对应条目”只说明现有知识库尚未审核");
  const unreviewed = page.getByLabel("未获审核的梦境主题");
  await expect(unreviewed).toContainText("有些梦境细节尚无审核解释");
  await expect(unreviewed.locator("li").first()).toBeHidden();
  // Pro mode opens it: the topic row is complete and visible.
  await switchToPro(page);
  await expect(unreviewed.locator("li").first()).toBeVisible();
  await expect(unreviewed).toContainText("考试");

  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoHorizontalOverflow(page);
});

test("ask: core from chart facts, question stays context-only, technical fields hidden in public", async ({ page }) => {
  await stubAiStatusOff(page);
  const requests: string[] = [];
  await page.route("**/api/v1/public/execute", async (route) => {
    requests.push(route.request().postData() || "");
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(LIUYAO_EXECUTE),
    });
  });
  await page.goto("/ask");
  const questionText = "现在这个工作机会，我是否适合继续推进？";
  await page.getByPlaceholder("例如：现在这个工作机会，我是否适合继续推进？").fill(questionText);
  await page.getByLabel("起卦日期", { exact: true }).fill("2026-10-09");
  await page.getByLabel("起卦时间", { exact: true }).fill("17:30");
  const labels = ["初爻", "二爻", "三爻", "四爻", "五爻", "上爻"];
  for (let i = 0; i < labels.length; i++) {
    await page.getByRole("combobox", { name: `${labels[i]}结果` }).selectOption(i === 0 ? "9" : "7");
  }
  await page.getByRole("button", { name: "开始推演" }).click();

  await expect(page.locator(".live-result")).toBeVisible();
  await expect(page.getByTestId("dual-layer-toggle")).toBeVisible();
  const core = page.getByTestId("core-interpretation");
  await expect(core).toBeVisible();
  await expect(core).toContainText("本次起卦，本卦为乾为天，变卦为天风姤。");
  await expect(core).toContainText("动爻为1");
  await expect(core).toContainText("只作当前页面阅读，不进入排盘计算");
  // Remediation: the core explains what each chart datum means.
  await expect(core).toContainText("本卦是六次起卦直接得到的卦");
  await expect(core).toContainText("变卦由此次动爻翻转计算，不代表未来事件已经注定");
  await expect(core).toContainText("所属宫是本卦在京房八宫中的归属");
  await expect(core).toContainText("只标示盘面结构，不等同于吉凶结论");
  await expect(page.locator(".live-result-head")).toContainText(`本次问题：${questionText}`);

  // The question text was never sent to the engine.
  expect(requests).toHaveLength(1);
  expect(requests[0]).not.toContain(questionText);
  const body = JSON.parse(requests[0]);
  expect(body.input.yao_values).toEqual([9, 7, 7, 7, 7, 7]);

  // Remediation: the classical report (classical evidence) and the
  // four-card board are collapsed in public mode — summary line
  // visible, quoted/detail content hidden. The six-line chart
  // (visualisation) stays visible.
  const classical = page.getByLabel("本卦与动爻周易原典");
  await expect(classical).toContainText("本次起出的卦，《周易》原文怎么说？");
  await expect(classical.locator("blockquote").first()).toBeHidden();
  const board = page.getByLabel("起卦结果一览");
  await expect(board).toContainText("本卦、所属宫、动爻与旬空");
  await expect(board.locator(".live-summary-grid article").first()).toBeHidden();
  await expect(page.locator(".live-lines .live-line")).toHaveCount(6);

  // AI section directly after core, honest not_enabled state.
  const ai = page.getByTestId("ai-interpretation-section");
  await expect(ai).toHaveAttribute("data-ai-status", "not_enabled");
  await expect(ai).toContainText("未启用");

  // Technical tokens are NOT in the public-mode DOM at all.
  const publicDom = await page.locator(".live-result").evaluate((el) => el.textContent || "");
  expect(publicDom).not.toContain("jingfang-eight-palaces-v1");
  expect(publicDom).not.toContain("TJ-031-test-rule");
  expect(publicDom).not.toContain("TJ-031-test-trace");
  const publicText = await page.locator(".live-result").innerText();
  expect(assertPublicModeClean(publicText)).toEqual([]);

  await expectSectionsCollapsed(page);

  // Pro mode reveals the technical detail; public mode hides it again.
  await switchToPro(page);
  const proDom = await page.locator(".live-result").evaluate((el) => el.textContent || "");
  expect(proDom).toContain("jingfang-eight-palaces-v1");
  expect(proDom).toContain("TJ-031-test-rule");
  // Remediation: /ask now has two EvidenceSections (classical report +
  // 典籍依据), so scope by the section label instead of the shared testid.
  await expect(page.getByLabel("典籍依据")).toContainText("增删卜易");

  // Pro mode shows the moved content complete: classical excerpts and
  // the four-card board.
  await expect(classical.locator("blockquote").first()).toBeVisible();
  await expect(classical).toContainText("元亨利贞");
  await expect(classical).toContainText("潜龙勿用");
  await expect(board.locator(".live-summary-grid article").first()).toBeVisible();
  await expect(board).toContainText("乾宫");

  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoHorizontalOverflow(page);
});

test("liuyao-result: static sample keeps dual-layer order and honest AI state", async ({ page }) => {
  // Remediation: no page change — the static sample is already concise
  // (4-line core; the three one-line conclusion cards are the page's
  // numbered section 三, not a prose repeat), so the contract below is
  // unchanged.
  await page.goto("/liuyao/result");
  await expect(page.getByTestId("dual-layer-toggle")).toBeVisible();
  const core = page.getByTestId("core-interpretation");
  await expect(core).toBeVisible();
  await expect(core).toContainText("本卦乾为天，初爻动，变卦天风姤。");
  await expect(core).toContainText("不推断具体事情成败");

  // No AI section was added by Lane D (Lane F wires it later; the slot
  // comment lives in the source, verified by grep, because React does
  // not render JSX comments into the DOM).
  await expect(page.getByTestId("ai-interpretation-section")).toHaveCount(0);
  // The static page's own honest AI state stays visible.
  await expect(page.locator(".ai-quiet-panel")).toContainText("AI 解读暂未开放");

  // Chart (可视化) stays visible; rules/evidence collapsed by default.
  await expect(page.locator(".chart-table")).toBeVisible();
  await expectSectionsCollapsed(page);
  const publicText = await page.locator(".result-content").innerText();
  expect(assertPublicModeClean(publicText)).toEqual([]);

  // Pro mode opens the sections and the rule dialog still works.
  await switchToPro(page);
  await expect(page.getByTestId("professional-section").locator("details")).toHaveJSProperty("open", true);
  await expect(page.getByTestId("evidence-section").locator("details")).toHaveJSProperty("open", true);
  await page.locator(".rule-item").first().click();
  await expect(page.getByText("示例中只有初爻发生变化")).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoHorizontalOverflow(page);
});

test("all four pages: toggle switches public/pro and core stays visible at 768px", async ({ page }) => {
  test.setTimeout(60000);
  // Sequential full "load" navigations exhaust this sandbox (other lanes
  // run dev servers + browsers concurrently), so the overflow loop uses
  // domcontentloaded + a heading visibility wait instead.
  for (const path of ["/dream-culture", "/dream-interpret", "/ask", "/liuyao/result"]) {
    await page.goto(path, { waitUntil: "domcontentloaded" });
    await page.setViewportSize({ width: 768, height: 1024 });
    await expect(page.locator("main").first()).toBeVisible();
    await expectNoHorizontalOverflow(page);
  }
  // The loop ends on /liuyao/result (no extra navigation: a 5th goto
  // in this sandbox is slow to re-mount under memory pressure).
  // Liuyao sample page has a result without any API call.
  await expect(page.getByTestId("dual-layer-toggle")).toBeVisible();
  await page.getByRole("tab", { name: "专业详解" }).click();
  await expect(page.locator(".dual-layer")).toHaveAttribute("data-mode", "pro");
  await page.getByRole("tab", { name: "大众解读" }).click();
  await expect(page.locator(".dual-layer")).toHaveAttribute("data-mode", "public");
  await expect(page.getByTestId("core-interpretation")).toBeVisible();
});

// TJ-031.107: use the same existing LIUYAO_EXECUTE public response on the
// actual life and parameterized professional report, not a visual sample.
for (const route of ["/ask","/liuyao","/liuyao/result"]) {
 test(`shared Liuyao report has readable calculated facts and evidence in both themes ${route}`, async ({page})=>{
  test.setTimeout(90000);
  await stubAiStatusOff(page);
  const calls:any[]=[];
  await page.route("**/api/v1/public/execute",r=>{calls.push(r.request().postDataJSON());return r.fulfill({json:LIUYAO_EXECUTE});});
  const date="2000-01-07",time="12:00",value=date+"T"+time+":00+08:00",values=[9,7,7,7,7,7];
  if(route==="/ask"){
   await page.setViewportSize({width:360,height:800});
   await page.goto(route);await page.locator(".question-workspace textarea").fill("公开合成测试事项");
   await page.getByLabel("起卦日期",{exact:true}).fill(date);await page.getByLabel("起卦时间",{exact:true}).fill(time);
   for(const [i,n] of ["初爻","二爻","三爻","四爻","五爻","上爻"].entries())await page.getByLabel(n+"结果",{exact:true}).selectOption(String(values[i]));
   await page.getByRole("button",{name:"开始推演"}).click();
  }else if(route==="/liuyao"){
   await page.goto(route);await page.locator("#field-date").fill(date);await page.locator("#field-time").fill(time);
   for(const [i,v] of values.entries())await page.locator("#line-"+i).selectOption(String(v));
   await page.getByRole("button",{name:"确认资料"}).click();
  }else{
   await page.setViewportSize({width:360,height:800});
   await page.goto(route+"?"+new URLSearchParams({value,yao_values:values.join(",")}));
  }
  const report=page.locator(".liuyao-live-report");
  await expect(report).toBeVisible();await expect(report.getByTestId("core-interpretation")).toContainText("乾为天");await expect(report.getByTestId("core-interpretation")).toContainText("天风姤");
  expect(calls).toHaveLength(1);expect(calls[0].input).toEqual({value,yao_values:values});
  if(route==="/ask"||route==="/liuyao/result"){
   const core=report.getByTestId("core-interpretation");
   await expect(core).toBeFocused();
   await expect.poll(()=>core.evaluate(e=>{
    const nav=e.closest(".dual-layer")?.querySelector(".report-navigator")?.getBoundingClientRect();
    const heading=e.querySelector("h2")!.getBoundingClientRect();
    const bottom=document.querySelector(".mobile-bottom-nav")?.getBoundingClientRect();
    return e.getBoundingClientRect().top>=Math.max(0,nav?.bottom??0) && heading.bottom<=Math.min(innerHeight,bottom&&bottom.height&&bottom.top>0?bottom.top:innerHeight);
   })).toBe(true);
  }
  const switcher=page.getByRole("button",{name:/切换为(米白宣纸|深青夜景)主题/}),toggle=report.getByTestId("dual-layer-toggle");
  const modeText=new Map<string,string>();
  const selectors=[".dual-core h2",".dual-core-body p",".dual-professional-title",".dual-professional-summary",".dual-professional-hint",".live-summary-grid strong",".live-summary-grid small",".live-summary-grid span",".live-lines .live-line > span",".live-lines .live-line > strong",".live-section h2",".live-evidence strong",".live-evidence blockquote",".live-evidence>div>span",".live-rule strong",".live-rule p",".live-muted",".dual-professional-body ol li",".dual-professional-body ol li span",".live-limit",".live-warning",".live-result-head p",".question-classical-report header .eyebrow",".question-classical-report header small",".question-classic-grid article>span",".question-classic-grid h4",".question-classic-grid strong",".question-classic-grid blockquote",".question-classic-grid article>small",".question-moving-classics blockquote strong",".question-moving-classics blockquote p",".question-moving-classics>p",".question-classical-limit",".liuyao-input-facts p"];
  for(const theme of ["night","paper"]){
   if(await page.locator("html").getAttribute("data-theme")!==theme)await switcher.click();
   await expect(page.locator("html")).toHaveAttribute("data-theme",theme);
   for(const mode of ["public","pro"]){
    await toggle.getByRole("tab",{name:mode==="public"?"大众解读":"专业详解",exact:true}).click();await expect(toggle).toHaveAttribute("data-mode",mode);
    for(const width of [360,390,1280]){
     await page.setViewportSize({width,height:width===360?800:844});
     expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
     const data=await report.evaluate((el,selectors)=>{
      const parse=(s:string)=>s.match(/[\d.]+/g)!.map(Number);
      const lum=(a:number[])=>a.slice(0,3).map(v=>(v/=255)<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((v,c,i)=>v+c*[.2126,.7152,.0722][i],0);
      return selectors.flatMap(sel=>[...el.querySelectorAll(sel)].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&e.textContent?.trim()}).map(e=>{
       const stack:number[][]=[];let p:Element|null=e;let opaque=false;
       while(p){const c=parse(getComputedStyle(p).backgroundColor);stack.push(c);if((c[3]??1)===1){opaque=true;break;}p=p.parentElement;}
       let bg=[255,255,255];for(const c of stack.reverse()){const a=c[3]??1;bg=bg.map((v,i)=>v*(1-a)+c[i]*a);}
       const a=lum(bg),b=lum(parse(getComputedStyle(e).color));return {sel,ratio:(Math.max(a,b)+.05)/(Math.min(a,b)+.05),opaque};
      }));
     },selectors);
     expect(data.filter(x=>x.sel===".dual-core-body p").length).toBeGreaterThanOrEqual(3);
     expect(data.some(x=>x.sel===".live-lines .live-line > strong")).toBe(true);
     if(mode==="pro"){expect(data.some(x=>x.sel===".live-evidence blockquote")).toBe(true);expect(data.some(x=>x.sel===".question-classic-grid blockquote")).toBe(true);}
     for(const m of data)expect(m.ratio,`${route} ${theme} ${mode} ${width} ${m.sel}`).toBeGreaterThanOrEqual(4.5);
     await expect(report.getByTestId("core-interpretation")).toContainText("乾为天");
     // Same text regardless of theme and viewport; mode visibility remains the contract.
     const key=mode+"-"+width,text=await report.innerText();
     if(modeText.has(key))expect(text).toBe(modeText.get(key));else modeText.set(key,text);
     expect(calls).toHaveLength(1);
    }
   }
  }
 });
}

// Presentation contract: newly submitted results arrive in the actual
// viewport without a test-induced scroll. Mode changes must not steal focus.
for (const entry of [
  {path:"/dream-interpret", submit:"解读梦境", stub:stubDreamInterpret},
  {path:"/dream-culture", submit:"查阅梦境文化", stub:stubDreamCulture},
]) {
  test(`live report arrival is visible and keyboard-addressable ${entry.path}`, async ({page}) => {
    await stubAiStatusOff(page);
    await entry.stub(page);
    for (const viewport of [{width:360,height:800},{width:1440,height:900}]) {
      await page.setViewportSize(viewport);
      await page.goto(entry.path);
      const core=page.getByTestId("core-interpretation");
      await expect(core).toHaveCount(0);
      await page.getByLabel("梦境叙述").fill("我梦见一条蛇咬住我的手");
      await page.locator('form button[type="submit"]').click();
      await expect(core).toBeFocused();
      await expect.poll(() => core.locator("h2").evaluate(e=>{
        const r=e.getBoundingClientRect();
        const nav=document.querySelector(".report-navigator")?.getBoundingClientRect();
        const bottom=document.querySelector(".mobile-bottom-nav")?.getBoundingClientRect();
        const limit=bottom && bottom.height && bottom.top>0 ? Math.min(innerHeight,bottom.top) : innerHeight;
        return (e.closest(".dual-core")?.getBoundingClientRect().top??r.top)>=Math.max(0,nav?.bottom??0) && r.bottom<=limit;
      })).toBe(true);
      const mode=page.getByRole("tab",{name:"专业详解"});
      await mode.click();
      await expect(mode).toBeFocused();
      await expect(core).not.toBeFocused();
      await page.getByLabel("梦境叙述").fill("我梦见考试");
      await expect(core).toHaveCount(0);
    }
  });
}
