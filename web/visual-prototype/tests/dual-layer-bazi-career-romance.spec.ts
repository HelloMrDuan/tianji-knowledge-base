/**
 * TJ-031.22 Lane B：八字 / 事业财运 / 桃花姻缘 双层模式专项。
 *
 * 渲染契约测试（不是真实后端端到端测试）：API 响应经 page.route 回放——
 * 八字用仓库已有夹具（tj0133 强形态、tj0427 研究层），事业/桃花用
 * 内联最小真实形状响应；AI 状态回放为未启用。验证：
 * - 模式切换存在且大众/专业互切；
 * - 核心解读在大众模式可见，只组合已返回字段；
 * - 专业审计/聚合过程（规则编号、trace、JSON）在大众模式不在 DOM，
 *   专业模式才出现；
 * - 大众模式正文通过 assertPublicModeClean（零命中），且不含 D2 旧行；
 * - AI 区块诚实显示未启用，不发起模型调用；
 * - 390px 无横向溢出。
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { assertPublicModeClean } from "../src/public/plainSummary";

const here = path.dirname(fileURLToPath(import.meta.url));

function loadFixture(name: string) {
  return JSON.parse(readFileSync(path.join(here, "fixtures", name), "utf-8"));
}

const BAZI_STRONG_DOMAIN = loadFixture("tj0133-strength-presented-strong-domain.json");
const BAZI_STRONG_SCENARIO = loadFixture("tj0133-strength-presented-strong-scenario.json");
const BAZI_RESEARCH_DOMAIN = loadFixture("tj0427-bazi-profile-domain.json");
const BAZI_RESEARCH_SCENARIO = loadFixture("tj0427-bazi-profile-scenario.json");
const TRUE_SOLAR = loadFixture("tj0427-true-solar.json");

const AI_NOT_ENABLED = {
  api_version: "v1",
  ai_enabled: false,
  vendor_available: false,
  vendors: [],
  message: "AI 解读尚未启用",
};

async function stubAiNotEnabled(page: Page) {
  const interpretCalls: string[] = [];
  await page.route("**/api/v1/ai/status", async (route) => {
    await route.fulfill({ status: 200, json: AI_NOT_ENABLED });
  });
  page.on("request", (request) => {
    if (request.url().includes("/api/v1/ai/interpret")) interpretCalls.push(request.url());
  });
  return interpretCalls;
}

async function stubBaziApis(page: Page, domainBody: unknown, scenarioBody: unknown) {
  await page.route("**/api/v1/public/execute", async (route) => {
    await route.fulfill({ status: 200, json: domainBody });
  });
  await page.route("**/api/v1/scenarios/public", async (route) => {
    const body = route.request().postDataJSON() as { scenario_id?: string };
    if (body?.scenario_id === "true-solar") {
      await route.fulfill({ status: 200, json: TRUE_SOLAR });
      return;
    }
    await route.fulfill({ status: 200, json: scenarioBody });
  });
}

async function submitBazi(page: Page) {
  await page.goto("/bazi-profile");
  const selects = page.locator("form.bazi-input-card select");
  await selects.nth(0).selectOption("2024");
  await selects.nth(1).selectOption("2");
  await selects.nth(2).selectOption("11");
  await selects.nth(3).selectOption("16");
  await selects.nth(4).selectOption("27");
  await page.getByRole("button", { name: "生成基础档案" }).click();
  await expect(page.locator(".bazi-live-result")).toBeVisible();
}

async function publicText(page: Page, selector: string): Promise<string> {
  return page.locator(selector).evaluate((el) => el.textContent || "");
}

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth + 1);
}

async function switchToPro(page: Page) {
  await page.getByTestId("dual-layer-toggle").getByRole("tab", { name: "专业详解" }).click();
  await expect(page.getByTestId("dual-layer-toggle")).toHaveAttribute("data-mode", "pro");
}

test.describe("bazi dual layer (strong fixture: rule ids + trace + evidence)", () => {
  test("public mode: core visible, audit gated, text clean, no D2 line, AI honest", async ({ page }) => {
    const interpretCalls = await stubAiNotEnabled(page);
    await stubBaziApis(page, BAZI_STRONG_DOMAIN, BAZI_STRONG_SCENARIO);
    await submitBazi(page);

    const toggle = page.getByTestId("dual-layer-toggle");
    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveAttribute("data-mode", "public");

    const core = page.getByTestId("core-interpretation");
    await expect(core).toBeVisible();
    await expect(core).toContainText("四柱为");
    await expect(core).toContainText("日主为");
    // fix #1：核心先解释数据指什么，再给读数。
    await expect(core).toContainText("日主是日柱的天干");
    await expect(core).toContainText("只是确定性计数");

    // 规则编号 / trace / JSON 在大众模式不在 DOM。
    await expect(page.locator(".bazi-live-result")).not.toContainText("R01");
    await expect(page.locator(".bazi-trace")).toHaveCount(0);
    // 审计视图本身在场、默认折叠；典籍依据原文仍可展开查看。
    await expect(page.locator(".bazi-audit-details > summary")).toContainText("专业审计视图");
    const auditOpen = await page.evaluate(
      () => (document.querySelector(".bazi-audit-details") as HTMLDetailsElement | null)?.open,
    );
    expect(auditOpen).toBe(false);

    const text = await publicText(page, ".bazi-live-result");
    expect(assertPublicModeClean(text)).toEqual([]);
    expect(text).not.toContain("真太阳时未实现。");

    const ai = page.getByTestId("ai-interpretation-section");
    await expect(ai).toHaveAttribute("data-ai-status", "not_enabled");
    await expect(ai).toContainText("AI 解读尚未启用");
    expect(interpretCalls).toEqual([]);
  });

  test("pro mode: audit opens by default, rule ids and trace appear", async ({ page }) => {
    await stubAiNotEnabled(page);
    await stubBaziApis(page, BAZI_STRONG_DOMAIN, BAZI_STRONG_SCENARIO);
    await submitBazi(page);
    await switchToPro(page);

    await expect(page.locator(".bazi-live-result")).toContainText("R01");
    await expect(page.locator(".bazi-trace")).toHaveCount(1);
    await expect(page.locator(".bazi-trace")).toContainText("计算步骤 01");
    const auditOpen = await page.evaluate(
      () => (document.querySelector(".bazi-audit-details") as HTMLDetailsElement | null)?.open,
    );
    expect(auditOpen).toBe(true);
    // 核心解读在专业模式同样在场。
    await expect(page.getByTestId("core-interpretation")).toBeVisible();
  });

  test("390px: no horizontal overflow", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await stubAiNotEnabled(page);
    await stubBaziApis(page, BAZI_STRONG_DOMAIN, BAZI_STRONG_SCENARIO);
    await submitBazi(page);
    await expectNoHorizontalOverflow(page);
  });
});

