import { test, expect, type Page } from "@playwright/test";
import { assertPublicModeClean } from "../src/public/plainSummary";

// The shared VM runs six lanes at once (load ~17 on 1.5 CPUs); page
// hydration can exceed the 30s default under that load. Generous
// timeouts keep this suite green without masking real failures —
// assertions still fail fast on wrong content.
test.describe.configure({ timeout: 120_000 });
expect.configure({ timeout: 20_000 });

/**
 * TJ-031.22 Lane C: dual-layer checks for compatibility + life-overview.
 * Controlled API fixtures (established b007 pattern): the real backend is
 * not required — the scenario responses are synthetic but contract-shaped,
 * so these tests assert presentation behaviour only, never backend math.
 */

const AI_STATUS_NOT_ENABLED = {
  api_version: "v1",
  ai_enabled: false,
  vendor_available: false,
  vendors: [],
  message: "AI 解读尚未启用",
};

function pillarsA() {
  return [
    { name: "year", ganzhi: "己卯", stem: { ten_god: "正财", element: "土" }, branch: { value: "卯", hidden_stems: [{ stem: "乙", ten_god: "偏财" }] } },
    { name: "month", ganzhi: "丁丑", stem: { ten_god: "伤官", element: "火" }, branch: { value: "丑", hidden_stems: [{ stem: "己", ten_god: "比肩" }] } },
    { name: "day", ganzhi: "甲子", stem: { ten_god: "日元", element: "木" }, branch: { value: "子", hidden_stems: [{ stem: "癸", ten_god: "正印" }] } },
    { name: "hour", ganzhi: "庚午", stem: { ten_god: "七杀", element: "金" }, branch: { value: "午", hidden_stems: [{ stem: "丁", ten_god: "伤官" }] } },
  ];
}
function pillarsB() {
  return [
    { name: "year", ganzhi: "己卯", stem: { ten_god: "正财", element: "土" }, branch: { value: "卯", hidden_stems: [{ stem: "乙", ten_god: "偏财" }] } },
    { name: "month", ganzhi: "戊寅", stem: { ten_god: "偏财", element: "土" }, branch: { value: "寅", hidden_stems: [{ stem: "甲", ten_god: "比肩" }] } },
    { name: "day", ganzhi: "乙丑", stem: { ten_god: "日元", element: "木" }, branch: { value: "丑", hidden_stems: [{ stem: "己", ten_god: "偏财" }] } },
    { name: "hour", ganzhi: "辛巳", stem: { ten_god: "七杀", element: "金" }, branch: { value: "巳", hidden_stems: [{ stem: "丙", ten_god: "伤官" }] } },
  ];
}

