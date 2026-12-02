/**
 * TJ-031.22 确定性白话摘要纯函数 + 大众模式禁出字段表。
 *
 * - 所有函数都是纯函数：只组合调用方给出的已有计算字段，不计算、不推断、
 *   不编造任何结论；字段缺失时返回 null，由调用方跳过该句。
 * - PUBLIC_MODE_FORBIDDEN 是大众模式正文里绝不允许出现的内部记号：
 *   规则编号、内部状态码、技术契约字段、trace、JSON 原文等。
 *   各页 Playwright 专项用 assertPublicModeClean() 断言大众模式正文干净。
 */
export function joinSentences(parts: Array<string | null | undefined>): string {
  return parts.filter((part): part is string => typeof part === "string" && part.trim().length > 0).join("");
}

export function formatPillars(pillars: Array<{ ganzhi?: string }> | null | undefined): string | null {
  if (!Array.isArray(pillars) || pillars.length === 0) return null;
  const joined = pillars.map((pillar) => pillar?.ganzhi).filter(Boolean).join(" · ");
  return joined ? joined : null;
}

export function dayMasterLine(dayMaster: string | null | undefined): string | null {
  return dayMaster ? `日主为${dayMaster}。` : null;
}

export function wuxingLine(counts: Record<string, number> | null | undefined): string | null {
  if (!counts) return null;
  const order = ["木", "火", "土", "金", "水"];
  const parts = order
    .filter((element) => typeof counts[element] === "number")
    .map((element) => `${element}${counts[element]}`);
  return parts.length > 0 ? `五行分布：${parts.join("、")}。` : null;
}

export function dayunLine(period: {
  period_index?: number;
  ganzhi?: string;
  start_label?: string | null;
  end_label?: string | null;
} | null | undefined): string | null {
  if (!period || !period.ganzhi) return null;
  const index = typeof period.period_index === "number" ? `第 ${period.period_index} 运` : "当前大运";
  const range = period.start_label && period.end_label ? `（${period.start_label}–${period.end_label}）` : "";
  return `当前大运为${index}${period.ganzhi}${range}。`;
}

/**
 * 把同一主题的多条未决原因合并成一句自然中文。reason 是后端已给出的
 * 白话原因（not_judgeable_line）；没有具体原因时只说暂不可判，不编造理由。
 */
export function oneUndecidedLine(reasons: Array<string | null | undefined>): string {
  const first = reasons.find((reason): reason is string => typeof reason === "string" && reason.trim().length > 0);
  if (first) {
    const trimmed = first.trim();
    return trimmed.endsWith("。") ? trimmed : `${trimmed}。`;
  }
  return "这一项暂时还不能下结论，原因见专业详解。";
}

/**
 * 大众模式正文禁出记号。命中即表示技术字段泄漏到大众模式。
 * 注意：日常中文词（如“规则”二字）不在表内，只禁内部记号本身。
 */
export const PUBLIC_MODE_FORBIDDEN: RegExp[] = [
  /TJ-\d/,
  /E0\d{3}/,
  /not_judgeable/,
  /not_enabled/,
  /research_only/,
  /rule_id/i,
  /trace_id/i,
  /status_code/i,
  /phase1_rule_id/,
  /evidence_id/i,
  /unified_verdict/,
  /traditional_role/,
  /start_interval/,
  /strength_model_/,
  /fuyi_research/,
  /abstained/,
  /canonical/i,
  /\bGolden\b/,
  /\bVariant\b/,
  /"status"\s*:/,
  /\bJSON\b/,
  /testid/i,
  /data-testid/,
];

export function assertPublicModeClean(text: string): string[] {
  const hits: string[] = [];
  for (const pattern of PUBLIC_MODE_FORBIDDEN) {
    const match = text.match(pattern);
    if (match) hits.push(match[0]);
  }
  return hits;
}

/**
 * TJ-031.22 (E0430, Lane F): 各场景确定性白话核心解读。
 *
 * 与本文件上方的 helpers 相同口径：纯函数，只组合调用方给出的
 * 已有计算字段，不计算、不推断、不编造任何结论，不给吉凶、财富、
 * 婚期预测；关键识别字段缺失时返回 null，由调用方跳过本段。
 * 这些是 AI 未启用时各页 核心解读（CoreInterpretation）里展示的
 * 确定性白话摘要；AI 启用后由 AiInterpretationSection 另行呈现
 * 受控 AI 解读，两者不混用。
 */
export type PlainSummary = {
  lead: string;
  points: string[];
};

function nonEmpty(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text.length > 0 ? text : null;
}

function countLine(label: string, count: number | null | undefined, unit = "条"): string | null {
  if (typeof count !== "number" || !Number.isFinite(count) || count < 0) return null;
  return `${label}${count} ${unit}。`;
}

/** 今日结构：目标日干支、相对日主的十神、咸池与地支命中数。 */
export function dailySummary(facts: {
  targetDate?: string | null;
  targetGanzhi?: string | null;
  dayMaster?: string | null;
  stemTenGod?: string | null;
  xianchiHits?: number | null;
  branchHits?: number | null;
} | null | undefined): PlainSummary | null {
  if (!facts) return null;
  const date = nonEmpty(facts.targetDate);
  const ganzhi = nonEmpty(facts.targetGanzhi);
  if (!date && !ganzhi) return null;
  const lead = joinSentences([date, ganzhi ? ` · ${ganzhi}` : null]) + "的干支结构。";
  const points = [
    facts.dayMaster && facts.stemTenGod
      ? `当日天干相对日主 ${facts.dayMaster} 为${facts.stemTenGod}。`
      : null,
    countLine("咸池查表命中", facts.xianchiHits, "项"),
    countLine("当日地支与原局四柱已审关系命中", facts.branchHits),
  ].filter((point): point is string => point !== null);
  return { lead, points };
}

