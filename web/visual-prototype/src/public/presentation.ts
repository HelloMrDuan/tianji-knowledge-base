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


// ------------------------------------------- public text mapping (TJ-031.43)

/**
 * Presentation-layer token mapping: internal task numbers,
 * engineering caliber words and constant None/0 field names never
 * render as-is. Chinese presentation prose is mapped phrase-wise to
 * user-readable wording (mirrors the backend public_text mapping);
 * exact enum values are mapped by the label tables below where a
 * page displays them. Normal Chinese prose is unchanged.
 */
const PUBLIC_TEXT_PHRASES: Array<[string, string]> = [
  ["格局用神恒未审（useful_god 恒 None）", "格局用神恒未审"],
  ["unified_verdict 恒为 None，已裁定恒拒判", "已裁定恒拒判"],
  ["unified_verdict 恒为 None", "统一结论恒拒判"],
  ["unified_verdict 恒 None", "统一结论恒拒判"],
  ["overall_effect 恒为 None", "综合效力暂不可判"],
  ["overall_effect 恒 None", "综合效力暂不可判"],
  ["score_adjustment 恒为 0", "不作调整"],
  ["score_adjustment 恒为0", "不作调整"],
  ["useful_god 恒为 None", "格局用神暂不可判"],
  ["useful_god 恒 None", "格局用神暂不可判"],
  ["useful_god 恒未审", "格局用神恒未审"],
  ["useful_god 未审", "格局用神未审"],
  ["canonical foundations_v1.json 的 earthly_branch_relations", "已审地支关系表"],
  ["foundations_v1.json 的 earthly_branch_relations", "已审地支关系表"],
  ["foundations_v1.json", "已审关系表"],
  ["earthly_branch_relations", "地支关系表"],
  ["bazi-combination-engine-v1（组合引擎条件结论层）", "组合引擎条件结论层"],
  ["bazi.phase2.ten_gods", "十神映射"],
  ["bazi.phase2.hidden_stems", "藏干映射"],
  ["bazi.phase2.stem_five_combinations", "天干五合"],
  ["bazi.phase2.branch_six_harmonies", "地支六合"],
  ["bazi.phase2.branch_six_harms", "地支六害"],
  ["bazi.phase2.branch_six_clashes", "地支六冲"],
  ["bazi.phase2.branch_triple_harmonies", "地支三合"],
  ["bazi.phase2.xianchi_lookup", "咸池查表"],
  ["bazi.phase2.spouse_palace_day_branch", "日支配偶宫"],
  ["bazi.phase2.spouse_star_lens", "配偶星候选"],
  ["（TJ-023.3 阻塞）", "（流年喜用推演未裁定）"],
  ["TJ-023.3 阻塞", "流年喜用推演阻塞"],
  ["刑表登记由 Lane 1 先行（S-06）", "刑表登记已先行"],
  ["除 D-1 任氏寅月", "除任氏寅月"],
  ["在 interaction_effects 中", "在作用条件记录中"],
  ["TJ-017.2 真定义", "跨层效力"],
  ["TJ-013.2 裁决 A", "已裁定口径"],
  ["Q3-A 工程模型口径", "现代模型口径"],
  ["Q3-A 模型口径", "现代模型口径"],
  ["Q3-A 口径", "现代模型口径"],
  ["Q3-A", "现代模型"],
  ["interaction_effects 中", "作用条件记录中"],
  ["interaction_effects", "作用条件记录"],
  ["conditional_conclusions", "条件结论"],
  ["medicine_effect_status", "病药效力"],
  ["status conditional", "条件结论"],
  ["compatibility_presentation", "合盘呈现"],
  ["career_presentation", "事业财运呈现"],
  ["production_limited", "限定呈现"],
  ["stem_five_combinations", "天干五合"],
  ["stem_five_combination", "天干五合"],
  ["not_evaluated", "未评估"],
  ["evidence_ids", "依据编号"],
  ["public_release", "公开发布状态"],
  ["research_only", "研究级"],
  ["determination 恒未裁定", "成立判定恒未裁定"],
  ["determination 恒为 None", "成立判定恒未裁定"],
  ["determination 恒 None", "成立判定恒未裁定"],
  ["wealth_peer_officer", "财—比劫—官杀对"],
  ["foodwound_seal_wealth", "食伤—印—财对"],
  ["喜用 phase-1 公开呈现", "喜用公开呈现"],
  ["调候与病药 phase-1", "调候与病药"],
  ["喜用 phase-1（调候+病药）", "喜用（调候+病药）"],
  ["U1（旺衰）", "旺衰"],
  ["U1 最小公开旺衰", "最小公开旺衰"],
  ["除 D-1 外", "除寅月真格外"],
  ["D-1 任氏寅月", "任氏寅月"],
  ["D-1 格局公开呈现", "格局公开呈现"],
  ["D-1 白名单", "白名单"],
  ["B3-A 模式", "事实并列模式"],
  ["B3-1 A 档（2026-12-05 裁定）", "已裁定口径"],
  ["D7（B15）未裁定", "展开范围未裁定"],
  ["B3 六爻映射未获批", "六爻映射未获批"],
  ["（PUNISHMENT_TABLE 为 None）", ""],
  ["abstain", "弃判"],
  ["validated", "已验证"],
];

