import { test as baseTest, expect, chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * Lane-local fixture: a FRESH Chromium per test. The local test browser
 * exhausts resources (net::ERR_INSUFFICIENT_RESOURCES) after ~4-5 page
 * loads in one shared browser session (see
 * life-strength-integration.spec.ts), and parallel workers made it
 * worse on this small VM — so each test launches its own browser and
 * closes it afterwards instead of sharing the worker's browser.
 */
const test = baseTest.extend({
  page: async ({}, use) => {
    const browser = await chromium.launch({
      executablePath: process.env.PROTOTYPE_CHROMIUM || undefined,
      // --disable-dev-shm-usage: /dev/shm here is only 794MB; without
      // this the renderer crashes ("Target crashed") on heavy pages.
      args: ["--no-sandbox", "--disable-dev-shm-usage"],
    });
    // TJ-031.22 remediation fix #7：用仓库默认配置的 baseURL（dev server
    // 4174），不要 4180——4180 是 lane 临时配置的端口，仓库里没有
    // 那个配置，CI 下打到 4180 只会遇到死端口。
    const context = await browser.newContext({ baseURL: "http://127.0.0.1:4174" });
    const page = await context.newPage();
    await use(page);
    // Teardown must reap the browser even after a renderer crash, or
    // dead browser processes accumulate and starve later tests
    // (net::ERR_INSUFFICIENT_RESOURCES). Close defensively; a crashed
    // browser's close() can throw, and must not mask the test result.
    await context.close().catch(() => {});
    await browser.close().catch(() => {});
  },
});

/**
 * TJ-031.22 (E0430, Lane F): AI-off verification for every scenario /
 * tool page reachable in the dev server.
 *
 * HONESTY LABEL — every /api reply in this spec is the spec's own test
 * double (page.route stubs, labelled STUB below). No real model is
 * called, no vendor is contacted, and no mock is ever presented as a
 * real interpretation: the /api/v1/ai/interpret route is ABORTED, so a
 * stray call can only fail the test, never render fake interpreted
 * text. The deterministic scenario/domain payloads are synthetic
 * minimal fixtures shaped to the reviewed contracts validated by
 * api.ts (assertScenarioResponse / assertExecuteResponse); they prove
 * FRONTEND AI-off wiring only (deterministic content renders, the AI
 * section shows its honest not_enabled / unavailable state, zero
 * interpret requests). Real engine behavior is covered by backend
 * tests and sealed acceptance, not by this spec. The one exception is
 * the bazi-profile replay, which reuses the reviewed rendering
 * fixtures from tests/fixtures/tj0427-*.json (same as
 * tj0427-bazi-profile-research.spec.ts).
 *
 * What each test proves:
 *  - the page renders its deterministic content fully readable with
 *    AI off;
 *  - the AI section (where present) shows the honest not_enabled /
 *    unavailable state with zero interpreted text and no "生成 AI 解读"
 *    button;
 *  - NO request to POST /api/v1/ai/interpret is ever issued
 *    (recorded via page.on("request") and asserted empty; the route
 *    itself is aborted so a call could not return text anyway);
 *  - pages without an AI section render deterministically with no
 *    ai-interpretation-section in the DOM at all.
 */

const here = path.dirname(new URL(import.meta.url).pathname);

function loadFixture(name: string) {
  return JSON.parse(readFileSync(path.join(here, "fixtures", name), "utf-8"));
}

const BAZI_DOMAIN = loadFixture("tj0427-bazi-profile-domain.json");
const BAZI_SCENARIO = loadFixture("tj0427-bazi-profile-scenario.json");
const TRUE_SOLAR = loadFixture("tj0427-true-solar.json");

const DREAM_A = "我梦见一条蛇咬住我的手";

// --- STUB: reviewed dream-interpret shape (same contract as
// tj0428-ai-interpret.spec.ts dreamFixture) ---
function dreamInterpretStub() {
  return {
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
        cultural_reading: "蛇咬人主得大财。",
        short_quote: "蛇咬人主得大财",
        source_title: "周公解梦",
        evidence_level: "C",
      },
    ],
    relations: [],
    unreviewed_topics: [],
    boundaries: ["仅展示已审核传统占梦条目，不代表个人运势、健康或未来事件。"],
    notice: "仅展示已审核传统占梦条目，不代表个人运势、健康或未来事件。",
    ai_interpretation: { status: "not_enabled", enabled: false, message: "AI 解读尚未启用。" },
  };
}

// --- STUB: dream-culture lookup (same shape as b028-booklet-stubs) ---
function dreamCultureStub() {
  const notice = "仅展示已审核传统占梦条目，不代表个人运势、健康或未来事件。";
  return {
    api_version: "v1",
    status: "reviewed_cultural_matches",
    public_release: true,
    cultural_reference_only: true,
    ai_enabled: false,
    personal_prediction: false,
    matches: [
      {
        scene: "蛇咬人",
        matched_texts: ["一条蛇咬住我"],
        cultural_reading: "此条目将蛇咬人的梦象关联得财，是传统占梦文本中的象征说法。",
        short_quote: "蛇咬人主得大财",
        source_title: "《周公解梦》固定电子本",
        evidence_level: "C",
      },
    ],
    unreviewed_topics: [],
    notice,
  };
}

