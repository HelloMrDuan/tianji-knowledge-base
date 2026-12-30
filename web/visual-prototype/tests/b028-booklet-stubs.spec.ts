/**
 * B028 frontend/dream verification batch (TJ-021.1 / TJ-022.3 / TJ-025.1).
 *
 * Controlled synthetic HTTP contracts (page.route stubs with fixed responses),
 * explicitly labeled: no real backend is required, so this spec runs in public CI.
 * What it proves is FRONTEND wiring only: the pages render the WBS structures
 * (dream 4-layer booklet, romance two-basis + year recalculation display,
 * life 4-source consistency display) from well-formed API responses, and show
 * limits instead of predictions. Real engine behavior (actual recalculation,
 * actual reviewed matching) is covered by backend tests and by the local-only
 * b028-real-backend.spec.ts, which is NOT wired to public CI.
 */
import { test, expect } from "@playwright/test";

const DREAM_NOTICE = "仅展示已审核传统占梦条目，不代表个人运势、健康或未来事件。";

async function stubDreamCulture(page: import("@playwright/test").Page, mode: "two" | "none") {
  await page.route("**/api/v1/dream/culture", async (route) => {
    if (mode === "none") {
      return route.fulfill({
        status: 200,
        json: {
          api_version: "v1",
          status: "no_reviewed_interpretation",
          public_release: true,
          cultural_reference_only: true,
          ai_enabled: false,
          personal_prediction: false,
          matches: [],
          unreviewed_topics: [{ label: "考试", matched_texts: ["梦见考试"] }],
          notice: DREAM_NOTICE,
        },
      });
    }
    return route.fulfill({
      status: 200,
      json: {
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
          {
            scene: "拾得钱物",
            matched_texts: ["捡到了钱"],
            cultural_reading: "此条目将拾得钱物的梦象关联大吉，是传统占梦文本中的象征说法。",
            short_quote: "拾得钱物皆大吉",
            source_title: "《周公解梦》固定电子本",
            evidence_level: "C",
          },
        ],
        unreviewed_topics: [],
        notice: DREAM_NOTICE,
      },
    });
  });
}

test("TJ-021.1 dream booklet renders all four layers per match, grouped", async ({ page }) => {
  await stubDreamCulture(page, "two");
  await page.goto("/dream-culture");
  await page.getByLabel("梦境叙述").fill("我梦见一条蛇咬住我的手，后来梦见我捡到了钱");
  await page.getByRole("button", { name: "查阅梦象" }).click();
  await expect(page.getByRole("heading", { name: "梦象查阅结果" })).toBeVisible();
  // Grouping: two matches render as two separate booklet articles.
  await expect(page.locator(".dream-culture-match")).toHaveCount(2);
  await expect(page.locator(".dream-culture-match").first()).toContainText("梦象 01");
  await expect(page.locator(".dream-culture-match").nth(1)).toContainText("梦象 02");
  const first = page.locator(".dream-culture-match").first();
  // Layer 1 原梦叙述, layer 2 审核对应, layer 3 出处, layer 4 文化限界.
  await expect(first).toContainText("对应梦中原话：");
  await expect(first).toContainText("一条蛇咬住我");
  await expect(first).toContainText("蛇咬人");
  await expect(first).toContainText("蛇咬人主得大财");
  await expect(first).toContainText("出处：《周公解梦》固定电子本");
  await expect(first).toContainText("审核证据等级 C");
  await expect(page.locator(".dream-culture-notice")).toContainText(`文化限界：${DREAM_NOTICE}`);
  const second = page.locator(".dream-culture-match").nth(1);
  await expect(second).toContainText("拾得钱物");
  await expect(second).toContainText("拾得钱物皆大吉");
  await expect(second).toContainText("出处：《周公解梦》固定电子本");
});

test("TJ-021.1 dream booklet shows honest empty state and unreviewed topics", async ({ page }) => {
  await stubDreamCulture(page, "none");
  await page.goto("/dream-culture");
  await page.getByLabel("梦境叙述").fill("梦见考试");
  await page.getByRole("button", { name: "查阅梦象" }).click();
  await expect(page.getByRole("heading", { name: "暂无可核验的对应条目" })).toBeVisible();
  await expect(page.locator(".dream-culture-match")).toHaveCount(0);
  const unresolved = page.getByLabel("未获审核的梦境主题");
  await expect(unresolved).toContainText("考试");
  await expect(unresolved).toContainText("尚无严格对应的已审核条目");
});