/** Exact English abstain strings (mirrors backend _EXACT, TJ-031.44). */
const PUBLIC_TEXT_EXACT: Record<string, string> = {
  "TJ-017.2: no reviewed cross-layer efficacy rule": "跨层效力无已审规则，本节不作效力判断",
  "TJ-023.3: annual yongshen derivation blocked": "流年喜用推演未裁定，不作年度喜用判断",
};

export function cleanPublicText(text: string): string {
  if (Object.prototype.hasOwnProperty.call(PUBLIC_TEXT_EXACT, text)) {
    return PUBLIC_TEXT_EXACT[text];
  }
  if (!/[\u4e00-\u9fff]/.test(text)) return text;
  let out = text;
  for (const [oldText, newText] of PUBLIC_TEXT_PHRASES) {
    out = out.split(oldText).join(newText);
  }
  out = out.replace(/bazi\.(?:phase2|rule)\.[a-z0-9_]+/g, "已审规则");
  out = out.replace(/TJ-\d+(?:\.\d+)*/g, "");
  out = out.replace(/Lane \d+/g, "");
  out = out.replace(/\bS-\d+\b/g, "");
  out = out.replace(/ phase-1/g, "").replace(/phase-1 /g, "");
  out = out.replace(/ D-1/g, "").replace(/D-1 /g, "");
  out = out.replace(/（D7）/g, "");
  out = out.replace(/恒为 None/g, "恒无结论").replace(/为 None/g, "为空");
  out = out
    .replace(/（\s*）/g, "")
    .replace(/\(\s*\)/g, "")
    .replace(/（\s*[，、；]/g, "（")
    .replace(/[，、；]\s*）/g, "）")
    .replace(/，\s*，/g, "，")
    .replace(/、\s*、/g, "、")
    .replace(/；\s*；/g, "；")
    .replace(/\s+([，。；：、）])/g, "$1")
    .replace(/([（])\s+/g, "$1")
    .replace(/ {2,}/g, " ");
  const trimmed = out.trim();
  return trimmed ? trimmed : out;
}

/** Relation-kind labels for counts the pages display. */
export const RELATION_KIND_LABELS: Record<string, string> = {
  stem_five_combination: "天干五合",
  stem_five_combinations: "天干五合",
  stem_five_element: "天干五行",
  branch_six_harmony: "地支六合",
  branch_six_harmonies: "地支六合",
  branch_harm: "地支六害",
  branch_six_harm: "地支六害",
  branch_six_harms: "地支六害",
  branch_clash: "地支六冲",
  branch_six_clash: "地支六冲",
  branch_six_clashes: "地支六冲",
  branch_triple_harmony: "地支三合",
  branch_triple_harmonies: "地支三合",
  six_harmony: "六合",
  harm: "六害",
  clash: "六冲",
};

const RULE_ID_LABELS: Record<string, string> = {
  "bazi.phase2.ten_gods": "十神映射",
  "bazi.phase2.hidden_stems": "藏干映射",
  "bazi.phase2.xianchi_lookup": "咸池查表",
  "bazi.phase2.spouse_palace_day_branch": "日支配偶宫",
  "bazi.phase2.spouse_star_lens": "配偶星候选",
  "bazi.phase2.stem_five_combinations": "天干五合",
  "bazi.phase2.branch_six_harmonies": "地支六合",
  "bazi.phase2.branch_six_harms": "地支六害",
  "bazi.phase2.branch_six_clashes": "地支六冲",
};