// --- STUB: shared evidence + pillars (synthetic, contract-shaped) ---
const EVIDENCE = {
  E01: {
    classic_title: "《周公解梦》固定电子本",
    original_text: "子午相冲之例",
    evidence_level: "C",
  },
};

const PILLARS = [
  { name: "year", ganzhi: "己卯", stem: { value: "己", ten_god: "七杀" }, branch: { value: "卯", hidden_stems: [{ stem: "乙", ten_god: "偏财" }] } },
  { name: "month", ganzhi: "丁丑", stem: { value: "丁", ten_god: "食神" }, branch: { value: "丑", hidden_stems: [{ stem: "己", ten_god: "七杀" }, { stem: "癸", ten_god: "偏财" }, { stem: "辛", ten_god: "偏印" }] } },
  { name: "day", ganzhi: "甲子", stem: { value: "甲", ten_god: "日主" }, branch: { value: "子", hidden_stems: [{ stem: "癸", ten_god: "正印" }] } },
  { name: "hour", ganzhi: "庚午", stem: { value: "庚", ten_god: "正官" }, branch: { value: "午", hidden_stems: [{ stem: "丁", ten_god: "伤官" }, { stem: "己", ten_god: "正财" }] } },
];

const NATAL = {
  day_master: { stem: "甲", element: "木", polarity: "阳" },
  pillars: PILLARS,
};

function limitedScenario(
  scenarioId: string,
  scope: string,
  result: Record<string, unknown>,
  extra: Record<string, unknown> = {},
) {
  return {
    scenario_id: scenarioId,
    status: "production_limited",
    public_release: false,
    deterministic: true,
    result: { release_scope: scope, ...result },
    rule_matches: [],
    trace: [{ step: "stub trace" }],
    evidence: EVIDENCE,
    warnings: [],
    limitations: ["结构命中或未命中都不等于现实结果。"],
    ...extra,
  };
}

function executeResponse(domain: string, variant: string, chart: Record<string, unknown>) {
  return {
    domain,
    variant,
    mode: "production",
    deterministic: true,
    chart,
    rule_matches: [],
    trace: [{ step: "stub trace" }],
    evidence: EVIDENCE,
    warnings: [],
    limitations: ["仅展示已审核的结构关系，不作吉凶推断。"],
    explanation: null,
    explanation_status: "disabled",
    explanation_error: null,
  };
}

// --- STUB: daily / yearly / period scenarios ---
function dailyStub() {
  return limitedScenario("daily", "daily_structure_only", {
    target_day: { date: "2026-12-02", ganzhi: "丙午", stem: "丙", stem_ten_god: "七杀", structure_group_label: "七杀" },
    natal: NATAL,
    xianchi: {
      target_day_activation: {
        year_branch_basis: { matched: true },
        day_branch_basis: { matched: false },
      },
    },
    day_branch_interactions: {
      flow_branch: "午",
      hits: [
        { relation_type: "clash", flow_branch: "午", natal_branch: "子", natal_pillar: "day", rule_id: "stub.rule.daily", evidence_ids: ["E01"] },
      ],
    },
    summary: { text: "当日天干丙相对日主甲为七杀。" },
  });
}

function periodDays(start: string, count: number) {
  const ganzhi = ["甲子", "乙丑", "丙寅", "丁卯", "戊辰", "己巳", "庚午", "辛未", "壬申", "癸酉",
    "甲戌", "乙亥", "丙子", "丁丑", "戊寅", "己卯", "庚辰", "辛巳", "壬午", "癸未",
    "甲申", "乙酉", "丙戌", "丁亥", "戊子", "己丑", "庚寅", "辛卯", "壬辰", "癸巳"];
  const [y, m, d] = start.split("-").map(Number);
  const days = [];
  for (let i = 0; i < count; i++) {
    const date = new Date(Date.UTC(y, m - 1, d + i));
    const iso = date.toISOString().slice(0, 10);
    days.push({
      date: iso,
      ganzhi: ganzhi[i % ganzhi.length],
      stem_ten_god: "比肩",
      structure_group_label: "比劫",
      xianchi_hit_count: iso === "2026-12-02" ? 1 : 0,
      branch_interactions: { hits: [] },
    });
  }
  return days;
}

function weeklyStub() {
  return limitedScenario("weekly", "weekly_structure_only", {
    week: { anchor_date: "2026-12-02", start_date: "2026-11-30", end_date: "2026-12-06", days: periodDays("2026-11-30", 7) },
    summary: {
      structure_group_counts: { wealth: 1, authority: 1, output: 1, resource: 2, peers: 2 },
      xianchi_hit_dates: [{ date: "2026-12-02" }],
      branch_relation_dates: [],
      branch_relation_counts: {},
    },
    natal: { day_master: { stem: "甲" } },
  });
}

function monthlyStub() {
  return limitedScenario("monthly", "monthly_structure_only", {
    month: { target_month: "2026-12", days: periodDays("2026-12-01", 30) },
    summary: {
      structure_group_counts: { wealth: 6, authority: 6, output: 6, resource: 6, peers: 6 },
      xianchi_hit_dates: [{ date: "2026-12-02" }],
      branch_relation_dates: [],
      branch_relation_counts: {},
    },
    natal: { day_master: { stem: "甲" } },
  });
}

