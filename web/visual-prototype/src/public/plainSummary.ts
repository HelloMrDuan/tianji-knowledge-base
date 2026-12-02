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