function romanceStub(year: number) {
  const target = year === 2027
    ? { ganzhi: "丁未", branch: "未", relation: "harm", relationName: "六害" }
    : { ganzhi: "丙午", branch: "午", relation: "clash", relationName: "六冲" };
  return {
    scenario_id: "romance",
    status: "production_limited",
    public_release: false,
    deterministic: true,
    result: {
      release_scope: "xianchi_structure_only",
      natal: {
        pillars: [
          { name: "year", ganzhi: "己卯", stem: { value: "己", ten_god: "七杀" }, branch: { value: "卯" } },
          { name: "month", ganzhi: "丁丑", stem: { value: "丁", ten_god: "食神" }, branch: { value: "丑" } },
          { name: "day", ganzhi: "甲子", stem: { value: "甲", ten_god: "日主" }, branch: { value: "子" } },
          { name: "hour", ganzhi: "庚午", stem: { value: "庚", ten_god: "正官" }, branch: { value: "午" } },
        ],
      },
      xianchi: {
        targets: { year_branch: "子", day_branch: "酉" },
        // Real lookup for 己卯/丁丑/甲子/庚午: the year-branch target
        // 子 sits on the DAY pillar (甲子); the day-branch target 酉
        // has no pillar at all -- exactly one match. The stub must
        // not encode a lookup the real backend would never produce
        // (Lane C fixture documents the same correction).
        natal_matches: [
          { basis: "year_branch", pillar: "day", target_branch: "子" },
        ],
      },
      target_year_activation: {
        year_branch_basis: { target_branch: "子", target_year_branch: target.branch, matched: false },
        day_branch_basis: { target_branch: "酉", target_year_branch: target.branch, matched: false },
      },
      target_year: { year, ganzhi: target.ganzhi, stem: target.ganzhi[0], branch: target.branch },
      spouse_palace_year_relations: {
        natal_day_branch: "子",
        target_year_branch: target.branch,
        pairs_checked: 1,
        interpretation_allowed: false,
        relations: [
          {
            relation_type: target.relation,
            natal_branch: "子",
            flow_branch: target.branch,
            rule_id: "stub.rule.spouse",
            evidence_ids: ["E01"],
          },
        ],
      },
    },
    rule_matches: [],
    trace: [{ step: "stub romance trace" }],
    evidence: {
      E01: {
        classic_title: "《周公解梦》固定电子本",
        original_text: "子午相冲之例",
        evidence_level: "C",
      },
    },
    warnings: [],
    limitations: ["结构命中或未命中都不等于现实婚恋结果。"],
  };
}

test("TJ-022.3 romance page shows two bases separately and truly recalculates on year change", async ({ page }) => {
  const years: number[] = [];
  await page.route("**/api/v1/scenarios/public", async (route) => {
    const body = route.request().postDataJSON() as { scenario_id: string; input: { target_year: number } };
    if (body?.scenario_id === "romance") {
      years.push(body.input.target_year);
      return route.fulfill({ status: 200, json: romanceStub(body.input.target_year) });
    }
    return route.continue();
  });
  await page.goto("/romance-structure");
  await page.getByRole("button", { name: "填入示例" }).click();
  await page.getByLabel("观察年份").fill("2026");
  await page.getByRole("button", { name: "查看桃花结构" }).click();
  const result = page.locator(".romance-result");
  await expect(result).toBeVisible();
  // Plain-language condition summary first (UI-07).
  await expect(page.getByLabel("本次测算摘要")).toContainText("桃花姻缘 · 本次核对结果");
  await expect(page.getByLabel("本次测算摘要")).toContainText("正缘、婚期、婚姻吉凶尚无足够审定依据");
  // Method differences: two bases shown separately, never merged.
  await expect(result).toContainText("年支目标 子");
  await expect(result).toContainText("日支目标 酉");
  await expect(result).toContainText("年支起查");
  await expect(result).toContainText("日支起查");
  // The stub's matches follow the real lookup: 年支目标子 hits the
  // day pillar; 日支目标酉 has no pillar, so no day-basis match.
  await expect(result).toContainText("原局位置：日柱");
  await expect(result).toContainText("未见结构命中");
  // 2026 display: 丙午 + 子午六冲.
  await expect(page.locator(".romance-result-head")).toContainText("丙午");
  await expect(page.locator(".romance-result-head")).toContainText("流年地支 午");
  await expect(page.getByLabel("日支与流年地支关系")).toContainText("六冲");
  await expect(page.getByLabel("日支与流年地支关系")).toContainText("子 ↔ 午");
  // No prediction rendering inside the result.
  await expect(result).not.toContainText("桃花指数");
  expect(years).toEqual([2026]);

  // Year change truly recalculates: new request + new display.
  await page.getByLabel("观察年份").fill("2027");
  await page.getByRole("button", { name: "查看桃花结构" }).click();
  await expect(page.locator(".romance-result-head")).toContainText("丁未");
  await expect(page.locator(".romance-result-head")).toContainText("流年地支 未");
  await expect(page.locator(".romance-result-head")).not.toContainText("丙午");
  await expect(page.getByLabel("日支与流年地支关系")).toContainText("六害");
  await expect(page.getByLabel("日支与流年地支关系")).toContainText("子 ↔ 未");
  expect(years).toEqual([2026, 2027]);
});