function yearlyStub() {
  return limitedScenario(
    "yearly",
    "annual_structure_only",
    {
      target_year: { year: 2026, ganzhi: "丙午", stem: "丙", branch: "午", stem_ten_god: "七杀", year_boundary: "立春后出生，年柱以丙午计。" },
      natal: NATAL,
      annual_branch_interactions: {
        flow_branch: "午",
        evaluated_pairs: 4,
        hits: [
          { relation_type: "clash", flow_branch: "午", natal_branch: "子", natal_pillar: "day", rule_id: "stub.rule.yearly", evidence_ids: ["E01"] },
        ],
      },
    },
    { rule_matches: [{ rule_id: "bazi.scenario.annual_branch_relations" }] },
  );
}

// --- STUB: romance (same shape as b028-booklet-stubs romanceStub) ---
function romanceStub(year: number) {
  const target = year === 2027
    ? { ganzhi: "丁未", branch: "未", relation: "harm", relationName: "六害" }
    : { ganzhi: "丙午", branch: "午", relation: "clash", relationName: "六冲" };
  return limitedScenario("romance", "xianchi_structure_only", {
    natal: { pillars: PILLARS },
    xianchi: {
      targets: { year_branch: "子", day_branch: "酉" },
      natal_matches: [{ basis: "year_branch", pillar: "day" }],
    },
    target_year_activation: {
      year_branch_basis: { matched: false },
      day_branch_basis: { matched: false },
    },
    target_year: { year, ganzhi: target.ganzhi, branch: target.branch },
    spouse_palace_year_relations: {
      natal_day_branch: "子",
      target_year_branch: target.branch,
      relations: [
        { relation_type: target.relation, natal_branch: "子", flow_branch: target.branch, rule_id: "stub.rule.spouse", evidence_ids: ["E01"] },
      ],
    },
  });
}

// --- STUB: life (same shape as b028-booklet-stubs lifeStub) ---
function lifeStub() {
  return limitedScenario("life", "deterministic_aggregate_only", {
    target_year: 2026,
    profile: {
      pillars: PILLARS,
      day_master: { stem: "甲" },
      strength_context: { boundary: "旺衰仍未裁定。" },
    },
    integrated_reading: {
      headline: "四源同盘同年的交叉核对",
      foundation: "命盘因素来自已审四柱。",
      career: "事业财运来自已审十神位置。",
      romance: "桃花与夫妻宫来自已审地支关系。",
      cross_rule: "四源出生盘与目标年一致。",
      evidence_ids: ["E01"],
      dayun: "大运仍未裁定。",
      boundary: "不是完整人生预测。",
    },
    integration_provenance: {
      all_natal_charts_identical: true,
      all_target_years_identical: true,
      evidence_contributions: [
        { scenario: "profile", evidence_ids: ["E01", "E02"] },
        { scenario: "yearly", evidence_ids: ["E01"] },
        { scenario: "romance", evidence_ids: ["E01"] },
        { scenario: "career", evidence_ids: ["E02"] },
      ],
    },
    yearly: {
      target_year: { year: 2026, ganzhi: "丙午" },
      annual_branch_interactions: { evaluated_pairs: 4, hits: [] },
    },
    romance: {
      target_year: { year: 2026 },
      xianchi: { targets: { year_branch: "子", day_branch: "酉" } },
      target_year_activation: {},
      spouse_palace_year_relations: null,
    },
    career: { structure_groups: {}, interpretation_cards: [], target_year: { year: 2026 } },
    highlights: [],
  });
}

// --- STUB: career ---
function careerStub() {
  const group = (label: string, tenGods: string[], visible: number, hidden: number) => ({
    label,
    ten_gods: tenGods,
    visible_count: visible,
    hidden_count: hidden,
    occurrences: [],
  });
  return limitedScenario("career", "career_wealth_structure_only", {
    natal: NATAL,
    target_year: { year: 2026, ganzhi: "丙午", stem: "丙", stem_ten_god: "七杀", structure_group: "authority", structure_group_label: "官杀" },
    structure_groups: {
      wealth: group("财星", ["正财", "偏财"], 1, 0),
      authority: group("官杀", ["正官", "七杀"], 1, 0),
      output: group("食伤", ["食神", "伤官"], 0, 1),
      resource: group("印星", ["正印", "偏印"], 0, 1),
      peers: group("比劫", ["比肩", "劫财"], 0, 0),
    },
    interpretation_cards: [],
    annual_reading: {
      headline: "2026 年流年十神与原局综合解读",
      year_context: "2026 年流年天干丙相对日主甲为七杀。",
      natal_context: "回看原局：官杀在时柱明见。",
      boundary: "未判定月令旺衰，不作吉凶判断。",
      evidence_ids: ["E01"],
      annual_branch_interactions: { flow_branch: "午", evaluated_pairs: 4, hits: [] },
    },
    strength_presentation: null,
    pattern_presentation: null,
    xiyong_presentation: null,
  });
}