/** 本周 / 本月结构：周期跨度、日数、咸池命中日数。 */
export function periodSummary(facts: {
  label?: string | null;
  range?: string | null;
  days?: number | null;
  xianchiHitDays?: number | null;
  dayMaster?: string | null;
} | null | undefined): PlainSummary | null {
  if (!facts) return null;
  const label = nonEmpty(facts.label);
  const range = nonEmpty(facts.range);
  if (!label && !range) return null;
  const lead = joinSentences([label, range ? `（${range}）` : null]) + "的周期结构分布。";
  const points = [
    typeof facts.days === "number" ? `共 ${facts.days} 天，每天都有干支与十神结构。` : null,
    countLine("咸池查表命中日", facts.xianchiHitDays, "天"),
    facts.dayMaster ? `日主为${facts.dayMaster}，每天的关系都相对同一日主核对。` : null,
  ].filter((point): point is string => point !== null);
  return { lead, points };
}

/** 流年结构：目标年干支、相对日主的十神、地支命中数。 */
export function yearlySummary(facts: {
  targetYear?: number | null;
  annualGanzhi?: string | null;
  dayMaster?: string | null;
  stemTenGod?: string | null;
  branchHits?: number | null;
} | null | undefined): PlainSummary | null {
  if (!facts) return null;
  const ganzhi = nonEmpty(facts.annualGanzhi);
  if (typeof facts.targetYear !== "number" && !ganzhi) return null;
  const lead = joinSentences([
    typeof facts.targetYear === "number" ? `${facts.targetYear} 年` : null,
    ganzhi ? ` · ${ganzhi}` : null,
  ]) + "的流年结构。";
  const points = [
    facts.dayMaster && facts.stemTenGod
      ? `流年天干相对日主 ${facts.dayMaster} 为${facts.stemTenGod}。`
      : null,
    countLine("流年地支与原局四柱已审关系命中", facts.branchHits),
  ].filter((point): point is string => point !== null);
  return { lead, points };
}

/**
 * 梦象查阅：只复述已审核条目给出的场景、短引、出处与文化说法；
 * 无已审核条目（match 为 null）时返回 null，调用方展示“暂无可核验
 * 的对应条目”，绝不由本函数补写解释。
 */
export function dreamSummary(match: {
  scene?: string | null;
  matchedTexts?: string[] | null;
  culturalReading?: string | null;
  shortQuote?: string | null;
  sourceTitle?: string | null;
  evidenceLevel?: string | null;
} | null | undefined): PlainSummary | null {
  if (!match) return null;
  const scene = nonEmpty(match.scene);
  if (!scene) return null;
  const quote = nonEmpty(match.shortQuote);
  const source = nonEmpty(match.sourceTitle);
  const lead = `梦见「${scene}」，已有审核的传统条目可查。`;
  const points = [
    quote ? `古籍短引：「${quote}」${source ? `（${source}）` : ""}` : null,
    nonEmpty(match.culturalReading),
    Array.isArray(match.matchedTexts) && match.matchedTexts.length > 0
      ? `对应梦中原话：${match.matchedTexts.filter(Boolean).join("、")}。`
      : null,
  ].filter((point): point is string => point !== null);
  return { lead, points };
}

/** 一事占问（六爻）：本卦、变卦、动爻与所属宫，只陈述盘面事实。 */
export function askSummary(facts: {
  originalName?: string | null;
  changedName?: string | null;
  changingLines?: number[] | null;
  palace?: string | null;
} | null | undefined): PlainSummary | null {
  if (!facts) return null;
  const original = nonEmpty(facts.originalName);
  const changed = nonEmpty(facts.changedName);
  if (!original && !changed) return null;
  const lead = joinSentences([
    original ? `本卦${original}` : null,
    changed ? ` → 变卦${changed}` : null,
  ]) + "。";
  const points = [
    Array.isArray(facts.changingLines) && facts.changingLines.length > 0
      ? `动爻：第 ${facts.changingLines.join("、")} 爻。`
      : "本次六爻均为静爻。",
    facts.palace ? `所属宫：${facts.palace}宫。` : null,
  ].filter((point): point is string => point !== null);
  return { lead, points };
}

/**
 * 专业工具页（周易 / 六壬 / 紫微 / 奇门 / 风水等）通用摘要：
 * 只组合工具页已经算出的标题行与事实行；headline 缺失时返回 null。
 */
export function toolSummary(facts: {
  toolName?: string | null;
  headline?: string | null;
  lines?: Array<string | null | undefined> | null;
} | null | undefined): PlainSummary | null {
  if (!facts) return null;
  const headline = nonEmpty(facts.headline);
  if (!headline) return null;
  const tool = nonEmpty(facts.toolName);
  const lead = tool ? `${tool}：${headline}` : headline;
  const points = (Array.isArray(facts.lines) ? facts.lines : [])
    .map((line) => nonEmpty(line))
    .filter((line): line is string => line !== null);
  return { lead, points };
}