test.describe("bazi dual layer (research fixture: model id + caliber gating)", () => {
  test("public mode: research columns collapsed, model id and caliber gated", async ({ page }) => {
    await stubAiNotEnabled(page);
    await stubBaziApis(page, BAZI_RESEARCH_DOMAIN, BAZI_RESEARCH_SCENARIO);
    await submitBazi(page);

    // TJ-031.22 remediation fix #2：研究列收进默认折叠的专业区——
    // 摘要行可见，内容隐藏（仍在 DOM 内，可展开），大众模式不再默认展示。
    for (const label of [
      "研究列：现代强度模型",
      "扶抑现代层研究",
      "真太阳时对照（研究）",
    ]) {
      await expect(
        page.locator(`.dual-professional[aria-label='${label}'] summary`),
      ).toContainText(label);
      await expect(
        page.locator(`.bazi-detail-section[aria-label='${label}']`),
      ).toBeHidden();
    }
    await expect(page.locator(".live-section.result-limitations")).toBeHidden();
    await expect(
      page.locator(".bazi-detail-section[aria-label='五行分布与日主']"),
    ).toBeHidden();

    const text = await publicText(page, ".bazi-live-result");
    expect(text).not.toContain("strength_model_modern_v1");
    expect(assertPublicModeClean(text)).toEqual([]);
  });

  test("pro mode: model id and caliber render", async ({ page }) => {
    await stubAiNotEnabled(page);
    await stubBaziApis(page, BAZI_RESEARCH_DOMAIN, BAZI_RESEARCH_SCENARIO);
    await submitBazi(page);
    await switchToPro(page);

    await expect(page.locator(".bazi-live-result")).toContainText("strength_model_modern_v1");
    await expect(page.locator(".bazi-live-result")).toContainText("适用口径：");
    // 折叠的研究列在专业模式默认展开，内容完整在场。
    const research = page.locator(
      ".bazi-detail-section[aria-label='研究列：现代强度模型']",
    );
    await expect(research).toBeVisible();
    await expect(research).toContainText("模型结论：强侧（strong），总分 62 分");
    await expect(
      page.locator(".bazi-detail-section[aria-label='扶抑现代层研究']"),
    ).toBeVisible();
    await expect(
      page.locator(".bazi-detail-section[aria-label='真太阳时对照（研究）']"),
    ).toBeVisible();
    await expect(page.locator(".live-section.result-limitations")).toBeVisible();
    await expect(
      page.locator(".bazi-detail-section[aria-label='五行分布与日主']"),
    ).toBeVisible();
  });

  test("public mode is measurably shorter than pro mode (visible text)", async ({ page }) => {
    await stubAiNotEnabled(page);
    await stubBaziApis(page, BAZI_RESEARCH_DOMAIN, BAZI_RESEARCH_SCENARIO);
    await submitBazi(page);

    const publicVisible = await page.locator(".bazi-live-result").innerText();
    expect(publicVisible).not.toContain("模型结论：强侧");
    expect(publicVisible).not.toContain("扶抑候选方向");
    await switchToPro(page);
    const proVisible = await page.locator(".bazi-live-result").innerText();
    expect(proVisible).toContain("模型结论：强侧");
    expect(proVisible).toContain("扶抑候选方向");
    expect(proVisible.length).toBeGreaterThan(publicVisible.length);
  });
});

const CAREER_STUB = {
  scenario_id: "career",
  status: "production_limited",
  public_release: false,
  deterministic: true,
  result: {
    release_scope: "career_wealth_structure_only",
    natal: {
      day_master: { stem: "戊", element: "土" },
      pillars: [
        { name: "year", ganzhi: "庚辰", stem: { value: "庚", ten_god: "食神" }, branch: { value: "辰" } },
        { name: "month", ganzhi: "己卯", stem: { value: "己", ten_god: "劫财" }, branch: { value: "卯" } },
        { name: "day", ganzhi: "戊寅", stem: { value: "戊", ten_god: "比肩" }, branch: { value: "寅" } },
        { name: "hour", ganzhi: "癸亥", stem: { value: "癸", ten_god: "正财" }, branch: { value: "亥" } },
      ],
    },
    structure_groups: {
      wealth: { label: "财星", ten_gods: ["正财", "偏财"], visible_count: 1, hidden_count: 0, occurrences: [{ pillar: "hour", stem: "癸", ten_god: "正财", layer: "visible_stem" }] },
      authority: { label: "官杀", ten_gods: ["正官", "七杀"], visible_count: 0, hidden_count: 1, occurrences: [] },
      output: { label: "食伤", ten_gods: ["食神", "伤官"], visible_count: 1, hidden_count: 0, occurrences: [] },
      resource: { label: "印星", ten_gods: ["正印", "偏印"], visible_count: 0, hidden_count: 0, occurrences: [] },
      peers: { label: "比劫", ten_gods: ["比肩", "劫财"], visible_count: 2, hidden_count: 0, occurrences: [] },
    },
    target_year: { year: 2026, ganzhi: "丙午", stem: "丙", stem_ten_god: "偏印", structure_group: "resource", structure_group_label: "印星" },
    interpretation_cards: [],
    annual_reading: null,
    strength_presentation: {
      variant: "x", status: "not_judgeable", day_master: "戊", month_branch: "卯",
      scope_statement: "本呈现仅陈述已审局部形态条件的命中事实。",
      limitations: ["仅限已审的八个局部形态条件类型；其余命盘形态暂不可判。"],
      reason: "no_predicate_matched",
    },
    xiyong_presentation: {
      variant: "x", presentation_scope: "x", day_master: "戊", month_branch: "卯",
      blocks: {
        tiaohou: { system: "tiaohou", source_label: "《穷通宝鉴》", state: "presented", lines: ["调候取用顺序：庚为先。"] },
        bingyao: { system: "bingyao", source_label: "《神峰通考》", state: "presented", lines: ["病药第一对：所论之神为财。"] },
      },
      relations: [{ stem: "庚", kind: "support", tiaohou: { order: 1 }, bingyao: null, not_judgeable_line: null }],
      relations_closing_line: "各体系陈述并列呈现，系统不作统一裁定。",
      unified_verdict: null, public_enabled: true, ai_enabled: false,
      scope_statement: "本呈现只含调候与病药两类已注册取用依据。",
      limitations: ["本呈现为传统文化观察，不构成对现实的预测。"],
    },
    pattern_presentation: null,
    dayun_presentation: null,
  },
  rule_matches: [],
  trace: [{ step: "十神位置统计" }, { rule_id: "R-C1" }],
  evidence: {
    "E-C1": { classic_title: "《渊海子平》", original_text: "财星要露", evidence_level: "C" },
  },
  warnings: [],
  limitations: ["只描述目标干支年相对日主的十神，不等同于年度运势。"],
};