function compatResponse() {
  return {
    scenario_id: "compatibility",
    status: "production_limited",
    public_release: false,
    deterministic: true,
    result: {
      release_scope: "two_person_structure_only",
      person_a: {
        day_master: { stem: "甲", polarity: "阳", element: "木" },
        pillars: pillarsA(),
        spouse_palace: { day_branch: "子" },
        natal_triple_harmonies: [{ branches: ["申", "子", "辰"], traditional_result_element: "水" }],
        traditional_spouse_star_lens: {
          candidate_ten_gods: ["正财", "偏财"],
          visible_positions: [{ pillar: "year", stem: "己", ten_god: "正财" }],
          hidden_positions: [],
        },
      },
      person_b: {
        day_master: { stem: "乙", polarity: "阴", element: "木" },
        pillars: pillarsB(),
        spouse_palace: { day_branch: "丑" },
        natal_triple_harmonies: [],
        traditional_spouse_star_lens: {
          candidate_ten_gods: ["正官", "七杀"],
          visible_positions: [{ pillar: "hour", stem: "辛", ten_god: "七杀" }],
          hidden_positions: [{ pillar: "month", branch: "寅", stem: "甲", ten_god: "比肩" }],
        },
      },
      day_master_relations: {
        a_sees_b: { subject_day_master: "甲", other_day_master: "乙", ten_god: "劫财" },
        b_sees_a: { subject_day_master: "乙", other_day_master: "甲", ten_god: "劫财" },
      },
      reviewed_cross_relations: {
        day_master_five_combination: { stems: ["甲", "己"], matched: true, traditional_result_element: "土" },
        spouse_palace_relation: {
          person_a_day_branch: "子",
          person_b_day_branch: "丑",
          relations: [{ kind: "six_harmony", branches: ["子", "丑"] }],
        },
      },
      xianchi_cross_matches: {
        a_targets_vs_b: {
          matches: [{ subject_basis: "年支", target_branch: "酉", other_basis: "年支", other_branch: "酉" }],
          targets: { year_branch: "酉", day_branch: "酉" },
          other_branches: { year_branch: "酉", day_branch: "卯" },
        },
        b_targets_vs_a: {
          matches: [],
          targets: { year_branch: "午", day_branch: "午" },
          other_branches: { year_branch: "卯", day_branch: "子" },
        },
      },
      cross_relation_matrix: {
        summary: { core: 2, day_context: 1, supplemental: 1, stem_five_combination: 1, six_harmony: 1, harm: 0, clash: 1 },
        hits: [
          { tier: "core", relation_type: "stem_five_combination", person_a_pillar: "day", person_b_pillar: "day", stems: ["甲", "己"] },
          { tier: "core", relation_type: "six_harmony", person_a_pillar: "day", person_b_pillar: "day", branches: ["子", "丑"] },
          { tier: "day_context", relation_type: "clash", person_a_pillar: "day", person_b_pillar: "month", branches: ["子", "午"] },
          { tier: "supplemental", relation_type: "six_harmony", person_a_pillar: "year", person_b_pillar: "year", branches: ["卯", "戌"] },
        ],
      },
      relation_evidence_matrix: [
        { id: "m1", label: "甲己五合", status: "matched", evidence_ids: ["ev1"] },
        { id: "m2", label: "子丑六合", status: "matched", evidence_ids: ["ev1"] },
        { id: "m3", label: "子午六冲", status: "observed", evidence_ids: [] },
      ],
    },
    evidence: {
      ev1: { classic_title: "夹具书目", original_text: "夹具引文：甲己合化土，子丑合化土。", evidence_level: "夹具" },
    },
    rule_matches: [{ rule_id: "fixture-rule-1" }],
    trace: [{ step: "fixture-trace-1" }, { step: "fixture-trace-2" }],
    warnings: [],
    limitations: [
      "缺乏审核证据的婚期、正缘和感情吉凶不作推断。",
      "格局用神仍未裁定，本页不呈现任何格局用神结论。",
    ],
  };
}

function baziProfileResponse(value: string) {
  const isA = String(value || "").includes("2000-01-07");
  const dm = isA ? "甲" : "乙";
  const mb = isA ? "丑" : "寅";
  const dayunMethods = {
    sanming: {
      method: "sanming",
      status: "resolved",
      direction: { value: "forward", label: "顺行", counting_target: "future_jie", counted_jie: { name: "立春", at: "2000-02-04" } },
      entries: [
        { period_index: 1, ganzhi: "戊寅", ten_god_relative_to_natal_day_stem: "偏财", state: "interval", start_interval: { earliest: "2008-01-01", latest: "2018-01-01" } },
        // Remediation fixture: period 2's handover window contains "now"
        // (2026-12), so sliceResolveCurrentDayun resolves ambiguous and
        // the dayun heading must not claim "当前".
        { period_index: 2, ganzhi: "己卯", ten_god_relative_to_natal_day_stem: "正财", state: "interval", start_interval: { earliest: "2026-01-01", latest: "2027-01-01" } },
      ],
      notices: [],
    },
    shenfeng: {
      method: "shenfeng",
      status: "resolved",
      direction: { value: "forward", label: "顺行", counting_target: "future_jie", counted_jie: { name: "立春", at: "2000-02-04" } },
      entries: [
        { period_index: 1, ganzhi: "戊寅", ten_god_relative_to_natal_day_stem: "偏财", state: "interval", start_interval: { earliest: "2008-01-01", latest: "2018-01-01" } },
        { period_index: 2, ganzhi: "己卯", ten_god_relative_to_natal_day_stem: "正财", state: "interval", start_interval: { earliest: "2026-01-01", latest: "2027-01-01" } },
      ],
      notices: [],
    },
  };
  return {
    scenario_id: "bazi-profile",
    status: "production",
    public_release: true,
    deterministic: true,
    result: {
      strength_presentation: {
        variant: "ditiansui-root-visibility-v1",
        status: "presented",
        day_master: dm,
        month_branch: mb,
        predicate_id: "pure_support",
        classification: "strong",
        rule_registration: "registered",
        segment_gate: null,
        scope_statement: "夹具范围说明：本呈现只覆盖一个已审局部形态。",
        limitations: ["夹具限制：不覆盖全盘强弱。"],
      },
      pattern_presentation: {
        variant: "bazi-siling-yin-pilot-v1",
        status: "not_judgeable",
        day_master: dm,
        month_branch: mb,
        reason: "month_not_yin",
        scope_statement: "夹具范围说明：仅限寅月试点。",
        limitations: ["夹具限制：格名暂不在公开呈现范围内。"],
      },
      xiyong_presentation: {
        variant: "tiaohou-bingyao-phase1-v1",
        presentation_scope: "phase1",
        day_master: dm,
        month_branch: mb,
        blocks: {
          tiaohou: { system: "tiaohou", source_label: "调候", state: "presented", lines: ["夹具调候行：丙火为调候所论之神。"], evidence: { quote: "夹具调候引文。" } },
          bingyao: { system: "bingyao", source_label: "病药", state: "presented", lines: ["夹具病药行：甲木为病药所论之神。"], evidence: { quote: "夹具病药引文。" } },
        },
        relations: [
          { stem: "丙", kind: "one_sided", tiaohou: { order: 1 }, bingyao: null, not_judgeable_line: null },
        ],
        relations_closing_line: "夹具收束：两体系并列呈现，不作统一裁决。",
        unified_verdict: null,
        public_enabled: true,
        ai_enabled: false,
        scope_statement: "夹具范围说明：调候与病药 phase-1。",
        limitations: ["夹具限制：扶抑、格局用神尚未建成。"],
      },
      dayun_presentation: {
        variant: "dayun-v1",
        status: "presented",
        methods: dayunMethods,
        scope: ["夹具范围：首运区间。"],
        limitations: ["夹具限制：不折算起运岁数。"],
      },
    },
    evidence: {},
    rule_matches: [],
    trace: [],
    warnings: [],
    limitations: [],
  };
}