export function relationKindLabel(kind: string): string {
  return RELATION_KIND_LABELS[kind] || RULE_ID_LABELS[kind]
    || (kind.startsWith("bazi.") ? "已审规则" : cleanPublicText(kind));
}

/** Field labels for structured facts rendered in the professional layer. */
const FACT_KEY_LABELS: Record<string, string> = {
  status: "状态", reason: "理由", kind: "类型", tier: "层级",
  relation_type: "关系类型", rule_id: "规则编号",
  person_a: "甲方", person_b: "乙方",
  person_a_pillar: "甲方柱位", person_b_pillar: "乙方柱位",
  person_a_day_branch: "甲方日支", person_b_day_branch: "乙方日支",
  result_element: "合化五行", traditional_result_element: "传统配属五行",
  branches: "地支", stems: "天干", other_branches: "对方地支",
  year_branch: "年支", day_branch: "日支", ten_god: "十神",
  targets: "目标支", subject_day_master: "本方日主",
  other_day_master: "对方日主", summary: "汇总", hits: "命中",
  core: "核心", day_context: "日柱相关", supplemental: "辅助",
  matched: "命中", note: "说明", count: "数量", total: "合计",
  label: "名称", value: "内容", verdict: "结论类型",
  mutual_ten_gods: "双方十神互看",
  day_master_five_combination: "日主天干五合",
  spouse_palace_day_branch_relation: "日支配偶宫关系",
  xianchi_cross_matches: "咸池交叉命中",
  cross_pillar_relation_matrix: "跨柱关系矩阵",
  combination_summaries: "组合汇总", tier_policy: "层级口径",
  punishment: "地支刑", a_sees_b: "甲方看乙方", b_sees_a: "乙方看甲方",
  a_targets_vs_b: "甲方目标支对乙方", b_targets_vs_a: "乙方目标支对甲方",
  stem_five_combination: "天干五合", six_harmony: "六合",
  harm: "六害", clash: "六冲",
};

/** Constant None/0 internal fields never render in facts text. */
const FACT_HIDDEN_KEYS = new Set([
  "evidence_ids", "overall_effect", "useful_god", "unified_verdict",
  "unified_annual_verdict", "score_adjustment", "score_adjustment_total",
  "age_presentation",
]);

