/**
 * TJ-031.24 (E0432, rebased onto main 3cbb5909, E0434): quality-
 * rectification presentation layer, batch 1 (R1–R6), plus the E0434
 * consumption of the #605 backend year layer (R7/R8/R11) and the
 * yearly page's direct dayun sub-function call. Rendering-contract
 * tests — API replies are replayed via page.route, no backend runs,
 * no model is called.
 *
 * What this proves per page (fail-before: every assertion below fails
 * on the baseline pages, which re-assemble raw fields, hand-write
 * boundary copy, or leave computed fields unrendered):
 * - career: linkage conditional conclusions (12 verbatim texts) appear
 *   in pro mode only; section 四 reads backend not_claimed (including
 *   the backend-only cross-layer item); annual_reading.natal_locations
 *   + computed_relations render; dayun evidence/method_options/role
 *   render; trace facts render in pro; public text stays clean.
 *   E0434: the year layer (current_period, annual_xiyong,
 *   flow_boundary) from the linkage section renders, and the
 *   timeline's "当前大运" uses the backend location.
 * - romance: year_boundary renders verbatim from the backend;
 *   pairs_checked renders the backend count (3, not the hard-coded 1);
 *   romance_presentation section summaries render.
 * - compatibility: zero extra bazi-profile scenario requests; the
 *   patterns/dayun sections come from compatibility_presentation;
 *   natal-relations tables render in pro. E0434: per-person
 *   combination summaries render when the response carries them,
 *   and the honest absence line shows when it does not.
 * - bazi: profile_presentation sections render in pro; a conclusion
 *   card (title + summary) leads the mass view. E0434: the scenario
 *   request carries target_year, and the year layer (combination
 *   summary, current period, Li Chun row) renders for that year.
 * - daily: natal.pillars render with palace labels; trace facts in pro.
 * - yearly: E0434 — the page fetches the dayun presentation itself
 *   through the independent "dayun" sub-function with a role selected
 *   on this page (fresh context, no bazi visit, no session cache, no
 *   yearly-response read); the yearly result's own current_period
 *   location and Li Chun boundary row render; dayun evidence renders.
 * - weekly: day stem/branch + xianchi activation render; trace facts
 *   in pro.
 * - life: cross_rule_audit reading + marker basis/evidence_ids render
 *   in pro; the public boundary stays a single note. E0434: the
 *   result-level year layer renders (fallback path), and the
 *   timeline's "当前大运" uses the backend location.
 * - visual: fixed-year inputs are no longer grey; collapsed day cells
 *   no longer reserve 100px+ blank space; 390px no overflow.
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

const BAZI_RESEARCH_DOMAIN = loadFixture("tj0427-bazi-profile-domain.json");
const BAZI_RESEARCH_SCENARIO = loadFixture("tj0427-bazi-profile-scenario.json");
const TRUE_SOLAR = loadFixture("tj0427-true-solar.json");
const FORTUNE: Record<string, any> = {
  daily: loadFixture("dual-layer-fortune-daily.json"),
  weekly: loadFixture("dual-layer-fortune-weekly.json"),
  monthly: loadFixture("dual-layer-fortune-monthly.json"),
  yearly: loadFixture("dual-layer-fortune-yearly.json"),
};

const AI_NOT_ENABLED = {
  api_version: "v1",
  ai_enabled: false,
  vendor_available: false,
  vendors: [],
  message: "AI 解读尚未启用",
};

// E0434: the #605 backend year layer (R7/R8/R11) shared by the career,
// yearly, life, bazi and compatibility fixtures. One birth (1990-06-15,
// day master 戊) and one target year (2026) everywhere, so the
// rendered lines are identical across pages.
const YEAR_LAYER_CURRENT_PERIOD = {
  variant: "public-current-period-v1",
  observation: "2026-07-01T00:00:00+08:00",
  method: "sanming",
  status: "determined",
  period_index: 2,
  candidate_period_indices: [2],
  period_ganzhi: "辛巳",
  basis: "夹具依据：观察时间 2026-07-01，当期运定位为第 2 运。",
  scope: "夹具范围：区间定位保证，不给单点交运日期。",
};
const YEAR_LAYER_FLOW_BOUNDARY = {
  variant: "public-flow-boundary-v1",
  boundary_policy: "gregorian_lichun",
  calendar_provider: "fixture",
  rows: [
    {
      gregorian_lichun_year: 2026,
      start_inclusive: "2026-02-04T04:51:00+08:00",
      end_exclusive: "2027-02-04T04:40:00+08:00",
      ganzhi_in_interval: "丙午",
      year_stem: "丙",
      year_branch: "午",
      ten_god_relative_to_natal_day_stem: "偏印",
      boundary_precision: "exact",
      timezone: "Asia/Shanghai",
      calendar_provider: "fixture",
    },
  ],
};
const YEAR_LAYER_ANNUAL_XIYONG = {
  variant: "public-annual-xiyong-v1",
  status: "partial",
  implemented: ["tiaohou", "bingyao"],
  pending: ["fuyi", "pattern_yongshen"],
  pending_reason: "夹具未决原因：扶抑与格局用神体系未裁定。",
  flow_year: 2026,
  flow_references: {
    tiaohou: { flow_stem: "丙", flow_stem_in_tiaohou: true },
    bingyao: { flow_stem: "丙", flow_stem_in_bingyao: false },
    fuyi: { flow_stem: "丙" },
    pattern_yongshen: { flow_stem: "丙" },
  },
  rule_call_structure: "fixture",
  derivation: null,
  unified_verdict: null,
  scope: "夹具范围：存在性对照，不作统一喜用结论。",
};
const YEAR_LAYER_COMBINATION_SUMMARY = {
  variant: "public-combination-summary-v1",
  overall_effect: null,
  target_year: 2026,
  dayun: {
    current_period_index: 2,
    current_period_basis: "夹具依据：当期运为第 2 运。",
    current_period_basis_kind: "fixture",
    period_year_mapping: {},
    period_year_mapping_detail: {},
    sequence_completeness: "complete",
  },
  flow_year: {
    target_year: 2026,
    ganzhi: "丙午",
    stem: "丙",
    branch: "午",
    stem_ten_god: "偏印",
    boundary_check: { status: "within_interval" },
  },
  structural_relations: [],
  relation_summary: { total: 3, scope_counts: {} },
  effects: {
    overall_effect: null,
    conditional_effects: [],
    verdict_counts: {},
    cross_layer_efficacy: {
      status: "no_reviewed_rules",
      rules_registered: [],
      conditional_verdicts: [],
      abstain_gaps: [],
      note: "夹具：无已审跨层规则。",
    },
  },
  scope: "夹具范围：结构事实。",
  limitations: ["整体效力暂不可判。"],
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

async function switchToPro(page: Page) {
  await page.getByTestId("dual-layer-toggle").getByRole("tab", { name: "专业详解" }).click();
  await expect(page.getByTestId("dual-layer-toggle")).toHaveAttribute("data-mode", "pro");
}

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth + 1);
}

async function assertResultPublicClean(page: Page, selector: string) {
  // Visible text only (innerText), matching the established dual-layer
  // convention: collapsed professional sections stay in the DOM.
  const text = await page.locator(selector).evaluate((el) => (el as HTMLElement).innerText || "");
  expect(assertPublicModeClean(text)).toEqual([]);
}

// ---------------------------------------------------------------- career
const CAREER_STUB: any = {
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
    annual_reading: {
      headline: "丙午流年：印星当值",
      year_context: "流年天干丙为偏印，归入印星结构。",
      natal_context: "原局财星明见 1 处。",
      boundary: "只描述十神位置与流年干支的并列事实，不判定吉凶。",
      evidence_ids: ["E-C1"],
      natal_locations: [
        { pillar: "hour", layer: "visible_stem", stem: "癸", ten_god: "正财" },
        { pillar: "day", layer: "hidden_stem", stem: "甲", ten_god: "偏印" },
      ],
    },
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
    dayun_presentation: {
      role: { traditional_role: "male" },
      method_options: ["sanming", "shenfeng"],
      evidence: {
        composition_chain: ["夹具组合链：干支 → 十神 → 大运"],
        rules: ["夹具规则：三命通会大运口径"],
        sequence_disclosure: "夹具顺序说明：按交运区间排序。",
        validation: "夹具校验：首运区间已核对。",
      },
      methods: {
        sanming: { status: "resolved", direction: { label: "顺行", counting_target: "future_jie", counted_jie: { name: "小暑", at: "1990-07-07" } }, notices: [], entries: [{ period_index: 1, ganzhi: "庚辰", stem_ten_god: "食神", state: "interval", start_interval: { earliest: "1990-06-15", latest: "2000-06-15" }, hidden_stems: [{ stem: "乙", ten_god: "正官" }] }] },
        shenfeng: { status: "resolved", direction: { label: "顺行", counting_target: "future_jie", counted_jie: { name: "小暑", at: "1990-07-07" } }, notices: [], entries: [{ period_index: 1, ganzhi: "庚辰", stem_ten_god: "食神", state: "interval", start_interval: { earliest: "1990-06-15", latest: "2000-06-15" } }] },
      },
      scope: "只呈现首运交运区间。",
      limitations: ["起运岁数不折算。"],
    },
    career_presentation: {
      variant: "career-presentation-v1",
      sections: [
        {
          id: "natal_ten_gods", title: "原局十神位置", basis: "夹具依据：十神映射已审。", caliber: "reviewed",
          undecided_conditions: ["全盘旺衰暂不可判。"],
          content: {
            computed_relations: ["十神映射：日主戊，财星癸见于时干。", "藏干映射：日支寅藏甲丙戊。", "流年天干十神：丙为偏印。"],
            lifted_presentations: { strength: "not_judgeable", pattern: "not_provided", xiyong: "presented" },
          },
        },
        {
          id: "dayun_timeline", title: "大运 8 运时间线", basis: "夹具依据：大运口径已审。", caliber: "reviewed",
          undecided_conditions: ["起运岁数不折算。"],
          content: { periods: 8 },
        },
        {
          id: "natal_luck_linkage", title: "原局与大运流年的关联", basis: "夹具依据：跨层效力未审。", caliber: "reviewed",
          undecided_conditions: ["跨层效力暂不可判。"],
          content: {
            overall_effect: null,
            conditional_count: 12,
            conditional_carried: 12,
            counts_by_verdict: { conditional: 12 },
            conditional_conclusions: [
              { verdict: "conditional", side: "wealth", stem: "癸", ten_god: "正财", reason: "条件结论正文-01：若时干癸财星得生，则记一条条件结论，不作效力断言。" },
              { verdict: "conditional", side: "wealth", stem: "癸", ten_god: "正财", reason: "条件结论正文-02：若流年丙火生土，则记一条条件结论，不作效力断言。" },
              { verdict: "conditional", side: "authority", stem: "乙", ten_god: "正官", reason: "条件结论正文-03：若藏干乙木透出，则记一条条件结论，不作效力断言。" },
              { verdict: "conditional", side: "output", stem: "庚", ten_god: "食神", reason: "条件结论正文-04：若年干庚金得用，则记一条条件结论，不作效力断言。" },
              { verdict: "conditional", side: "resource", stem: "丙", ten_god: "偏印", reason: "条件结论正文-05：若流年丙火当值，则记一条条件结论，不作效力断言。" },
              { verdict: "conditional", side: "peers", stem: "己", ten_god: "劫财", reason: "条件结论正文-06：若月干己土并列，则记一条条件结论，不作效力断言。" },
              { verdict: "conditional", side: "wealth", stem: "癸", ten_god: "正财", reason: "条件结论正文-07：若时支亥水藏甲，则记一条条件结论，不作效力断言。" },
              { verdict: "conditional", side: "authority", stem: "乙", ten_god: "正官", reason: "条件结论正文-08：若大运庚辰当值，则记一条条件结论，不作效力断言。" },
              { verdict: "conditional", side: "output", stem: "庚", ten_god: "食神", reason: "条件结论正文-09：若月支卯木藏乙，则记一条条件结论，不作效力断言。" },
              { verdict: "conditional", side: "resource", stem: "丙", ten_god: "偏印", reason: "条件结论正文-10：若日支寅木藏丙，则记一条条件结论，不作效力断言。" },
              { verdict: "conditional", side: "peers", stem: "戊", ten_god: "比肩", reason: "条件结论正文-11：若日主戊土自坐寅木，则记一条条件结论，不作效力断言。" },
              { verdict: "conditional", side: "wealth", stem: "癸", ten_god: "正财", reason: "条件结论正文-12：跨层效力未裁定（TJ-017.2），本条只记存在性事实，不作效力断言。" },
            ],
            total_relations: 12,
            abstain_gaps: ["跨层效力无已审规则"],
            efficacy_status: "not_judgeable",
            // E0434: the year-layer facts (R8/R11) carried by the
            // linkage section content; the page prefers these over
            // the result-level copies below.
            annual_xiyong: YEAR_LAYER_ANNUAL_XIYONG,
            flow_boundary: YEAR_LAYER_FLOW_BOUNDARY,
            current_period: YEAR_LAYER_CURRENT_PERIOD,
          },
        },
        {
          id: "grounded_boundaries", title: "不能下的结论", basis: "夹具依据：边界清单已审。", caliber: "reviewed",
          undecided_conditions: [],
          content: {
            not_claimed: [
              "不预测收入、财富多少、升职、跳槽或投资结果。",
              "不输出事业指数、财运指数或任何分数。",
              "不推荐行业、职业方向或具体岗位。",
              "六爻事业官职用神映射未获批，不作问占口径呈现。",
              "不判定大运、流年对原局的实际作用效力（无已审跨层效力规则）。",
              "不判定流年喜用（无已审流年喜用推演规则）。",
            ],
          },
        },
      ],
      scope_statement: "本呈现只转述本次计算已经算出的结构事实。",
      limitations: ["只描述目标干支年相对日主的十神，不等同于年度运势。"],
    },
    // E0434: the same year-layer facts at result level (the fallback
    // source when the linkage section does not carry them).
    current_period: YEAR_LAYER_CURRENT_PERIOD,
    flow_boundary: YEAR_LAYER_FLOW_BOUNDARY,
    annual_xiyong: YEAR_LAYER_ANNUAL_XIYONG,
  },
  rule_matches: [],
  trace: [
    { step: "十神位置统计", facts: [{ label: "财星明见", value: "1 处" }, { label: "比劫明见", value: "2 处" }] },
    { step: "大运首运", rule_id: "R-C1", facts: [{ label: "首运干支", value: "庚辰" }] },
  ],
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

test.describe("career presentation layer (TJ-031.24)", () => {
  test.beforeEach(async ({ page }) => {
    await page.route("**/api/v1/scenarios/public", async (route) => {
      await route.fulfill({ status: 200, json: CAREER_STUB });
    });
  });

  test("linkage conclusions render verbatim in pro, count only in public; section 四 reads backend not_claimed", async ({ page }) => {
    await stubAiNotEnabled(page);
    await submitCareer(page);
    // Mass mode: only the count, never a conclusion body.
    await expect(page.locator(".career-result")).toContainText("条件结论（只记存在性事实，不是效力断言）：12 条。");
    await expect(page.locator(".career-result")).not.toContainText("条件结论正文-01");
    // Backend-only boundary item (absent from the old hand-written list).
    await expect(page.locator(".career-result")).toContainText("不判定大运、流年对原局的实际作用效力（无已审跨层效力规则）。");
    await expect(page.locator(".career-result")).toContainText("不判定流年喜用（无已审流年喜用推演规则）。");
    // Computed-but-unshown fields.
    await expect(page.locator(".career-result")).toContainText("十神映射：日主戊，财星癸见于时干。");
    await expect(page.locator(".career-result")).toContainText("藏干映射：日支寅藏甲丙戊。");
    await expect(page.locator(".career-result")).toContainText("时柱");
    await expect(page.locator(".career-result")).toContainText("癸 · 正财");
    // E0434: the timeline's "当前大运" uses the backend current-period
    // location (第 2 运 辛巳), not the old first-period fallback.
    await expect(page.locator(".career-result")).toContainText("第 2 运 辛巳");
    await assertResultPublicClean(page, ".career-result");

    await switchToPro(page);
    await expect(page.locator(".career-result")).toContainText("条件结论正文-01");
    await expect(page.locator(".career-result")).toContainText("条件结论正文-12");
    await expect(page.locator(".career-result")).toContainText("条件结论正文-12：跨层效力未裁定");
    // TJ-031.43: internal task numbers never render, even in pro mode.
    await expect(page.locator(".career-result")).not.toContainText("TJ-017.2");
    // Trace facts render in pro.
    await expect(page.locator(".career-result")).toContainText("财星明见");
    await expect(page.locator(".career-result")).toContainText("首运干支");
    // E0434: the year-layer section (linkage-section source).
    await expect(page.locator(".career-result")).toContainText("年度层事实");
    await expect(page.locator(".career-result")).toContainText("调候：流年天干 丙 在原局参照里");
    await expect(page.locator(".career-result")).toContainText("病药：流年天干 丙 不在原局参照里");
    await expect(page.locator(".career-result")).toContainText("未决：扶抑、格局用神。夹具未决原因：扶抑与格局用神体系未裁定。");
    await expect(page.locator(".career-result")).toContainText("2026 年立春区间：2026-02-04 至 2027-02-04，干支 丙午。");
    await expect(page.locator(".career-result")).toContainText("夹具依据：观察时间 2026-07-01，当期运定位为第 2 运。");
  });

  test("dayun evidence / method options / role render; 390px no overflow", async ({ page }) => {
    await stubAiNotEnabled(page);
    await submitCareer(page);
    await switchToPro(page);
    await expect(page.locator(".career-result")).toContainText("夹具组合链：干支 → 十神 → 大运");
    await expect(page.locator(".career-result")).toContainText("夹具校验：首运区间已核对。");
    await page.setViewportSize({ width: 390, height: 844 });
    await expectNoHorizontalOverflow(page);
  });
});