// TJ-031.109: preserve rejection of incomplete or mismatched returned facts.
// An old synthetic fixture omitted the branch/value structure, while the
// stricter display correctly refuses it. Do not synthesize a missing hit.
test("TJ-022.3 romance refuses incomplete and misbound natal facts", async ({ page }) => {
  let mode: "missing-chart" | "wrong-position" = "missing-chart";
  let requests = 0;
  await page.route("**/api/v1/scenarios/public", async (route) => {
    const body = route.request().postDataJSON();
    if (body?.scenario_id !== "romance") return route.continue();
    requests++;
    const json = romanceStub(body.input.target_year);
    if (mode === "missing-chart") {
      // Reproduce the former incomplete fixture without changing the product.
      json.result.natal.pillars[2].branch = undefined as any;
    } else {
      // The target 子 cannot bind to the month pillar 丁丑.
      json.result.xianchi.natal_matches[0].pillar = "month";
    }
    return route.fulfill({ status: 200, json });
  });
  await page.route("**/api/v1/ai/status", route => route.fulfill({ json: {
    api_version: "v1", ai_enabled: false, vendor_available: false, vendors: [], message: "AI 未启用",
  }}));
  await page.goto("/romance-structure");
  await page.getByRole("button", { name: "填入示例" }).click();
  await page.getByLabel("观察年份").fill("2026");
  await page.getByRole("button", { name: "查看桃花结构" }).click();
  const grid = page.locator(".romance-basis-grid");
  const yearBasis = grid.locator("article").nth(0);
  const dayBasis = grid.locator("article").nth(1);
  await expect(yearBasis).toContainText("结构无法核对");
  await expect(dayBasis).toContainText("结构无法核对");
  await expect(grid).not.toContainText("原局位置：");
  mode = "wrong-position";
  await page.getByRole("button", { name: "查看桃花结构" }).click();
  await expect(yearBasis).toContainText("结构无法核对");
  await expect(dayBasis).toContainText("未见结构命中");
  await expect(grid).not.toContainText("原局位置：");
  expect(requests).toBe(2);
});

function romancePairingStub(year: number) {
  const base = romanceStub(year) as any;
  base.result.spouse_star_year_pairing = {
    scope: "reviewed_spouse_star_positions_and_year_pairs",
    role_basis: "user_selected_traditional_lens",
    traditional_role: "female",
    candidate_ten_gods: ["正官", "七杀"],
    candidate_positions: {
      visible: [{ pillar: "hour", stem: "庚", ten_god: "正官" }],
      hidden: [],
    },
    target_year: { year, ganzhi: "丙午", stem: "丙", branch: "午" },
    pairs_checked: 1,
    pairings: [
      {
        position_kind: "visible",
        pillar: "hour",
        branch: "午",
        stem: "庚",
        ten_god: "正官",
        relation: "same_branch",
        rule_id: null,
        evidence_ids: ["E01"],
      },
    ],
    pairing_state: "paired",
    reviewed_rule_ids: ["bazi.phase2.spouse_star_lens"],
    evidence_ids: ["E01"],
    interpretation_allowed: false,
    limitations:
      "只观察配偶星候选位置与目标流年干支的同一性与已审六合、六害、六冲；无命中不代表配偶星缺失或婚恋缺失，不判断婚期、正缘、吉凶、合化或旺衰喜忌。",
  };
  return base;
}

