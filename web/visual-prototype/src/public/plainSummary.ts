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

/**
 * 日主含义（纯结构描述，不推断）：日主是日柱的天干；十神是其他干支
 * 相对日主的关系类别。只解释“日主”这个词指什么，不给任何命理结论。
 */
export function dayMasterMeaningLine(dayMaster: string | null | undefined): string | null {
  return dayMaster ? `日主为${dayMaster}。日主是日柱的天干；十神是其他干支相对日主的关系类别。` : null;
}

/** 十神含义（纯结构描述）：十神是干支相对日主的关系类别，只说明关系。 */
export function tenGodMeaningLine(): string {
  return "十神是干支相对日主的关系类别，只说明两者的关系，不判断吉凶。";
}

export function wuxingLine(counts: Record<string, number> | null | undefined): string | null {
  if (!counts) return null;
  const order = ["木", "火", "土", "金", "水"];
  const parts = order
    .filter((element) => typeof counts[element] === "number")
    .map((element) => `${element}${counts[element]}`);
  return parts.length > 0 ? `五行分布：${parts.join("、")}。` : null;
}

/**
 * 五行分布含义（纯结构描述）：四柱的天干、地支、藏干按固定五行配属
 * 数出的个数，只是确定性计数。措辞与八字页已审的边界句一致
 * （“以上只是确定性计数，不作旺衰、喜用、格局或吉凶判断。”）。
 */
export function wuxingCountMeaningLine(): string {
  return "五行分布是四柱的天干、地支、藏干按固定五行配属数出的个数，只是确定性计数，不作旺衰、喜用、格局或吉凶判断。";
}

/**
 * 财星 / 官杀含义（纯结构定义）：财星是日主所克的十神类
 * （正财、偏财），官杀是克日主的十神类（正官、七杀）；这里只数
 * 它们在天干明见、地支藏干的位置，不判断吉凶。
 */
export function wealthAuthorityMeaningLine(): string {
  return "财星是日主所克的十神类（正财、偏财），官杀是克日主的十神类（正官、七杀）；这里只数它们在天干明见、地支藏干的位置，不判断吉凶。";
}

/** 藏干含义（纯结构描述）：藏干是地支里面藏着的天干，只数位置。 */
export function hiddenStemMeaningLine(): string {
  return "藏干是地支里面藏着的天干；藏干只数位置，不表示已经发挥作用。";
}

/**
 * 咸池含义（纯结构描述）：咸池是按已审核的传统查表查出的目标支；
 * “命中”只表示查表命中。措辞与桃花页已审的边界句一致
 * （“不把咸池命中等同于桃花旺”）。
 */
export function xianchiMeaningLine(): string {
  return "咸池是按已审核的传统查表查出的目标支；“命中”只表示查表命中，不把命中等同于桃花旺。";
}

/**
 * 夫妻宫含义（纯结构描述）：夫妻宫看的是日支这个位置。措辞与桃花页
 * 已审的边界句一致（“当前夫妻宫仅观察日支位置与流年的已审六合、
 * 六冲、六害，不代表现实婚恋结果。”）。
 */
export function spousePalaceMeaningLine(): string {
  return "夫妻宫看的是日支这个位置：日支是传统夫妻宫位置，只观察它与流年地支的已审六合、六冲、六害，不代表现实婚恋结果。";
}

export type DayunLocationStatus = "current" | "ambiguous" | "before_first" | "unknown";

/**
 * 大运定位句（TJ-031.22 remediation fix #4）：调用方必须把定位状态
 * 显式传进来，本函数绝不把“交运区间内的待定归属”写成“当前”。
 * - current：今日已在某运区间之后、下一运区间之前，该运确实已开始。
 * - ambiguous：今日落在某运的交运区间内，交运是否已经发生暂不可判；
 *   只写“可能处于交运前后”，并把区间显式标为“交运区间”，绝不用
 *   裸露的“（A–B）”写法——那会被误读成整段大运的起止。
 * - before_first / unknown：返回 null，调用方不渲染大运句（fail-closed）。
 * start_interval 本身只是交运窗口（通常只有几天到几周），不是约十年的
 * 运段跨度；本函数从不把它写成运段的起止。
 */
/** Preserve the server's interval closure; do not infer it from timestamps. */
export function dayunUpperBoundText(value: unknown): string {
  return value === true ? "含上限" : value === false ? "不含上限" : "上限是否包含未提供";
}

export function dayunLine(location: {
  status: DayunLocationStatus;
  period_index?: number | null;
  ganzhi?: string | null;
  from_period_index?: number | null;
  from_ganzhi?: string | null;
  to_period_index?: number | null;
  to_ganzhi?: string | null;
  interval_earliest?: string | null;
  interval_latest?: string | null;
  interval_max_inclusive?: unknown;
} | null | undefined): string | null {
  if (!location) return null;
  const interval =
    location.interval_earliest && location.interval_latest
      ? `交运区间：${location.interval_earliest} 至 ${location.interval_latest}（${dayunUpperBoundText(location.interval_max_inclusive)}）。`
      : null;
  if (location.status === "current") {
    if (typeof location.period_index !== "number" || !location.ganzhi) return null;
    return joinSentences([
      `当前大运为第 ${location.period_index} 运${location.ganzhi}。`,
      interval,
    ]);
  }
  if (location.status === "ambiguous") {
    if (typeof location.to_period_index !== "number" || !location.to_ganzhi) return null;
    const span =
      location.from_period_index != null
        ? `第 ${location.from_period_index} 运 → 第 ${location.to_period_index} 运`
        : `第 ${location.to_period_index} 运`;
    return joinSentences([
      `可能处于交运前后（${span}交运区间内），交运是否已经发生暂不可判。`,
      interval,
    ]);
  }
  return null;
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
