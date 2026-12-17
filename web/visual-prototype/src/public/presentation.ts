/**
 * TJ-031.24 (E0434): presentation-layer helpers for the quality
 * rectification, first batch (R1–R6), rebased onto main 3cbb5909
 * (#605 merged, E0433).
 *
 * Pure functions only — no React, no network, no divination. Every
 * helper reads fields the backend already returned and returns null /
 * an empty list when a key is absent, so pages keep their existing
 * behaviour on old envelopes. Nothing here invents a verdict, a
 * score, a rating, or a prediction.
 *
 * TJ-031.25 R7/R8/R11 fields consumed here (E0434): the backend
 * `current_period` location object (explicit observation instant,
 * status, basis, scope), the `flow_boundary` Li Chun interval rows,
 * the `annual_xiyong` existence对照, and the `combination_summary`
 * dayun/flow-year blocks. The old `current_period_index` key never
 * existed in any envelope; `backendCurrentPeriodIndex` below stays
 * only as the retired fallback contract.
 */

// ---------------------------------------------------------------- types

export type AnyRecord = Record<string, any>;

export function isRecord(value: unknown): value is AnyRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function asStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}

// ------------------------------------------------------- presentation (R1)

/** One section of a server-side presentation object (`sections[]`). */
export function presentationSection(presentation: unknown, id: string): AnyRecord | null {
  if (!isRecord(presentation)) return null;
  const sections = presentation.sections;
  if (!Array.isArray(sections)) return null;
  const found = sections.find((section) => isRecord(section) && section.id === id);
  return isRecord(found) ? found : null;
}

export function presentationSectionIds(presentation: unknown): string[] {
  if (!isRecord(presentation) || !Array.isArray(presentation.sections)) return [];
  return presentation.sections
    .filter((section) => isRecord(section) && typeof section.id === "string")
    .map((section) => section.id as string);
}

/** Verbatim `lines` of a profile-style section (bazi `profile_presentation`).
 * Career-style sections carry no `lines`; their content holds string
 * lists (`computed_relations`, `lines`) which read the same way. */
export function sectionLines(section: AnyRecord | null): string[] {
  if (!section) return [];
  const lines = asStringList(section.lines);
  if (lines.length > 0) return lines;
  if (isRecord(section.content)) {
    const relations = asStringList(section.content.computed_relations);
    if (relations.length > 0) return relations;
    const lines = asStringList(section.content.lines);
    if (lines.length > 0) return lines;
    return asStringList(section.content.not_claimed);
  }
  return [];
}

/** Verbatim `undecided` entries of a profile-style section. */
export function sectionUndecided(section: AnyRecord | null): string[] {
  if (!section) return [];
  if (Array.isArray(section.undecided)) {
    return section.undecided
      .map((item: unknown) => {
        if (typeof item === "string") return item;
        if (isRecord(item) && typeof item.reason === "string") return item.reason;
        if (isRecord(item) && typeof item.item === "string") return item.item;
        return null;
      })
      .filter((item): item is string => item !== null && item.trim().length > 0);
  }
  return [];
}

/** Fact rows (`{label, value}`) of a romance/compatibility-style section. */
export function sectionFacts(section: AnyRecord | null): Array<{ label: string; value: string }> {
  if (!section || !Array.isArray(section.facts)) return [];
  const rows: Array<{ label: string; value: string }> = [];
  for (const fact of section.facts) {
    if (!isRecord(fact)) continue;
    const label = typeof fact.label === "string" ? fact.label : "";
    const value = typeof fact.value === "string" ? fact.value : "";
    if (label || value) rows.push({ label, value });
  }
  return rows;
}

/**
 * Conclusion items for a page-top conclusion card (R5): one item per
 * presentation section, built only from the section's own `title` +
 * `summary` (or first line) + `basis`. Sections without a summary
 * contribute their title only when they carry facts/lines; empty
 * sections contribute nothing.
 */