// --- STUB: compatibility ---
function compatibilityStub() {
  const person = (stem: string, element: string, dayBranch: string) => ({
    day_master: { stem, element, polarity: "阳" },
    pillars: PILLARS,
    spouse_palace: { day_branch: dayBranch },
  });
  return limitedScenario("compatibility", "two_person_structure_only", {
    person_a: person("甲", "木", "子"),
    person_b: person("丙", "火", "午"),
    day_master_relations: {
      a_sees_b: { subject_day_master: "甲", other_day_master: "丙", ten_god: "食神" },
      b_sees_a: { subject_day_master: "丙", other_day_master: "甲", ten_god: "偏印" },
    },
    reviewed_cross_relations: {
      day_master_five_combination: { stems: ["甲", "己"], matched: false },
      spouse_palace_relation: {
        person_a_day_branch: "子",
        person_b_day_branch: "午",
        relations: [{ kind: "clash", branches: ["子", "午"] }],
      },
    },
    xianchi_cross_matches: {
      a_targets_vs_b: { targets: { year_branch: "子", day_branch: "酉" }, matches: [] },
      b_targets_vs_a: { targets: { year_branch: "午", day_branch: "卯" }, matches: [] },
    },
    cross_relation_matrix: { hits: [] },
    relation_evidence_matrix: [],
  });
}

// --- STUB: liuyao domain (Question page) ---
function liuyaoStub() {
  const line = (position: number, moving: boolean) => ({
    position,
    spirit: "青龙",
    relative: "父母",
    najia: "甲子",
    element: "水",
    moving,
    empty: false,
    month_break: false,
  });
  return executeResponse("liuyao", "jingfang-eight-palaces-v1", {
    original: { name: "乾为天", number: 1, lower: "乾", upper: "乾" },
    changed: { name: "天风姤", number: 44, lower: "巽", upper: "乾" },
    palace: { palace: "乾", sequence: "首卦", element: "金" },
    changing_lines: [1],
    empty_branches: ["子", "丑"],
    lines: [1, 2, 3, 4, 5, 6].map((position) => line(position, position === 1)),
    zhouyi_classic: {
      scope: "verbatim_classical_excerpts_only",
      title: "周易",
      source_level: "传世古籍",
      original: {
        number: 1,
        name: "乾为天",
        judgment: "元亨利贞。",
        image: "天行健，君子以自强不息。",
        moving_line_texts: [{ line: 1, position: "初九", text: "潛龍勿用。" }],
      },
      changed: { number: 44, name: "天风姤", judgment: "姤，女壮，勿用取女。" },
    },
  });
}

// --- STUB: yijing domain (DomainHome /yijing tool) ---
function yijingStub() {
  const hex = (name: string, number: number, lower: string, upper: string) => ({ name, number, lower, upper });
  return executeResponse("yijing", "bottom-up-six-lines-v1", {
    original: hex("乾为天", 1, "乾", "乾"),
    change: hex("天风姤", 44, "巽", "乾"),
    opposite: hex("坤为地", 2, "坤", "坤"),
    inverse: hex("天风姤", 44, "巽", "乾"),
    nuclear: hex("乾为天", 1, "乾", "乾"),
  });
}

function liurenStub() {
  return executeResponse("liuren", "daquan-nine-methods-lodged-stems-v1", {
    month_general: { name: "月将", branch: "子", terms: ["大雪", "冬至"] },
    method: "贼克法",
    transmissions: ["甲子", "乙丑", "丙寅"],
    four_lessons: [
      { upper: "甲", lower: "乙" },
      { upper: "丙", lower: "丁" },
      { upper: "戊", lower: "己" },
      { upper: "庚", lower: "辛" },
    ],
    sky_plate: { 子: "丑", 丑: "寅" },
    limitations: ["仅盘面结构，不作吉凶推断。"],
  });
}

function ziweiStub() {
  return executeResponse("ziwei", "quanshu-lunar-iztro-mutagen-v1", {
    life_palace: "子",
    body_palace: "午",
    life_ganzhi: "甲子",
    bureau: { element: "水", number: 2 },
    palaces: { 命宫: "子", 兄弟: "丑" },
    major_stars: { 紫微: "子", 天府: "午" },
    auxiliary_stars: { 左辅: "丑" },
    auxiliary_variant: "全书系辅星",
    four_transformations: { 化禄: "廉贞" },
    mutagen_variant: "钦天四化",
    input_scope: "仅非闰月农历输入。",
  });
}

function qimenStub() {
  return executeResponse("qimen", "qfdk-exact-term-midnight-v2", {
    dun: "阳遁",
    bureau: 1,
    yuan: "上元",
    calendar: { solar_term: "立春" },
    day_ganzhi: "甲子",
    hour_ganzhi: "甲子",
    chief_star: { names: ["天蓬"], palace: "坎" },
    chief_door: { name: "休门", palace: "坎" },
    star_positions: { 天蓬: "坎" },
    door_positions: { 休门: "坎" },
    deity_positions: { 值符: "坎" },
    scope: "固定奇门遁甲转盘口径。",
    center_star_policy: "中宫寄宫口径：寄坤二宫。",
  });
}

function fengshuiStub() {
  return executeResponse("fengshui", "compass-half-open-explicit-epoch-v1", {
    degrees: 120,
    mountain: "午山",
    mountain_element: "火",
    trigram: "离",
    trigram_element: "火",
    opposite: "子山",
  });
}