// ---------------------------------------------------------------- romance
const ROMANCE_STUB: any = {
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
    target_year: {
      year: 2026, ganzhi: "丙午", stem: "丙", branch: "午",
      year_boundary: "solar-term year; reference date fixed to July 1 for stable annual branch selection",
    },
    spouse_palace_year_relations: {
      natal_day_branch: "寅",
      target_year_branch: "午",
      // The backend checks one day-branch pair, not three rule families.
      // 寅/午 is not an admitted 六合/六害/六冲 pair; no synthetic hit.
      pairs_checked: 1,
      interpretation_allowed: false,
      relations: [],
    },
    spouse_star_year_pairing: null,
    romance_presentation: {
      variant: "romance-presentation-v1",
      sections: [
        {
          id: "peach_blossom_spouse_star_palace", title: "咸池查表", summary: "夹具咸池摘要：年支目标酉，日支目标卯，原局月柱命中。",
          facts: [{ label: "年支咸池目标", value: "酉" }, { label: "日支咸池目标", value: "卯" }],
          basis: "夹具依据：咸池查表已审。", basis_rules: ["夹具规则 R-咸池"],
          undecided: [{ item: "咸池是否发动", reason: "查表只给目标支，不判定发动。" }],
        },
        {
          id: "natal_marriage_structure", title: "夫妻宫与流年地支", summary: "夹具夫妻宫摘要：日支寅与流年午本版未命中。",
          facts: [{ label: "日支", value: "寅" }, { label: "流年地支", value: "午" }],
          basis: "夹具依据：六合规则已审。", basis_rules: [],
          undecided: [],
        },
        {
          id: "dayun_liunian_linkage", title: "流年咸池激活", summary: "夹具激活摘要：年支、日支起查均未命中。",
          facts: [],
          basis: "夹具依据：激活判定已审。", basis_rules: [],
          undecided: [{ item: "激活是否等于事件", reason: "激活只是查表命中，不等于事件发生。" }],
        },
      ],
      scope_statement: "本呈现只观察已审结构关系。",
      limitations: ["只观察日支位置与流年地支的六合、六害、六冲；无关系命中不代表婚恋缺失，不判断合化、婚期或吉凶。"],
    },
  },
  rule_matches: [],
  trace: [{ step: "咸池查表", facts: [{ label: "年支目标", value: "酉" }] }],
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