export function conclusionItems(presentation: unknown): Array<{
  id: string;
  title: string;
  summary: string;
  basis: string | null;
}> {
  if (!isRecord(presentation) || !Array.isArray(presentation.sections)) return [];
  const items: Array<{ id: string; title: string; summary: string; basis: string | null }> = [];
  for (const section of presentation.sections) {
    if (!isRecord(section) || typeof section.id !== "string") continue;
    const title = typeof section.title === "string" ? section.title : section.id;
    const summary = typeof section.summary === "string" && section.summary.trim()
      ? section.summary
      : sectionLines(section)[0] || "";
    if (!summary.trim()) continue;
    items.push({
      id: section.id,
      title,
      summary,
      basis: typeof section.basis === "string" && section.basis.trim() ? section.basis : null,
    });
  }
  return items;
}

// ------------------------------------------------------------ boundary (R3)

/**
 * One consolidated boundary list for a page (R3): backend
 * `limitations` / `not_claimed` / `undecided` only, de-duplicated,
 * in backend order. Callers pass every backend list the page already
 * has; no hand-written sentence is ever added here.
 */
export function boundaryItems(...lists: Array<unknown>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const list of lists) {
    for (const item of asStringList(list)) {
      const text = item.trim();
      if (!seen.has(text)) {
        seen.add(text);
        out.push(text);
      }
    }
    if (Array.isArray(list)) {
      for (const entry of list) {
        if (isRecord(entry)) {
          for (const key of ["reason", "item"]) {
            const text = typeof entry[key] === "string" ? (entry[key] as string).trim() : "";
            if (text && !seen.has(text)) {
              seen.add(text);
              out.push(text);
            }
          }
        }
      }
    }
  }
  return out;
}

/** `not_claimed` list of a career/life `grounded_boundaries` section. */
export function notClaimedItems(presentation: unknown, sectionId: string): string[] {
  const section = presentationSection(presentation, sectionId);
  if (!section) return [];
  return asStringList(section.content?.not_claimed);
}

// -------------------------------------------------------- linkage (R2, R5)

/** Career linkage conditional conclusions, verbatim (at most 12 carried).
 * Backend shape (career_presentation `_linkage_section`): a flat list
 * of `{verdict, side, stem, ten_god, reason}` — the reason is the
 * full conditional sentence. Some reasons name the blocking
 * adjudication (e.g. TJ-017.2), so callers render this list in the
 * professional layer, never in mass mode. */
export function conditionalConclusions(linkageContent: unknown): Array<{
  verdict: string;
  side: string | null;
  stem: string | null;
  tenGod: string | null;
  reason: string;
}> {
  if (!isRecord(linkageContent)) return [];
  const carried = linkageContent.conditional_conclusions;
  if (!Array.isArray(carried)) return [];
  const out: Array<{ verdict: string; side: string | null; stem: string | null; tenGod: string | null; reason: string }> = [];
  for (const entry of carried) {
    if (!isRecord(entry)) continue;
    if (typeof entry.reason !== "string" || !entry.reason.trim()) continue;
    out.push({
      verdict: typeof entry.verdict === "string" ? entry.verdict : "",
      side: typeof entry.side === "string" ? entry.side : null,
      stem: typeof entry.stem === "string" ? entry.stem : null,
      tenGod: typeof entry.ten_god === "string" ? entry.ten_god : null,
      reason: entry.reason,
    });
  }
  return out;
}

/** `annual_reading.natal_locations`: one row per ten-god occurrence. */
export function natalLocations(annualReading: unknown): Array<{
  pillar: string;
  layer: string;
  stem: string;
  tenGod: string;
}> {
  if (!isRecord(annualReading) || !Array.isArray(annualReading.natal_locations)) return [];
  const out: Array<{ pillar: string; layer: string; stem: string; tenGod: string }> = [];
  for (const item of annualReading.natal_locations) {
    if (!isRecord(item)) continue;
    if (typeof item.stem !== "string" || typeof item.ten_god !== "string") continue;
    out.push({
      pillar: typeof item.pillar === "string" ? item.pillar : "",
      layer: typeof item.layer === "string" ? item.layer : "",
      stem: item.stem,
      tenGod: item.ten_god,
    });
  }
  return out;
}