// Stub-level frontend wiring only (E0360): proves the optional role
// control sends traditional_role solely when explicitly selected and
// that a well-formed pairing block renders as position facts. Real
// pairing computation is covered by backend tests, not by this spec.
test("TJ-022.2 romance page sends traditional_role only when selected and renders the pairing block", async ({ page }) => {
  const bodies: Array<Record<string, unknown>> = [];
  await page.route("**/api/v1/scenarios/public", async (route) => {
    const body = route.request().postDataJSON() as {
      scenario_id: string;
      input: { target_year: number; traditional_role?: string };
    };
    if (body?.scenario_id === "romance") {
      bodies.push(body.input as Record<string, unknown>);
      const json = body.input.traditional_role
        ? romancePairingStub(body.input.target_year)
        : romanceStub(body.input.target_year);
      return route.fulfill({ status: 200, json });
    }
    return route.continue();
  });
  await page.goto("/romance-structure");
  await page.getByRole("button", { name: "填入示例" }).click();
  await page.getByLabel("观察年份").fill("2026");
  await page.getByRole("button", { name: "查看桃花结构" }).click();
  await expect(page.locator(".romance-result")).toBeVisible();
  // Default (unselected): the request carries no role key at all and
  // no pairing section renders.
  expect(bodies).toHaveLength(1);
  expect(bodies[0]).not.toHaveProperty("traditional_role");
  await expect(page.getByLabel("配偶星候选位置与流年干支配对")).toHaveCount(0);

  await page.getByLabel("传统配偶星口径（可选）").selectOption("female");
  await page.getByRole("button", { name: "查看桃花结构" }).click();
  expect(bodies).toHaveLength(2);
  expect(bodies[1].traditional_role).toBe("female");
  const section = page.getByLabel("配偶星候选位置与流年干支配对");
  await expect(section).toBeVisible();
  await expect(section).toContainText("传统口径候选十神：正官、七杀");
  await expect(section).toContainText("共核对 1 个候选位置");
  await expect(section).toContainText("地支相同");
  await expect(section).toContainText("时柱显干 庚（正官）");
  await expect(section).toContainText("不判断婚期、正缘、吉凶");
  await expect(section).not.toContainText("正缘将至");
  await expect(section).not.toContainText("桃花指数");
});