// --- AI-off harness ---
async function installAiOff(
  page: import("@playwright/test").Page,
  opts: { status?: "not_enabled" | "fail" } = {},
) {
  const interpretCalls: string[] = [];
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      new URL(request.url()).pathname === "/api/v1/ai/interpret"
    ) {
      interpretCalls.push(request.postData() || "");
    }
  });
  // STUB: the interpret route is ABORTED — a stray call can only fail
  // the test, never render fake interpreted text.
  await page.route("**/api/v1/ai/interpret", (route) => route.abort("failed"));
  if (opts.status === "fail") {
    await page.route("**/api/v1/ai/status", (route) => route.abort("failed"));
  } else {
    await page.route("**/api/v1/ai/status", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          api_version: "v1",
          ai_enabled: false,
          vendor_available: false,
          vendors: [],
          message: "AI 解读尚未启用。",
        }),
      }),
    );
  }
  return { interpretCalls };
}

async function installDeterministic(page: import("@playwright/test").Page) {
  await page.route("**/api/v1/scenarios/public", async (route) => {
    const body = route.request().postDataJSON() as {
      scenario_id: string;
      input: { target_year?: number };
    };
    switch (body?.scenario_id) {
      case "daily":
        return route.fulfill({ status: 200, json: dailyStub() });
      case "weekly":
        return route.fulfill({ status: 200, json: weeklyStub() });
      case "monthly":
        return route.fulfill({ status: 200, json: monthlyStub() });
      case "yearly":
        return route.fulfill({ status: 200, json: yearlyStub() });
      case "romance":
        return route.fulfill({ status: 200, json: romanceStub(body.input.target_year ?? 2026) });
      case "life":
        return route.fulfill({ status: 200, json: lifeStub() });
      case "career":
        return route.fulfill({ status: 200, json: careerStub() });
      case "compatibility":
        return route.fulfill({ status: 200, json: compatibilityStub() });
      case "bazi-profile":
        return route.fulfill({ status: 200, json: BAZI_SCENARIO });
      case "true-solar":
        return route.fulfill({ status: 200, json: TRUE_SOLAR });
      default:
        return route.continue();
    }
  });
  await page.route("**/api/v1/public/execute", async (route) => {
    const body = route.request().postDataJSON() as { domain: string };
    switch (body?.domain) {
      case "bazi":
        return route.fulfill({ status: 200, json: BAZI_DOMAIN });
      case "liuyao":
        return route.fulfill({ status: 200, json: liuyaoStub() });
      case "yijing":
        return route.fulfill({ status: 200, json: yijingStub() });
      case "liuren":
        return route.fulfill({ status: 200, json: liurenStub() });
      case "ziwei":
        return route.fulfill({ status: 200, json: ziweiStub() });
      case "qimen":
        return route.fulfill({ status: 200, json: qimenStub() });
      case "fengshui":
        return route.fulfill({ status: 200, json: fengshuiStub() });
      default:
        return route.continue();
    }
  });
  await page.route("**/api/v1/dream/interpret", (route) =>
    route.fulfill({ status: 200, json: dreamInterpretStub() }),
  );
  await page.route("**/api/v1/dream/culture", (route) =>
    route.fulfill({ status: 200, json: dreamCultureStub() }),
  );
}

/** The AI section (where present) must show the honest not_enabled state. */
async function expectAiSectionNotEnabled(page: import("@playwright/test").Page) {
  const section = page.getByTestId("ai-interpretation-section");
  await expect(section).toBeVisible();
  await expect(section).toHaveAttribute("data-ai-status", "not_enabled");
  await expect(section.getByRole("heading", { name: "未启用" })).toBeVisible();
  await expect(section).toContainText("AI 解读尚未启用");
  await expect(page.getByRole("button", { name: "生成 AI 解读" })).toHaveCount(0);
  // Zero interpreted text anywhere: no rendered interpretation body,
  // no regenerate button.
  await expect(page.locator(".ai-interpretation-text")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "重新生成" })).toHaveCount(0);
}

function expectNoInterpretCalls(interpretCalls: string[]) {
  expect(interpretCalls).toHaveLength(0);
}

async function expectNoAiSection(page: import("@playwright/test").Page) {
  await expect(page.getByTestId("ai-interpretation-section")).toHaveCount(0);
}

// --- Pages WITH an AI section ---

test("bazi-profile: deterministic result readable, AI honestly not enabled, zero interpret calls", async ({ page }) => {
  const { interpretCalls } = await installAiOff(page);
  await installDeterministic(page);
  await page.goto("/bazi-profile");
  await page.getByRole("button", { name: "填入示例" }).click();
  await page.getByRole("button", { name: "生成基础档案" }).click();
  await expect(page.locator(".bazi-live-result")).toBeVisible();
  await expect(page.locator(".bazi-live-result")).toContainText("日主");
  await expectAiSectionNotEnabled(page);
  expectNoInterpretCalls(interpretCalls);
});

test("career-wealth-structure: deterministic result readable, AI honestly not enabled, zero interpret calls", async ({ page }) => {
  const { interpretCalls } = await installAiOff(page);
  await installDeterministic(page);
  await page.goto("/career-wealth-structure");
  await page.getByRole("button", { name: "填入示例" }).click();
  await page.getByLabel("观察年份").fill("2026");
  await page.getByRole("button", { name: "查看事业财运结构" }).click();
  await expect(page.locator(".career-result")).toBeVisible();
  await expect(page.locator(".career-groups")).toBeVisible();
  await expectAiSectionNotEnabled(page);
  expectNoInterpretCalls(interpretCalls);
});