/** Flatten `trace[].facts` into readable step rows (professional mode). */
export function traceFactRows(trace: unknown): Array<{ step: string; facts: string }> {
  if (!Array.isArray(trace)) return [];
  const rows: Array<{ step: string; facts: string }> = [];
  for (const entry of trace) {
    if (!isRecord(entry)) continue;
    const step = typeof entry.step === "string"
      ? entry.step
      : typeof entry.rule_id === "string" ? entry.rule_id : "";
    if (!step) continue;
    rows.push({ step, facts: stringifyFacts(entry.facts) });
  }
  return rows;
}

export function stringifyFacts(facts: unknown): string {
  if (facts === null || facts === undefined) return "";
  if (typeof facts === "string") return facts;
  if (typeof facts === "number" || typeof facts === "boolean") return String(facts);
  if (Array.isArray(facts)) {
    return facts.map((item) => stringifyFacts(item)).filter(Boolean).join("；");
  }
  if (isRecord(facts)) {
    return Object.entries(facts)
      .map(([key, value]) => {
        const text = stringifyFacts(value);
        return text ? `${key}：${text}` : "";
      })
      .filter(Boolean)
      .join("；");
  }
  return "";
}

// ------------------------------------------------------------- dayun (R2)

/** Dayun presentation evidence / method options / role, when present. */
export function dayunEvidence(presentation: unknown): {
  role: string | null;
  methodOptions: Array<{ method: string; label: string }>;
  compositionChain: string[];
  rules: Array<{ id: string; text: string }>;
  validation: string;
} | null {
  if (!isRecord(presentation)) return null;
  const evidence = isRecord(presentation.evidence) ? presentation.evidence : null;
  const role = isRecord(presentation.role) && typeof presentation.role.traditional_role === "string"
    ? presentation.role.traditional_role
    : null;
  const methodOptions: Array<{ method: string; label: string }> = [];
  if (Array.isArray(presentation.method_options)) {
    for (const option of presentation.method_options) {
      if (typeof option === "string" && option.trim()) {
        methodOptions.push({ method: option, label: option });
      } else if (isRecord(option) && typeof option.method === "string") {
        methodOptions.push({
          method: option.method,
          label: typeof option.label === "string" ? option.label : option.method,
        });
      }
    }
  }
  const rules: Array<{ id: string; text: string }> = [];
  if (evidence && Array.isArray(evidence.rules)) {
    for (const rule of evidence.rules) {
      if (!isRecord(rule)) continue;
      const id = typeof rule.id === "string" ? rule.id : typeof rule.rule_id === "string" ? rule.rule_id : "";
      const text = typeof rule.text === "string" ? rule.text : typeof rule.description === "string" ? rule.description : "";
      if (id || text) rules.push({ id, text });
    }
  }
  return {
    role,
    methodOptions,
    compositionChain: evidence ? asStringList(evidence.composition_chain) : [],
    rules,
    validation: evidence
      ? typeof evidence.validation === "string"
        ? evidence.validation
        : isRecord(evidence.validation)
          ? stringifyFacts(evidence.validation)
          : ""
      : "",
  };
}

/**
 * Backend current-period index, retired fallback contract (R5/R11):
 * no scenario envelope ever carried `current_period_index`; the
 * backend now returns the `current_period` location object instead
 * (see `currentPeriod` below). Kept for the pinned export list and
 * for envelopes that still carry the nested dayun key; pages must
 * prefer `currentPeriod` for any new rendering.
 */