async function submitCareer(page: Page) {
  await page.goto("/career-wealth-structure");
  await page.getByRole("button", { name: "填入示例" }).click();
  await page.getByLabel("观察年份").fill("2026");
  await page.getByRole("button", { name: "查看事业财运结构" }).click();
  await expect(page.locator(".career-result")).toBeVisible();
}

test.describe("career dual layer", () => {
  test.beforeEach(async ({ page }) => {
    await page.route("**/api/v1/scenarios/public", async (route) => {
      await route.fulfill({ status: 200, json: CAREER_STUB });
    });
  });

  test("public mode: core visible, trace gated, text clean, undecided consolidated, AI honest", async ({ page }) => {
    const interpretCalls = await stubAiNotEnabled(page);
    await submitCareer(page);

    await expect(page.getByTestId("dual-layer-toggle")).toBeVisible();
    const core = page.getByTestId("core-interpretation");
    await expect(core).toBeVisible();
    await expect(core).toContainText("日主 戊");
    await expect(core).toContainText("丙午");
    await expect(core).toContainText("统一喜用结论暂不可判");
    // fix #1：核心解释日主、十神、财星/官杀、藏干指什么。
    await expect(core).toContainText("日主是日柱的天干");
    await expect(core).toContainText("十神是干支相对日主的关系类别");
    await expect(core).toContainText("财星是日主所克的十神类");
    // fix #3：十神位置与流年十神句已移出核心，由白话解读第一段承载。
    await expect(core).not.toContainText("财星：天干明见 1 处");
    await expect(core).not.toContainText("流年天干 丙 相对日主为 偏印");
    await expect(page.locator(".career-plain")).toContainText("天干明见 1 处");

    // 聚合过程（规则编号 + JSON）在大众模式不在 DOM。
    await expect(page.locator(".career-trace")).toHaveCount(0);
    await expect(page.locator(".career-result")).not.toContainText("R-C1");
    // 每主题一条未决说明，不逐条堆积。
    const notes = page.locator(".career-plain").getByTestId("undecided-note");
    await expect(notes).toHaveCount(3);
    await expect(notes.first()).toContainText("全盘旺衰");

    const text = await publicText(page, ".career-result");
    expect(assertPublicModeClean(text)).toEqual([]);

    const ai = page.getByTestId("ai-interpretation-section");
    await expect(ai).toHaveAttribute("data-ai-status", "not_enabled");
    await expect(ai).toContainText("AI 解读尚未启用");
    expect(interpretCalls).toEqual([]);
  });

  test("pro mode: trace appears with rule id", async ({ page }) => {
    await stubAiNotEnabled(page);
    await submitCareer(page);
    await switchToPro(page);

    await expect(page.locator(".career-trace")).toHaveCount(1);
    await expect(page.locator(".career-trace")).toContainText("R-C1");
    await expect(page.getByTestId("core-interpretation")).toBeVisible();
  });

  test("390px: no horizontal overflow", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await stubAiNotEnabled(page);
    await submitCareer(page);
    await expectNoHorizontalOverflow(page);
  });
});

const ROMANCE_STUB = {
  scenario_id: "romance",
  status: "production_limited",
  public_release: false,
  deterministic: true,
  result: {
    release_scope: "xianchi_structure_only",
    natal: {
      day_master: { stem: "戊", element: "土" },
      pillars: [
        { name: "year", ganzhi: "庚辰", stem: { value: "庚", ten_god: "食神" }, branch: { value: "辰", hidden_stems: [] } },
        { name: "month", ganzhi: "己酉", stem: { value: "己", ten_god: "劫财" }, branch: { value: "酉", hidden_stems: [] } },
        { name: "day", ganzhi: "戊寅", stem: { value: "戊", ten_god: "比肩" }, branch: { value: "寅", hidden_stems: [] } },
        { name: "hour", ganzhi: "癸亥", stem: { value: "癸", ten_god: "正财" }, branch: { value: "亥", hidden_stems: [] } },
      ],
    },
    xianchi: {
      targets: { year_branch: "酉", day_branch: "卯" },
      natal_matches: [{ basis: "year_branch", pillar: "month", target_branch: "酉" }],
    },
    target_year_activation: {
      year_branch_basis: { target_branch: "酉", target_year_branch: "午", matched: false },
      day_branch_basis: { target_branch: "卯", target_year_branch: "午", matched: false },
    },
    target_year: { year: 2026, ganzhi: "丙午", stem: "丙", branch: "午" },
    spouse_palace_year_relations: {
      natal_day_branch: "寅",
      target_year_branch: "午",
      relations: [
        { relation_type: "six_harmony", natal_branch: "寅", flow_branch: "午", evidence_ids: ["E-R1"], traditional_result_element: "火" },
      ],
    },
    spouse_star_year_pairing: null,
  },
  rule_matches: [],
  trace: [],
  evidence: {
    "E-R1": { classic_title: "《渊海子平》", original_text: "寅午合火", evidence_level: "C" },
  },
  warnings: [],
  limitations: ["只观察日支位置与流年地支的六合、六害、六冲；无关系命中不代表婚恋缺失，不判断合化、婚期或吉凶。"],
};