test.describe("romance presentation layer (TJ-031.24)", () => {
  test.beforeEach(async ({ page }) => {
    await page.route("**/api/v1/scenarios/public", async (route) => {
      await route.fulfill({ status: 200, json: ROMANCE_STUB });
    });
  });

  test("year_boundary verbatim + pairs_checked from backend + presentation summaries", async ({ page }) => {
    await stubAiNotEnabled(page);
    await submitRomance(page);
    await expect(page.locator(".romance-result")).toContainText(
      "solar-term year; reference date fixed to July 1 for stable annual branch selection",
    );
    await expect(page.locator(".romance-result")).not.toContainText("参考日固定为 7 月 1 日");
    await expect(page.getByLabel("日支与流年地支关系",{exact:true})).toContainText("已核对 1 组");
    await expect(page.getByLabel("日支与流年地支关系",{exact:true})).toContainText("当前未命中本版已审核");
    await expect(page.locator(".romance-result")).not.toContainText("已核对 3 组");
    await expect(page.locator(".romance-result")).toContainText("夹具咸池摘要：年支目标酉，日支目标卯，原局月柱命中。");
    await expect(page.locator(".romance-result")).toContainText("夹具夫妻宫摘要：日支寅与流年午本版未命中。");
    await assertResultPublicClean(page, ".romance-result");
    await page.setViewportSize({ width: 390, height: 844 });
    await expectNoHorizontalOverflow(page);
  });
});

// ---------------------------------------------------------------- compatibility
const COMPAT_PILLARS = [
  { name: "year", ganzhi: "庚辰", stem: { value: "庚", ten_god: "食神" }, branch: { value: "辰" } },
  { name: "month", ganzhi: "己卯", stem: { value: "己", ten_god: "劫财" }, branch: { value: "卯" } },
  { name: "day", ganzhi: "戊寅", stem: { value: "戊", ten_god: "比肩" }, branch: { value: "寅" } },
  { name: "hour", ganzhi: "癸亥", stem: { value: "癸", ten_god: "正财" }, branch: { value: "亥" } },
];

function compatPerson(dayMaster: string) {
  return {
    pillars: COMPAT_PILLARS,
    day_master: { stem: dayMaster, element: "土" },
    natal_triple_harmonies: [],
  };
}