function lifeResponse(targetYear: number) {
  const gz = targetYear === 2027 ? "丁未" : "丙午";
  return {
    scenario_id: "life",
    status: "production_limited",
    public_release: false,
    deterministic: true,
    result: {
      release_scope: "deterministic_aggregate_only",
      profile: {
        day_master: { stem: "甲" },
        pillars: [
          { name: "year", ganzhi: "庚辰", stem: { ten_god: "七杀", value: "庚", element: "金", polarity: "阳" }, branch: { value: "辰" } },
          { name: "month", ganzhi: "丁丑", stem: { ten_god: "伤官", value: "丁", element: "火", polarity: "阴" }, branch: { value: "丑" } },
          { name: "day", ganzhi: "甲子", stem: { ten_god: "日元", value: "甲", element: "木", polarity: "阳" }, branch: { value: "子" } },
          { name: "hour", ganzhi: "庚午", stem: { ten_god: "七杀", value: "庚", element: "金", polarity: "阳" }, branch: { value: "午" } },
        ],
        strength_context: { boundary: "夹具边界：强弱结论仅限已审局部形态。" },
      },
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
        evidence_contributions: [
          { scenario: "profile", evidence_ids: ["ev1"] },
          { scenario: "yearly", evidence_ids: ["ev1"] },
          { scenario: "romance", evidence_ids: [] },
          { scenario: "career", evidence_ids: ["ev1"] },
        ],
      },
      yearly: {
        target_year: { year: targetYear, ganzhi: gz, stem_ten_god: "食神" },
        annual_branch_interactions: {
          flow_branch: "午",
          evaluated_pairs: 4,
          hits: [
            { relation_type: "clash", flow_branch: "午", natal_branch: "子", natal_pillar: "day", evidence_ids: ["ev1"], rule_id: "fixture-rule-annual" },
          ],
        },
      },
      romance: {
        xianchi: { targets: { year_branch: "酉", day_branch: "酉" } },
        target_year_activation: {
          year_branch_basis: { matched: true },
          day_branch_basis: { matched: false },
        },
        spouse_palace_year_relations: {
          natal_day_branch: "子",
          target_year_branch: "午",
          relations: [
            { relation_type: "clash", natal_branch: "子", flow_branch: "午", natal_pillar: "day", evidence_ids: ["ev1"] },
          ],
        },
      },
      career: {
        structure_groups: {
          wealth: { visible_count: 1, hidden_count: 1 },
          authority: { visible_count: 1, hidden_count: 0 },
          output: { visible_count: 1, hidden_count: 0 },
          resource: { visible_count: 0, hidden_count: 1 },
          peers: { visible_count: 0, hidden_count: 0 },
        },
        interpretation_cards: [
          {
            group_id: "output",
            label: "食伤",
            five_element_relation: "木生火",
            traditional_structure_definition: "夹具定义：食神为日主所生之神。",
            observation: "夹具观察：流年食神当值。",
            target_year_note: "夹具备注：本年重点在食伤组。",
            evidence_ids: ["ev1"],
          },
        ],
        target_year: { structure_group: "output" },
      },
      highlights: [
        { id: "foundation", title: "命盘基础", text: "夹具要点：四柱已排定，日主甲木。" },
        { id: "yearly", title: "流年结构", text: "夹具要点：丙午流年，子午相冲一处。" },
        { id: "romance", title: "桃花结构", text: "夹具要点：咸池年支基准命中。" },
        { id: "career", title: "事业财运", text: "夹具要点：食伤组为本年重点。" },
      ],
      condition_markers: [
        { dimension: "strength", label: "旺衰", statement: "仅限已审局部形态。", condition: "available", scope: "reviewed_structure_only" },
        { dimension: "dayun", label: "大运", statement: "未选择传统大运口径。", condition: "not_available", reason: "未选择传统大运口径，因此不呈现大运。" },
      ],
      strength_presentation: {
        variant: "ditiansui-root-visibility-v1",
        status: "presented",
        day_master: "甲",
        month_branch: "丑",
        predicate_id: "pure_support",
        classification: "strong",
        rule_registration: "registered",
        segment_gate: null,
        scope_statement: "夹具范围说明：本呈现只覆盖一个已审局部形态。",
        limitations: ["夹具限制：不覆盖全盘强弱。"],
        conditions: { root_visible: true },
      },
      xiyong_presentation: {
        variant: "tiaohou-bingyao-phase1-v1",
        presentation_scope: "phase1",
        day_master: "甲",
        month_branch: "丑",
        blocks: {
          tiaohou: { system: "tiaohou", source_label: "调候", state: "presented", lines: ["夹具调候行：丙火为调候所论之神。"], evidence: { quote: "夹具调候引文。" } },
          bingyao: { system: "bingyao", source_label: "病药", state: "presented", lines: ["夹具病药行：甲木为病药所论之神。"], evidence: { quote: "夹具病药引文。" } },
        },
        relations: [
          { stem: "丙", kind: "one_sided", tiaohou: { order: 1 }, bingyao: null, not_judgeable_line: null },
        ],
        relations_closing_line: "夹具收束：两体系并列呈现，不作统一裁决。",
        unified_verdict: null,
        public_enabled: true,
        ai_enabled: false,
        scope_statement: "夹具范围说明：调候与病药 phase-1。",
        limitations: ["夹具限制：扶抑、格局用神尚未建成。"],
      },
      pattern_presentation: {
        variant: "bazi-siling-yin-pilot-v1",
        title: "任氏寅月局部真格",
        status: "not_judgeable",
        day_master: "甲",
        month_branch: "丑",
        reason: "month_not_yin",
        scope_statement: "夹具范围说明：仅限寅月试点。",
        limitations: ["夹具限制：格名暂不在公开呈现范围内。"],
      },
      dayun_presentation: {
        variant: "dayun-v1",
        status: "presented",
        methods: {
          sanming: {
            method: "sanming",
            status: "resolved",
            direction: { value: "forward", label: "顺行", counting_target: "future_jie", counted_jie: { name: "立春", at: "2000-02-04" } },
            entries: [
              { period_index: 1, ganzhi: "戊寅", ten_god_relative_to_natal_day_stem: "偏财", state: "interval", start_interval: { earliest: "2008-01-01", latest: "2018-01-01" } },
              { period_index: 2, ganzhi: "己卯", ten_god_relative_to_natal_day_stem: "正财", state: "interval", start_interval: { earliest: "2018-01-01", latest: "2028-01-01" } },
            ],
            notices: [],
          },
          shenfeng: {
            method: "shenfeng",
            status: "resolved",
            direction: { value: "forward", label: "顺行", counting_target: "future_jie", counted_jie: { name: "立春", at: "2000-02-04" } },
            entries: [
              { period_index: 1, ganzhi: "戊寅", ten_god_relative_to_natal_day_stem: "偏财", state: "interval", start_interval: { earliest: "2008-01-01", latest: "2018-01-01" } },
              { period_index: 2, ganzhi: "己卯", ten_god_relative_to_natal_day_stem: "正财", state: "interval", start_interval: { earliest: "2018-01-01", latest: "2028-01-01" } },
            ],
            notices: [],
          },
        },
        scope: ["夹具范围：首运区间。"],
        limitations: ["夹具限制：不折算起运岁数。"],
      },
      life_presentation: null,
    },
    evidence: {
      ev1: { classic_title: "夹具书目", original_text: "夹具引文：子午相冲。", evidence_level: "夹具" },
    },
    rule_matches: [{ rule_id: "fixture-rule-1" }],
    trace: [
      { scenario_section: "profile", step: "fixture-trace-1" },
      { scenario_section: "yearly", step: "fixture-trace-2" },
    ],
    warnings: [],
    limitations: [
      "正缘、收入、健康和事件应期等尚未通过完整规则与证据校验的内容不会在这里补写。",
      "旺衰、喜用、格局的呈现仅限已审局部事实。",
    ],
  };
}