async function submitRomance(page: Page) {
  await page.goto("/romance-structure");
  await page.getByRole("button", { name: "填入示例" }).click();
  await page.getByLabel("观察年份").fill("2026");
  await page.getByRole("button", { name: "查看桃花结构" }).click();
  await expect(page.locator(".romance-result")).toBeVisible();
}

test.describe("romance dual layer", () => {
  test.beforeEach(async ({ page }) => {
    await page.route("**/api/v1/scenarios/public", async (route) => {
      await route.fulfill({ status: 200, json: ROMANCE_STUB });
    });
  });

  test("public mode: core visible, evidence ids gated, text clean, AI honest", async ({ page }) => {
    const interpretCalls = await stubAiNotEnabled(page);
    await submitRomance(page);

    await expect(page.getByTestId("dual-layer-toggle")).toBeVisible();
    const core = page.getByTestId("core-interpretation");
    await expect(core).toBeVisible();
    await expect(core).toContainText("年支咸池目标 酉");
    await expect(core).toContainText("日支咸池目标 卯");
    await expect(core).toContainText("丙午");
    await expect(core).toContainText("暂不可判");
    // fix #1：核心解释咸池与夫妻宫指什么；fix #3：两条起查句合并为一句。
    await expect(core).toContainText("咸池是按已审核的传统查表查出的目标支");
    await expect(core).toContainText("夫妻宫看的是日支这个位置");
    await expect(core).toContainText("年支起查：原局有结构命中，");

    // 典籍依据原文在场，内部证据编号不在大众模式 DOM。
    await expect(page.locator(".romance-result")).toContainText("寅午合火");
    await expect(page.locator(".romance-result .live-evidence small")).toHaveCount(0);

    const text = await publicText(page, ".romance-result");
    expect(assertPublicModeClean(text)).toEqual([]);

    const ai = page.getByTestId("ai-interpretation-section");
    await expect(ai).toHaveAttribute("data-ai-status", "not_enabled");
    await expect(ai).toContainText("AI 解读尚未启用");
    expect(interpretCalls).toEqual([]);
  });

  test("pro mode: evidence ids render", async ({ page }) => {
    await stubAiNotEnabled(page);
    await submitRomance(page);
    await switchToPro(page);

    await expect(page.locator(".romance-result .live-evidence small").first()).toContainText("E-R1");
    await expect(page.getByTestId("core-interpretation")).toBeVisible();
  });

  test("390px: no horizontal overflow", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await stubAiNotEnabled(page);
    await submitRomance(page);
    await expectNoHorizontalOverflow(page);
  });
});

// TJ-031.22 remediation fix #4：交运区间内的待定归属绝不能写成“当前”。
// 用 tj0173 的真实大运呈现作底，区间按测试当日动态平移：ambiguous
// 让第 2 运的交运区间包含今天，current 让第 1 运已开始、第 2 运尚未开始。
const DAYUN_PRESENTATION = loadFixture("tj0173-q1-scenario.json").result.dayun_presentation;

function shiftDayunIntervals(presentation: any, mode: "ambiguous" | "current") {
  const now = Date.now();
  const day = 86400000;
  const year = 365.25 * day;
  const clone = JSON.parse(JSON.stringify(presentation));
  for (const method of Object.values(clone.methods) as any[]) {
    method.entries.forEach((entry: any, i: number) => {
      let start: number;
      if (mode === "ambiguous") {
        start = i === 0 ? now - 10 * year : i === 1 ? now - day : now + (i - 1) * 10 * year;
      } else {
        start = i === 0 ? now - 10 * year : now + i * year;
      }
      entry.state = "interval";
      entry.start_interval = {
        earliest: new Date(start).toISOString(),
        latest: new Date(start + 10 * day).toISOString(),
      };
    });
  }
  return clone;
}

function baziScenarioWithDayun(mode: "ambiguous" | "current") {
  const clone = JSON.parse(JSON.stringify(BAZI_RESEARCH_SCENARIO));
  clone.result.dayun_presentation = shiftDayunIntervals(DAYUN_PRESENTATION, mode);
  return clone;
}

function careerStubWithDayun(mode: "ambiguous" | "current") {
  const clone = JSON.parse(JSON.stringify(CAREER_STUB));
  clone.result.dayun_presentation = shiftDayunIntervals(DAYUN_PRESENTATION, mode);
  return clone;
}

test.describe("bazi dayun ambiguity (fix #4)", () => {
  test("ambiguous: core never claims the incoming period as current", async ({ page }) => {
    await stubAiNotEnabled(page);
    await stubBaziApis(page, BAZI_RESEARCH_DOMAIN, baziScenarioWithDayun("ambiguous"));
    await submitBazi(page);

    const core = page.getByTestId("core-interpretation");
    await expect(core).toBeVisible();
    await expect(core).toContainText("可能处于交运前后（第 1 运 → 第 2 运交运区间内）");
    await expect(core).toContainText("交运是否已经发生暂不可判");
    // 区间必须显式标为“交运区间”，绝不是裸露的起止范围。
    await expect(core).toContainText("交运区间：");
    await expect(core).not.toContainText("当前大运为第 2 运");
    await expect(core).not.toContainText("当前大运为第 1 运");
  });

  test("current: a genuinely-current period still renders as current", async ({ page }) => {
    await stubAiNotEnabled(page);
    await stubBaziApis(page, BAZI_RESEARCH_DOMAIN, baziScenarioWithDayun("current"));
    await submitBazi(page);

    const core = page.getByTestId("core-interpretation");
    await expect(core).toBeVisible();
    await expect(core).toContainText("当前大运为第 1 运辛酉");
    await expect(core).toContainText("交运区间：");
  });
});

test.describe("career dayun ambiguity (fix #4)", () => {
  test("ambiguous: core never claims the incoming period as current", async ({ page }) => {
    await stubAiNotEnabled(page);
    await page.route("**/api/v1/scenarios/public", async (route) => {
      await route.fulfill({ status: 200, json: careerStubWithDayun("ambiguous") });
    });
    await submitCareer(page);

    const core = page.getByTestId("core-interpretation");
    await expect(core).toBeVisible();
    await expect(core).toContainText("可能处于交运前后（第 1 运 → 第 2 运交运区间内）");
    await expect(core).toContainText("交运是否已经发生暂不可判");
    await expect(core).toContainText("交运区间：");
    await expect(core).not.toContainText("当前大运为第 2 运");
  });

  test("current: a genuinely-current period still renders as current", async ({ page }) => {
    await stubAiNotEnabled(page);
    await page.route("**/api/v1/scenarios/public", async (route) => {
      await route.fulfill({ status: 200, json: careerStubWithDayun("current") });
    });
    await submitCareer(page);

    const core = page.getByTestId("core-interpretation");
    await expect(core).toBeVisible();
    await expect(core).toContainText("当前大运为第 1 运辛酉");
    await expect(core).toContainText("交运区间：");
  });
});