const FACT_VALUE_LABELS: Record<string, string> = {
  not_evaluated: "未评估", not_presented: "未呈现",
  not_provided: "未提供", not_assembled: "未聚合",
  not_judgeable: "暂不可判", presented: "已呈现",
  year: "年柱", month: "月柱", day: "日柱", hour: "时柱",
  core: "核心", day_context: "日柱相关", supplemental: "辅助",
  algorithm_selection: "规则选择", conditional: "条件结论",
  sanming: "三命口径", shenfeng: "神峰口径",
  ...RELATION_KIND_LABELS,
};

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
  if (lines.length > 0) return lines.map(cleanPublicText);
  if (isRecord(section.content)) {
    const relations = asStringList(section.content.computed_relations);
    if (relations.length > 0) return relations.map(cleanPublicText);
    const lines = asStringList(section.content.lines);
    if (lines.length > 0) return lines.map(cleanPublicText);
    return asStringList(section.content.not_claimed).map(cleanPublicText);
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
      .filter((item): item is string => item !== null && item.trim().length > 0)
      .map(cleanPublicText);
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
    if (label || value) rows.push({ label: cleanPublicText(label), value: cleanPublicText(value) });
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
      summary: cleanPublicText(summary),
      basis: typeof section.basis === "string" && section.basis.trim() ? cleanPublicText(section.basis) : null,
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
      const text = cleanPublicText(item.trim());
      if (!seen.has(text)) {
        seen.add(text);
        out.push(text);
      }
    }
    if (Array.isArray(list)) {
      for (const entry of list) {
        if (isRecord(entry)) {
          for (const key of ["reason", "item"]) {
            const text = typeof entry[key] === "string" ? cleanPublicText((entry[key] as string).trim()) : "";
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
  return asStringList(section.content?.not_claimed).map(cleanPublicText);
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
      verdict: typeof entry.verdict === "string" ? (FACT_VALUE_LABELS[entry.verdict] || cleanPublicText(entry.verdict)) : "",
      side: typeof entry.side === "string" ? entry.side : null,
      stem: typeof entry.stem === "string" ? entry.stem : null,
      tenGod: typeof entry.ten_god === "string" ? entry.ten_god : null,
      reason: cleanPublicText(entry.reason),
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
    rows.push({ step: step.startsWith("bazi.") ? "计算步骤" : cleanPublicText(step), facts: stringifyFacts(entry.facts) });
  }
  return rows;
}

export function stringifyFacts(facts: unknown): string {
  if (facts === null || facts === undefined) return "";
  if (typeof facts === "string") {
    return FACT_VALUE_LABELS[facts] || cleanPublicText(facts);
  }
  if (typeof facts === "number") return String(facts);
  if (typeof facts === "boolean") return facts ? "是" : "否";
  if (Array.isArray(facts)) {
    return facts.map((item) => stringifyFacts(item)).filter(Boolean).join("；");
  }
  if (isRecord(facts)) {
    return Object.entries(facts)
      .filter(([key]) => !FACT_HIDDEN_KEYS.has(key))
      .map(([key, value]) => {
        const text = stringifyFacts(value);
        if (!text) return "";
        const label = FACT_KEY_LABELS[key] || cleanPublicText(key);
        // Unknown snake_case keys are internal field names; keep the
        // value only when it is user-readable prose, else drop the row.
        if (!FACT_KEY_LABELS[key] && /^[a-z][a-z0-9_]*$/.test(key)
            && !/[\u4e00-\u9fff]/.test(text)) return "";
        return `${label}：${text}`;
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
          label: typeof option.label === "string" && option.label !== option.method
            ? option.label
            : (FACT_VALUE_LABELS[option.method] || option.method),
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
      if (id || text) rules.push({ id: cleanPublicText(id), text: cleanPublicText(text) });
    }
  }
  return {
    role,
    methodOptions,
    compositionChain: evidence ? asStringList(evidence.composition_chain).map(cleanPublicText).filter((item) => /[\u4e00-\u9fff]/.test(item)) : [],
    rules,
    validation: evidence
      ? typeof evidence.validation === "string"
        ? cleanPublicText(evidence.validation)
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
    basis: typeof block.basis === "string" ? cleanPublicText(block.basis) : "",
    scope: typeof block.scope === "string" ? cleanPublicText(block.scope) : "",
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
    implemented: asStringList(block.implemented).map(cleanPublicText),
    pending: asStringList(block.pending).map(cleanPublicText),
    pendingReason: typeof block.pending_reason === "string" ? cleanPublicText(block.pending_reason) : "",
    systems,
    scope: typeof block.scope === "string" ? cleanPublicText(block.scope) : "",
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
    ? cleanPublicText(targetYear.year_boundary)
    : null;
}

// ------------------------------------------------ narrative (TJ-031.41)

/**
 * TJ-031.41 (E0450): backend narrative sections, rendered verbatim.
 * TJ-031.50 (E0459): heading / sentences / lines / title pass through
 * cleanPublicText in these extractors -- the narrative surface was the
 * only render path bypassing the presentation mapping. Normal Chinese
 * sentences stay byte-identical; a sentence that cleans to empty is
 * dropped, and an all-empty narrative renders nothing.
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
      .map((sentence: unknown) => (isRecord(sentence) && typeof sentence.text === "string" ? cleanPublicText(sentence.text) : null))
      .filter((text: string | null): text is string => text !== null && text.trim().length > 0);
    const heading = cleanPublicText(paragraph.heading);
    if (sentences.length > 0 && heading.trim()) paragraphs.push({ heading, sentences });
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
  if (section && typeof section.title === "string" && section.title.trim()) {
    const title = cleanPublicText(section.title);
    if (title.trim()) return title;
  }
  return fallback;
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
    if (typeof value === "string" && value.trim()) {
      const line = cleanPublicText(value);
      if (line.trim()) lines.push(line);
    }
  }
  return lines;
}