export function backendCurrentPeriodIndex(result: unknown): number | null {
  if (!isRecord(result)) return null;
  const direct = result.current_period_index;
  if (typeof direct === "number" && Number.isInteger(direct) && direct >= 1 && direct <= 8) return direct;
  if (isRecord(result.dayun_presentation) && typeof result.dayun_presentation.current_period_index === "number") {
    const nested = result.dayun_presentation.current_period_index as number;
    if (Number.isInteger(nested) && nested >= 1 && nested <= 8) return nested;
  }
  return null;
}

// ------------------------------------------- year layer (R7/R8/R11, E0434)

/** Backend `current_period` location object (TJ-031.25 R11), normalised. */
export type CurrentPeriod = {
  status: "determined" | "handover_ambiguous" | "before_first_period" | "unresolved" | "not_assembled";
  periodIndex: number | null;
  candidateIndices: number[];
  ganzhi: string | null;
  basis: string;
  scope: string;
  observation: string | null;
  method: string | null;
};

const CURRENT_PERIOD_STATUSES = [
  "determined", "handover_ambiguous", "before_first_period", "unresolved", "not_assembled",
];

export function currentPeriodFromBlock(block: unknown): CurrentPeriod | null {
  if (!isRecord(block)) return null;
  const status = typeof block.status === "string" ? block.status : "";
  if (!CURRENT_PERIOD_STATUSES.includes(status)) return null;
  const periodIndex = typeof block.period_index === "number" && Number.isInteger(block.period_index)
    ? block.period_index
    : null;
  const candidateIndices = Array.isArray(block.candidate_period_indices)
    ? (block.candidate_period_indices as unknown[]).filter(
        (n): n is number => typeof n === "number" && Number.isInteger(n))
    : [];
  return {
    status: status as CurrentPeriod["status"],
    periodIndex,
    candidateIndices,
    ganzhi: typeof block.period_ganzhi === "string" && block.period_ganzhi ? block.period_ganzhi : null,
    basis: typeof block.basis === "string" ? block.basis : "",
    scope: typeof block.scope === "string" ? block.scope : "",
    observation: typeof block.observation === "string" ? block.observation : null,
    method: typeof block.method === "string" ? block.method : null,
  };
}

/** `current_period` from a scenario result envelope (or null). */
export function currentPeriod(result: unknown): CurrentPeriod | null {
  if (!isRecord(result)) return null;
  return currentPeriodFromBlock(result.current_period);
}

const CURRENT_PERIOD_METHOD_LABELS: Record<string, string> = {
  sanming: "三命通会",
  shenfeng: "神峰通考",
};

/** Mass-mode one-liner for a backend current-period location. */
export function currentPeriodText(period: CurrentPeriod | null): string | null {
  if (!period) return null;
  const methodLabel = period.method ? (CURRENT_PERIOD_METHOD_LABELS[period.method] || period.method) : "";
  const methodPrefix = methodLabel ? `按${methodLabel}口径，` : "";
  switch (period.status) {
    case "determined":
      return period.periodIndex !== null
        ? `${methodPrefix}第 ${period.periodIndex} 运${period.ganzhi ? ` ${period.ganzhi}` : ""}`
        : null;
    case "handover_ambiguous":
      return period.candidateIndices.length > 0
        ? `${methodPrefix}交运不确定窗口，第 ${period.candidateIndices.join("、")} 运均有可能，不指定唯一当期运`
        : `${methodPrefix}交运不确定窗口，当期运暂不可判`;
    case "before_first_period":
      return `${methodPrefix}尚未进入首运`;
    case "unresolved":
      return `${methodPrefix}当期运暂不可判`;
    case "not_assembled":
      return "当期运暂不可判（未选传统口径或大运未装配）";
    default:
      return null;
  }
}

/** One Li Chun interval row of a backend `flow_boundary` block (R8). */
export type FlowBoundaryRow = {
  lichunYear: number | null;
  startInclusive: string;
  endExclusive: string;
  ganzhi: string;
  tenGod: string;
  precision: string;
};