test.describe("career/romance collapsed sections (fix #2)", () => {
  test("career: evidence and limits collapsed in public, complete in pro", async ({ page }) => {
    await stubAiNotEnabled(page);
    await page.route("**/api/v1/scenarios/public", async (route) => {
      await route.fulfill({ status: 200, json: CAREER_STUB });
    });
    await submitCareer(page);

    await expect(
      page.locator(".career-two-columns .dual-evidence[aria-label='典籍依据'] summary"),
    ).toContainText("典籍依据");
    await expect(
      page.locator(".career-two-columns .dual-evidence .live-evidence").first(),
    ).toBeHidden();
    await expect(
      page.locator(".career-two-columns .dual-professional[aria-label='当前不能下的结论'] summary"),
    ).toContainText("当前不能下的结论");
    await expect(
      page.locator(".career-two-columns .live-section.career-limits"),
    ).toBeHidden();

    const publicVisible = await page.locator(".career-result").innerText();
    await switchToPro(page);
    await expect(
      page.locator(".career-two-columns .dual-evidence .live-evidence").first(),
    ).toBeVisible();
    await expect(
      page.locator(".career-two-columns .live-section.career-limits"),
    ).toBeVisible();
    const proVisible = await page.locator(".career-result").innerText();
    expect(proVisible.length).toBeGreaterThan(publicVisible.length);
  });

  test("romance: evidence and limits collapsed in public, complete in pro", async ({ page }) => {
    await stubAiNotEnabled(page);
    await page.route("**/api/v1/scenarios/public", async (route) => {
      await route.fulfill({ status: 200, json: ROMANCE_STUB });
    });
    await submitRomance(page);

    await expect(
      page.locator(".romance-two-columns .dual-evidence[aria-label='典籍依据'] summary"),
    ).toContainText("典籍依据");
    await expect(
      page.locator(".romance-two-columns .dual-evidence .live-evidence").first(),
    ).toBeHidden();
    await expect(
      page.locator(".romance-two-columns .dual-professional[aria-label='边界与下一步'] summary"),
    ).toContainText("边界与下一步");
    await expect(
      page.locator(".romance-two-columns .live-section.romance-limits"),
    ).toBeHidden();
    // 唯一的公开边界行仍在场：romance-next 的“目前没有已获批的桃花姻缘推理输出”。
    await expect(page.locator(".romance-next")).toContainText("目前没有已获批的桃花姻缘推理输出");

    const publicVisible = await page.locator(".romance-result").innerText();
    await switchToPro(page);
    await expect(
      page.locator(".romance-two-columns .dual-evidence .live-evidence").first(),
    ).toBeVisible();
    await expect(page.locator(".romance-two-columns .dual-evidence")).toContainText("寅午合火");
    await expect(
      page.locator(".romance-two-columns .live-section.romance-limits"),
    ).toBeVisible();
    const proVisible = await page.locator(".romance-result").innerText();
    expect(proVisible.length).toBeGreaterThan(publicVisible.length);
  });
});

