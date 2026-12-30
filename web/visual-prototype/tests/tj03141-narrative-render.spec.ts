/**
 * TJ-031.41 (E0450): narrative-section rendering for career / life /
 * compatibility. The 2026-12-15 final acceptance (production 0e2001c)
 * measured `cross_layer_narrative` in the career API (x1 per group)
 * and life API (x3 per group) and `cross_person_narrative` (4
 * sentences) in the compatibility API, with zero rendering on every
 * page and zero occurrences of either token in the production JS
 * bundle.
 *
 * Honesty label: this is a rendering-contract spec. The narrative
 * objects in fixtures/tj03141-narrative.json are verbatim production
 * API output captured 2026-12-15 for the three acceptance groups
 * (A male 1990-06-15 08:30 Beijing, B female 1992-03-20 14:00
 * Shanghai, C female 1985-11-02 22:15 Guangzhou, target year 2026),
 * replayed through page.route; the surrounding envelope scaffolding
 * is minimal and labelled 夹具 where hand-written. Verbatim equality
 * against the live assembled backend is proven separately by the
 * directed re-verification (real backend + real pages, 3 groups x 3
 * scenes, A->B->C->A), recorded in the PR evidence comment. No model
 * is called; AI stays off.
 *
 * Assertions per scene and group: the narrative section renders in
 * the mass layer, every backend sentence appears character for
 * character exactly once, no NaN/undefined/null/[object Object]
 * rendering artifact appears, and switching A->B->C->A in one session
 * replaces the narrative (no reuse of the previous chart's text).
 * An envelope without a narrative renders no narrative section and
 * no placeholder.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";

const here = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE = JSON.parse(
  readFileSync(path.join(here, "fixtures", "tj03141-narrative.json"), "utf-8"),
);

type Group = "A" | "B" | "C";
const GROUPS: Record<Group, { date: string; time: string; role: string; dayMaster: string; element: string; pillars: Array<[string, string, string, string]>; flowTenGod: string; flowGroup: string; flowLabel: string }> = {
  A: { date: "1990-06-15", time: "08:30", role: "male", dayMaster: "辛", element: "金", pillars: [["庚午", "庚", "劫财", "午"], ["壬午", "壬", "伤官", "午"], ["辛亥", "辛", "日主", "亥"], ["壬辰", "壬", "伤官", "辰"]], flowTenGod: "正官", flowGroup: "authority", flowLabel: "官杀" },
  B: { date: "1992-03-20", time: "14:00", role: "female", dayMaster: "乙", element: "木", pillars: [["壬申", "壬", "正印", "申"], ["癸卯", "癸", "偏印", "卯"], ["乙未", "乙", "日主", "未"], ["癸未", "癸", "偏印", "未"]], flowTenGod: "伤官", flowGroup: "output", flowLabel: "食伤" },
  C: { date: "1985-11-02", time: "22:15", role: "female", dayMaster: "乙", element: "木", pillars: [["乙丑", "乙", "比肩", "丑"], ["丙戌", "丙", "伤官", "戌"], ["乙巳", "乙", "日主", "巳"], ["丁亥", "丁", "食神", "亥"]], flowTenGod: "伤官", flowGroup: "output", flowLabel: "食伤" },
};
const PILLAR_NAMES = ["year", "month", "day", "hour"];

function pillarRows(group: Group) {
  return GROUPS[group].pillars.map(([ganzhi, stem, tenGod, branch], i) => ({
    name: PILLAR_NAMES[i],
    ganzhi,
    stem: { value: stem, ten_god: tenGod },
    branch: { value: branch },
  }));
}

function narrativeSentences(narrative: any): string[] {
  return narrative.paragraphs.flatMap((p: any) => p.sentences.map((s: any) => s.text));
}

const AI_NOT_ENABLED = {
  api_version: "v1",
  ai_enabled: false,
  vendor_available: false,
  vendors: [],
  message: "AI 解读尚未启用",
};

async function stubAi(page: Page) {
  await page.route("**/api/v1/ai/**", (route) =>
    route.fulfill({ status: 200, json: AI_NOT_ENABLED }),
  );
}

function groupOfBirth(value: unknown): Group | null {
  if (typeof value !== "string") return null;
  for (const group of ["A", "B", "C"] as Group[]) {
    if (value.startsWith(GROUPS[group].date)) return group;
  }
  return null;
}

// ------------------------------------------------------------ envelopes
// Minimal scaffolding around the verbatim narrative fixture. Fields
// the pages read are present; hand-written strings are labelled 夹具.

function careerEnvelope(group: Group, withNarrative = true): any {
  const g = GROUPS[group];
  const sections: any[] = [
    {
      id: "natal_ten_gods", title: "原局十神位置", basis: "夹具依据。", caliber: "reviewed",
      undecided_conditions: [], content: { computed_relations: [], lifted_presentations: {} },
    },
    {
      id: "dayun_timeline", title: "大运 8 运时间线", basis: "夹具依据。", caliber: "reviewed",
      undecided_conditions: [], content: { periods: 8 },
    },
    {
      id: "natal_luck_linkage", title: "原局与大运流年的关联", basis: "夹具依据。", caliber: "reviewed",
      undecided_conditions: [], content: { overall_effect: null, conditional_conclusions: [] },
    },
  ];
  if (withNarrative) {
    sections.push({
      id: "cross_layer_narrative",
      title: FIXTURE[`career_${group}`].title,
      basis: "夹具依据。",
      caliber: "reviewed",
      status: "assembled",
      content: FIXTURE[`career_${group}`].narrative,
      undecided_conditions: [],
    });
  }
  sections.push({
    id: "grounded_boundaries", title: "不能下的结论", basis: "夹具依据。", caliber: "reviewed",
    undecided_conditions: [], content: { not_claimed: ["夹具边界：不作吉凶判断。"] },
  });
  const emptyGroup = (label: string, tenGods: string[]) => ({
    label, ten_gods: tenGods, visible_count: 0, hidden_count: 0, occurrences: [],
  });
  return {
    scenario_id: "career",
    status: "production_limited",
    public_release: false,
    deterministic: true,
    result: {
      release_scope: "career_wealth_structure_only",
      natal: { day_master: { stem: g.dayMaster, element: g.element }, pillars: pillarRows(group) },
      structure_groups: {
        wealth: emptyGroup("财星", ["正财", "偏财"]),
        authority: emptyGroup("官杀", ["正官", "七杀"]),
        output: emptyGroup("食伤", ["食神", "伤官"]),
        resource: emptyGroup("印星", ["正印", "偏印"]),
        peers: emptyGroup("比劫", ["比肩", "劫财"]),
      },
      target_year: { year: 2026, ganzhi: "丙午", stem: "丙", stem_ten_god: g.flowTenGod, structure_group: g.flowGroup, structure_group_label: g.flowLabel },
      interpretation_cards: [],
      annual_reading: null,
      strength_presentation: null,
      xiyong_presentation: null,
      pattern_presentation: null,
      dayun_presentation: null,
      career_presentation: {
        variant: "career-presentation-v1",
        sections,
        scope_statement: "夹具范围说明。",
        limitations: ["夹具限制。"],
      },
    },
    rule_matches: [],
    trace: [],
    evidence: {},
    warnings: [],
    limitations: ["夹具限制。"],
  };
}

function lifeEnvelope(group: Group, withNarrative = true): any {
  const g = GROUPS[group];
  return {
    scenario_id: "life",
    status: "production_limited",
    public_release: false,
    deterministic: true,
    result: {
      release_scope: "deterministic_aggregate_only",
      profile: {
        day_master: { stem: g.dayMaster, element: g.element },
        pillars: pillarRows(group),
        strength_context: null,
      },
      target_year: 2026,
      integrated_reading: null,
      integration_provenance: { all_natal_charts_identical: true, all_target_years_identical: true },
      cross_rule_audit: null,
      condition_markers: [],
      yearly: { ganzhi: "丙午", stem_ten_god: g.flowTenGod, target_year: { year: 2026, ganzhi: "丙午", stem: "丙", stem_ten_god: g.flowTenGod } },
      romance: { target_year: { year: 2026 } },
      career: { target_year: { year: 2026 }, structure_group_label: g.flowLabel },
      life_presentation: {
        variant: "life-presentation-v1",
        page: "life-overview",
        public_enabled: true,
        ai_enabled: false,
        interpretation_allowed: false,
        unified: {
          pillars: g.pillars.map((p) => p[0]),
          day_master: { stem: g.dayMaster, element: g.element },
          target_year: 2026,
          target_year_ganzhi: "丙午",
          caliber: "夹具口径。",
          note: "夹具说明。",
        },
        themes: {},
        dayun: { status: "not_presented", reason: "夹具：大运未呈现。" },
        stages: [],
        cross_layer_narrative: withNarrative ? FIXTURE[`life_${group}`].narrative : null,
        boundary: "夹具边界。",
        scope_statement: "夹具范围说明。",
        limitations: ["夹具限制。"],
        undecided: [],
      },
      dayun_presentation: null,
    },
    rule_matches: [],
    trace: [],
    evidence: {},
    warnings: [],
    limitations: ["夹具限制。"],
  };
}

function compatEnvelope(pair: string, withNarrative = true): any {
  const [a, b] = pair.split("") as Group[];
  const person = (group: Group) => ({
    pillars: pillarRows(group),
    day_master: { stem: GROUPS[group].dayMaster, element: GROUPS[group].element },
    natal_triple_harmonies: [],
  });
  const sections: any[] = [
    {
      id: "charts", title: "双方四柱", basis: "夹具依据。", caliber: "reviewed",
      undecided_conditions: [],
      facts: {
        person_a: { pillars: pillarRows(a), day_master: { stem: GROUPS[a].dayMaster, element: GROUPS[a].element } },
        person_b: { pillars: pillarRows(b), day_master: { stem: GROUPS[b].dayMaster, element: GROUPS[b].element } },
      },
    },
    {
      id: "relations", title: "双方结构关系", basis: "夹具依据。", caliber: "reviewed",
      undecided_conditions: [], facts: {},
    },
    {
      id: "patterns_and_xiyong", title: "双方格局与喜用", basis: "夹具依据。", caliber: "reviewed",
      undecided_conditions: [],
      facts: {
        person_a: { strength: { status: "not_provided" }, pattern: { status: "not_provided" }, xiyong: { status: "not_provided" } },
        person_b: { strength: { status: "not_provided" }, pattern: { status: "not_provided" }, xiyong: { status: "not_provided" } },
        relations_between_persons: { unified_verdict: null, note: "夹具说明。" },
      },
    },
    {
      id: "dayun", title: "双方大运 · 只看首运", basis: "夹具依据。", caliber: "reviewed",
      undecided_conditions: [], facts: { person_a: {}, person_b: {} },
    },
  ];
  if (withNarrative) {
    sections.push({
      id: "cross_person_narrative",
      title: FIXTURE[`compat_${pair}`].title,
      basis: "夹具依据。",
      caliber: "structure_fact",
      undecided_conditions: [],
      facts: FIXTURE[`compat_${pair}`].facts,
    });
  }
  sections.push({
    id: "inference_boundary", title: "推断边界", basis: "夹具依据。", caliber: "reviewed",
    undecided_conditions: [], facts: {},
  });
  return {
    scenario_id: "compatibility",
    status: "production_limited",
    public_release: false,
    deterministic: true,
    result: {
      release_scope: "two_person_structure_only",
      person_a: person(a),
      person_b: person(b),
      day_master_relations: { person_a_to_b: [], person_b_to_a: [] },
      reviewed_cross_relations: {},
      xianchi_cross_matches: { matches: [] },
      cross_relation_matrix: { hits: [], summary: "夹具矩阵摘要。", tier_policy: "夹具口径。" },
      relation_evidence_matrix: [],
      compatibility_presentation: {
        variant: "compatibility-presentation-v1",
        sections,
        scope_statement: "夹具范围说明。",
        limitations: ["夹具限制。"],
      },
    },
    rule_matches: [],
    trace: [],
    evidence: {},
    warnings: [],
    limitations: ["夹具限制。"],
  };
}

// ------------------------------------------------------------ page driving

async function fillBirth(page: Page, group: Group, index = 0) {
  const g = GROUPS[group];
  await page.locator('input[type="date"]').nth(index).fill(g.date);
  await page.locator('input[type="time"]').nth(index).fill(g.time);
}

async function selectRole(page: Page, role: string, nth = 0) {
  const selects = page.locator("select");
  const count = await selects.count();
  let seen = 0;
  for (let i = 0; i < count; i++) {
    const values = await selects.nth(i).evaluate((el) =>
      Array.from((el as HTMLSelectElement).options).map((o) => o.value),
    );
    if (values.includes("male") && values.includes("female")) {
      if (seen === nth) {
        await selects.nth(i).selectOption(role);
        return;
      }
      seen++;
    }
  }
  throw new Error(`role select #${nth} not found`);
}

async function expectNoArtifacts(page: Page, selector: string) {
  const text = await page.locator(selector).evaluate((el) => (el as HTMLElement).innerText || "");
  for (const artifact of ["NaN", "undefined", "[object Object]"]) {
    expect(text, `rendering artifact ${artifact}`).not.toContain(artifact);
  }
  expect(text).not.toMatch(/(^|\s)null(\s|$)/);
}

// Legacy raw fixtures predate TJ-031.43 public wording. Keep exact
// sentence and occurrence checks, but independently spell out the six
// reviewed wording substitutions appearing in these raw sample sentences.
// Never call the production formatter in the expected-value path.
function expectedPublicNarrativeSentence(sentence: string): string {
  return sentence
    .replaceAll("Q3-A 工程模型口径", "现代模型口径")
    .replaceAll("score_adjustment 恒为 0", "不作调整")
    .replaceAll("（TJ-017.2）", "")
    .replaceAll("（TJ-023.3）", "")
    .replaceAll("wealth_peer_officer", "财—比劫—官杀对")
    .replaceAll("foodwound_seal_wealth", "食伤—印—财对");
}

async function expectNarrativeVerbatim(page: Page, testId: string, rawSentences: string[]) {
  const sentences = rawSentences.map(expectedPublicNarrativeSentence);
  const section = page.getByTestId(testId);
  await expect(section).toBeVisible();
  const text = await section.evaluate((el) => (el as HTMLElement).innerText || "");
  expect(text).not.toMatch(/Q3-A|score_adjustment|TJ-017\.2|TJ-023\.3|wealth_peer_officer|foodwound_seal_wealth/);
  for (const sentence of sentences) {
    expect(text, `verbatim sentence: ${sentence.slice(0, 40)}`).toContain(sentence);
    // Occurrence count equals the backend's own count (the backend
    // itself repeats an identical conditional sentence when several
    // relations share it); the frontend adds no repetition of its own
    // and the professional layer does not repeat the section.
    const backendCount = sentences.filter((item) => item === sentence).length;
    expect(text.split(sentence).length - 1, `sentence count: ${sentence.slice(0, 40)}`).toBe(backendCount);
  }
  return text;
}

// ------------------------------------------------------------ career

test.describe("career narrative rendering (TJ-031.41)", () => {
  test("A/B/C verbatim in mass layer; A->B->C->A replaces, no reuse", async ({ page }) => {
    await stubAi(page);
    await page.route("**/api/v1/scenarios/public", async (route) => {
      const body = route.request().postDataJSON() as any;
      if (body?.scenario_id === "career") {
        const group = groupOfBirth(body.input?.birth_value);
        if (group) return route.fulfill({ status: 200, json: careerEnvelope(group) });
      }
      return route.abort();
    });
    await page.goto("/career-wealth-structure");
    const seen: Partial<Record<Group, string>> = {};
    for (const group of ["A", "B", "C", "A"] as Group[]) {
      await fillBirth(page, group);
      await selectRole(page, GROUPS[group].role);
      const year = page.locator('input[type="number"]').first();
      if (await year.count()) await year.fill("2026");
      await page.getByRole("button", { name: "查看事业财运结构" }).click();
      await expect(page.locator(".career-result")).toBeVisible();
      const sentences = narrativeSentences(FIXTURE[`career_${group}`].narrative);
      const text = await expectNarrativeVerbatim(page, "cross-layer-narrative", sentences);
      await expect(page.getByTestId("cross-layer-narrative")).toContainText("综合叙述（事实层）");
      for (const heading of ["本层事实", "跨层对照", "未裁定事项"]) {
        await expect(page.getByTestId("cross-layer-narrative")).toContainText(heading);
      }
      // No other group's distinctive first sentence leaks into this chart.
      for (const other of ["A", "B", "C"] as Group[]) {
        if (other === group) continue;
        const otherFirst = narrativeSentences(FIXTURE[`career_${other}`].narrative)[0];
        expect(text, `no reuse from group ${other}`).not.toContain(otherFirst);
      }
      if (group === "A" && seen.A) {
        expect(text, "return to A reproduces A narrative exactly").toBe(seen.A);
      }
      seen[group] = text;
      await expectNoArtifacts(page, ".career-result");
    }
    await page.setViewportSize({ width: 390, height: 844 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    expect(overflow, "390px no horizontal overflow").toBe(false);
  });

  test("envelope without narrative renders no section, no placeholder", async ({ page }) => {
    await stubAi(page);
    await page.route("**/api/v1/scenarios/public", async (route) => {
      const body = route.request().postDataJSON() as any;
      if (body?.scenario_id === "career") {
        return route.fulfill({ status: 200, json: careerEnvelope("A", false) });
      }
      return route.abort();
    });
    await page.goto("/career-wealth-structure");
    await fillBirth(page, "A");
    await selectRole(page, "male");
    await page.getByLabel("观察年份").fill("2026");
    await page.getByRole("button", { name: "查看事业财运结构" }).click();
    await expect(page.locator(".career-result")).toBeVisible();
    await expect(page.getByTestId("cross-layer-narrative")).toHaveCount(0);
    await expect(page.locator(".career-result")).not.toContainText("综合叙述（事实层）");
  });
});