export function flowBoundaryRowsFromBlock(block: unknown): FlowBoundaryRow[] {
  if (!isRecord(block) || !Array.isArray(block.rows)) return [];
  const out: FlowBoundaryRow[] = [];
  for (const row of block.rows) {
    if (!isRecord(row)) continue;
    out.push({
      lichunYear: typeof row.gregorian_lichun_year === "number" ? row.gregorian_lichun_year : null,
      startInclusive: typeof row.start_inclusive === "string" ? row.start_inclusive : "",
      endExclusive: typeof row.end_exclusive === "string" ? row.end_exclusive : "",
      ganzhi: typeof row.ganzhi_in_interval === "string" ? row.ganzhi_in_interval : "",
      tenGod: typeof row.ten_god_relative_to_natal_day_stem === "string" ? row.ten_god_relative_to_natal_day_stem : "",
      precision: typeof row.boundary_precision === "string" ? row.boundary_precision : "",
    });
  }
  return out;
}

/** `flow_boundary` rows from a scenario result envelope (or []). */
export function flowBoundaryRows(result: unknown): FlowBoundaryRow[] {
  if (!isRecord(result)) return [];
  return flowBoundaryRowsFromBlock(result.flow_boundary);
}

/** The `flow_boundary` row for one Gregorian Li Chun year (or null). */
export function flowBoundaryRowForYear(result: unknown, year: number): FlowBoundaryRow | null {
  return flowBoundaryRows(result).find((row) => row.lichunYear === year) ?? null;
}

/** One system of a backend `annual_xiyong` existence对照 (R8). */
export type AnnualXiyongSystem = {
  key: string;
  label: string;
  flowStem: string | null;
  present: boolean | null;
};

/** Backend `annual_xiyong` block (R8), normalised. */
export type AnnualXiyong = {
  status: string | null;
  implemented: string[];
  pending: string[];
  pendingReason: string;
  systems: AnnualXiyongSystem[];
  scope: string;
};

const ANNUAL_XIYONG_SYSTEM_LABELS: Record<string, string> = {
  tiaohou: "调候",
  bingyao: "病药",
  fuyi: "扶抑",
  pattern_yongshen: "格局用神",
};

/**
 * Presence of the flow stem in one system's natal reference: the
 * `flow_stem_in_*` boolean, found by prefix so the helper does not
 * hard-code each system's key. The research candidate-stem list
 * itself is never read here (the backend projection drops it).
 */
export function annualXiyongPresence(reference: unknown): { flowStem: string | null; present: boolean | null } {
  if (!isRecord(reference)) return { flowStem: null, present: null };
  const flowStem = typeof reference.flow_stem === "string" ? reference.flow_stem : null;
  for (const key of Object.keys(reference)) {
    if (key.startsWith("flow_stem_in_") && typeof reference[key] === "boolean") {
      return { flowStem, present: reference[key] as boolean };
    }
  }
  return { flowStem, present: null };
}

export function annualXiyongFromBlock(block: unknown): AnnualXiyong | null {
  if (!isRecord(block)) return null;
  const references = isRecord(block.flow_references) ? block.flow_references : {};
  const systems: AnnualXiyongSystem[] = [];
  for (const key of ["tiaohou", "bingyao", "fuyi", "pattern_yongshen"]) {
    const presence = annualXiyongPresence(references[key]);
    systems.push({
      key,
      label: ANNUAL_XIYONG_SYSTEM_LABELS[key] || key,
      flowStem: presence.flowStem,
      present: presence.present,
    });
  }
  return {
    status: typeof block.status === "string" ? block.status : null,
    implemented: asStringList(block.implemented),
    pending: asStringList(block.pending),
    pendingReason: typeof block.pending_reason === "string" ? block.pending_reason : "",
    systems,
    scope: typeof block.scope === "string" ? block.scope : "",
  };
}

/** `annual_xiyong` from a scenario result envelope (or null). */
export function annualXiyong(result: unknown): AnnualXiyong | null {
  if (!isRecord(result)) return null;
  return annualXiyongFromBlock(result.annual_xiyong);
}