// TJ-031.95: source binding and disclosure use the actual public response
// fields. Distinct public synthetic quotes intentionally test isolation.
test("career five groups open only their bound reviewed C-level quotes, across both views and themes",async({page})=>{
  test.setTimeout(120000);
  const calls:any[]=[];const interpretCalls=await stubAiNotEnabled(page);
  const data:any=JSON.parse(JSON.stringify(CAREER_STUB));
  data.evidence={unrelated:{classic_title:"合成全局来源",original_text:"只在全局出现",evidence_level:"C"},nonC:{classic_title:"不是C级",original_text:"非C级不进入分组短引",evidence_level:"D"},blank:{classic_title:"空白文本",original_text:" ",evidence_level:"C"}};
  const ids=["wealth","authority","output","resource","peers"];
  data.result.interpretation_cards=ids.map((id,index)=>{
    data.evidence[id]={classic_title:"合成来源 "+index,original_text:"合成原文 "+index,evidence_level:"C",original_text_excerpt:index===0};
    const group=data.result.structure_groups[id];
    return {group_id:id,label:group.label,five_element_relation:"合成关系",traditional_structure_definition:"合成释义 "+index,observation:"合成位置说明 "+index,evidence_ids:index===0?[id,id,"missing","blank","nonC"]:[id],interpretation_level:"reviewed_structural_relation_only",personal_prediction:false};
  });
  await page.route("**/api/v1/scenarios/public",async r=>{calls.push(r.request().postDataJSON());return r.fulfill({json:data});});
  await page.setViewportSize({width:390,height:844});await submitCareer(page);
  const panel=page.locator(".career-groups");await expect(panel.locator(":scope > article")).toHaveCount(5);
  expect(calls).toHaveLength(1);
  for(const theme of ["night","paper"]){
    if(theme==="paper")await page.locator(".theme-toggle").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme",theme);
    for(const view of ["事业视角","财运视角"]){
      await page.getByRole("tab",{name:view,exact:true}).click();
      await expect(panel.locator(":scope > article").first()).toHaveAttribute("data-career-group",view==="事业视角"?"authority":"wealth");
      for(let i=0;i<ids.length;i++){
        const card=panel.locator(`[data-career-group="${ids[i]}"]`),details=card.locator(".career-group-citations");
        await expect(card).toContainText("合成释义 "+i);
        await expect(details).toHaveJSProperty("open",false);
        await expect(details.locator("blockquote")).toBeHidden();
        const summary=details.locator("summary");await expect(summary).toContainText("查阅本组原典依据（1）");
        expect((await summary.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        await summary.evaluate(e=>e.scrollIntoView({block:"center",behavior:"instant"}));
        await summary.click();await expect(details).toHaveJSProperty("open",true);
        const quote=details.locator("blockquote");await expect(quote).toHaveCount(1);
        await expect(quote.locator("strong")).toHaveText("合成来源 "+i+" · C级");
        await expect(quote.locator("p")).toHaveText("合成原文 "+i+(i===0?"（节选）":""));
        if(i===0)await expect(details).toContainText("另有 3 条未返回可核验公开 C 级短引");
        await expect(details).not.toContainText("只在全局出现");await expect(details).not.toContainText("非C级不进入分组短引");
        if(theme==="night"&&view==="财运视角"&&i===0&&process.env.CAREER_CAPTURE){
          await card.evaluate(e=>e.scrollIntoView({block:"start",behavior:"instant"}));await page.screenshot({path:process.env.CAREER_CAPTURE+"/after-390.png"});
        }
        await summary.evaluate(e=>e.scrollIntoView({block:"center",behavior:"instant"}));
        await summary.click();await expect(details).toHaveJSProperty("open",false);
      }
      expect(calls).toHaveLength(1);expect(interpretCalls).toEqual([]);
    }
    for(const width of [360,390,1280]){
      await page.setViewportSize({width,height:844});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
      const contrasts=await panel.evaluate(root=>{
       const rgb=(color:string)=>color.match(/\d+(?:\.\d+)?/g)!.slice(0,3).map(Number);
       const l=(channels:number[])=>{const c=channels.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return c[0]*.2126+c[1]*.7152+c[2]*.0722;};
       const ratio=(a:number[],b:number[])=>{const [x,y]=[l(a),l(b)].sort((x,y)=>y-x);return(x+.05)/(y+.05);};
       return [...root.querySelectorAll<HTMLElement>(":scope > article")].flatMap(card=>{
         const bg=getComputedStyle(card);const colors=bg.backgroundImage.includes("gradient")?Array.from(bg.backgroundImage.matchAll(/rgb\([^)]+\)/g)).map(x=>rgb(x[0])):[rgb(bg.backgroundColor)];
         return [...card.querySelectorAll<HTMLElement>(".career-group-title small,.career-group-title strong,.career-counts span,.career-counts b,.career-occurrences span,.career-occurrences em,.career-interpretation > p,.career-interpretation > small")].flatMap(e=>colors.map(c=>ratio(rgb(getComputedStyle(e).color),c)));
       });
      });
      expect(contrasts.length).toBeGreaterThan(20);expect(Math.min(...contrasts)).toBeGreaterThanOrEqual(4.5);
    }
    await page.setViewportSize({width:390,height:844});
  }
  // Original global evidence remains independently reachable, even if not
  // linked to any of these group cards.
  await page.getByLabel("典籍依据",{exact:true}).locator("summary").first().click();
  await page.getByRole("button",{name:/合成全局来源/}).click();await expect(page.getByText("只在全局出现",{exact:true})).toBeVisible();
  expect(calls).toHaveLength(1);
});
test("career group evidence never renders incomplete, unreviewed or non-C bound text",async({page})=>{
 const data:any=JSON.parse(JSON.stringify(CAREER_STUB));data.evidence={x:{classic_title:"非C测试",original_text:"不能作为局部C级证据",evidence_level:"D"},y:{classic_title:"空短引",original_text:"",evidence_level:"C"},z:{classic_title:"合成证据",original_text:"可核验C级",evidence_level:"C"}};
 data.result.interpretation_cards=[
   {group_id:"wealth",label:"财星",traditional_structure_definition:"测试释义",observation:"测试位置",evidence_ids:["missing","x","y"],interpretation_level:"reviewed_structural_relation_only",personal_prediction:false},
   {group_id:"authority",label:"官杀",traditional_structure_definition:"未审测试",observation:"测试位置",evidence_ids:["z"],interpretation_level:"research_only",personal_prediction:false},
   {group_id:"output",label:"食伤",traditional_structure_definition:"未审测试",observation:"测试位置",evidence_ids:["z"],interpretation_level:"reviewed_structural_relation_only",personal_prediction:true}
 ];
 await stubAiNotEnabled(page);await page.route("**/api/v1/scenarios/public",r=>r.fulfill({json:data}));await submitCareer(page);
 for(const id of ["wealth","authority","output"]){
    const card=page.locator(`[data-career-group="${id}"]`);await expect(card.locator(".career-group-citations")).toHaveCount(0);
    await expect(card.locator(".career-group-source-unavailable")).toContainText("未返回本组可核验的公开 C 级短引");
    await expect(card).not.toContainText("可核验C级");
 }
});

// TJ-031.96: actual browser form + response-shaped public fixture. The
// miniature four-column table is a transcription, not a calculation.
for(const width of [360,390,1280]){
 test(`bazi ${width}: compact first-screen standard chart matches full cards and raw fixture in both modes`,async({page})=>{
  const requests:any[]=[];const interpretCalls=await stubAiNotEnabled(page);
  await page.setViewportSize({width,height:844});
  await page.route("**/api/v1/public/execute",r=>{requests.push(r.request().postDataJSON());return r.fulfill({json:BAZI_STRONG_DOMAIN});});
  await page.route("**/api/v1/scenarios/public",r=>{requests.push(r.request().postDataJSON());return r.fulfill({json:BAZI_STRONG_SCENARIO});});
  await page.goto("/bazi-profile");await expect(page.getByRole("table",{name:"四柱基础速览"})).toHaveCount(0);
  await page.getByRole("button",{name:"填入示例"}).click();await page.getByRole("button",{name:"生成基础档案"}).click();
  const core=page.getByTestId("core-interpretation"),quick=core.getByRole("table",{name:"四柱基础速览"}),full=page.locator(".bazi-pillars");
  await expect(quick).toBeVisible();await expect(full.locator("article")).toHaveCount(4);await expect.poll(()=>requests.length).toBe(2);
  expect(requests[0].input.value).toBe("2000-01-07T12:00:00+08:00");expect(requests[1].input.value).toBe(requests[0].input.value);expect(requests[1].input.zone).toBe(requests[0].input.zone);
  for(const mode of ["public","pro"]){
   if(mode==="pro")await page.getByTestId("dual-layer-toggle").getByRole("tab",{name:"专业详解"}).click();
   await expect(page.getByTestId("dual-layer-toggle")).toHaveAttribute("data-mode",mode);
   await core.evaluate(e=>e.scrollIntoView({block:"start",behavior:"instant"}));await page.evaluate(()=>new Promise<void>(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
   const geometry=await quick.boundingBox();expect(geometry).not.toBeNull();expect(geometry!.x).toBeGreaterThanOrEqual(0);expect(geometry!.x+geometry!.width).toBeLessThanOrEqual(width);
   expect(geometry!.y).toBeGreaterThanOrEqual(84);expect(geometry!.y+geometry!.height).toBeLessThanOrEqual(844-(width<761?62:0));
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
   expect(await quick.locator("thead th").count()).toBe(5);await expect(quick.locator("thead th.overview-day")).toHaveCount(1);await expect(quick.locator("thead th.overview-day")).toContainText("日柱");
   for(const [i,p] of BAZI_STRONG_DOMAIN.chart.pillars.entries()){
      const card=full.locator("article").nth(i);await expect(quick.locator("thead th").nth(i+1).locator("b")).toHaveText(p.ganzhi);
      await expect(card.locator(":scope > strong")).toHaveText(p.ganzhi);
      for(const [fact,val,sel] of [["stem",p.stem.value,".bazi-stem b"],["ten-god",p.stem.ten_god,".bazi-stem em"],["branch",p.branch.value,".bazi-branch b"]]){
        await expect(quick.locator(`[data-pillar="${p.name}"][data-fact="${fact}"]`)).toHaveText(val);
        await expect(card.locator(sel)).toHaveText(val);
      }
      const h=quick.locator(`[data-pillar="${p.name}"][data-fact="hidden"] .overview-hidden-pair`);
      await expect(h).toHaveCount(p.branch.hidden_stems.length);
      await expect(card.locator(".bazi-branch > div > span")).toHaveCount(p.branch.hidden_stems.length);
      for(const [j,item] of p.branch.hidden_stems.entries()){
        await expect(h.nth(j).locator("b")).toHaveText(item.stem);
        await expect(h.nth(j).locator(":scope > span")).toHaveText(item.ten_god);
        await expect(card.locator(".bazi-branch > div > span").nth(j)).toHaveText(item.stem+item.ten_god);
      }
   }
   await expect(core.locator(".bazi-pillar-overview")).not.toContainText(/纳音|神煞|空亡/);
   expect(requests).toHaveLength(2);expect(interpretCalls).toEqual([]);
   if(width!==360&&process.env.BAZI_CAPTURE)await page.screenshot({path:process.env.BAZI_CAPTURE+`/${mode}-after-${width}.png`});
  }
 });
}
test("bazi overview marks absent raw fields instead of deriving them, preserving detailed cards",async({page})=>{
 const mystery:any=JSON.parse(JSON.stringify(BAZI_STRONG_DOMAIN));
 delete mystery.chart.pillars[0].stem.value;
 delete mystery.chart.pillars[1].stem.ten_god;
 delete mystery.chart.pillars[2].branch.value;
 delete mystery.chart.pillars[3].branch.hidden_stems;
 delete mystery.chart.pillars[2].branch.hidden_stems[0].ten_god;
 const requests:any[]=[];await stubAiNotEnabled(page);
 await page.route("**/api/v1/public/execute",r=>{requests.push(r.request().postDataJSON());return r.fulfill({json:mystery});});
 await page.route("**/api/v1/scenarios/public",r=>{requests.push(r.request().postDataJSON());return r.fulfill({json:BAZI_STRONG_SCENARIO});});
 await submitBazi(page);const quick=page.getByRole("table",{name:"四柱基础速览"});
 for(const [pillar,fact] of [["year","stem"],["month","ten-god"],["day","branch"],["hour","hidden"]]){
  await expect(quick.locator(`[data-pillar="${pillar}"][data-fact="${fact}"]`)).toHaveText("—");
 }
 await expect(quick.locator('[data-pillar="day"][data-fact="hidden"] .overview-hidden-pair').first().locator(":scope > span")).toHaveText("—");
 await expect(page.locator(".bazi-pillars article").nth(0).locator(".bazi-stem b")).toHaveText("");
 await expect(page.locator(".bazi-pillars article").nth(1).locator(".bazi-stem em")).toHaveText("");
 await expect(page.locator(".bazi-pillars article").nth(2).locator(".bazi-branch b")).toHaveText("");
 await expect(page.locator(".bazi-pillars article").nth(3).locator(".bazi-branch > div > span")).toHaveCount(0);
 await expect(page.locator(".bazi-pillar-overview-note")).toContainText("本次未提供");
 expect(requests).toHaveLength(2);
});

// A professional-only, long returned evidence token must wrap rather than
// enlarge the whole document, even after desktop-to-mobile mode switches.
for(const theme of ["night","paper"]){
 test(`bazi compact overview stays in the first screen with lengthy professional evidence (${theme})`,async({page})=>{
  const domain=loadFixture("tj0133-strength-presented-weak-domain.json");
  const scenario=loadFixture("tj0133-strength-presented-weak-scenario.json");
  const longScope="bazi.phase2.structural_strength_reference_conditional_classification_scope_of_approved_rule_evidence";
  domain.rule_matches[0].evidence_scope=longScope;
  const requests:any[]=[];const interpretCalls=await stubAiNotEnabled(page);
  await page.addInitScript(name=>localStorage.setItem("tianji.theme",name),theme);
  await page.route("**/api/v1/public/execute",r=>{requests.push(r.request().postDataJSON());return r.fulfill({json:domain});});
  await page.route("**/api/v1/scenarios/public",r=>{requests.push(r.request().postDataJSON());return r.fulfill({json:scenario});});
  await page.setViewportSize({width:390,height:844});
  await page.goto("/bazi-profile");await page.getByRole("button",{name:"填入示例"}).click();await page.getByRole("button",{name:"生成基础档案"}).click();
  const core=page.getByTestId("core-interpretation"),quick=core.getByRole("table",{name:"四柱基础速览"});
  await expect(quick).toBeVisible();await expect(page.locator(".bazi-pillars article")).toHaveCount(4);await expect.poll(()=>requests.length).toBe(2);
  await expect(page.locator("html")).toHaveAttribute("data-theme",theme);
  for(const mode of ["public","pro"]){
   if(mode==="pro")await page.getByTestId("dual-layer-toggle").getByRole("tab",{name:"专业详解"}).click();
   await expect(page.getByTestId("dual-layer-toggle")).toHaveAttribute("data-mode",mode);
   for(const width of [360,390,1280]){
    await page.setViewportSize({width,height:844});
    await core.evaluate(e=>e.scrollIntoView({block:"start",behavior:"instant"}));
    await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))));
    const box=await quick.boundingBox();expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);expect(box!.x+box!.width).toBeLessThanOrEqual(width);
    expect(box!.y).toBeGreaterThanOrEqual(84);expect(box!.y+box!.height).toBeLessThanOrEqual(844-(width<761?62:0));
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    expect(await page.evaluate(()=>document.body.scrollWidth<=innerWidth)).toBe(true);
    await expect(quick.locator("thead th")).toHaveCount(5);
    await expect(page.locator(".bazi-pillars article")).toHaveCount(4);
    if(mode==="pro"){
     const scope=page.locator(".bazi-rule-evidence").first().locator("p").first();
     await expect(scope).toHaveText(longScope);
     expect(await scope.evaluate(e=>e.scrollWidth<=e.clientWidth)).toBe(true);
    }else await expect(page.locator(".bazi-rule-evidence")).toHaveCount(0);
   }
  }
  expect(requests).toHaveLength(2);expect(interpretCalls).toEqual([]);
 });
}