async function installFixtures(page: Page, lifeRequests: Array<Record<string, any>> = []) {
  await page.route("**/api/v1/ai/status", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(AI_STATUS_NOT_ENABLED) }),
  );
  await page.route("**/api/v1/scenarios/public", async (route) => {
    const body = route.request().postDataJSON();
    if (body.scenario_id === "compatibility") {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(compatResponse()) });
    }
    if (body.scenario_id === "bazi-profile") {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(baziProfileResponse(body.input.value)) });
    }
    if (body.scenario_id === "life") {
      lifeRequests.push(body.input);
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(lifeResponse(Number(body.input.target_year))) });
    }
    return route.abort();
  });
}

async function assertPublicClean(page: Page) {
  const visibleText = await page.locator("body").innerText();
  expect(assertPublicModeClean(visibleText), "public-mode visible text must not leak technical tokens").toEqual([]);
}

async function assertNoOverflow(page: Page, width: number) {
  const diff = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(diff, `${width}px horizontal overflow`).toBeLessThanOrEqual(1);
}

test("compatibility: dual-layer toggle, core first, pro sections collapsed then expandable, public text clean", async ({ page }) => {
  await installFixtures(page);
  await page.goto("/compatibility-structure");
  await page.getByRole("button", { name: "填入双人示例" }).click();
  await page.getByRole("button", { name: "生成双人结构" }).click();
  await expect(page.locator(".compat-result")).toBeVisible();

  // Toggle exists and starts in public mode.
  const toggle = page.getByTestId("dual-layer-toggle");
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute("data-mode", "public");

  // Core interpretation is visible in public mode, first, with real fields.
  // Remediation: the core now EXPLAINS the facts instead of restating the
  // pillars (pillars live in the per-person cards below the core).
  const core = page.getByTestId("core-interpretation");
  await expect(core).toBeVisible();
  await expect(core).toContainText("我日主甲，对方日主乙");
  await expect(core).toContainText("从我看对方为劫财");
  await expect(core).toContainText("关系类别");
  await expect(core).toContainText("交叉结构命中 4 处");
  await expect(core).toContainText("命中多少都不换算成缘分高低");
  await expect(core).not.toContainText("己卯 · 丁丑 · 甲子 · 庚午");
  await expect(core).toContainText("不是缘分评分");
  // Pillars were not deleted — they moved to the per-person cards
  // (rendered as separate pillar articles, no " · " separator).
  await expect(page.locator(".compat-people")).toContainText("己卯");
  await expect(page.locator(".compat-people")).toContainText("庚午");

  // AI section sits directly after the core interpretation and is honest.
  await expect(page.locator(".dual-core + .ai-interpretation")).toHaveCount(1);
  const ai = page.getByTestId("ai-interpretation-section");
  await expect(ai).toHaveAttribute("data-ai-status", "not_enabled");
  await expect(ai).toContainText("AI 解读尚未启用");

  // Professional + evidence sections are collapsed by default in public mode.
  const proSections = page.getByTestId("professional-section");
  const evidenceSections = page.getByTestId("evidence-section");
  expect(await proSections.count()).toBeGreaterThanOrEqual(3);
  expect(await evidenceSections.count()).toBeGreaterThanOrEqual(2);
  for (const section of await proSections.all()) {
    await expect(section.locator("details").first()).toHaveJSProperty("open", false);
  }
  for (const section of await evidenceSections.all()) {
    await expect(section.locator("details").first()).toHaveJSProperty("open", false);
  }

  // Remediation: the boundary section (五 合盘推理边界) is collapsed in
  // public mode; only the single consolidated undecided line stays visible.
  const boundary = page.getByLabel("合盘推理边界");
  await expect(boundary.locator("details").first()).toHaveJSProperty("open", false);
  await expect(page.getByTestId("undecided-note")).toBeVisible();
  await page.getByRole("tab", { name: "专业详解" }).click();
  await expect(boundary.locator("details").first()).toHaveJSProperty("open", true);
  await expect(boundary).toContainText("不输出缘分高低");
  await page.getByRole("tab", { name: "大众解读" }).click();
  await expect(boundary.locator("details").first()).toHaveJSProperty("open", false);

  // Technical trace is not in the DOM at all in public mode.
  await expect(page.locator(".compat-trace")).toHaveCount(0);

  // One consolidated undecided note, not a stack of 暂不可判断 paragraphs.
  await expect(page.getByTestId("undecided-note")).toHaveCount(1);
  await expect(page.getByTestId("undecided-note")).toContainText("缺乏审核证据的婚期、正缘和感情吉凶不作推断");

  await assertPublicClean(page);

  // Switch to pro: sections open, trace renders; switch back: collapsed again.
  await page.getByRole("tab", { name: "专业详解" }).click();
  await expect(toggle).toHaveAttribute("data-mode", "pro");
  for (const section of await proSections.all()) {
    await expect(section.locator("details").first()).toHaveJSProperty("open", true);
  }
  await expect(page.locator(".compat-trace")).toHaveCount(1);
  await page.getByRole("tab", { name: "大众解读" }).click();
  await expect(toggle).toHaveAttribute("data-mode", "public");
  await expect(page.locator(".compat-trace")).toHaveCount(0);

  // Expandable in public mode by clicking the summary.
  await proSections.first().locator("summary").first().click();
  await expect(proSections.first().locator("details").first()).toHaveJSProperty("open", true);
});