const COMPAT_STUB: any = {
  scenario_id: "compatibility",
  status: "production_limited",
  public_release: false,
  deterministic: true,
  result: {
    release_scope: "two_person_structure_only",
    person_a: compatPerson("戊"),
    person_b: compatPerson("甲"),
    day_master_relations: {
      person_a_to_b: [{ ten_god: "正财", stem: "癸" }],
      person_b_to_a: [{ ten_god: "偏印", stem: "丙" }],
    },
    reviewed_cross_relations: {
      day_master_five_combination: { status: "not_matched", reason: "夹具：日主未合化。" },
      spouse_palace_relation: { status: "presented", relation_type: "six_harmony" },
    },
    xianchi_cross_matches: { matches: [] },
    cross_relation_matrix: {
      hits: [{ rule_id: "R01", description: "夹具交叉命中：寅午合火。" }],
      summary: "夹具矩阵摘要：共 1 条交叉命中。",
      tier_policy: "夹具分层口径：只呈现已审命中。",
    },
    relation_evidence_matrix: [
      { derived_from_rule_ids: ["fixture-rule-1"], summary: "夹具证据矩阵。" },
    ],
    compatibility_presentation: {
      variant: "compatibility-presentation-v1",
      sections: [
        {
          id: "charts", title: "双方四柱", basis: "夹具依据：四柱已算。", caliber: "reviewed",
          undecided_conditions: [],
          facts: {
            person_a: { pillars: COMPAT_PILLARS, day_master: { stem: "戊", element: "土" } },
            person_b: { pillars: COMPAT_PILLARS, day_master: { stem: "甲", element: "木" } },
          },
        },
        {
          id: "relations", title: "双方结构关系", basis: "夹具依据：关系已审。", caliber: "reviewed",
          undecided_conditions: ["地支刑未评估：刑表已登记为研究级事实，刑的效力未裁定，本页不作任何刑相关结论。"],
          facts: {
            mutual_ten_gods: { person_a_to_b: [{ ten_god: "正财" }], person_b_to_a: [{ ten_god: "偏印" }] },
            day_master_five_combination: { status: "not_matched", reason: "夹具：日主未合化。" },
            spouse_palace_day_branch_relation: { status: "presented", relation_type: "six_harmony" },
            xianchi_cross_matches: { matches: [] },
            natal_triple_harmonies: { person_a: [], person_b: [] },
            natal_relations: {
              person_a: {
                stem_five_combinations: [{ stems: "甲己", result: "合土" }],
                branch_six_harmonies: [{ branches: "寅午", result: "合火" }],
                branch_six_harms: [],
                branch_six_clashes: [{ branches: "寅申", result: "相冲" }],
              },
              person_b: {
                stem_five_combinations: [],
                branch_six_harmonies: [{ branches: "寅午", result: "合火" }],
                branch_six_harms: [],
                branch_six_clashes: [],
              },
            },
            cross_pillar_relation_matrix: {
              hits: [{ rule_id: "R01", description: "夹具交叉命中：寅午合火。" }],
              summary: "夹具矩阵摘要：共 1 条交叉命中。",
              tier_policy: "夹具分层口径：只呈现已审命中。",
            },
            punishment: { status: "not_evaluated", reason: "刑表已登记为研究级事实（来源：《三命通会》卷二《论三刑》）；刑的效力未裁定，本页不作任何刑相关结论。" },
          },
        },
        {
          id: "patterns_and_xiyong", title: "双方格局与喜用", basis: "夹具依据：格局与喜用已审。", caliber: "reviewed",
          undecided_conditions: ["统一裁决弃判。"],
          facts: {
            person_a: {
              strength: { status: "presented", day_master: "戊", month_branch: "卯", predicate_id: "strong_predicate", classification: "strong", rule_registration: "registered" },
              pattern: { status: "not_judgeable", reason: "pattern_not_in_yin_month", day_master: "戊" },
              xiyong: {
                blocks: {
                  tiaohou: { system: "tiaohou", source_label: "《穷通宝鉴》", state: "presented", lines: ["夹具调候：庚为先。"] },
                  bingyao: { system: "bingyao", source_label: "《神峰通考》", state: "presented", lines: ["夹具病药：所论之神为财。"] },
                },
                relations: [],
                relations_closing_line: "各体系陈述并列呈现，系统不作统一裁定。",
                unified_verdict: null,
              },
            },
            person_b: {
              strength: { status: "not_judgeable", reason: "no_predicate_matched", day_master: "甲" },
              pattern: { status: "not_judgeable", reason: "pattern_not_in_yin_month", day_master: "甲" },
              xiyong: {
                blocks: {
                  tiaohou: { system: "tiaohou", source_label: "《穷通宝鉴》", state: "presented", lines: ["夹具调候：甲木参天。"] },
                  bingyao: { system: "bingyao", source_label: "《神峰通考》", state: "presented", lines: ["夹具病药：所论之神为官。"] },
                },
                relations: [],
                relations_closing_line: "各体系陈述并列呈现，系统不作统一裁定。",
                unified_verdict: null,
              },
            },
            relations_between_persons: { unified_verdict: null, note: "两人取用体系各自并列，不作统一裁决。" },
          },
        },
        {
          id: "dayun", title: "双方大运 · 只看首运", basis: "夹具依据：大运已审。", caliber: "reviewed",
          undecided_conditions: ["第 2–8 运在本页未展开。"],
          facts: {
            person_a: {
              status: "presented",
              methods: {
                sanming: { method: "sanming", status: "converted", direction: { value: "forward", label: "顺行", counting_target: "future_jie", counted_jie: { name: "小暑", at: "1990-07-07" } }, notices: [], entries: [{ period_index: 1, ganzhi: "庚辰", ten_god_relative_to_natal_day_stem: "食神", state: "interval", start_interval: { earliest: "1990-06-15T12:00:00+08:00", latest: "2000-06-15T12:00:00+08:00", max_inclusive: false } }] },
                shenfeng: { method: "shenfeng", status: "converted", direction: { value: "forward", label: "顺行", counting_target: "future_jie", counted_jie: { name: "小暑", at: "1990-07-07" } }, notices: [], entries: [{ period_index: 1, ganzhi: "庚辰", ten_god_relative_to_natal_day_stem: "食神", state: "interval", start_interval: { earliest: "1990-06-15T12:00:00+08:00", latest: "2000-06-15T12:00:00+08:00", max_inclusive: false } }] },
              },
            },
            person_b: {
              status: "presented",
              methods: {
                sanming: { method: "sanming", status: "converted", direction: { value: "forward", label: "顺行", counting_target: "future_jie", counted_jie: { name: "小暑", at: "1990-07-07" } }, notices: [], entries: [{ period_index: 1, ganzhi: "壬午", ten_god_relative_to_natal_day_stem: "偏印", state: "interval", start_interval: { earliest: "1992-03-20T12:00:00+08:00", latest: "2002-03-20T12:00:00+08:00", max_inclusive: false } }] },
                shenfeng: { method: "shenfeng", status: "converted", direction: { value: "forward", label: "顺行", counting_target: "future_jie", counted_jie: { name: "小暑", at: "1990-07-07" } }, notices: [], entries: [{ period_index: 1, ganzhi: "壬午", ten_god_relative_to_natal_day_stem: "偏印", state: "interval", start_interval: { earliest: "1992-03-20T12:00:00+08:00", latest: "2002-03-20T12:00:00+08:00", max_inclusive: false } }] },
              },
            },
            periods_opened: "first_only",
            periods_2_to_8: "not_opened_in_this_scene: D7 undecided",
          },
        },
        {
          id: "inference_boundary", title: "推断边界", basis: "夹具依据：边界已审。", caliber: "reviewed",
          undecided_conditions: ["合盘不判断婚期与吉凶。"],
          facts: {},
        },
      ],
      scope_statement: "本呈现只转述双人已算结构事实。",
      limitations: ["合盘不判断婚期、吉凶与现实关系结果。"],
    },
  },
  rule_matches: [{ rule_id: "fixture-rule-1" }],
  trace: [
    { step: "双人结构计算", facts: [{ label: "交叉命中", value: "1 条" }] },
    { step: "四柱核对", rule_id: "R01" },
  ],
  evidence: {
    ev1: { classic_title: "夹具书目", original_text: "夹具引文：子午相冲。", evidence_level: "夹具" },
  },
  warnings: [],
  limitations: ["合盘不判断婚期、吉凶与现实关系结果。"],
};

test.describe("compatibility presentation layer (TJ-031.24)", () => {
  test("zero extra bazi-profile requests; patterns + first dayun from presentation; natal relations in pro", async ({ page }) => {
    const interpretCalls = await stubAiNotEnabled(page);
    const baziProfileRequests: string[] = [];
    await page.route("**/api/v1/scenarios/public", async (route) => {
      const body = route.request().postDataJSON() as { scenario_id?: string };
      if (body?.scenario_id === "bazi-profile") {
        baziProfileRequests.push(route.request().url());
        return route.abort();
      }
      if (body?.scenario_id === "compatibility") {
        return route.fulfill({ status: 200, json: COMPAT_STUB });
      }
      return route.abort();
    });
    await page.goto("/compatibility-structure");
    await page.getByRole("button", { name: "填入双人示例" }).click();
    await page.getByRole("button", { name: "生成双人结构" }).click();
    await expect(page.locator(".compat-result, .compatibility-result")).toBeVisible();
    expect(baziProfileRequests, "compatibility must not re-request bazi-profile").toEqual([]);
    expect(interpretCalls).toEqual([]);

    // Patterns + first dayun now come from compatibility_presentation.
    await expect(page.locator("body")).toContainText("夹具调候：庚为先。");
    await expect(page.locator("body")).toContainText("第 1 运 庚辰");
    await expect(page.locator("body")).toContainText("第 1 运 壬午");
    // E0434: this response carries no target year, so no combination
    // summaries are presented — the honest absence line shows.
    await expect(page.locator("body")).toContainText("本次调用未传入目标年，因此不呈现组合摘要。");
    await assertResultPublicClean(page, "body");

    await switchToPro(page);
    // relations_between_persons.note is a dict fact: pro layer only.
    await expect(page.locator("body")).toContainText("两人取用体系各自并列，不作统一裁决。");
    // Natal-relations four tables (pro layer: raw relation records).
    await expect(page.locator("body")).toContainText("甲己");
    await expect(page.locator("body")).toContainText("寅申");
    await expect(page.locator("body")).toContainText("夹具矩阵摘要：共 1 条交叉命中。");
    await expect(page.locator("body")).toContainText("交叉命中");
    await page.setViewportSize({ width: 390, height: 844 });
    await expectNoHorizontalOverflow(page);
  });

  test("combination summaries render per person when the response carries them", async ({ page }) => {
    await stubAiNotEnabled(page);
    const stub = JSON.parse(JSON.stringify(COMPAT_STUB));
    stub.result.combination_summaries = {
      person_a: YEAR_LAYER_COMBINATION_SUMMARY,
      person_b: YEAR_LAYER_COMBINATION_SUMMARY,
    };
    await page.route("**/api/v1/scenarios/public", async (route) => {
      const body = route.request().postDataJSON() as { scenario_id?: string };
      if (body?.scenario_id === "compatibility") {
        return route.fulfill({ status: 200, json: stub });
      }
      return route.abort();
    });
    await page.goto("/compatibility-structure");
    await page.getByRole("button", { name: "填入双人示例" }).click();
    await page.getByRole("button", { name: "生成双人结构" }).click();
    await expect(page.locator(".compat-result, .compatibility-result")).toBeVisible();
    await expect(page.locator("body")).toContainText("每人组合摘要");
    await expect(page.locator("body")).toContainText("2026 年组合摘要：结构关系 3 条，流年 丙午");
    await expect(page.locator("body")).toContainText("当期大运第 2 运");
    await expect(page.locator("body")).not.toContainText("本次调用未传入目标年，因此不呈现组合摘要。");
    await assertResultPublicClean(page, "body");
  });
});