function lifeStub() {
  return {
    scenario_id: "life",
    status: "production_limited",
    public_release: false,
    deterministic: true,
    result: {
      release_scope: "deterministic_aggregate_only",
      target_year: 2026,
      profile: {
        pillars: [
          { name: "year", ganzhi: "己卯" },
          { name: "month", ganzhi: "丁丑" },
          { name: "day", ganzhi: "甲子" },
          { name: "hour", ganzhi: "庚午" },
        ],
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
    },
    rule_matches: [],
    trace: [{ step: "stub life trace" }],
    evidence: {
      E01: { classic_title: "《周公解梦》固定电子本", original_text: "子午相冲之例", evidence_level: "C" },
      E02: { classic_title: "《渊海子平》", original_text: "甲木生于丑月之例", evidence_level: "C" },
    },
    warnings: [],
    limitations: ["不是完整人生预测。"],
  };
}

test("TJ-025.1 life page shows four sources on one birth and one year, deduped", async ({ page }) => {
  await page.route("**/api/v1/scenarios/public", async (route) => {
    const body = route.request().postDataJSON() as { scenario_id: string };
    if (body?.scenario_id === "life") {
      return route.fulfill({ status: 200, json: lifeStub() });
    }
    return route.continue();
  });
  await page.goto("/life-overview");
  await page.getByRole("button", { name: "填入示例" }).click();
  await page.getByLabel("观察年份").fill("2026");
  await page.getByRole("button", { name: /生成我的人生总览/ }).click();
  const result = page.locator(".life-result");
  await expect(result).toBeVisible();
  await expect(page.locator(".life-result-head")).toContainText("己卯 · 丁丑 · 甲子 · 庚午");
  await expect(page.locator(".life-result-head")).toContainText("2026");
  await expect(page.locator(".life-result-head")).toContainText("丙午");
  await expect(page.locator(".life-result-head")).toContainText("已绑定 2 条去重 Evidence");
  const proof = page.getByLabel("四场景来源一致性核验");
  await expect(proof).toContainText("出生盘与目标年份已跨场景核对一致。");
  await expect(proof).toContainText("这是同一套证据的交叉核查，不算新增独立印证。");
  await expect(proof).toContainText("命盘基础");
  await expect(proof).toContainText("年度结构");
  await expect(proof).toContainText("桃花结构");
  await expect(proof).toContainText("事业财运");
  await expect(result).toContainText("不推断吉凶");
  await expect(result).not.toContainText("分数");
});

// TJ-031.97: public Golden CASE_A shape (not a real invocation), synthetic
// citation text. The backend is still responsible for every hit and rule.
function romancePositionFixture(){
 const d:any=romancePairingStub(2026),x=d.result.spouse_star_year_pairing;
 d.result.natal.pillars=[{name:"year",ganzhi:"丁卯",stem:{value:"丁"},branch:{value:"卯",hidden_stems:[{stem:"乙",ten_god:"偏财"}]}},{name:"month",ganzhi:"癸丑",stem:{value:"癸"},branch:{value:"丑",hidden_stems:[]}},{name:"day",ganzhi:"辛酉",stem:{value:"辛"},branch:{value:"酉",hidden_stems:[]}},{name:"hour",ganzhi:"甲午",stem:{value:"甲",ten_god:"正财"},branch:{value:"午",hidden_stems:[]}}];
 x.traditional_role="male";x.candidate_ten_gods=["正财","偏财"];x.candidate_positions={visible:[{pillar:"hour",stem:"甲",ten_god:"正财"}],hidden:[{pillar:"year",branch:"卯",stem:"乙",ten_god:"偏财"}]};x.pairs_checked=2;
 x.pairings=[{position_kind:"visible",pillar:"hour",branch:"午",stem:"甲",ten_god:"正财",relation:"same_branch",rule_id:null,evidence_ids:["E01"]}];
 d.evidence={E01:{classic_title:"合成引用",original_text:"合成文本：已审位置关系原文测试。",evidence_level:"C"}};
 return d;
}
test("romance candidate positions show mixed hit/no-hit individually and exact bound excerpt",async({page})=>{
 const calls:any[]=[];const d=romancePositionFixture();
 await page.route("**/api/v1/scenarios/public",r=>{calls.push(r.request().postDataJSON());return r.fulfill({json:d});});
 await page.route("**/api/v1/ai/status",r=>r.fulfill({json:{api_version:"v1",ai_enabled:false,vendor_available:false,vendors:[],message:"AI 未启用"}}));
 await page.goto("/romance-structure");await page.getByRole("button",{name:"填入示例"}).click();await page.getByLabel("观察年份").fill("2026");await page.getByLabel("传统配偶星口径（可选）").selectOption("male");await page.getByRole("button",{name:"查看桃花结构"}).click();
 const section=page.getByLabel("配偶星候选位置与流年干支配对"),hit=section.locator('[data-position-kind="visible"][data-pillar="hour"]'),no=section.locator('[data-position-kind="hidden"][data-pillar="year"]');
 await expect(section.locator("[data-position-key]")).toHaveCount(2);await expect(hit).toContainText("时柱显干 甲（正财）");await expect(hit.locator("[data-relation]")).toHaveCount(1);await expect(hit.locator('[data-relation="same_branch"]')).toContainText("原局地支 午 ↔ 流年地支 午");
 await expect(no).toContainText("年柱藏干 乙（偏财）");await expect(no.locator(".romance-position-nohit")).toContainText("本位置未命中已审配对");await expect(no.locator("[data-relation],details")).toHaveCount(0);
 for(const view of ["public","pro"]){
  if(view==="pro")await page.getByTestId("dual-layer-toggle").getByRole("tab",{name:"专业详解",exact:true}).click();
  for(const width of [360,390,1280]){
   await page.setViewportSize({width,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
   const details=hit.locator("details"),summary=details.locator("summary");expect((await summary.boundingBox())!.height).toBeGreaterThanOrEqual(44);
   await summary.evaluate(e=>e.scrollIntoView({block:"center",behavior:"instant"}));await summary.click();await expect(details.locator("blockquote")).toContainText("合成引用 · C");await expect(details.locator("blockquote")).toContainText("合成文本：已审位置关系原文测试。");await expect(no).not.toContainText("合成文本");
   if(view==="public"&&width!==360&&process.env.ROMANCE_CAPTURE){
    await section.evaluate(e=>e.scrollIntoView({block:"start",behavior:"instant"}));await page.screenshot({path:process.env.ROMANCE_CAPTURE+`/after-${width}.png`});
   }
   await summary.evaluate(e=>e.scrollIntoView({block:"center",behavior:"instant"}));await summary.click();await expect(details).toHaveJSProperty("open",false);
  }
 }
 expect(calls).toHaveLength(1);expect(calls[0].input.traditional_role).toBe("male");
 await expect(page.getByLabel("原局婚姻关系结构")).toBeVisible();await expect(section).toContainText("不判断婚期、正缘、吉凶");
});
test("romance candidate grouping distinguishes zero, no-hit and inconsistent data",async({page})=>{
 const modes=["none","nohit","bad-count","bad-branch","unknown-position","duplicate","wrong-role","bad-flow","same-pillar"];
 let mode=modes[0],requests=0;
 await page.route("**/api/v1/ai/status",r=>r.fulfill({json:{api_version:"v1",ai_enabled:false,vendor_available:false,vendors:[],message:"AI 未启用"}}));
 await page.route("**/api/v1/scenarios/public",r=>{
  requests++;const d=romancePositionFixture(),x=d.result.spouse_star_year_pairing;
  if(mode==="none"){x.candidate_positions={visible:[],hidden:[]};x.pairs_checked=0;x.pairings=[];x.pairing_state="no_candidates";}
  if(mode==="nohit"){x.candidate_positions.visible=[];x.pairs_checked=1;x.pairings=[];x.pairing_state="no_pair_hits";}
  if(mode==="bad-count")x.pairs_checked=3;
  if(mode==="bad-branch")x.pairings[0].branch="卯";
  if(mode==="unknown-position")x.pairings[0].pillar="month";
  if(mode==="duplicate")x.pairings.push({...x.pairings[0]});
  if(mode==="wrong-role")x.traditional_role="female";
  if(mode==="bad-flow")x.target_year.ganzhi="丁未";
  if(mode==="same-pillar"){
   // Synthetic contract shape: two same-pillar positions distinguished
   // by the returned visible/hidden layer, not a new relation algorithm.
   d.result.natal.pillars[3]={name:"hour",ganzhi:"甲寅",stem:{value:"甲",ten_god:"正财"},branch:{value:"寅",hidden_stems:[{stem:"甲",ten_god:"正财"}]}};
   x.candidate_positions.hidden=[{pillar:"hour",branch:"寅",stem:"甲",ten_god:"正财"}];
   x.pairings=[];x.pairing_state="no_pair_hits";
  }
  return r.fulfill({json:d});
 });
 await page.goto("/romance-structure");await page.getByRole("button",{name:"填入示例"}).click();await page.getByLabel("观察年份").fill("2026");await page.getByLabel("传统配偶星口径（可选）").selectOption("male");
 for(const m of modes){mode=m;await page.getByRole("button",{name:"查看桃花结构"}).click();const section=page.getByLabel("配偶星候选位置与流年干支配对");await expect(section).toBeVisible();
  if(m==="none"){await expect(section.locator(".romance-position-empty")).toContainText("未见候选十神位置");await expect(section.locator("[data-position-key]")).toHaveCount(0);}
  else if(m==="nohit"||m==="same-pillar"){await expect(section.locator(".romance-position-nohit")).toHaveCount(m==="nohit"?1:2);await expect(section.locator("[data-relation]")).toHaveCount(0);if(m==="same-pillar"){await expect(section.locator('[data-pillar="hour"][data-position-kind="visible"]')).toHaveCount(1);await expect(section.locator('[data-pillar="hour"][data-position-kind="hidden"]')).toHaveCount(1);}}
  else{await expect(section.getByRole("note")).toContainText("暂不判断任何位置是否命中");await expect(section.locator("[data-position-key],.romance-position-nohit")).toHaveCount(0);await expect(page.getByLabel("流年联动与大运")).toContainText("本次配对数据未能完整核对");}
 }
 expect(requests).toBe(modes.length);
});