test("compatibility: no horizontal overflow at 390px in public mode", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await installFixtures(page);
  await page.goto("/compatibility-structure");
  await page.getByRole("button", { name: "填入双人示例" }).click();
  await page.getByRole("button", { name: "生成双人结构" }).click();
  await expect(page.locator(".compat-result")).toBeVisible();
  await assertNoOverflow(page, 390);
  await assertPublicClean(page);
});

test("life-overview: core first, toggle works, pro sections collapsed, public text clean", async ({ page }) => {
  await installFixtures(page);
  await page.goto("/life-overview");
  await page.getByRole("button", { name: "填入示例", exact: true }).click();
  await page.locator(".life-submit").click();
  await expect(page.locator(".life-result")).toBeVisible();

  const toggle = page.getByTestId("dual-layer-toggle");
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute("data-mode", "public");

  const core = page.getByTestId("core-interpretation");
  await expect(core).toBeVisible();
  await expect(core).toContainText("2026年：日主甲木，流年丙午，食神当值。");
  // Remediation: pillars + day master appear exactly once in the core
  // (the old unconditional repeat is gone), and the core explains the
  // flow-year ten-god line and the four-thread consistency line.
  const coreText = await core.innerText();
  expect(coreText.split("庚辰 · 丁丑 · 甲子 · 庚午").length - 1).toBe(1);
  await expect(core).toContainText("不直接解释为全年吉凶");
  await expect(core).toContainText("2026 年丙午");
  await expect(core).toContainText("共用同一份出生资料与同一个目标年份");
  await expect(core).toContainText("不是新的独立证据");

  await expect(page.locator(".dual-core + .ai-interpretation")).toHaveCount(1);
  const ai = page.getByTestId("ai-interpretation-section");
  await expect(ai).toHaveAttribute("data-ai-status", "not_enabled");
  await expect(ai).toContainText("AI 解读尚未启用");

  await expect(page.locator(".life-trace")).toHaveCount(0);
  await expect(page.getByTestId("undecided-note")).toHaveCount(1);

  // All five screens stay reachable.
  for (const label of ["① 命盘概况", "② 旺衰与喜用", "③ 大运流年", "④ 事业财运", "⑤ 桃花姻缘"]) {
    await page.getByRole("tab", { name: label }).click();
    await expect(page.locator(".slice-life-screen")).toBeVisible();
  }
  await page.getByRole("tab", { name: "① 命盘概况" }).click();

  // Strength screen content lives in a collapsed professional section in public mode.
  await page.getByRole("tab", { name: "② 旺衰与喜用" }).click();
  const proSections = page.getByTestId("professional-section");
  expect(await proSections.count()).toBeGreaterThanOrEqual(1);
  await expect(proSections.first().locator("details").first()).toHaveJSProperty("open", false);
  await proSections.first().locator("summary").first().click();
  await expect(proSections.first().locator("details").first()).toHaveJSProperty("open", true);
  await expect(proSections.first()).toContainText("命盘结构分析");
  await page.getByRole("tab", { name: "① 命盘概况" }).click();

  await assertPublicClean(page);

  await page.getByRole("tab", { name: "专业详解" }).click();
  await expect(toggle).toHaveAttribute("data-mode", "pro");
  await expect(page.locator(".life-trace")).toHaveCount(1);
});