// ---------------------------------------------------------------- bazi
async function stubBaziApis(page: Page) {
  await page.route("**/api/v1/public/execute", async (route) => {
    await route.fulfill({ status: 200, json: BAZI_RESEARCH_DOMAIN });
  });
  await page.route("**/api/v1/scenarios/public", async (route) => {
    const body = route.request().postDataJSON() as { scenario_id?: string };
    if (body?.scenario_id === "true-solar") {
      await route.fulfill({ status: 200, json: TRUE_SOLAR });
      return;
    }
    // E0434: the scenario envelope carries the year layer for the
    // shared selected year (2026 in a fresh context).
    const scenario = JSON.parse(JSON.stringify(BAZI_RESEARCH_SCENARIO));
    scenario.result.combination_summary = YEAR_LAYER_COMBINATION_SUMMARY;
    scenario.result.current_period = YEAR_LAYER_CURRENT_PERIOD;
    scenario.result.flow_boundary = YEAR_LAYER_FLOW_BOUNDARY;
    await route.fulfill({ status: 200, json: scenario });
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

test.describe("bazi presentation layer (TJ-031.24)", () => {
  test("conclusion card leads mass view; profile_presentation sections render in pro", async ({ page }) => {
    await stubAiNotEnabled(page);
    await stubBaziApis(page);
    const baziProfileInputs: Array<Record<string, unknown>> = [];
    page.on("request", (request) => {
      if (!request.url().includes("/api/v1/scenarios/public")) return;
      try {
        const body = request.postDataJSON() as { scenario_id?: string; input?: Record<string, unknown> };
        if (body?.scenario_id === "bazi-profile") baziProfileInputs.push(body.input ?? {});
      } catch {
        // Non-JSON body: not a scenario call we track.
      }
    });
    await submitBazi(page);
    const scenario: any = BAZI_RESEARCH_SCENARIO;
    const pres = scenario.result?.profile_presentation;
    expect(pres, "tj0427 fixture must carry profile_presentation").toBeTruthy();
    const firstSection = pres.sections.find((s: any) => s.id !== "fuyi_research");
    expect(firstSection).toBeTruthy();
    // Conclusion card: first section title + its summary/first line.
    await expect(page.locator(".bazi-live-result")).toContainText(firstSection.title);
    // E0434: the scenario request carries the shared selected year,
    // and the timeline's "当前大运" uses the backend location (the
    // fixture carries no dayun_presentation at all).
    expect(baziProfileInputs.length).toBeGreaterThan(0);
    expect(baziProfileInputs[0].target_year).toBe(2026);
    await expect(page.locator(".bazi-live-result")).toContainText("第 2 运 辛巳");
    await assertResultPublicClean(page, ".bazi-live-result");
    await switchToPro(page);
    for (const section of pres.sections.filter((s: any) => s.id !== "fuyi_research")) {
      await expect(page.locator(".bazi-live-result")).toContainText(section.title);
    }
    // E0434: the year-layer section for the selected year.
    await expect(page.locator(".bazi-live-result")).toContainText("流年层");
    await expect(page.locator(".bazi-live-result")).toContainText("2026 年组合摘要：结构关系 3 条，流年 丙午");
    await expect(page.locator(".bazi-live-result")).toContainText("当期大运第 2 运");
    await expect(page.locator(".bazi-live-result")).toContainText("整体效力暂不可判");
    await expect(page.locator(".bazi-live-result")).toContainText("2026 年立春区间：2026-02-04 至 2027-02-04，干支 丙午。");
    await page.setViewportSize({ width: 390, height: 844 });
    await expectNoHorizontalOverflow(page);
  });
});

// ---------------------------------------------------------------- fortune pages
function fortuneRoute(page: Page, overrides: Record<string, any>) {
  return page.route("**/api/v1/scenarios/public", async (route) => {
    const body = route.request().postDataJSON() as { scenario_id?: string };
    const base = FORTUNE[body?.scenario_id ?? ""];
    if (!base) return route.abort();
    const merged = JSON.parse(JSON.stringify(base));
    const patch = overrides[body.scenario_id as string];
    if (patch) Object.assign(merged.result, patch);
    await route.fulfill({ status: 200, json: merged });
  });
}

test.describe("daily / yearly / weekly presentation layer (TJ-031.24)", () => {
  test("daily: natal pillars with palace labels; trace facts in pro", async ({ page }) => {
    await stubAiNotEnabled(page);
    const daily = JSON.parse(JSON.stringify(FORTUNE.daily));
    const pillars = daily.result.natal?.pillars || [];
    expect(pillars.length).toBe(4);
    // The recorded fixture's trace steps carry no facts; attach a
    // fixture fact so the trace-facts rendering is actually exercised.
    if (Array.isArray(daily.trace) && daily.trace.length) {
      daily.trace[0] = { ...daily.trace[0], facts: [{ label: "夹具事实", value: "夹具值" }] };
    }
    await page.route("**/api/v1/scenarios/public", async (route) => {
      const body = route.request().postDataJSON() as { scenario_id?: string; input?: { target_date?: string } };
      if (body?.scenario_id === "daily") {
        expect(body.input?.target_date).toBe(daily.result.target_day.date);
        return route.fulfill({ status: 200, json: daily });
      }
      return route.abort();
    });
    await page.goto("/daily-structure");
    await page.getByRole("button", { name: "填入示例" }).click();
    await page.getByLabel("查看日期").fill(daily.result.target_day.date);
    await page.locator('form button[type="submit"]').click();
    await expect(page.getByTestId("core-interpretation")).toBeVisible();
    for (const pillar of pillars) {
      await expect(page.getByTestId("core-interpretation")).toContainText(pillar.ganzhi);
    }
    await expect(page.locator("body")).toContainText("年柱");
    await expect(page.locator("body")).toContainText("日柱");
    await assertResultPublicClean(page, "body");
    await switchToPro(page);
    await expect(page.locator("body")).toContainText("夹具事实");
    await expect(page.locator("body")).toContainText("夹具值");
  });

  test("yearly: direct dayun sub-function call from this page; backend year layer renders", async ({ page }) => {
    await stubAiNotEnabled(page);
    const yearly = JSON.parse(JSON.stringify(FORTUNE.yearly));
    // E0434: the yearly response carries NO dayun_presentation (its
    // contract still rejects traditional_role) — it carries the
    // backend year layer instead (current period + Li Chun row).
    expect(yearly.result.dayun_presentation).toBeUndefined();
    yearly.result.current_period = YEAR_LAYER_CURRENT_PERIOD;
    yearly.result.flow_boundary = YEAR_LAYER_FLOW_BOUNDARY;
    yearly.trace = [
      ...(yearly.trace || []),
      { step: "年度大运定位", facts: [{ label: "年度首运", value: "庚辰" }] },
    ];
    const dayunEnvelope = {
      scenario_id: "dayun",
      status: "production",
      public_release: true,
      deterministic: true,
      result: {
        release_scope: "dayun_presentation_only",
        dayun_presentation: {
          role: { traditional_role: "male" },
          method_options: ["sanming", "shenfeng"],
          evidence: {
            composition_chain: ["夹具年度组合链：干支 → 十神 → 大运"],
            rules: ["夹具规则：三命通会大运口径"],
            sequence_disclosure: "夹具顺序说明：按交运区间排序。",
            validation: "夹具校验：年度首运区间已核对。",
          },
          methods: {
            sanming: {
              status: "resolved",
              direction: { label: "顺行", counting_target: "future_jie", counted_jie: { name: "小暑", at: "1990-07-07" } },
              notices: [],
              entries: [
                { period_index: 1, ganzhi: "庚辰", ten_god_relative_to_natal_day_stem: "食神", state: "interval", start_interval: { earliest: "1990-06-15", latest: "2000-06-15" } },
                { period_index: 2, ganzhi: "辛巳", ten_god_relative_to_natal_day_stem: "食神", state: "interval", start_interval: { earliest: "2000-06-15", latest: "2010-06-15" } },
              ],
            },
            shenfeng: {
              status: "resolved",
              direction: { label: "顺行", counting_target: "future_jie", counted_jie: { name: "小暑", at: "1990-07-07" } },
              notices: [],
              entries: [
                { period_index: 1, ganzhi: "庚辰", ten_god_relative_to_natal_day_stem: "食神", state: "interval", start_interval: { earliest: "1990-06-15", latest: "2000-06-15" } },
                { period_index: 2, ganzhi: "辛巳", ten_god_relative_to_natal_day_stem: "食神", state: "interval", start_interval: { earliest: "2000-06-15", latest: "2010-06-15" } },
              ],
            },
          },
          scope: "只呈现首运交运区间。",
          limitations: ["起运岁数不折算。"],
        },
      },
      rule_matches: [],
      trace: [],
      evidence: {},
      warnings: [],
      limitations: ["起运岁数不折算。"],
    };
    const scenarioIds: string[] = [];
    await page.route("**/api/v1/scenarios/public", async (route) => {
      const body = route.request().postDataJSON() as { scenario_id?: string; input?: Record<string, unknown> };
      scenarioIds.push(body?.scenario_id ?? "");
      if (body?.scenario_id === "yearly") return route.fulfill({ status: 200, json: yearly });
      if (body?.scenario_id === "dayun") {
        // The role is sent explicitly with the direct call, never
        // defaulted or inferred.
        expect(body.input?.traditional_role).toBe("male");
        return route.fulfill({ status: 200, json: dayunEnvelope });
      }
      return route.abort();
    });
    // Fresh context: no bazi-profile visit, no session dayun cache.
    await page.goto("/yearly-structure");
    await page.getByRole("button", { name: "填入示例" }).click();
    await page.locator('form button[type="submit"]').click();
    await expect(page.getByTestId("core-interpretation")).toBeVisible();
    // Before any role is picked, the section says so honestly and
    // does not invent a location.
    await expect(page.locator(".yearly-dayun-location")).toContainText("尚未查看大运");
    await expect(page.locator(".yearly-dayun-location")).toContainText("请先在上方选择传统大运口径");
    // The backend year layer renders from the yearly result itself.
    await expect(page.locator(".yearly-dayun-location")).toContainText("后端当期运定位");
    await expect(page.locator(".yearly-dayun-location")).toContainText("2026 年立春区间：2026-02-04 至 2027-02-04，干支 丙午。");
    // Picking a role on THIS page fetches the dayun presentation
    // directly — no bazi-profile request, no session cache read.
    await page.locator(".yearly-dayun-location").getByRole("button", { name: "男", exact: true }).click();
    await expect(page.locator(".yearly-dayun-location")).toContainText("2026 年 · 第 2 运 辛巳");
    await expect(page.locator("body")).toContainText("处于第 2 运");
    expect(scenarioIds).toEqual(["yearly", "dayun"]);
    await switchToPro(page);
    await expect(page.locator("body")).toContainText("夹具年度组合链：干支 → 十神 → 大运");
    await expect(page.locator("body")).toContainText("夹具校验：年度首运区间已核对。");
    await expect(page.locator("body")).toContainText("年度首运");
  });

  test("weekly: day stem/branch + xianchi activation; trace facts in pro", async ({ page }) => {
    await stubAiNotEnabled(page);
    const weekly = JSON.parse(JSON.stringify(FORTUNE.weekly));
    const days = weekly.result.week?.days || [];
    expect(days.length).toBeGreaterThan(0);
    if (Array.isArray(weekly.trace) && weekly.trace.length) {
      weekly.trace[0] = { ...weekly.trace[0], facts: [{ label: "夹具事实", value: "夹具值" }] };
    }
    await page.route("**/api/v1/scenarios/public", async (route) => {
      const body = route.request().postDataJSON() as { scenario_id?: string };
      if (body?.scenario_id === "weekly") return route.fulfill({ status: 200, json: weekly });
      return route.abort();
    });
    await page.goto("/weekly-structure");
    await page.getByLabel("出生日期").fill("2000-01-07");
    await page.getByLabel("出生时间").fill("12:00");
    await page.getByLabel("本周参考日期").fill("2026-10-04");
    await page.getByRole("button", { name: "查看本周结构" }).click();
    await expect(page.getByTestId("core-interpretation")).toBeVisible();
    const first = days[0];
    await expect(page.locator("body")).toContainText(first.ganzhi);
    if (first.stem) await expect(page.locator("body")).toContainText(first.stem);
    if (first.branch) await expect(page.locator("body")).toContainText(first.branch);
    // Per-day xianchi activation targets are computed but unshown.
    const activation = first.xianchi_activation || {};
    const yearTarget = activation.year_branch_basis?.target_branch;
    const dayTarget = activation.day_branch_basis?.target_branch;
    expect(yearTarget).toBeTruthy();
    expect(dayTarget).toBeTruthy();
    await expect(page.locator("body")).toContainText(`咸池年支目标 ${yearTarget}`);
    await expect(page.locator("body")).toContainText(`咸池日支目标 ${dayTarget}`);
    await assertResultPublicClean(page, "body");
    await switchToPro(page);
    await expect(page.locator("body")).toContainText("夹具事实");
    await expect(page.locator("body")).toContainText("夹具值");
  });
});

// ---------------------------------------------------------------- life
const LIFE_STUB: any = {
  scenario_id: "life",
  status: "production_limited",
  public_release: false,
  deterministic: true,
  result: {
    release_scope: "deterministic_aggregate_only",
    profile: {
      day_master: { stem: "甲", element: "木" },
      pillars: [
        { name: "year", ganzhi: "庚辰", stem: { value: "庚" }, branch: { value: "辰" } },
        { name: "month", ganzhi: "丁丑", stem: { value: "丁" }, branch: { value: "丑" } },
        { name: "day", ganzhi: "甲子", stem: { value: "甲" }, branch: { value: "子" } },
        { name: "hour", ganzhi: "庚午", stem: { value: "庚" }, branch: { value: "午" } },
      ],
      strength_context: {
        reading: "夹具旺衰语境：日主甲木生于丑月，未命中已审强弱形态。",
        boundary: "全盘旺衰暂不可判；未命中不等于弱。",
        month_branch: "丑",
        month_hidden_stems: ["己", "癸", "辛"],
        root_candidates: ["子"],
        hidden_to_visible: [],
        classification: "unresolved",
        evidence_ids: ["ev1"],
        source_rule_ids: ["fixture-rule-1"],
      },
    },
    target_year: 2026,
    integrated_reading: {
      headline: "2026年：日主甲木，流年丙午，食神当值。",
      foundation: "夹具综合：命盘因素一句话。",
      career: "夹具综合：事业财运一句话。",
      romance: "夹具综合：桃花与夫妻宫一句话。",
      cross_rule: "夹具跨规则一致性：各路结论同源，并非两份独立证据。",
      dayun: "夹具：大运与旺衰仍未裁定。",
      boundary: "夹具边界：不推断吉凶。",
      evidence_ids: ["ev1"],
    },
    integration_provenance: {
      all_natal_charts_identical: true,
      all_target_years_identical: true,
    },
    cross_rule_audit: {
      reading: "夹具跨规则核对：四线共用同一份出生资料与 2026 年，年度与桃花在夫妻宫关系上一致。",
      shared_pair_count: 4,
      yearly_and_romance_agree: true,
      independent_confirmations: ["夫妻宫六合"],
      evidence_ids: ["ev1"],
      source_rule_ids: ["fixture-rule-1"],
    },
    condition_markers: [
      {
        dimension: "strength",
        label: "旺衰",
        condition: "未命中已审强弱形态",
        statement: "全盘旺衰暂不可判。",
        reason: "夹具原因：八个局部形态条件均未命中。",
        reason_category: "no_predicate_matched",
        scope: "profile",
        exit_text: "不作强弱结论。",
        basis: "夹具依据：旺衰谓词登记表。",
        evidence_ids: ["ev1"],
      },
    ],
    yearly: { ganzhi: "丙午", stem_ten_god: "食神", target_year: { year: 2026, ganzhi: "丙午", stem: "丙", stem_ten_god: "食神" } },
    romance: { target_year: { year: 2026 }, spouse_palace_relation: "six_harmony" },
    career: { target_year: { year: 2026 }, structure_group_label: "印星" },
    life_presentation: null,
    dayun_presentation: null,
    // E0434: the year-layer facts at result level only (the fallback
    // path: life_presentation is null, so no linkage section carries
    // them).
    current_period: YEAR_LAYER_CURRENT_PERIOD,
    flow_boundary: YEAR_LAYER_FLOW_BOUNDARY,
    annual_xiyong: YEAR_LAYER_ANNUAL_XIYONG,
  },
  rule_matches: [{ rule_id: "fixture-rule-1" }],
  trace: [
    { scenario_section: "profile", step: "夹具总览核对", facts: [{ label: "共用资料对数", value: "4 对" }] },
    { scenario_section: "yearly", step: "夹具年度核对" },
  ],
  evidence: {
    ev1: { classic_title: "夹具书目", original_text: "夹具引文：子午相冲。", evidence_level: "夹具" },
  },
  warnings: [],
  limitations: [
    "正缘、收入、健康和事件应期等尚未通过完整规则与证据校验的内容不会在这里补写。",
    "旺衰、喜用、格局的呈现仅限已审局部事实。",
  ],
};

test.describe("life presentation layer (TJ-031.24)", () => {
  test("cross_rule_audit + marker basis/evidence_ids render in pro; single public boundary", async ({ page }) => {
    await stubAiNotEnabled(page);
    await page.route("**/api/v1/scenarios/public", async (route) => {
      const body = route.request().postDataJSON() as { scenario_id?: string };
      if (body?.scenario_id === "life") return route.fulfill({ status: 200, json: LIFE_STUB });
      return route.abort();
    });
    await page.goto("/life-overview");
    await page.getByRole("button", { name: "填入示例", exact: true }).click();
    await page.getByLabel("观察年份").fill("2026");
    await page.locator(".life-submit").click();
    await expect(page.locator(".life-result")).toBeVisible();
    await expect(page.getByTestId("undecided-note")).toHaveCount(1);
    // E0434: the timeline's "当前大运" uses the backend current-period
    // location (第 2 运 辛巳) from the result-level year layer.
    await expect(page.locator(".life-result")).toContainText("第 2 运 辛巳");
    await assertResultPublicClean(page, ".life-result");
    await switchToPro(page);
    await expect(page.locator(".life-result")).toContainText("夹具跨规则核对：四线共用同一份出生资料与 2026 年");
    await expect(page.locator(".life-result")).toContainText("夹具依据：旺衰谓词登记表。");
    await expect(page.locator(".life-result")).toContainText("共用资料对数");
    // E0434: the year-layer section (result-level fallback path).
    await expect(page.locator(".life-result")).toContainText("年度层事实");
    await expect(page.locator(".life-result")).toContainText("调候：流年天干 丙 在原局参照里");
    await expect(page.locator(".life-result")).toContainText("2026 年立春区间：2026-02-04 至 2027-02-04，干支 丙午。");
    // Strength context lives on the ② screen.
    await page.getByRole("tab", { name: "② 旺衰与喜用" }).click();
    await expect(page.locator(".life-result")).toContainText("夹具旺衰语境：日主甲木生于丑月");
    await page.setViewportSize({ width: 390, height: 844 });
    await expectNoHorizontalOverflow(page);
  });
});

// ---------------------------------------------------------------- visual defects
test.describe("visual defects (TJ-031.24 R6)", () => {
  test("fixed-year inputs are not grey; period day cells reserve no 100px blank", async ({ page }) => {
    await stubAiNotEnabled(page);
    await page.route("**/api/v1/scenarios/public", async (route) => {
      await route.fulfill({ status: 200, json: ROMANCE_STUB });
    });
    await page.goto("/romance-structure");
    const input = page.locator(".romance-fixed-year input").first();
    await expect(input).toBeVisible();
    const bg = await input.evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(bg, "fixed-year input must not keep the grey #f3efe9 treatment").not.toBe("rgb(243, 239, 233)");
    expect(bg, "fixed-year input must not keep the grey #f2f1e9 treatment").not.toBe("rgb(242, 241, 233)");

    await fortuneRoute(page, {});
    await page.goto("/weekly-structure");
    await page.getByLabel("出生日期").fill("2000-01-07");
    await page.getByLabel("出生时间").fill("12:00");
    await page.getByLabel("本周参考日期").fill("2026-10-04");
    await page.getByRole("button", { name: "查看本周结构" }).click();
    await expect(page.getByTestId("core-interpretation")).toBeVisible();
    const minHeight = await page.locator(".period-days article").first().evaluate((el) => getComputedStyle(el).minHeight);
    expect(minHeight, "period day cells must not reserve 100px of blank space").not.toBe("100px");
  });
});


// Browser-local write ownership only; fixtures do not validate fortune
// calculations. The trusted machine independently tests genuine responses.
const ownershipCases = [
  { label: "weekly", path: "/weekly-structure", scenario: "weekly", result: ".period-result", fixture: FORTUNE.weekly },
  { label: "monthly", path: "/monthly-structure", scenario: "monthly", result: ".period-result", fixture: FORTUNE.monthly },
  { label: "romance", path: "/romance-structure", scenario: "romance", result: ".romance-result", fixture: ROMANCE_STUB },
  { label: "career", path: "/career-wealth-structure", scenario: "career", result: ".career-result", fixture: CAREER_STUB },
  { label: "life", path: "/life-overview", scenario: "life", result: ".life-result", fixture: LIFE_STUB },
  { label: "bazi", path: "/bazi-profile", scenario: "bazi", result: ".bazi-live-result", fixture: BAZI_RESEARCH_DOMAIN },
  { label: "compatibility", path: "/compatibility-structure", scenario: "compatibility", result: ".compat-result", fixture: COMPAT_STUB },
];
for (const entry of ownershipCases) {
  const variants = entry.scenario === "compatibility"
    ? ["edited-foreign", "edited-normal", "unchanged-foreign"]
    : ["edited-foreign", "edited-normal"];
  for (const variant of variants) {
    test(`remaining cross-tab ownership: ${entry.label} ${variant}`, async ({ page, context }) => {
      const settings = await context.newPage();
      const key = "tianji.profile.birth.v1";
      const read = () => settings.evaluate(k => JSON.parse(localStorage.getItem(k) || "null"), key);
      await stubAiNotEnabled(page);
      await stubAiNotEnabled(settings);
      const errors: string[] = [];
      page.on("pageerror", err => errors.push(err.message));
      const requests: any[] = [];
      let captured!: () => void, release!: () => void;
      const started = new Promise<void>(resolve => {captured = resolve;});
      const held = new Promise<void>(resolve => {release = resolve;});
      const routeResponse = async (route: import("@playwright/test").Route) => {
        const body = route.request().postDataJSON();
        requests.push(body);
        if (entry.scenario === "bazi" && body.scenario_id === "bazi-profile") {
          return route.fulfill({ status: 200, json: BAZI_RESEARCH_SCENARIO });
        }
        captured();
        await held;
        return route.fulfill({ status: 200, json: entry.fixture });
      };
      await page.route("**/api/v1/scenarios/public", routeResponse);
      if (entry.scenario === "bazi") await page.route("**/api/v1/public/execute", routeResponse);
      try {
        await settings.goto("/bazi-profile");
        await settings.getByRole("button", { name: "填入示例", exact: true }).click();
        await settings.getByRole("button", { name: "保存资料", exact: true }).click();
        await expect.poll(read).toMatchObject({year: 2000, month: 1, day: 7});
        await page.goto(entry.path);
        if (["career","romance","life"].includes(entry.scenario)) await page.getByLabel("观察年份").fill("2026");
        const edited = variant !== "unchanged-foreign";
        if (entry.scenario === "bazi") {
          await page.locator(".birth-date-row select").nth(2).selectOption("8");
        } else if (entry.scenario === "compatibility") {
          const dates = page.getByLabel("出生日期", {exact:true});
          await expect(dates.first()).toHaveValue("2000-01-07");
          if (edited) await dates.first().fill("2000-01-08");
          await dates.nth(1).fill("2000-02-01");
          await page.getByLabel("出生时间", {exact:true}).nth(1).fill("12:00");
        } else {
          const date = page.getByLabel("出生日期", {exact:true});
          await expect(date).toHaveValue("2000-01-07");
          await date.fill("2000-01-08");
        }
        if (entry.scenario === "weekly") await page.getByLabel("本周参考日期").fill(entry.fixture.result.week.anchor_date);
        if (entry.scenario === "monthly") await page.getByLabel("查看月份").fill(entry.fixture.result.month.target_month);
        await page.locator('form button[type="submit"]').first().click();
        await started;
        const oldInput = requests[0].input;
        if (entry.scenario === "weekly") expect(oldInput.anchor_date).toBe(entry.fixture.result.week.anchor_date);
        if (entry.scenario === "monthly") expect(oldInput.target_month).toBe(entry.fixture.result.month.target_month);
        const date = oldInput.birth_value ?? oldInput.value ?? oldInput.person_a_birth_value;
        expect(date).toContain(edited ? "2000-01-08T12:00" : "2000-01-07T12:00");
        if (variant !== "edited-normal") {
          await settings.locator(".birth-date-row select").first().selectOption("2001");
          await settings.getByRole("button", {name: "保存资料",exact:true}).click();
          await expect.poll(read).toMatchObject({year:2001,month:1,day:7});
        }
        const snapshot = await read();
        release();
        await expect(page.locator(entry.result)).toBeVisible();
        await expect.poll(() => requests.length).toBe(entry.scenario === "bazi" ? 2 : 1);
        if (variant === "edited-normal") {
          expect(await read()).toMatchObject({year:2000,month:1,day:8,time:"12:00"});
        } else {
          expect(await read()).toEqual(snapshot);
        }
        expect(errors).toEqual([]);
      } finally {release(); await settings.close();}
    });
  }
}

// Shared-year preference is independent of the current tab's report.
// A late genuine-looking fixture response may render only its own year;
// it cannot replace a later explicit year selection from another tab.
for (const entry of [
  {label:"yearly",path:"/yearly-structure",yearLabel:"目标年份",result:".yearly-result",fixture:FORTUNE.yearly},
  {label:"romance",path:"/romance-structure",yearLabel:"观察年份",result:".romance-result",fixture:ROMANCE_STUB},
  {label:"career",path:"/career-wealth-structure",yearLabel:"观察年份",result:".career-result",fixture:CAREER_STUB},
  {label:"life",path:"/life-overview",yearLabel:"观察年份",result:".life-result",fixture:LIFE_STUB},
]) {
  for (const conflict of [true,false]) {
    test(`shared year ownership: ${entry.label} ${conflict?"foreign":"normal"}`, async ({page, context})=>{
      const settings=await context.newPage();
      const readYear=()=>settings.evaluate(()=>localStorage.getItem("tianji.scenario.target-year.v1"));
      const readBirth=()=>settings.evaluate(()=>localStorage.getItem("tianji.profile.birth.v1"));
      await stubAiNotEnabled(page);
      await stubAiNotEnabled(settings);
      const errors:string[]=[];
      page.on("pageerror",err=>errors.push(err.message));
      let capture!:()=>void, release!:()=>void, posted:any;
      const captured=new Promise<void>(r=>capture=r), held=new Promise<void>(r=>release=r);
      let count=0;
      await page.route("**/api/v1/scenarios/public",async route=>{
        count++;posted=route.request().postDataJSON();
        capture();await held;await route.fulfill({status:200,json:entry.fixture});
      });
      try {
        await settings.goto("/bazi-profile");
        await settings.getByRole("button",{name:"填入示例",exact:true}).click();
        await settings.getByRole("button",{name:"保存资料",exact:true}).click();
        await expect.poll(readBirth).not.toBeNull();
        const birth=await readBirth();
        await settings.goto("/yearly-structure");
        const external=settings.getByLabel("目标年份",{exact:true});
        await external.fill("2025");
        if(conflict) await external.fill("2026");
        await expect.poll(readYear).toBe(conflict?"2026":"2025");
        await page.goto(entry.path);
        const local=page.getByLabel(entry.yearLabel,{exact:true});
        await local.fill("2026");
        await page.locator('form button[type="submit"]').first().click();
        await captured;
        expect(posted).toMatchObject({scenario_id:entry.label,input:{target_year:2026}});
        if(conflict){
          await external.fill("2027");
          await expect.poll(readYear).toBe("2027");
          await expect(local).toHaveValue("2026");
        }
        release();
        await expect(page.locator(entry.result)).toBeVisible();
        await expect.poll(readYear).toBe(conflict?"2027":"2026");
        await expect(local).toHaveValue("2026");
        if(conflict){
          await external.fill("2028");
          await expect.poll(readYear).toBe("2028");
          await page.evaluate(()=>new Promise<void>(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
          await expect(local).toHaveValue("2026");
          await expect(page.locator(entry.result)).toBeVisible();
        }
        expect(await readBirth()).toBe(birth);
        expect(count).toBe(1);
        expect(errors).toEqual([]);
      } finally {release(); await settings.close();}
    });
  }
}


// TJ-031.106: public projector output from the existing synthetic engine
// fixture. Regenerate via CareerPresentationWiringTests()._linked() and
// project_execution; only sections[2].content.scopes is retained.
const CROSS_LAYER_SCOPES: Record<string, any> = JSON.parse(readFileSync(new URL("./fixtures/career-cross-layer-public.json", import.meta.url), "utf8"));
// Explicit structural test input (not a production dayun sequence): eight
// rows 辛未/辛丑/甲子/乙丑/丁未/丙子/己丑/癸未 at indices 1–8, F2 pillars,
// target year 2026. Actual combine -> build_career_presentation ->
// project_execution returns 18 total and 12 carried, not duplicated rows.
const CAPPED_SCOPE = JSON.parse(readFileSync(new URL("./fixtures/career-cross-layer-capped-public.json", import.meta.url), "utf8"));
function crossLayerFixture(change?: (linkage: any) => void) {
  const body = structuredClone(CAREER_STUB);
  const linkage = body.result.career_presentation.sections[2];
  linkage.status = "assembled";
  linkage.content.scopes = structuredClone(CROSS_LAYER_SCOPES);
  linkage.content.rules_registered = [];
  linkage.content.efficacy_status = "no_reviewed_rules";
  change?.(linkage);
  return body;
}
test("career public structural scopes preserve literal facts on both themes and views", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("tianji.theme", "night"));
  let calls = 0;
  await page.route("**/api/v1/scenarios/public", async route => {
    calls++; await route.fulfill({ status: 200, json: crossLayerFixture() });
  });
  await stubAiNotEnabled(page); await submitCareer(page);
  const scope = page.getByLabel("跨层结构关系查阅", { exact: true });
  await expect(scope).toBeVisible();
  for (const theme of ["night", "paper"]) {
    if (theme === "paper") await page.locator(".theme-toggle").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    for (const view of ["事业视角", "财运视角"]) {
      await page.getByRole("tab", { name: view, exact: true }).click();
      for (const [id, fixture] of Object.entries(CROSS_LAYER_SCOPES)) {
        const group = scope.locator('[data-cross-layer-scope="' + id + '"]');
        await expect(group.locator("summary")).toContainText("返回 " + fixture.carried + "/" + fixture.total + " 条");
        if (!(await group.evaluate((el: HTMLDetailsElement) => el.open))) await group.locator("summary").click();
        await expect(group.locator("[data-cross-layer-row]")).toHaveCount(fixture.carried);
        for (const [i, row] of fixture.rows.entries()) {
          const item = group.locator("[data-cross-layer-row]").nth(i);
          const members = row.side_a ? [row.side_a, row.side_b] : row.detail.member_sides;
          await expect(item).toHaveAttribute("data-cross-layer-kind", row.kind);
          for (const member of members) await expect(item).toContainText(member.stem + member.branch);
          if (row.period_index !== null) await expect(item).toContainText("第 " + row.period_index + " 运");
        }
      }
    }
    for (const width of [360, 390, 1280]) {
      await page.setViewportSize({ width, height: 844 }); await expectNoHorizontalOverflow(page);
    }
  }
  await expect(scope).toContainText("不作效力判断");
  await expect(scope).not.toContainText("R045");
  await expect(scope).toContainText("火/土(有争议)");
  expect(calls).toBe(1);
});
test("career cross-layer distinguishes truncation, zero, and a malformed group", async ({ page }) => {
  await page.route("**/api/v1/scenarios/public", async route => {
    await route.fulfill({ status: 200, json: crossLayerFixture(linkage => {
      const scopes = linkage.content.scopes;
      scopes.dayun_x_flow = structuredClone(CAPPED_SCOPE);
      scopes.flow_x_natal = { total: 0, carried: 0, rows: [] };
      scopes.dayun_x_flow_x_natal.carried = 999;
    }) });
  });
  await stubAiNotEnabled(page); await submitCareer(page);
  const scope = page.getByLabel("跨层结构关系查阅", { exact: true });
  const zero = scope.locator('[data-cross-layer-scope="flow_x_natal"]');
  await expect(zero).toContainText("返回 0/0 条"); await zero.locator("summary").click();
  await expect(zero).toContainText("本范围没有返回命中关系");
  const capped = scope.locator('[data-cross-layer-scope="dayun_x_flow"]');
  await capped.locator("summary").click();
  await expect(capped).toContainText("返回 12/18 条");
  await expect(capped).toContainText("另有 6 条未返回");
  await expect(capped.locator("[data-cross-layer-row]")).toHaveCount(12);
  await expect(scope.locator('[data-cross-layer-scope="dayun_x_flow_x_natal"]')).toContainText("返回内容格式异常");
});
for (const [name, mutation, expected] of [
  ["unassembled", (s: any) => { s.status = "not_assembled"; delete s.content.scopes; }, "本次未装配跨层结构"],
  ["missing", (s: any) => { delete s.content.scopes; }, "本次未返回跨层关系明细"],
  ["unknown scope", (s: any) => { s.content.scopes.flow_x_natal.rows[0].scope = "unknown"; }, "返回内容格式异常"],
  ["unknown kind", (s: any) => { s.content.scopes.flow_x_natal.rows[0].kind = "unknown"; }, "返回内容格式异常"],
  ["malformed member", (s: any) => { s.content.scopes.flow_x_natal.rows[0].side_a.stem = "坏值"; }, "返回内容格式异常"],
  ["forged disputed element", (s: any) => { s.content.scopes.flow_x_natal.rows[0].kind = "stem_five_combination"; s.content.scopes.flow_x_natal.rows[0].detail.traditional_result_element = "火/土(有争议)"; }, "返回内容格式异常"],
  ["forged effect", (s: any) => { s.content.scopes.flow_x_natal.rows[0].effect.verdict = "吉"; }, "返回内容格式异常"],
] as const) test("career cross-layer rejects or distinguishes " + name, async ({ page }) => {
  await page.route("**/api/v1/scenarios/public", async route => {
    await route.fulfill({ status: 200, json: crossLayerFixture(mutation) });
  });
  await stubAiNotEnabled(page); await submitCareer(page);
  const scope = page.getByLabel("跨层结构关系查阅", { exact: true });
  await expect(scope).toContainText(expected);
  if (name !== "unassembled" && name !== "missing") {
    await expect(scope.locator('[data-cross-layer-scope="flow_x_natal"] [data-cross-layer-row]')).toHaveCount(0);
  } else await expect(scope.locator("[data-cross-layer-row]")).toHaveCount(0);
});

test("事业财运时间轴无后端当期运定位时不把首运冒作当前大运", async ({ page }) => {
  const without = structuredClone(CAREER_STUB);
  delete without.result.current_period;
  delete without.result.career_presentation.sections
    .find((s: any) => s.id === "natal_luck_linkage").content.current_period;
  await page.route("**/api/v1/scenarios/public", async (route) => {
    await route.fulfill({ status: 200, json: without });
  });
  await stubAiNotEnabled(page);
  await submitCareer(page);
  const current = page.getByLabel("时间轴总览", { exact: true })
    .locator("article").filter({ hasText: "当前大运" });
  await expect(current).toContainText("本次未返回已定位的当期运，不能将首运当作当前大运。");
  await expect(current).not.toContainText("第 1 运 庚辰");
});