/** A projected `combination_summary` block (R7), normalised for display. */
export type CombinationSummary = {
  targetYear: number | null;
  relationTotal: number | null;
  boundaryStatus: string | null;
  dayunCurrentPeriodIndex: number | null;
  dayunCurrentPeriodBasis: string | null;
  flowGanzhi: string | null;
  overallEffect: unknown;
};

export function combinationSummary(block: unknown): CombinationSummary | null {
  if (!isRecord(block)) return null;
  const dayun = isRecord(block.dayun) ? block.dayun : {};
  const flow = isRecord(block.flow_year) ? block.flow_year : {};
  const relationSummary = isRecord(block.relation_summary) ? block.relation_summary : {};
  const boundaryCheck = isRecord(flow.boundary_check) ? flow.boundary_check : {};
  return {
    targetYear: typeof block.target_year === "number" ? block.target_year : null,
    relationTotal: typeof relationSummary.total === "number" ? relationSummary.total : null,
    boundaryStatus: typeof boundaryCheck.status === "string" ? boundaryCheck.status : null,
    dayunCurrentPeriodIndex: typeof dayun.current_period_index === "number" ? dayun.current_period_index : null,
    dayunCurrentPeriodBasis: typeof dayun.current_period_basis === "string" ? dayun.current_period_basis : null,
    flowGanzhi: typeof flow.ganzhi === "string" ? flow.ganzhi : null,
    overallEffect: block.overall_effect ?? null,
  };
}

/** The three year-layer facts (R8/R11) carried by one result. */
export type YearLayer = {
  annualXiyong: AnnualXiyong | null;
  flowBoundary: FlowBoundaryRow[];
  currentPeriod: CurrentPeriod | null;
};

/**
 * Year-layer facts for career/life: prefer the linkage section
 * content of the career presentation (R1), fall back to the
 * result-level fields (the same projected values). Either source
 * absent means that fact is not rendered, never invented.
 */
export function linkageYearLayer(presentation: unknown, result: unknown): YearLayer {
  const linkage = presentationSection(presentation, "natal_luck_linkage");
  const content = linkage?.content ?? null;
  const pick = (key: string): unknown => {
    if (isRecord(content) && key in content) return content[key];
    if (isRecord(result) && key in result) return result[key];
    return undefined;
  };
  const annualRaw = pick("annual_xiyong");
  const flowRaw = pick("flow_boundary");
  const periodRaw = pick("current_period");
  return {
    annualXiyong: annualRaw !== undefined ? annualXiyongFromBlock(annualRaw) : null,
    flowBoundary: flowRaw !== undefined ? flowBoundaryRowsFromBlock(flowRaw) : [],
    currentPeriod: periodRaw !== undefined ? currentPeriodFromBlock(periodRaw) : null,
  };
}

// -------------------------------------------------------------- labels (R6)

/** Plain-Chinese pillar labels (position only, never a verdict). */
export const PILLAR_PLAIN_LABELS: Record<string, string> = {
  year: "年柱（祖上与早年）",
  month: "月柱（父母与青年）",
  day: "日柱（自己；日支为传统夫妻宫位置）",
  hour: "时柱（子女与晚年）",
};

export function pillarPlainLabel(pillar: string): string {
  return PILLAR_PLAIN_LABELS[pillar] || pillar;
}

/**
 * Glossary: dictionary-style plain-Chinese notes for terms the pages
 * already display. Each entry states what the term *is* structurally
 * and what the page does NOT conclude from it; none of them is a
 * prediction, a rating, or a recommendation.
 */