// ------------------------------------------------------------ life

test.describe("life narrative rendering (TJ-031.41)", () => {
  test("A/B/C verbatim in mass layer; A->B->C->A replaces, no reuse", async ({ page }) => {
    await stubAi(page);
    await page.route("**/api/v1/scenarios/public", async (route) => {
      const body = route.request().postDataJSON() as any;
      if (body?.scenario_id === "life") {
        const group = groupOfBirth(body.input?.birth_value);
        if (group) return route.fulfill({ status: 200, json: lifeEnvelope(group) });
      }
      return route.abort();
    });
    await page.goto("/life-overview");
    const seen: Partial<Record<Group, string>> = {};
    for (const group of ["A", "B", "C", "A"] as Group[]) {
      await fillBirth(page, group);
      await selectRole(page, GROUPS[group].role);
      const year = page.locator('input[type="number"]').first();
      if (await year.count()) await year.fill("2026");
      await page.locator(".life-submit").click();
      await expect(page.locator(".life-result")).toBeVisible();
      const sentences = narrativeSentences(FIXTURE[`life_${group}`].narrative);
      const text = await expectNarrativeVerbatim(page, "cross-layer-narrative", sentences);
      for (const other of ["A", "B", "C"] as Group[]) {
        if (other === group) continue;
        const otherFirst = narrativeSentences(FIXTURE[`life_${other}`].narrative)[0];
        expect(text, `no reuse from group ${other}`).not.toContain(otherFirst);
      }
      if (group === "A" && seen.A) {
        expect(text, "return to A reproduces A narrative exactly").toBe(seen.A);
      }
      seen[group] = text;
      await expectNoArtifacts(page, ".life-result");
    }
  });

  test("envelope without narrative renders no section, no placeholder", async ({ page }) => {
    await stubAi(page);
    await page.route("**/api/v1/scenarios/public", async (route) => {
      const body = route.request().postDataJSON() as any;
      if (body?.scenario_id === "life") {
        return route.fulfill({ status: 200, json: lifeEnvelope("A", false) });
      }
      return route.abort();
    });
    await page.goto("/life-overview");
    await fillBirth(page, "A");
    await selectRole(page, "male");
    await page.getByLabel("观察年份").fill("2026");
    await page.locator(".life-submit").click();
    await expect(page.locator(".life-result")).toBeVisible();
    await expect(page.getByTestId("cross-layer-narrative")).toHaveCount(0);
  });
});