for(const theme of ["night","paper"]){
 test(`bazi professional presentation wraps long server facts without clipping (${theme})`,async({page})=>{
  const scenario=loadFixture("tj0427-bazi-profile-scenario.json");
  const section=scenario.result.profile_presentation.sections.find((s:any)=>s.id==="five_elements");
  const other=scenario.result.profile_presentation.sections.find((s:any)=>s.id==="strength");
  const longToken="verified_source_reference_token_with_a_long_uninterrupted_identifier_for_professional_reading";
  const longLabel="专业依据"+longToken, longValue="核验值"+longToken, longLine="原文："+longToken;
  section.facts=[{label:longLabel,value:longValue}];
  other.facts={"核验事实":longValue};
  other.lines.push(longLine);
  const requests:any[]=[];const interpretCalls=await stubAiNotEnabled(page);
  await page.addInitScript(name=>localStorage.setItem("tianji.theme",name),theme);
  await page.route("**/api/v1/public/execute",r=>{requests.push(r.request().postDataJSON());return r.fulfill({json:BAZI_RESEARCH_DOMAIN});});
  await page.route("**/api/v1/scenarios/public",r=>{requests.push(r.request().postDataJSON());return r.fulfill({json:scenario});});
  await page.setViewportSize({width:390,height:844});
  await page.goto("/bazi-profile");await page.getByRole("button",{name:"填入示例"}).click();await page.getByRole("button",{name:"生成基础档案"}).click();
  const core=page.getByTestId("core-interpretation"),quick=core.getByRole("table",{name:"四柱基础速览"});
  const qb=page.locator(".bazi-profile-page .dual-professional .qb-presentation");
  await expect(quick).toBeVisible();await expect.poll(()=>requests.length).toBe(2);
  await expect(qb).toHaveCount(0);
  await page.getByTestId("dual-layer-toggle").getByRole("tab",{name:"专业详解"}).click();
  await expect(qb).toBeVisible();
  for(const width of [360,390,1280]){
   await page.setViewportSize({width,height:844});
   await core.evaluate(e=>e.scrollIntoView({block:"start",behavior:"instant"}));
   await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))));
   const box=await quick.boundingBox();expect(box).not.toBeNull();
   expect(box!.x).toBeGreaterThanOrEqual(0);expect(box!.x+box!.width).toBeLessThanOrEqual(width);
   expect(box!.y).toBeGreaterThanOrEqual(84);expect(box!.y+box!.height).toBeLessThanOrEqual(844-(width<761?62:0));
   expect(await page.evaluate(()=>({document:document.documentElement.scrollWidth,body:document.body.scrollWidth}))).toEqual({document:width,body:width});
   const checks=[qb.locator("dt").filter({hasText:longLabel}),qb.locator("dd").filter({hasText:longValue}),qb.getByText(longLine,{exact:true}),qb.getByText("核验事实："+longValue,{exact:true})];
   for(const content of checks){
    await expect(content).toBeVisible();
    expect(await content.evaluate(e=>e.scrollWidth<=e.clientWidth&&getComputedStyle(e).overflow!=="hidden")).toBe(true);
   }
   expect(await qb.evaluate(e=>e.scrollWidth<=e.clientWidth)).toBe(true);
   await expect(quick.locator("thead th")).toHaveCount(5);
   await expect(page.locator(".bazi-pillars article")).toHaveCount(4);
  }
  expect(requests).toHaveLength(2);expect(interpretCalls).toEqual([]);
 });
}

