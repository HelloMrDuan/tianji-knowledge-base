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
  test("public mode: research columns stay visible, model id and caliber gated", async ({ page }) => {
    await stubAiNotEnabled(page);
    await stubBaziApis(page, BAZI_RESEARCH_DOMAIN, BAZI_RESEARCH_SCENARIO);
    await submitBazi(page);

    const research = page.locator(
      ".bazi-detail-section[aria-label='研究列：现代强度模型']",
    );
    await expect(research).toBeVisible();
    await expect(research).toContainText("模型结论：强侧（strong），总分 62 分");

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
    target_year: { ganzhi: "丙午", stem: "丙", stem_ten_god: "偏印", structure_group: "resource", structure_group_label: "印星" },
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
    await expect(core).toContainText("财星：天干明见 1 处");
    await expect(core).toContainText("统一喜用结论暂不可判");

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
        { name: "month", ganzhi: "己卯", stem: { value: "己", ten_god: "劫财" }, branch: { value: "卯", hidden_stems: [] } },
        { name: "day", ganzhi: "戊寅", stem: { value: "戊", ten_god: "比肩" }, branch: { value: "寅", hidden_stems: [] } },
        { name: "hour", ganzhi: "癸亥", stem: { value: "癸", ten_god: "正财" }, branch: { value: "亥", hidden_stems: [] } },
      ],
    },
    xianchi: {
      targets: { year_branch: "酉", day_branch: "卯" },
      natal_matches: [{ basis: "year_branch", pillar: "month" }],
    },
    target_year_activation: {
      year_branch_basis: { matched: true },
      day_branch_basis: { matched: false },
    },
    target_year: { ganzhi: "丙午", branch: "午" },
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