test("life-overview: four threads share one birth instant + target year; scene jumps inherit it", async ({ page }) => {
  const lifeRequests: Array<Record<string, any>> = [];
  await installFixtures(page, lifeRequests);
  await page.goto("/life-overview");
  await page.getByRole("button", { name: "填入示例", exact: true }).click();
  await page.locator(".life-submit").click();
  await expect(page.locator(".life-result")).toBeVisible();
  expect(lifeRequests).toHaveLength(1);
  expect(lifeRequests[0].birth_value).toBe("2000-01-07T12:00:00+08:00");
  expect(lifeRequests[0].target_year).toBe(2026);
  await expect(page.locator(".life-result-head")).toContainText("庚辰 · 丁丑 · 甲子 · 庚午");
  await expect(page.locator(".life-result-head")).toContainText("丙午");
  await expect(page.getByLabel("四场景来源一致性核验")).toContainText("出生盘与目标年份已跨场景核对一致");

  // Year stepper re-requests with the SAME birth instant, new target year.
  await page.getByRole("button", { name: "2027 年 →" }).click();
  await expect(page.locator(".life-result-head")).toContainText("丁未");
  await expect(page.locator(".life-result-head")).toContainText("庚辰 · 丁丑 · 甲子 · 庚午");
  expect(lifeRequests).toHaveLength(2);
  expect(lifeRequests[1].birth_value).toBe(lifeRequests[0].birth_value);
  expect(lifeRequests[1].target_year).toBe(2027);

  // Scene jump inherits the same birth data + target year.
  await page.locator(".slice-hub-cards a[href='/yearly-structure']").click();
  await expect(page).toHaveURL(/\/yearly-structure$/);
  expect(await page.evaluate(() => localStorage.getItem("tianji.scenario.target-year.v1"))).toBe("2027");
  await expect(page.getByLabel("出生日期")).toHaveValue("2000-01-07");
  await expect(page.getByLabel("出生时间")).toHaveValue("12:00");
  await expect(page.getByLabel("目标年份")).toHaveValue("2027");
});