test("compatibility-structure: deterministic result readable, AI honestly not enabled, zero interpret calls", async ({ page }) => {
  const { interpretCalls } = await installAiOff(page);
  await installDeterministic(page);
  await page.goto("/compatibility-structure");
  await page.getByRole("button", { name: "填入双人示例" }).click();
  await page.getByRole("button", { name: "生成双人结构" }).click();
  await expect(page.locator(".compat-result")).toBeVisible();
  await expect(page.locator(".compat-result-head h2")).toContainText("我 × 对方");
  await expectAiSectionNotEnabled(page);
  expectNoInterpretCalls(interpretCalls);
});

test("dream-interpret: deterministic result readable, AI honestly not enabled, zero interpret calls", async ({ page }) => {
  const { interpretCalls } = await installAiOff(page);
  await installDeterministic(page);
  await page.goto("/dream-interpret");
  await page.getByLabel("梦境叙述").fill(DREAM_A);
  await page.getByRole("button", { name: "解读梦境" }).click();
  await expect(page.getByRole("heading", { name: "梦境解读" })).toBeVisible();
  await expect(page.locator(".dream-interpret-symbol")).toHaveCount(1);
  await expectAiSectionNotEnabled(page);
  expectNoInterpretCalls(interpretCalls);
});

test("dream-interpret: AI status fetch failure shows honest unavailable state, zero interpret calls", async ({ page }) => {
  const { interpretCalls } = await installAiOff(page, { status: "fail" });
  await installDeterministic(page);
  await page.goto("/dream-interpret");
  await page.getByLabel("梦境叙述").fill(DREAM_A);
  await page.getByRole("button", { name: "解读梦境" }).click();
  await expect(page.getByRole("heading", { name: "梦境解读" })).toBeVisible();
  const section = page.getByTestId("ai-interpretation-section");
  await expect(section).toBeVisible();
  await expect(section).toHaveAttribute("data-ai-status", "unavailable");
  await expect(section.getByRole("heading", { name: "暂不可用" })).toBeVisible();
  await expect(section).toContainText("AI 状态暂不可用");
  await expect(page.getByRole("button", { name: "生成 AI 解读" })).toHaveCount(0);
  await expect(page.locator(".ai-interpretation-text")).toHaveCount(0);
  expectNoInterpretCalls(interpretCalls);
});

test("life-overview: deterministic result readable, AI honestly not enabled, zero interpret calls", async ({ page }) => {
  const { interpretCalls } = await installAiOff(page);
  await installDeterministic(page);
  await page.goto("/life-overview");
  await page.getByRole("button", { name: "填入示例" }).click();
  await page.getByLabel("观察年份").fill("2026");
  await page.getByRole("button", { name: /生成人生总览|生成我的人生总览/ }).click();
  await expect(page.locator(".life-result")).toBeVisible();
  await expect(page.locator(".life-result-head")).toContainText("己卯 · 丁丑 · 甲子 · 庚午");
  await expectAiSectionNotEnabled(page);
  expectNoInterpretCalls(interpretCalls);
});

test("ask (liuyao): deterministic result readable, AI honestly not enabled, zero interpret calls", async ({ page }) => {
  const { interpretCalls } = await installAiOff(page);
  await installDeterministic(page);
  await page.goto("/ask");
  await page.getByPlaceholder("例如：现在这个工作机会，我是否适合继续推进？").fill("这件事情下一步该怎样考虑？");
  // NOTE: getByLabel("起卦时间") is ambiguous — the question textarea's
  // label text also contains “起卦时间”. Use exact role locators.
  await page.getByRole("textbox", { name: "起卦日期", exact: true }).fill("2026-10-09");
  await page.getByRole("textbox", { name: "起卦时间", exact: true }).fill("17:30");
  await page.getByRole("button", { name: "一次投完六次" }).click();
  await expect(page.getByRole("progressbar", { name: "起卦进度" })).toHaveAttribute("aria-valuenow", "6");
  await page.getByRole("button", { name: "开始推演" }).click();
  await expect(page.locator(".live-result")).toBeVisible();
  await expect(page.locator(".live-lines .live-line")).toHaveCount(6);
  await expect(page.getByLabel("本卦与动爻周易原典")).toContainText("乾为天");
  await expectAiSectionNotEnabled(page);
  expectNoInterpretCalls(interpretCalls);
});

test("romance-structure: deterministic result readable, AI honestly not enabled, zero interpret calls", async ({ page }) => {
  const { interpretCalls } = await installAiOff(page);
  await installDeterministic(page);
  await page.goto("/romance-structure");
  await page.getByRole("button", { name: "填入示例" }).click();
  await page.getByLabel("观察年份").fill("2026");
  await page.getByRole("button", { name: "查看桃花结构" }).click();
  await expect(page.locator(".romance-result")).toBeVisible();
  await expect(page.locator(".romance-result-head")).toContainText("丙午");
  await expectAiSectionNotEnabled(page);
  expectNoInterpretCalls(interpretCalls);
});

// --- Pages WITHOUT an AI section (deterministic only) ---
// (TJ-031.36 / E0446: the four period pages moved to the WITH section
// below; no page is left in this section.)

// --- Pages WITH an AI section (TJ-031.36 / E0446: daily / weekly /
// monthly / yearly wired to AiInterpretationSection) ---