export const GLOSSARY: Record<string, { term: string; note: string }> = {
  十神: { term: "十神", note: "把天干相对日主，按五行生克与阴阳归入的十种类别（正官、七杀、正财、偏财、食神、伤官、正印、偏印、比肩、劫财）。本页只报告归类结果，不判断强弱与吉凶。" },
  正官: { term: "正官", note: "十神之一：与日主阴阳相异、克制日主的天干。本页只报告位置，不判断官运。" },
  七杀: { term: "七杀", note: "十神之一：与日主阴阳相同、克制日主的天干。本页只报告位置，不判断吉凶。" },
  正财: { term: "正财", note: "十神之一：与日主阴阳相异、被日主克制的天干。本页只报告位置，不预测财富。" },
  偏财: { term: "偏财", note: "十神之一：与日主阴阳相同、被日主克制的天干。本页只报告位置，不预测财富。" },
  食神: { term: "食神", note: "十神之一：与日主阴阳相同、由日主所生的天干。本页只报告位置。" },
  伤官: { term: "伤官", note: "十神之一：与日主阴阳相异、由日主所生的天干。本页只报告位置。" },
  正印: { term: "正印", note: "十神之一：与日主阴阳相异、生助日主的天干。本页只报告位置。" },
  偏印: { term: "偏印", note: "十神之一：与日主阴阳相同、生助日主的天干。本页只报告位置。" },
  比肩: { term: "比肩", note: "十神之一：与日主阴阳相同、同五行的天干。本页只报告位置。" },
  劫财: { term: "劫财", note: "十神之一：与日主阴阳相异、同五行的天干。本页只报告位置。" },
  格局: { term: "格局", note: "以月令为先、看四柱结构归入哪一类格的传统做法。本页只呈现已审的寅月局部真格研究结果，其余暂不可判。" },
  咸池: { term: "咸池", note: "传统神煞名：按年支或日支查表得到的目标地支。本页只报告查表命中，不作桃花吉凶判断。" },
  配偶星: { term: "配偶星", note: "传统口径下代表配偶的十神候选（男命看财星、女命看官杀，需用户显式选择口径）。本页只报告候选位置，不判断强弱与婚期。" },
  夫妻宫: { term: "夫妻宫", note: "传统上把日支看作夫妻宫位置。本页只报告日支与流年的结构关系，不作婚姻判断。" },
  藏干: { term: "藏干", note: "地支里面藏着的天干。本页只数藏干的位置，不另作判断。" },
  大运: { term: "大运", note: "按出生后节气换算出的十年一段的时间区间。本页只给交运区间，不折算起运岁数，不作运势判断。" },
  流年: { term: "流年", note: "目标年份的干支。本页只报告流年干支与十神、与四柱的结构关系，不作全年吉凶判断。" },
  调候: { term: "调候", note: "按月令寒暖燥湿取用的传统取用体系之一。本页只并列呈现调候原文依据，不作统一喜用裁决。" },
  病药: { term: "病药", note: "以命局之病与药取用的传统取用体系之一。本页只并列呈现病药原文依据，不作统一喜用裁决。" },
  喜用: { term: "喜用", note: "传统取用神的总称。本页各体系并列呈现，统一裁决按已裁定口径弃判。" },
  空亡: { term: "空亡", note: "传统神煞名：按日柱查表得到的空亡地支。本页只报告查表结果。" },
  天乙贵人: { term: "天乙贵人", note: "传统神煞名：按日干查表得到的目标地支。本页只报告查表结果。" },
  驿马: { term: "驿马", note: "传统神煞名：按年支或日支查表得到的目标地支。本页只报告查表结果。" },
  华盖: { term: "华盖", note: "传统神煞名：按年支或日支查表得到的目标地支。本页只报告查表结果。" },
  财星: { term: "财星", note: "十神组名：正财与偏财的合称，指日主所克的十神类。本页只报告财星在天干与藏干的位置，不预测财富。" },
  官杀: { term: "官杀", note: "十神组名：正官与七杀的合称，指克制日主的十神类。本页只报告官杀在天干与藏干的位置，不判断事业成败。" },
  食伤: { term: "食伤", note: "十神组名：食神与伤官的合称，指日主所生的十神类。本页只报告食伤在天干与藏干的位置。" },
  印星: { term: "印星", note: "十神组名：正印与偏印的合称，指生助日主的十神类。本页只报告印星在天干与藏干的位置。" },
  比劫: { term: "比劫", note: "十神组名：比肩与劫财的合称，指与日主同五行的十神类。本页只报告比劫在天干与藏干的位置。" },
};

