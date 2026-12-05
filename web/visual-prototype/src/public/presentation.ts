/**
 * TJ-031.24 (E0432): presentation-layer helpers for the quality
 * rectification, first batch (R1–R6).
 *
 * Pure functions only — no React, no network, no divination. Every
 * helper reads fields the backend already returned in the baseline
 * (main 759be839) and returns null / an empty list when a key is
 * absent, so pages keep their existing behaviour on old envelopes.
 * Nothing here invents a verdict, a score, a rating, or a prediction.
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
 * Backend current-period index, defensive (R5/R11 fallback contract):
 * the backend does not return `current_period_index` in any scenario
 * envelope at baseline 759be839, so this is null today and pages keep
 * their existing date-vs-interval behaviour. When a later backend
 * wiring lands the key, pages prefer it without a code change here.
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