// ------------------------------------------------------------ compatibility

test.describe("compatibility narrative rendering (TJ-031.41)", () => {
  test("AB/AC/BC four sentences verbatim in mass layer, no cross-pair reuse", async ({ page }) => {
    await stubAi(page);
    await page.route("**/api/v1/scenarios/public", async (route) => {
      const body = route.request().postDataJSON() as any;
      if (body?.scenario_id === "compatibility") {
        const a = groupOfBirth(body.input?.person_a_birth_value);
        const b = groupOfBirth(body.input?.person_b_birth_value);
        if (a && b) return route.fulfill({ status: 200, json: compatEnvelope(`${a}${b}`) });
      }
      return route.abort();
    });
    await page.goto("/compatibility-structure");
    for (const pair of ["AB", "AC", "BC", "AB"]) {
      const [a, b] = pair.split("") as Group[];
      await fillBirth(page, a, 0);
      await fillBirth(page, b, 1);
      await selectRole(page, GROUPS[a].role, 0);
      await selectRole(page, GROUPS[b].role, 1);
      await page.getByRole("button", { name: "生成双人结构" }).click();
      await expect(page.locator(".compat-result")).toBeVisible();
      const facts = FIXTURE[`compat_${pair}`].facts;
      const lines = [facts.side_by_side, facts.presentations, facts.cross_person, facts.undecided];
      const text = await expectNarrativeVerbatim(page, "cross-person-narrative", lines);
      await expect(page.getByTestId("cross-person-narrative")).toContainText("双方事实对照叙述");
      for (const other of ["AB", "AC", "BC"]) {
        if (other === pair) continue;
        expect(text, `no reuse from pair ${other}`).not.toContain(FIXTURE[`compat_${other}`].facts.side_by_side);
      }
      await expectNoArtifacts(page, ".compat-result");
    }
  });

  test("envelope without narrative renders no section, no placeholder", async ({ page }) => {
    await stubAi(page);
    await page.route("**/api/v1/scenarios/public", async (route) => {
      const body = route.request().postDataJSON() as any;
      if (body?.scenario_id === "compatibility") {
        return route.fulfill({ status: 200, json: compatEnvelope("AB", false) });
      }
      return route.abort();
    });
    await page.goto("/compatibility-structure");
    await fillBirth(page, "A", 0);
    await fillBirth(page, "B", 1);
    await selectRole(page, "male", 0);
    await selectRole(page, "female", 1);
    await page.getByRole("button", { name: "生成双人结构" }).click();
    await expect(page.locator(".compat-result")).toBeVisible();
    await expect(page.getByTestId("cross-person-narrative")).toHaveCount(0);
    await expect(page.locator(".compat-result")).not.toContainText("双方事实对照叙述");
  });
});