test("daily-structure: deterministic result readable, AI honestly not enabled, zero interpret calls", async ({ page }) => {
  const { interpretCalls } = await installAiOff(page);
  await installDeterministic(page);
  await page.goto("/daily-structure");
  await page.getByRole("button", { name: "填入示例" }).click();
  // The synthetic daily result has a fixed date; send the same date.
  await page.getByLabel("查看日期").fill("2026-12-02");
  await page.locator('form button[type="submit"]').click();
  await expect(page.locator(".daily-result")).toBeVisible();
  await expect(page.locator(".daily-result-head")).toContainText("丙午");
  await expect(page.locator(".daily-result")).toContainText("日主");
  await expectAiSectionNotEnabled(page);
  expectNoInterpretCalls(interpretCalls);
});

test("weekly-structure: deterministic result readable, AI honestly not enabled, zero interpret calls", async ({ page }) => {
  const { interpretCalls } = await installAiOff(page);
  await installDeterministic(page);
  await page.goto("/weekly-structure");
  await page.getByLabel("出生日期").fill("2000-01-07");
  await page.getByLabel("出生时间").fill("12:00");
  await page.getByLabel("本周参考日期").fill("2026-12-02");
  await page.getByRole("button", { name: "查看本周结构" }).click();
  await expect(page.locator(".period-result")).toBeVisible();
  await expect(page.locator(".period-result-head")).toContainText("2026-11-30 → 2026-12-06");
  await expect(page.locator(".period-days article")).toHaveCount(7);
  await expectAiSectionNotEnabled(page);
  expectNoInterpretCalls(interpretCalls);
});

test("monthly-structure: deterministic result readable, AI honestly not enabled, zero interpret calls", async ({ page }) => {
  const { interpretCalls } = await installAiOff(page);
  await installDeterministic(page);
  await page.goto("/monthly-structure");
  await page.getByLabel("出生日期").fill("2000-01-07");
  await page.getByLabel("出生时间").fill("12:00");
  await page.getByLabel("查看月份").fill("2026-12");
  await page.getByRole("button", { name: "查看本月结构" }).click();
  await expect(page.locator(".period-result")).toBeVisible();
  await expect(page.locator(".period-result-head")).toContainText("2026-12");
  await expect(page.locator(".period-days article")).toHaveCount(30);
  await expectAiSectionNotEnabled(page);
  expectNoInterpretCalls(interpretCalls);
});

test("yearly-structure: deterministic result readable, AI honestly not enabled, zero interpret calls", async ({ page }) => {
  const { interpretCalls } = await installAiOff(page);
  await installDeterministic(page);
  await page.goto("/yearly-structure");
  await page.getByRole("button", { name: "填入示例" }).click();
  await page.getByLabel("目标年份").fill("2026");
  await page.getByRole("button", { name: "查看 2026 流年结构" }).click();
  await expect(page.locator(".yearly-result")).toBeVisible();
  await expect(page.locator(".yearly-result-head")).toContainText("丙午");
  await expect(page.locator(".yearly-result-head")).toContainText("七杀");
  await expectAiSectionNotEnabled(page);
  expectNoInterpretCalls(interpretCalls);
});

test("daily-structure: interpret request carries a stable UUID v4 X-Tianji-Anon from localStorage (TJ-031.36)", async ({ page }) => {
  // STUB: status says enabled and interpret returns a degraded shape;
  // no real model is involved. This pins only the anon-id wiring the
  // D4 rate limit keys on.
  const anonHeaders: (string | undefined)[] = [];
  await page.route("**/api/v1/ai/status", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        api_version: "v1",
        ai_enabled: true,
        vendor_available: true,
        vendors: [],
        message: "AI 解读已启用。",
      }),
    }),
  );
  await page.route("**/api/v1/ai/interpret", (route) => {
    anonHeaders.push(route.request().headers()["x-tianji-anon"]);
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        api_version: "v1",
        scene: "daily",
        status: "degraded",
        enabled: true,
        text: null,
        citations: [],
        notice: "AI 解读暂时不可用。",
        model_calls: 0,
        reason: "stub",
        basis: {},
      }),
    });
  });
  await installDeterministic(page);
  await page.goto("/daily-structure");
  await page.getByRole("button", { name: "填入示例" }).click();
  // The synthetic daily result has a fixed date; send the same date.
  await page.getByLabel("查看日期").fill("2026-12-02");
  await page.locator('form button[type="submit"]').click();
  await expect(page.locator(".daily-result")).toBeVisible();
  await page.getByRole("button", { name: "生成 AI 解读" }).click();
  await expect(page.getByRole("button", { name: "再试一次" })).toBeVisible();
  await page.getByRole("button", { name: "再试一次" }).click();
  await expect.poll(() => anonHeaders.length).toBe(2);
  const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  expect(anonHeaders[0]).toMatch(uuidV4);
  expect(anonHeaders[1]).toBe(anonHeaders[0]);
  const stored = await page.evaluate(() => window.localStorage.getItem("tianji-anon-id"));
  expect(stored).toBe(anonHeaders[0]);
});

test("dream-culture: deterministic lookup readable, AI section wired and not_enabled, zero interpret calls", async ({ page }) => {
  const { interpretCalls } = await installAiOff(page);
  await installDeterministic(page);
  await page.goto("/dream-culture");
  await page.getByLabel("梦境叙述").fill("我梦见一条蛇咬住我的手");
  await page.getByRole("button", { name: "查阅梦象" }).click();
  await expect(page.getByRole("heading", { name: "梦象查阅结果" })).toBeVisible();
  await expect(page.locator(".dream-culture-match")).toHaveCount(1);
  await expect(page.locator(".dream-culture-match").first()).toContainText("蛇咬人主得大财");
  // TJ-031.22 integration wires the dream scene here (Lane F handoff
  // §2.2): the section is present and honestly not_enabled.
  await expectAiSectionNotEnabled(page);
  expectNoInterpretCalls(interpretCalls);
});