test("life-overview: no horizontal overflow at 390px in public mode", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await installFixtures(page);
  await page.goto("/life-overview");
  await page.getByRole("button", { name: "填入示例", exact: true }).click();
  await page.locator(".life-submit").click();
  await expect(page.locator(".life-result")).toBeVisible();
  await assertNoOverflow(page, 390);
  // Strength + dayun screens also stay within 390px in public mode.
  await page.getByRole("tab", { name: "② 旺衰与喜用" }).click();
  await assertNoOverflow(page, 390);
  await page.getByRole("tab", { name: "③ 大运流年" }).click();
  await assertNoOverflow(page, 390);
  await assertPublicClean(page);
});

test("life-overview: screen 1 detail blocks collapsed in public, complete in pro; single public boundary line kept", async ({ page }) => {
  await installFixtures(page);
  await page.goto("/life-overview");
  await page.getByRole("button", { name: "填入示例", exact: true }).click();
  await page.locator(".life-submit").click();
  await expect(page.locator(".life-result")).toBeVisible();
  await page.getByRole("tab", { name: "① 命盘概况" }).click();

  // Remediation: five-elements counts, per-item conditions, and the
  // dayun/strength boundary are collapsed ProfessionalSections in public.
  for (const label of ["天干五行分布与阴阳", "逐项条件说明", "大运与强弱未决边界"]) {
    const section = page.getByLabel(label);
    await expect(section.locator("details").first()).toHaveJSProperty("open", false);
  }
  // The single short public boundary line stays visible.
  await expect(page.locator(".life-boundary")).toBeVisible();
  await expect(page.locator(".life-boundary")).toContainText("不是完整人生预测");

  // In pro mode the same content is present and expanded.
  await page.getByRole("tab", { name: "专业详解" }).click();
  await expect(page.getByLabel("天干五行分布与阴阳")).toContainText("五行计数");
  await expect(page.getByLabel("逐项条件说明")).toContainText("仅限已审核结构事实");
  await expect(page.getByLabel("大运与强弱未决边界")).toContainText("大运与旺衰仍未裁定");
  for (const label of ["天干五行分布与阴阳", "逐项条件说明", "大运与强弱未决边界"]) {
    await expect(page.getByLabel(label).locator("details").first()).toHaveJSProperty("open", true);
  }
});