export function glossaryNote(term: string): string | null {
  return GLOSSARY[term]?.note || null;
}

// ------------------------------------------------------- romance (R1/R4)

/**
 * Romance `year_boundary`: the backend's own boundary string for the
 * target year (e.g. "solar-term year; reference date fixed to July 1
 * ..."). Rendered verbatim; when absent the page shows nothing for
 * this row instead of a hand-written sentence.
 */
export function yearBoundaryText(targetYear: unknown): string | null {
  if (!isRecord(targetYear)) return null;
  return typeof targetYear.year_boundary === "string" && targetYear.year_boundary.trim()
    ? targetYear.year_boundary
    : null;
}

// ------------------------------------------------ narrative (TJ-031.41)

/**
 * TJ-031.41 (E0450): backend narrative sections, rendered verbatim.
 *
 * Career carries the narrative as the `cross_layer_narrative` section
 * of `career_presentation` (section `content`); life carries the same
 * object at `life_presentation.cross_layer_narrative`; compatibility
 * carries `cross_person_narrative` as a section whose `facts` dict
 * holds four backend-written sentences. The 2026-12-15 final
 * acceptance measured all three present in the API and absent from
 * every page. These helpers only transcribe: sentence text is copied
 * character for character, template ids and evidence labels (internal
 * bookkeeping) are not surfaced, and a missing or malformed narrative
 * yields an empty list so the page renders no placeholder.
 */
export type NarrativeParagraph = { heading: string; sentences: string[] };

export function crossLayerNarrativeParagraphs(narrative: unknown): NarrativeParagraph[] {
  if (!isRecord(narrative) || !Array.isArray(narrative.paragraphs)) return [];
  const paragraphs: NarrativeParagraph[] = [];
  for (const paragraph of narrative.paragraphs) {
    if (!isRecord(paragraph) || typeof paragraph.heading !== "string" || !paragraph.heading.trim()) continue;
    if (!Array.isArray(paragraph.sentences)) continue;
    const sentences = paragraph.sentences
      .map((sentence: unknown) => (isRecord(sentence) && typeof sentence.text === "string" ? sentence.text : null))
      .filter((text: string | null): text is string => text !== null && text.trim().length > 0);
    if (sentences.length > 0) paragraphs.push({ heading: paragraph.heading, sentences });
  }
  return paragraphs;
}

/** Narrative object of a career-style presentation (section content). */
export function careerNarrative(presentation: unknown): unknown {
  const section = presentationSection(presentation, "cross_layer_narrative");
  return section ? section.content : null;
}

/** Section title the backend gave the narrative, or the fallback. */
export function narrativeSectionTitle(presentation: unknown, id: string, fallback: string): string {
  const section = presentationSection(presentation, id);
  return section && typeof section.title === "string" && section.title.trim() ? section.title : fallback;
}

const CROSS_PERSON_FACT_ORDER = ["side_by_side", "presentations", "cross_person", "undecided"] as const;

/**
 * The four backend sentences of the compatibility
 * `cross_person_narrative` section, in the backend's own order
 * (side-by-side charts, lifted presentations, cross-person facts,
 * undecided items). Unknown keys are ignored, never re-shaped.
 */
export function crossPersonNarrativeLines(presentation: unknown): string[] {
  const section = presentationSection(presentation, "cross_person_narrative");
  if (!section || !isRecord(section.facts)) return [];
  const lines: string[] = [];
  for (const key of CROSS_PERSON_FACT_ORDER) {
    const value = section.facts[key];
    if (typeof value === "string" && value.trim()) lines.push(value);
  }
  return lines;
}