// --- DomainHome tools ---

test("yijing tool: deterministic result readable, AI section wired and not_enabled, zero interpret calls", async ({ page }) => {
  const { interpretCalls } = await installAiOff(page);
  await installDeterministic(page);
  await page.goto("/yijing");
  await page.getByRole("button", { name: "填入示例" }).click();
  await page.getByRole("button", { name: "确认资料" }).click();
  const result = page.getByLabel("周易真实计算结果");
  await expect(result).toBeVisible();
  await expect(result).toContainText("乾为天");
  // TJ-031.22 integration wires the yijing scene here (Lane F handoff
  // §2.1): the section is present and honestly not_enabled.
  await expectAiSectionNotEnabled(page);
  expectNoInterpretCalls(interpretCalls);
});

test("liuren tool: deterministic result readable, no AI section, zero interpret calls", async ({ page }) => {
  const { interpretCalls } = await installAiOff(page);
  await installDeterministic(page);
  await page.goto("/liuren");
  await page.getByRole("button", { name: "填入示例" }).click();
  await page.getByRole("button", { name: "确认资料" }).click();
  const result = page.getByLabel("六壬真实计算结果");
  await expect(result).toBeVisible();
  await expect(result).toContainText("三传");
  await expectNoAiSection(page);
  expectNoInterpretCalls(interpretCalls);
});

test("ziwei tool: deterministic result readable, no AI section, zero interpret calls", async ({ page }) => {
  const { interpretCalls } = await installAiOff(page);
  await installDeterministic(page);
  await page.goto("/ziwei");
  await page.getByRole("button", { name: "填入示例" }).click();
  await page.getByRole("button", { name: "确认资料" }).click();
  const result = page.getByLabel("紫微真实计算结果");
  await expect(result).toBeVisible();
  await expect(result).toContainText("命宫");
  await expectNoAiSection(page);
  expectNoInterpretCalls(interpretCalls);
});

test("qimen tool: deterministic result readable, no AI section, zero interpret calls", async ({ page }) => {
  const { interpretCalls } = await installAiOff(page);
  await installDeterministic(page);
  await page.goto("/qimen");
  await page.getByRole("button", { name: "填入示例" }).click();
  await page.getByRole("button", { name: "确认资料" }).click();
  const result = page.getByLabel("奇门真实计算结果");
  await expect(result).toBeVisible();
  await expect(result).toContainText("值符");
  await expectNoAiSection(page);
  expectNoInterpretCalls(interpretCalls);
});

test("fengshui tool: deterministic result readable, no AI section, zero interpret calls", async ({ page }) => {
  const { interpretCalls } = await installAiOff(page);
  await installDeterministic(page);
  await page.goto("/fengshui");
  await page.getByRole("button", { name: "填入示例" }).click();
  await page.getByRole("button", { name: "确认资料" }).click();
  const result = page.getByLabel("风水真实计算结果");
  await expect(result).toBeVisible();
  await expect(result).toContainText("午山");
  await expectNoAiSection(page);
  expectNoInterpretCalls(interpretCalls);
});

test("bazi tool page: shared real calculation entry, no fake summary or AI call", async ({ page }) => {
  const { interpretCalls } = await installAiOff(page);
  await installDeterministic(page);
  await page.goto("/bazi");
  const entry=page.getByRole("link",{name:"进入真实八字排盘",exact:true});
  await expect(entry).toBeVisible();
  await expect(entry).toHaveAttribute("href","/bazi-profile");
  await expect(page.getByLabel("输入资料摘要")).toHaveCount(0);
  await expect(page.locator(".entry-workspace form")).toHaveCount(0);
  await expectNoAiSection(page);
  expectNoInterpretCalls(interpretCalls);
});

test("liuyao tool page: real-result path with controlled HTTP fixture, AI remains off", async ({ page }) => {
  const { interpretCalls } = await installAiOff(page);
  await installDeterministic(page);
  await page.goto("/liuyao");
  await page.getByRole("button", { name: "填入示例" }).click();
  await page.getByRole("button", { name: "确认资料" }).click();
  await expect(page.getByLabel("六爻真实计算结果")).toBeVisible();
  await expect(page.getByLabel("六爻真实计算结果")).toContainText("乾为天");
  await expect(page.getByLabel("输入资料摘要")).toHaveCount(0);
  await expectAiSectionNotEnabled(page);
  expectNoInterpretCalls(interpretCalls);
});

test("liuyao result sample page: static sample readable, no AI section, zero interpret calls", async ({ page }) => {
  const { interpretCalls } = await installAiOff(page);
  await installDeterministic(page);
  await page.goto("/liuyao/result");
  await expect(page.getByRole("heading", { name: "一爻之变，循其来由" })).toBeVisible();
  await expect(page.locator(".result-page")).toContainText("乾为天");
  await expectNoAiSection(page);
  expectNoInterpretCalls(interpretCalls);
});