test("life-overview: dayun heading does not claim current when handover is ambiguous", async ({ page }) => {
  await installFixtures(page);
  await page.goto("/life-overview");
  await page.getByRole("button", { name: "填入示例", exact: true }).click();
  await page.locator("#life-dayun-role").selectOption("male");
  await page.locator(".life-submit").click();
  await expect(page.locator(".life-result")).toBeVisible();
  await page.getByRole("tab", { name: "③ 大运流年" }).click();
  await page.getByRole("button", { name: "查看完整 8 运时间线" }).click();
  const currentBox = page.locator(".slice-dayun-current");
  await expect(currentBox.locator("h4")).toHaveText("大运 · 可能处于交运前后");
  await expect(currentBox).toContainText("可能处于交运前后");
  await expect(currentBox.locator("h4")).not.toHaveText("当前大运");
});


// TJ-031.88: only the live, selected life screen is represented in the directory.
// The existing result fixture is replayed; no additional calculation is requested.
test("life-overview chapter directory follows the selected screen without a new calculation", async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  const posts: Array<Record<string,any>>=[];
  await installFixtures(page,posts);
  await page.goto("/life-overview");
  await page.getByRole("button", {name:"填入示例",exact:true}).click();
  await page.locator(".life-submit").click();
  const nav=page.getByRole("navigation",{name:"本报告章节导航"});
  await expect(nav).toBeVisible();
  const open=nav.getByRole("button",{name:/报告目录/});
  await open.click();
  await expect(nav.locator("ol")).toContainText("命盘概况");
  await expect(nav.locator("ol")).not.toContainText("大运流年");
  await open.click();
  const count=posts.length;
  // The overview's evidence lives inside its active screen, not as a
  // top-level sibling. It remains reachable without switching modes.
  await nav.getByRole("button",{name:"跳转到典籍或依据"}).click();
  await expect(page.locator('[data-report-kind="evidence"]').first().locator(":scope > details")).toHaveJSProperty("open",true);
  await expect.poll(()=>page.locator('[data-report-kind="evidence"]').first().evaluate(el=>el.getBoundingClientRect().top)).toBeGreaterThanOrEqual(60);
  await nav.getByRole("button",{name:"跳转到核心解读"}).click();
  await page.getByRole("tab",{name:/③ 大运流年/}).click();
  await open.click();
  await expect(nav.locator("ol")).toContainText("大运流年");
  await expect(nav.locator("ol")).not.toContainText("命盘概况");
  await nav.locator("ol").getByRole("button",{name:/大运流年/}).click();
  await expect(page.locator('[data-report-section="大运流年"]')).toBeVisible();
  await expect.poll(()=>page.locator('[data-report-section="大运流年"]').evaluate(el=>el.getBoundingClientRect().top)).toBeGreaterThanOrEqual(60);
  expect(posts.length).toBe(count);
  await expect(page.getByTestId("dual-layer-toggle")).toHaveAttribute("data-mode","public");
});