// Regression for the searchable evidence reader: synthetic formatting probe,
// not a newly reviewed canonical quotation or live inference.
test("career searchable evidence preserves an exact multiline original", async ({page}) => {
  const body=structuredClone(CAREER_STUB);
  const raw="第一行  两空格\n第二行 "+ "甲".repeat(95);
  body.evidence["E-C1"]={classic_title:"合成排版校验（非典籍）",original_text:raw,evidence_level:"C"};
  await stubAiNotEnabled(page);
  await page.route("**/api/v1/scenarios/public",r=>r.fulfill({json:body}));
  await submitCareer(page);
  const panel=page.locator("#career-evidence");
  await panel.locator("xpath=..").locator(":scope > summary").click();
  const reader=panel.getByRole("region",{name:"典籍依据（可检索）"});
  await reader.getByRole("searchbox").fill("合成排版校验");
  await reader.getByRole("button",{name:/合成排版校验/}).click();
  const q=reader.locator("blockquote p");
  await expect(q).toBeVisible();
  expect(await q.textContent()).toBe(raw);
  expect(await q.innerText()).toBe(raw);
  expect(await q.evaluate(e=>getComputedStyle(e).whiteSpace)).toBe("pre-wrap");
  for(const width of [360,390,1280]){
    await page.setViewportSize({width,height:900});
    const overflow=await q.evaluate(e=>({text:e.scrollWidth-e.clientWidth,page:document.documentElement.scrollWidth-innerWidth}));
    expect(overflow.text).toBeLessThanOrEqual(1);
    expect(overflow.page).toBeLessThanOrEqual(1);
  }
});
