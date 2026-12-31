import type { FengshuiInput } from "./fengshuiPublic";
export type ExecuteResponse = {
  domain: string;
  variant: string;
  mode: "production" | "research";
  deterministic: boolean;
  chart: Record<string, any>;
  rule_matches: Array<Record<string, any>>;
  trace: Array<Record<string, any>>;
  evidence: Record<string, Record<string, any>>;
  warnings: string[];
  limitations: string[];
  explanation: Record<string, any> | null;
  explanation_status: "disabled" | "succeeded" | "failed";
  explanation_error?: string | null;
  calendar?: Record<string, any> | null;
};

const apiBase = (import.meta.env.VITE_TIANJI_API_BASE || "").replace(/\/$/, "");

/**
 * TJ-007.4 任务A：统一请求执行与错误处理
 * - 30秒超时（AbortController）
 * - 错误分类：网络/超时/服务端/数据格式
 * - 用户友好的中文提示，不泄漏技术细节
 */
export const API_TIMEOUT_MS = 30000;

export class ApiError extends Error {
  kind: "network" | "timeout" | "server" | "invalid";
  status?: number;
  constructor(kind: ApiError["kind"], message: string, status?: number) {
    super(message);
    this.kind = kind;
    this.status = status;
  }
}

type JsonObject = Record<string, unknown>;
function isRecord(value: unknown): value is JsonObject {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

const INVALID_RESPONSE = "服务端返回数据不完整，暂不能展示测算结果，请稍后重试。";
function invalidResponse(): never {
  throw new ApiError("invalid", INVALID_RESPONSE);
}

/** No raw upstream technical messages are displayed without a conservative safe-text check. */
function safeServerMessage(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const message = input.trim();
  // No control characters, markup, path fragments or backend diagnostics.
  if (!message || message.length > 120 || /[\r\n\t<>\x00-\x1f]/.test(message)) return null;
  if (/(https?:\/\/|www\.|[a-z]:[\\/]|\/(?:api|home|var|src)\/|\.py\b|\.ts\b|\.js\b|trace|stack|rule[_\s-]?id|evidence[_\s-]?id|token|exception|keyerror|internal|file\s|line\s?\d|\bsha\b|数据库堆栈|内部路径|规则编号)/i.test(message)) return null;
  // A custom message is only shown when it is a Chinese user-facing
  // message: it must contain CJK characters, and CJK must not be
  // outnumbered by Latin letters, so a plain-English technical message
  // (e.g. a backend diagnostic) can never pass as a business message.
  const cjk = (message.match(/[\u4e00-\u9fff]/g) || []).length;
  const latin = (message.match(/[A-Za-z]/g) || []).length;
  if (cjk === 0 || cjk < latin) return null;
  return message;
}
function userMessageFor(status: number, detail: unknown): string {
  // Server errors (5xx) always show the generic friendly message for the
  // status; the server's own text is never displayed, so no raw technical
  // message can leak to the user.
  if (status === 503) return "服务暂时繁忙，请稍后重试。";
  if (status >= 500) return "服务端出现问题，请稍后重试。";
  const parsed = isRecord(detail) ? detail : null;
  const first = Array.isArray(detail) ? detail[0] : null;
  // Custom Chinese business messages from the reviewed API are preferable to generic status text.
  const custom = safeServerMessage(parsed?.message) ?? safeServerMessage(isRecord(first) ? first.msg : null);
  if (custom) return custom;
  if (status === 400 || status === 422) return "输入内容有误，请检查后重试。";
  return "请求失败，请稍后重试。";
}

function assertExecuteResponse(data: unknown, domain: string): ExecuteResponse {
  if (!isRecord(data) || data.domain !== domain || data.deterministic !== true ||
      !isRecord(data.chart) || !isRecord(data.evidence) ||
      !Array.isArray(data.rule_matches) || !Array.isArray(data.trace) ||
      !Array.isArray(data.warnings) || !Array.isArray(data.limitations)) invalidResponse();
  return data as ExecuteResponse;
}

/**
 * The eight user-facing STRUCTURE-ONLY scenarios deliberately remain
 * production_limited / public_release:false in the reviewed Scenario Engine.
 * Their public projection API is usable, but this is NOT approval to promote
 * unrestricted fortune claims. Validate the precise limited contract.
 */
const LIMITED_SCOPES: Record<string, string> = {
  daily: "daily_structure_only",
  weekly: "weekly_structure_only",
  monthly: "monthly_structure_only",
  yearly: "annual_structure_only",
  romance: "xianchi_structure_only",
  career: "career_wealth_structure_only",
  compatibility: "two_person_structure_only",
  life: "deterministic_aggregate_only",
  // TJ-031.25 R9 (E0433): the independent "dayun" sub-function of
  // bazi-profile (POST /api/v1/scenarios/public, scenario_id
  // "dayun"). It is NOT a 12th scenario and has no page of its own;
  // the entry only validates this sub-function's own envelope
  // (release_scope "dayun_presentation_only").
  dayun: "dayun_presentation_only",
};

function assertScenarioResponse(data: unknown, scenarioId: string): ScenarioExecuteResponse {
  if (!isRecord(data) || data.scenario_id !== scenarioId ||
      data.deterministic !== true || !isRecord(data.result) ||
      !isRecord(data.evidence) || !Array.isArray(data.rule_matches) ||
      !Array.isArray(data.trace) || !Array.isArray(data.warnings) ||
      !Array.isArray(data.limitations)) invalidResponse();
  const scope = LIMITED_SCOPES[scenarioId];
  if (!scope) invalidResponse();
  // Existing controlled-HTTP browser fixtures model a positive published scenario,
  // but authentic production returns the narrower reviewed structural contract.
  const limited = data.public_release === false &&
      data.status === "production_limited" && data.result.release_scope === scope;
  const published = data.public_release === true &&
      ["production", "success"].includes(String(data.status));
  if (!limited && !published) invalidResponse();
  return data as ScenarioExecuteResponse;
}

// Annual reports render the requested year next to the returned Ganzhi and
// persist that year/profile on success. A stale or incomplete response must
// not acquire the new request's label or trigger either storage write. The
// aggregate life report also repeats the target in its three source sections.
// Compare returned numeric identities only; do not calculate Ganzhi here.
function assertAnnualObservationYear(response: ScenarioExecuteResponse, year: number): ScenarioExecuteResponse {
  const payload = response.result;
  const identities = response.scenario_id === "life"
    ? [payload.target_year, payload.yearly?.target_year?.year,
       payload.romance?.target_year?.year, payload.career?.target_year?.year]
    : [payload.target_year?.year];
  if (!Number.isInteger(year) || !identities.every(value => value === year)) {
    throw new Error("返回的观察年份与请求不一致，未生成本次报告。请重试。");
  }
  return response;
}

async function requestJson(path: string, body: unknown, extraHeaders: Record<string, string> = {}): Promise<unknown> {
  const controller = new AbortController();
  // Hold the deadline through response BODY consumption, not only HTTP headers.
  const timer = setTimeout(() => controller.abort(), API_TIMEOUT_MS);
  try {
    const response = await fetch(`${apiBase}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...extraHeaders },
      cache: "no-store",
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    let data: unknown;
    try {
      const content = await response.text();
      data = content ? JSON.parse(content) : null;
    } catch (err) {
      if (controller.signal.aborted) throw new ApiError("timeout", "请求超时，请检查网络后重试。");
      if (!response.ok) throw new ApiError("server", userMessageFor(response.status, null), response.status);
      throw new ApiError("invalid", "服务端返回数据格式异常，请稍后重试。");
    }
    if (!response.ok) {
      throw new ApiError("server", userMessageFor(response.status, isRecord(data) ? data.detail : null), response.status);
    }
    if (!isRecord(data)) invalidResponse();
    return data;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (controller.signal.aborted || (err instanceof Error && err.name === "AbortError")) {
      throw new ApiError("timeout", "请求超时，请检查网络后重试。");
    }
    throw new ApiError("network", "网络连接失败，请检查网络后重试。");
  } finally {
    clearTimeout(timer);
  }
}

export async function executeLiuyao(input: {
  value: string;
  yao_values: number[];
  zone?: string;
}): Promise<ExecuteResponse> {
  const data = await requestJson("/api/v1/public/execute", {
    domain: "liuyao",
    variant: "jingfang-eight-palaces-v1",
    input,
    explain: false,
    mode: "production",
  });
  return assertExecuteResponse(data, "liuyao");
}


export async function executeBazi(input: {
  value: string;
  zone?: string;
  strength_variant?: "ditiansui-root-visibility-v1";
}): Promise<ExecuteResponse> {
  const data = await requestJson("/api/v1/public/execute", {
      domain: "bazi",
      variant: "ziping-structural-v1",
      input,
      explain: false,
      mode: "production",
  });
  return assertExecuteResponse(data, "bazi");
}

/** B012 / TJ-030.1: real public execution for Yijing structure (no verdict). */
export async function executeYijing(input: {
  bits: string;
  changing_lines: number[];
}): Promise<ExecuteResponse> {
  const data = await requestJson("/api/v1/public/execute", {
    domain: "yijing",
    variant: "bottom-up-six-lines-v1",
    input,
    explain: false,
    mode: "production",
  });
  return assertExecuteResponse(data, "yijing");
}

/** B012 / TJ-030.4: real public execution for Liuren structure (no verdict). */
export async function executeLiuren(input: {
  value: string;
  zone?: string;
}): Promise<ExecuteResponse> {
  const data = await requestJson("/api/v1/public/execute", {
    domain: "liuren",
    variant: "daquan-nine-methods-lodged-stems-v1",
    input,
    explain: false,
    mode: "production",
  });
  return assertExecuteResponse(data, "liuren");
}

/** B014 / TJ-030.2: real public execution for Ziwei structure (no verdict).
 * Leap lunar months are rejected by the backend (non-leap lunar only);
 * no dayun, brightness, or fortune verdict is computed. */
export async function executeZiwei(input: {
  value: string;
  zone?: string;
  year_boundary: "lunar-new-year";
}): Promise<ExecuteResponse> {
  const data = await requestJson("/api/v1/public/execute", {
    domain: "ziwei",
    variant: "quanshu-lunar-iztro-mutagen-v1",
    input,
    explain: false,
    mode: "production",
  });
  return assertExecuteResponse(data, "ziwei");
}

/** B014 / TJ-030.3: real public execution for Qimen structure (no verdict).
 * Fixed qfdk rotating-plate scope only; super-intercalation (超接置闰),
 * hidden stems, and pattern verdicts are NOT computed. */
export async function executeQimen(input: {
  value: string;
  zone?: string;
}): Promise<ExecuteResponse> {
  const data = await requestJson("/api/v1/public/execute", {
    domain: "qimen",
    variant: "qfdk-exact-term-midnight-v2",
    input,
    explain: false,
    mode: "production",
  });
  return assertExecuteResponse(data, "qimen");
}

/** B014 / TJ-030.5: real public execution for Fengshui structure (no verdict).
 * Production mode only: compass mountains and facing are computed, but the
 * absolute period is refused without an explicit research epoch. */
export async function executeFengshui(input: FengshuiInput): Promise<ExecuteResponse> {
  const data = await requestJson("/api/v1/public/execute", {
    domain: "fengshui",
    variant: "compass-half-open-explicit-epoch-v1",
    input,
    explain: false,
    mode: "production",
  });
  return assertExecuteResponse(data, "fengshui");
}


export type ScenarioExecuteResponse = {
  scenario_id: string;
  status: string;
  public_release: boolean;
  deterministic: boolean;
  result: Record<string, any>;
  rule_matches: Array<Record<string, any>>;
  trace: Array<Record<string, any>>;
  evidence: Record<string, Record<string, any>>;
  warnings: string[];
  limitations: string[];
};

/**
 * TJ-0422 phase 2 slice A: the dayun presentation types live in
 * yearContext.ts (the session-state owner); re-exported here so the
 * career/life consumers share one contract. The presentation itself
 * is only ever read from a scenario result, never built here.
 */
export type {
  DayunPresentation,
  DayunMethodView,
  DayunEntry,
  DayunMethod,
} from "./yearContext";

export async function executeYearlyScenario(input: {
  birth_value: string;
  birth_zone?: string;
  target_year: number;
}): Promise<ScenarioExecuteResponse> {
  const data = await requestJson("/api/v1/scenarios/public", {
      scenario_id: "yearly",
      input,
  });
  return assertScenarioResponse(data, "yearly");
}

/**
 * TJ-031.25 R9 (E0433) / TJ-031.24 (E0434): the independent dayun
 * sub-function. The yearly page calls it directly with a role the
 * user selects on that page (never stored, never defaulted, never
 * inferred); the yearly scenario itself still rejects
 * traditional_role and carries no dayun. Returns exactly the
 * already-adjudicated public dayun presentation
 * (`result.dayun_presentation`), nothing else.
 */
export async function executeDayunScenario(input: {
  birth_value: string;
  traditional_role: "male" | "female";
  birth_zone?: string;
}): Promise<ScenarioExecuteResponse> {
  const data = await requestJson("/api/v1/scenarios/public", {
      scenario_id: "dayun",
      input,
  });
  return assertScenarioResponse(data, "dayun");
}


export async function executeRomanceScenario(input: {
  birth_value: string;
  birth_zone?: string;
  target_year: number;
  traditional_role?: "male" | "female";
}): Promise<ScenarioExecuteResponse> {
  const data = await requestJson("/api/v1/scenarios/public", {
      scenario_id: "romance",
      input,
  });
  return assertAnnualObservationYear(assertScenarioResponse(data, "romance"), input.target_year);
}


function assertBaziProfileScenarioResponse(data: unknown): ScenarioExecuteResponse {
  // bazi-profile is a full production scenario (not one of the eight
  // production_limited structure scenarios above): validate its own
  // published contract shape.
  if (!isRecord(data) || data.scenario_id !== "bazi-profile" ||
      data.deterministic !== true || data.public_release !== true ||
      data.status !== "production" || !isRecord(data.result) ||
      !isRecord(data.evidence) || !Array.isArray(data.rule_matches) ||
      !Array.isArray(data.trace) || !Array.isArray(data.warnings) ||
      !Array.isArray(data.limitations)) invalidResponse();
  return data as ScenarioExecuteResponse;
}


export async function executeBaziProfileScenario(input: {
  value: string;
  zone?: string;
  strength_variant?: string;
  // TJ-017.3 第二阶段：传统大运口径为逐请求可选输入，仅在用户显式
  // 选择时发送；缺席时服务端不呈现大运时间轴。
  traditional_role?: "male" | "female";
  // TJ-031.24 (E0434): the shared selected target year, when the
  // page has one. The backend then carries the year layer
  // (flow_year / combination_summary / current_period /
  // flow_boundary) for that year; without it the envelope stays
  // exactly as before.
  target_year?: number;
}): Promise<ScenarioExecuteResponse> {
  const data = await requestJson("/api/v1/scenarios/public", {
      scenario_id: "bazi-profile",
      input,
  });
  return assertBaziProfileScenarioResponse(data);
}

/**
 * TJ-031.19 P0-3：真太阳时对照（研究入口）的按需计算。
 *
 * 复用后端已有的 research_dual_time_chart / compare_pillars 计算
 * （src/tianji_kb/bazi_true_solar_chart.py）：同一出生时刻按标准时间
 * 与真太阳时两种口径排盘，附逐柱对照（是否变化及变化原因）。默认
 * 排盘口径不因此改变——本调用只返回对照记录，从不替换标准排盘。
 *
 * 端点状态（截至本次前端改动）：后端场景注册表仍是封闭的，
 * research_dual_time_chart 目前只是函数级入口，没有任何公开端点
 * 暴露它；因此本次调用在服务端接线完成前会按既有失败路径返回
 * 请求失败，页面如实显示错误态、绝不伪造对照结果。后端接线时按
 * 场景 API 的既有模式加一个 `true-solar` 场景即可：输入
 * { value, longitude_deg, tz_name? | tz_offset? }，结果在
 * `result.true_solar_comparison` 中返回研究记录原样（或直接返回
 * 研究记录本身）；两种信封本函数都接受，但记录本身必须通过
 * 下面的严格校验（research_only、入口标识、四柱对照齐全），
 * 否则按数据格式异常拒绝。
 */
export type TrueSolarComparison = {
  entry: string;
  research_only: boolean;
  public: boolean;
  ai: boolean;
  status: string;
  input: Record<string, any>;
  conversion: Record<string, any>;
  standard_time_chart: Record<string, any>;
  true_solar_time_chart: Record<string, any>;
  differences: Record<string, any>;
  jieqi: Record<string, any>;
  pillar_comparison: {
    adapter: string;
    research_only: boolean;
    day_master: Record<string, any>;
    pillars: Array<Record<string, any>>;
    month_attribution: string;
    month_attribution_settled: boolean;
    derived: Record<string, any>;
    note: string;
  };
  tz_validation?: Record<string, any>;
  provenance?: Record<string, any>;
  research_api?: string;
  comparison_note?: string;
};

function assertTrueSolarComparison(data: unknown): TrueSolarComparison {
  // 两种信封：场景信封（result.true_solar_comparison）或研究记录本身。
  const record = isRecord(data) && isRecord(data.result)
    ? data.result.true_solar_comparison
    : data;
  if (!isRecord(record) || record.entry !== "true-solar-chart-research-v1" ||
      record.research_only !== true || !isRecord(record.conversion) ||
      !isRecord(record.standard_time_chart) ||
      !isRecord(record.true_solar_time_chart) ||
      !isRecord(record.differences) || !isRecord(record.jieqi) ||
      !isRecord(record.pillar_comparison) ||
      !Array.isArray(record.pillar_comparison.pillars) ||
      record.pillar_comparison.pillars.length !== 4 ||
      record.pillar_comparison.pillars.some((row: unknown) =>
        !isRecord(row) || typeof row.name !== "string" ||
        !isRecord(row.standard) || !isRecord(row.true_solar) ||
        typeof row.changed !== "boolean" ||
        typeof row.reason !== "string")) invalidResponse();
  return record as TrueSolarComparison;
}

export async function executeTrueSolarComparison(input: {
  value: string;
  longitude_deg: number;
  // 出生地时区：IANA 区名与显式 UTC 偏移二选一；区名由服务端按
  // tzdb 解析校验，偏移由调用方显式承担（与后端入口的约定一致）。
  tz_name?: string;
  tz_offset?: number;
}): Promise<TrueSolarComparison> {
  const data = await requestJson("/api/v1/scenarios/public", {
      scenario_id: "true-solar",
      input,
  });
  return assertTrueSolarComparison(data);
}


export async function executeCareerScenario(input: {
  birth_value: string;
  birth_zone?: string;
  target_year: number;
  // TJ-0422 phase 2 slice A: optional traditional dayun role, same
  // precedent as bazi-profile; sent only when explicitly selected.
  traditional_role?: "male" | "female";
}): Promise<ScenarioExecuteResponse> {
  const data = await requestJson("/api/v1/scenarios/public", {
      scenario_id: "career",
      input,
  });
  return assertAnnualObservationYear(assertScenarioResponse(data, "career"), input.target_year);
}


export async function executeLifeScenario(input: {
  birth_value: string;
  birth_zone?: string;
  target_year: number;
  // TJ-0422 phase 2 slice A: optional traditional dayun role, same
  // precedent as bazi-profile; sent only when explicitly selected.
  traditional_role?: "male" | "female";
}): Promise<ScenarioExecuteResponse> {
  const data = await requestJson("/api/v1/scenarios/public", {
      scenario_id: "life",
      input,
  });
  return assertAnnualObservationYear(assertScenarioResponse(data, "life"), input.target_year);
}


export async function executeDailyScenario(input: {
  birth_value: string;
  birth_zone?: string;
  target_date: string;
  // 目标时辰（0–23，可选）。未指定时不传：日期层按后端既有中午
  // 参考取样、时辰层未列；显式选择后后端按该时辰统一计算，子时
  // （23、0）拒判不推导。
  target_hour?: number;
}): Promise<ScenarioExecuteResponse> {
  const data = await requestJson("/api/v1/scenarios/public", {
      scenario_id: "daily",
      input,
  });
  return assertScenarioResponse(data, "daily");
}


export async function executeWeeklyScenario(input: {
  birth_value: string;
  birth_zone?: string;
  anchor_date: string;
}): Promise<ScenarioExecuteResponse> {
  const data = await requestJson("/api/v1/scenarios/public", {
      scenario_id: "weekly",
      input,
  });
  return assertScenarioResponse(data, "weekly");
}

export async function executeMonthlyScenario(input: {
  birth_value: string;
  birth_zone?: string;
  target_month: string;
  observation_date?: string;
}): Promise<ScenarioExecuteResponse> {
  const data = await requestJson("/api/v1/scenarios/public", {
      scenario_id: "monthly",
      input,
  });
  return assertScenarioResponse(data, "monthly");
}


export async function executeCompatibilityScenario(input: {
  person_a_birth_value: string;
  person_b_birth_value: string;
  person_a_zone?: string;
  person_b_zone?: string;
  person_a_traditional_role?: "male" | "female";
  person_b_traditional_role?: "male" | "female";
}): Promise<ScenarioExecuteResponse> {
  const data = await requestJson("/api/v1/scenarios/public", {
      scenario_id: "compatibility",
      input,
  });
  return assertScenarioResponse(data, "compatibility");
}

export type DreamCultureMatch = {
  scene: string;
  matched_texts: string[];
  cultural_reading: string;
  short_quote: string;
  source_title: string;
  evidence_level: string;
};

export type DreamUnreviewedTopic = {
  label: "考试" | "怀孕" | "结婚" | "工作" | "被追" | "故人";
  matched_texts: string[];
};

export type DreamCultureResponse = {
  api_version: "v1";
  status: "reviewed_cultural_matches" | "no_reviewed_interpretation";
  public_release: true;
  cultural_reference_only: true;
  ai_enabled: false;
  personal_prediction: false;
  matches: DreamCultureMatch[];
  unreviewed_topics: DreamUnreviewedTopic[];
  notice: string;
};

export async function lookupDreamCulture(dreamText: string): Promise<DreamCultureResponse> {
  let data: any;
  try {
    data = await requestJson("/api/v1/dream/culture", { dream_text: dreamText });
  } catch (err) {
    // 保留原有的友好提示
    if (err instanceof ApiError && err.status === 422) {
      throw new ApiError("server", "请输入 2—500 字的梦境叙述。", 422);
    }
    throw err;
  }
  if (data?.api_version !== "v1" || data?.public_release !== true ||
      data?.cultural_reference_only !== true || data?.ai_enabled !== false ||
      data?.personal_prediction !== false || !Array.isArray(data?.matches) ||
      !Array.isArray(data?.unreviewed_topics) ||
      !data.unreviewed_topics.every((item: unknown) => {
        if (!item || typeof item !== "object") return false;
        const topic = item as DreamUnreviewedTopic;
        return ["考试", "怀孕", "结婚", "工作", "被追", "故人"].includes(topic.label) &&
          Array.isArray(topic.matched_texts) &&
          topic.matched_texts.length > 0 &&
          topic.matched_texts.every((s) => typeof s === "string" && s.length > 0);
      }) ||
      !["reviewed_cultural_matches", "no_reviewed_interpretation"].includes(data?.status)) {
    throw new ApiError("invalid", "服务端文化查阅合同不匹配，拒绝展示结果。");
  }
  return data as DreamCultureResponse;
}

export type DreamInterpretSymbol = {
  symbol: string;
  scene: string;
  matched_texts: string[];
  cultural_reading: string;
  short_quote: string;
  source_title: string;
  evidence_level: string;
};

export type DreamInterpretRelation = {
  kind: "same_source";
  source_title: string;
  scenes: string[];
  note: string;
};

export type DreamAiInterpretation = {
  status: "not_enabled";
  enabled: false;
  message: string;
};

export type DreamInterpretResponse = {
  api_version: "v1";
  status: "reviewed_cultural_matches" | "no_reviewed_interpretation";
  public_release: true;
  cultural_reference_only: true;
  ai_enabled: false;
  personal_prediction: false;
  symbols: DreamInterpretSymbol[];
  relations: DreamInterpretRelation[];
  unreviewed_topics: DreamUnreviewedTopic[];
  boundaries: string[];
  notice: string;
  ai_interpretation: DreamAiInterpretation;
};

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function isDreamInterpretSymbol(value: unknown): value is DreamInterpretSymbol {
  if (!value || typeof value !== "object") return false;
  const item = value as DreamInterpretSymbol;
  return isNonEmptyString(item.symbol) && isNonEmptyString(item.scene) &&
    Array.isArray(item.matched_texts) && item.matched_texts.length > 0 &&
    item.matched_texts.every(isNonEmptyString) &&
    isNonEmptyString(item.cultural_reading) && isNonEmptyString(item.short_quote) &&
    typeof item.source_title === "string" && isNonEmptyString(item.evidence_level);
}

function isDreamInterpretRelation(value: unknown): value is DreamInterpretRelation {
  if (!value || typeof value !== "object") return false;
  const item = value as DreamInterpretRelation;
  return item.kind === "same_source" && isNonEmptyString(item.source_title) &&
    Array.isArray(item.scenes) && item.scenes.length >= 2 &&
    item.scenes.every(isNonEmptyString) && isNonEmptyString(item.note);
}

export async function interpretDream(dreamText: string): Promise<DreamInterpretResponse> {
  let data: any;
  try {
    data = await requestJson("/api/v1/dream/interpret", { dream_text: dreamText });
  } catch (err) {
    if (err instanceof ApiError && err.status === 422) {
      throw new ApiError("server", "请输入 2—500 字的梦境叙述。", 422);
    }
    if (err instanceof ApiError && err.status === 503) {
      throw new ApiError("server", "梦象查阅服务暂时不可用，请稍后再试。", 503);
    }
    throw err;
  }
  if (data?.api_version !== "v1" || data?.public_release !== true ||
      data?.cultural_reference_only !== true || data?.ai_enabled !== false ||
      data?.personal_prediction !== false ||
      !["reviewed_cultural_matches", "no_reviewed_interpretation"].includes(data?.status) ||
      !Array.isArray(data?.symbols) || !data.symbols.every(isDreamInterpretSymbol) ||
      !Array.isArray(data?.relations) || !data.relations.every(isDreamInterpretRelation) ||
      !Array.isArray(data?.unreviewed_topics) ||
      !data.unreviewed_topics.every((item: unknown) => {
        if (!item || typeof item !== "object") return false;
        const topic = item as DreamUnreviewedTopic;
        return ["考试", "怀孕", "结婚", "工作", "被追", "故人"].includes(topic.label) &&
          Array.isArray(topic.matched_texts) && topic.matched_texts.length > 0 &&
          topic.matched_texts.every((s) => typeof s === "string" && s.length > 0);
      }) ||
      !Array.isArray(data?.boundaries) || data.boundaries.length === 0 ||
      !data.boundaries.every((s: unknown) => typeof s === "string" && s.length > 0) ||
      typeof data?.notice !== "string" || data.notice.length === 0 ||
      data?.ai_interpretation?.status !== "not_enabled" ||
      data?.ai_interpretation?.enabled !== false ||
      typeof data?.ai_interpretation?.message !== "string" ||
      data.ai_interpretation.message.length === 0) {
    throw new ApiError("invalid", "服务端解梦合同不匹配，拒绝展示结果。");
  }
  return data as DreamInterpretResponse;
}

/**
 * TJ-031.20 (E0428, Lane B): AI 解读服务。
 *
 * AI 只解读已经算出的确定性结果，从不重新排盘。服务端按场景 +
 * 输入在服务端重新执行确定性计算，客户端只传场景与输入引用。
 * 未启用时服务端返回 not_enabled 且零模型调用；前端如实展示。
 */

export type AiInterpretationStatus = "not_enabled" | "interpreted" | "degraded";

export type AiInterpretationCitation = {
  quote: string;
  source_title: string;
};

export type AiInterpretation = {
  api_version: "v1";
  scene: string;
  status: AiInterpretationStatus;
  enabled: boolean;
  text: string | null;
  citations: AiInterpretationCitation[];
  notice: string;
  model_calls: number;
  reason?: string | null;
  basis: Record<string, unknown>;
};

export type AiVendorStatus = {
  api_version: "v1";
  ai_enabled: boolean;
  vendor_available: boolean;
  vendors: Array<Record<string, unknown>>;
  message: string;
};

async function requestGetJson(path: string): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), API_TIMEOUT_MS);
  try {
    const response = await fetch(`${apiBase}${path}`, {
      method: "GET",
      cache: "no-store",
      signal: controller.signal,
    });
    let data: unknown;
    try {
      const content = await response.text();
      data = content ? JSON.parse(content) : null;
    } catch (err) {
      if (controller.signal.aborted) throw new ApiError("timeout", "请求超时，请检查网络后重试。");
      if (!response.ok) throw new ApiError("server", userMessageFor(response.status, null), response.status);
      throw new ApiError("invalid", "服务端返回数据格式异常，请稍后重试。");
    }
    if (!response.ok) {
      throw new ApiError("server", userMessageFor(response.status, isRecord(data) ? data.detail : null), response.status);
    }
    if (!isRecord(data)) invalidResponse();
    return data;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (controller.signal.aborted || (err instanceof Error && err.name === "AbortError")) {
      throw new ApiError("timeout", "请求超时，请检查网络后重试。");
    }
    throw new ApiError("network", "网络连接失败，请检查网络后重试。");
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchAiStatus(): Promise<AiVendorStatus> {
  const data: any = await requestGetJson("/api/v1/ai/status");
  if (data?.api_version !== "v1" || typeof data?.ai_enabled !== "boolean" ||
      typeof data?.vendor_available !== "boolean" ||
      !Array.isArray(data?.vendors) ||
      typeof data?.message !== "string" || data.message.length === 0) {
    throw new ApiError("invalid", "服务端 AI 状态合同不匹配，拒绝展示结果。");
  }
  return data as AiVendorStatus;
}


/**
 * TJ-031.36 (E0446): anonymous client id for the AI interpret layer.
 * A UUID v4 generated once and kept in localStorage under
 * "tianji-anon-id", sent as the X-Tianji-Anon header on every
 * interpret request so the D4 per-user rate limit can key on it
 * (the server stores only a SHA-256 digest). It carries no birth
 * data and no account identity. A stored value that is not a UUID
 * v4 is replaced; storage failures fall back to a per-page id.
 */
const ANON_ID_KEY = "tianji-anon-id";
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
let anonIdFallback: string | null = null;

function newUuidV4(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function getOrCreateAnonId(): string {
  try {
    const stored = window.localStorage.getItem(ANON_ID_KEY);
    if (stored && UUID_V4.test(stored)) return stored;
    const created = newUuidV4();
    window.localStorage.setItem(ANON_ID_KEY, created);
    return created;
  } catch {
    if (!anonIdFallback) anonIdFallback = newUuidV4();
    return anonIdFallback;
  }
}

export type AiInterpretRequestBody = {
  input?: Record<string, unknown>;
  dream_text?: string;
};

export async function requestAiInterpretation(
  scene: string,
  body: AiInterpretRequestBody,
): Promise<AiInterpretation> {
  const data: any = await requestJson("/api/v1/ai/interpret", { scene, ...body }, { "X-Tianji-Anon": getOrCreateAnonId() });
  if (data?.api_version !== "v1" || data?.scene !== scene ||
      !["not_enabled", "interpreted", "degraded"].includes(data?.status) ||
      typeof data?.enabled !== "boolean" ||
      !(data?.text === null || typeof data?.text === "string") ||
      !Array.isArray(data?.citations) ||
      !data.citations.every((item: unknown) =>
        isRecord(item) && typeof item.quote === "string" && item.quote.length > 0 &&
        typeof item.source_title === "string") ||
      typeof data?.notice !== "string" || data.notice.length === 0 ||
      typeof data?.model_calls !== "number" || data.model_calls < 0 ||
      !(data?.reason === null || data?.reason === undefined || typeof data?.reason === "string") ||
      !isRecord(data?.basis)) {
    throw new ApiError("invalid", "服务端 AI 解读合同不匹配，拒绝展示结果。");
  }
  if (data.status === "not_enabled" && (data.enabled !== false || data.model_calls !== 0 || data.text !== null)) {
    throw new ApiError("invalid", "服务端 AI 解读合同不匹配，拒绝展示结果。");
  }
  if (data.status === "interpreted" && (data.enabled !== true || !data.text || data.text.trim().length === 0)) {
    throw new ApiError("invalid", "服务端 AI 解读合同不匹配，拒绝展示结果。");
  }
  return data as AiInterpretation;
}

/** Independent cultural lookup: exactly one chosen sexagenary symbol. */
export type BaziCultureCitation = {
  edition: string; chapter: string; locator: string; text: string; grade: "C";
};
export type BaziCultureEdition = BaziCultureCitation & {
  reading_uncertain: boolean; alternate_readings: BaziCultureCitation[];
};
export type BaziCultureResult = {
  status: "reviewed_culture_lookup"; scope: string; ganzhi: string;
  nayin: { pair: string[]; element: string; editions: BaziCultureEdition[] };
  xunkong: { xun_start: string; members: string[]; unlisted_branches: string[]; editions: BaziCultureCitation[]; note: string };
  ai_enabled: false;
};
const cultureStems = "甲乙丙丁戊己庚辛壬癸";
const cultureBranches = "子丑寅卯辰巳午未申酉戌亥";
export const cultureGanzhi = Array.from({length:60},(_,i)=>cultureStems[i%10]+cultureBranches[i%12]);
function cultureText(v: unknown, max: number): v is string {
  return typeof v==="string" && v.length>0 && v.length<=max && !/[<>\u0000-\u001f]/.test(v);
}
function cultureKeys(v: JsonObject, keys: string[]): boolean {
  return Object.keys(v).length===keys.length && keys.every(k=>Object.hasOwn(v,k));
}
function assertCultureCitation(v: unknown, edition: string, chapter: string, max: number, extras: boolean): boolean {
  if (!isRecord(v) || !cultureKeys(v, ["edition","chapter","locator","text","grade",...(extras?["reading_uncertain","alternate_readings"]:[])])) return false;
  if (v.edition!==edition || v.chapter!==chapter || v.grade!=="C" ||
      !cultureText(v.locator,80) || !/^PDF \d+[RL](?:[–-]\d*[RL])?(?:;\d+[RL](?:[–-]\d*[RL])?)*$/.test(v.locator) ||
      !cultureText(v.text,max) || !/^[\u3400-\u9fff]+$/.test(v.text)) return false;
  return !extras || (typeof v.reading_uncertain==="boolean" && Array.isArray(v.alternate_readings) &&
    v.alternate_readings.length<=1 && v.alternate_readings.every(x=>assertCultureCitation(x,edition,chapter,max,false)));
}
export async function lookupBaziCulture(ganzhi: string): Promise<BaziCultureResult> {
  if (!cultureGanzhi.includes(ganzhi)) invalidResponse();
  const data=await requestJson("/api/v1/bazi/cultural-lookup",{ganzhi});
  if (!isRecord(data) || !cultureKeys(data,["status","scope","ganzhi","nayin","xunkong","ai_enabled"]) ||
      data.status!=="reviewed_culture_lookup" || data.ganzhi!==ganzhi || data.ai_enabled!==false ||
      !cultureText(data.scope,160) || !isRecord(data.nayin)||!isRecord(data.xunkong)) invalidResponse();
  const n=data.nayin, x=data.xunkong, i=cultureGanzhi.indexOf(ganzhi), group=Math.floor(i/10)*10, pair=Math.floor(i/2)*2;
  const editions=["国图明万历刻本","哈佛燕京约1735补刊本"];
  if (!cultureKeys(n,["pair","element","editions"]) || JSON.stringify(n.pair)!==JSON.stringify(cultureGanzhi.slice(pair,pair+2)) ||
      typeof n.element!=="string" || !/^[金木水火土]$/.test(n.element) || !Array.isArray(n.editions)||n.editions.length!==2 ||
      !n.editions.every((e,j)=>assertCultureCitation(e,editions[j],"卷一·論納音取象",5,true) && e.text.endsWith(String(n.element))) ||
      !cultureKeys(x,["xun_start","members","unlisted_branches","editions","note"]) ||
      x.xun_start!==cultureGanzhi[group] || JSON.stringify(x.members)!==JSON.stringify(cultureGanzhi.slice(group,group+10)) ||
      JSON.stringify(x.unlisted_branches)!==JSON.stringify([cultureBranches[(group+10)%12],cultureBranches[(group+11)%12]]) ||
      !Array.isArray(x.editions)||x.editions.length!==2 || !x.editions.every((e,j)=>assertCultureCitation(e,editions[j],"卷三·論空亡",24,false)) ||
      !cultureText(x.note,160)) invalidResponse();
  return data as BaziCultureResult;
}

export type GanzhiGlossKind = "stem"|"branch";
export const ganzhiGlossSymbols = {stem:[...cultureStems],branch:[...cultureBranches]};
export type GanzhiGlossResult = {
  status:"reviewed_culture_lookup"; scope:string; kind:GanzhiGlossKind; symbol:string;
  gloss:string; edition_note:string; reading_uncertain:boolean;
  editions:BaziCultureCitation[]; ai_enabled:false;
};
export async function lookupGanzhiGloss(kind:GanzhiGlossKind,symbol:string):Promise<GanzhiGlossResult>{
  if(!ganzhiGlossSymbols[kind]?.includes(symbol)) invalidResponse();
  const data=await requestJson("/api/v1/bazi/ganzhi-name-culture",{kind,symbol});
  const editions=["国图明万历刻本","哈佛燕京约1735补刊本"];
  const chapter=kind==="stem"?"卷一·論十干名字之義":"卷一·論十二支名字之義";
  if(!isRecord(data)||!cultureKeys(data,["status","scope","kind","symbol","gloss","edition_note","reading_uncertain","editions","ai_enabled"])||
      data.status!=="reviewed_culture_lookup"||data.kind!==kind||data.symbol!==symbol||
      data.ai_enabled!==false||typeof data.reading_uncertain!=="boolean"||
      !cultureText(data.scope,160)||!cultureText(data.gloss,120)||!cultureText(data.edition_note,160)||
      !Array.isArray(data.editions)||data.editions.length!==2||
      !data.editions.every((e,j)=>assertCultureCitation(e,editions[j],chapter,20,false))) invalidResponse();
  return data as GanzhiGlossResult;
}

export const fourNameCultureKeys = ["印","食","官","財"] as const;
export type FourNameCultureKey = typeof fourNameCultureKeys[number];
export type FourNameCultureResult = {
  status:"reviewed_culture_lookup"; scope:string; key:FourNameCultureKey; historical_name:string;
  gloss:string; edition_note:string; editions:BaziCultureCitation[]; ai_enabled:false;
};
export async function lookupFourNameCulture(name:FourNameCultureKey):Promise<FourNameCultureResult>{
  if(!fourNameCultureKeys.includes(name))invalidResponse();
  const data=await requestJson("/api/v1/bazi/four-name-culture",{name});
  const editions=["国图明万历刻本","哈佛燕京约1735补刊本"];
  const names={印:"印綬",食:"食神",官:"官煞",財:"妻財"};
  const scope="仅《三命通会》卷五印、食、官、财四类传统名目的历史解释；不提供个人测算、现代性别关系判断、吉凶或完整十神规则。";
  if(!isRecord(data)||!cultureKeys(data,["status","scope","key","historical_name","gloss","edition_note","editions","ai_enabled"])||
      data.status!=="reviewed_culture_lookup"||data.scope!==scope||data.key!==name||data.historical_name!==names[name]||data.ai_enabled!==false||
      !cultureText(data.gloss,180)||!cultureText(data.edition_note,160)||!Array.isArray(data.editions)||data.editions.length!==2||
      !data.editions.every((v,j)=>isRecord(v)&&cultureKeys(v,["edition","chapter","locator","text","grade"])&&
        v.edition===editions[j]&&v.chapter==="卷五·論古人立印食官財名義"&&v.grade==="C"&&
        cultureText(v.locator,80)&&/^PDF [23][LR] 正文右起第\d+(?:–\d+)?栏$/.test(v.locator)&&
        cultureText(v.text,24)&&/^[\u3400-\u9fff]+$/.test(v.text)))invalidResponse();
  return data as FourNameCultureResult;
}

export const officerWealthCultureKeys = ["正官","偏官","正财","偏财"] as const;
export type OfficerWealthCultureKey = typeof officerWealthCultureKeys[number];
export type OfficerWealthCultureResult = {
  status:"reviewed_culture_lookup"; scope:string; key:OfficerWealthCultureKey; historical_name:string;
  gloss:string; edition_note:string; editions:BaziCultureCitation[]; ai_enabled:false;
};
export async function lookupOfficerWealthCulture(name:OfficerWealthCultureKey):Promise<OfficerWealthCultureResult>{
  if(!officerWealthCultureKeys.includes(name))invalidResponse();
  const data=await requestJson("/api/v1/bazi/officer-wealth-culture",{name});
  const editions=["国图明万历刻本","哈佛燕京约1735补刊本"];
  const names={正官:"正官",偏官:"偏官",正财:"正財",偏财:"偏財"};
  const scope="仅《三命通会》卷五正官、偏官、正财、偏财四篇传统名目与原典所举天干示例；不提供个人测算、十神完整规则、职业财富预测或吉凶。";
  const chapter="卷五·論"+names[name];
  if(!isRecord(data)||!cultureKeys(data,["status","scope","key","historical_name","gloss","edition_note","editions","ai_enabled"])||
      data.status!=="reviewed_culture_lookup"||data.scope!==scope||data.key!==name||data.historical_name!==names[name]||data.ai_enabled!==false||
      !cultureText(data.gloss,180)||!cultureText(data.edition_note,160)||!Array.isArray(data.editions)||data.editions.length!==2||
      !data.editions.every((v,j)=>isRecord(v)&&cultureKeys(v,["edition","chapter","locator","text","grade"])&&
        v.edition===editions[j]&&v.chapter===chapter&&v.grade==="C"&&
        cultureText(v.locator,80)&&new RegExp("^PDF [1-9][0-9]?[LR]，論"+names[name]+"题名后正文首句$").test(v.locator)&&
        cultureText(v.text,24)&&/^[\u3400-\u9fff]+$/.test(v.text))||
      data.editions[0].text!==data.editions[1].text)invalidResponse();
  return data as OfficerWealthCultureResult;
}

export const shishangCultureKeys = ["伤官","食神"] as const;
export type ShishangCultureKey = typeof shishangCultureKeys[number];
export type ShishangCultureResult = {
  status:"reviewed_culture_lookup"; scope:string; key:ShishangCultureKey; historical_name:string;
  gloss:string; edition_note:string; editions:BaziCultureCitation[]; ai_enabled:false;
};
export async function lookupShishangCulture(name:ShishangCultureKey):Promise<ShishangCultureResult>{
  if(!shishangCultureKeys.includes(name))invalidResponse();
  const data=await requestJson("/api/v1/bazi/shishang-culture",{name});
  const editions=["国图明万历刻本","哈佛燕京约1735补刊本"];
  const names={伤官:"傷官",食神:"食神"};
  const scope="仅《三命通会》卷五伤官、食神两篇传统名目与原典所举天干示例；不提供个人测算、完整十神规则、格局或吉凶判断。";
  const chapter="卷五·論"+names[name];
  if(!isRecord(data)||!cultureKeys(data,["status","scope","key","historical_name","gloss","edition_note","editions","ai_enabled"])||
      data.status!=="reviewed_culture_lookup"||data.scope!==scope||data.key!==name||data.historical_name!==names[name]||data.ai_enabled!==false||
      !cultureText(data.gloss,180)||!cultureText(data.edition_note,160)||!Array.isArray(data.editions)||data.editions.length!==2||
      !data.editions.every((v,j)=>isRecord(v)&&cultureKeys(v,["edition","chapter","locator","text","grade"])&&
        v.edition===editions[j]&&v.chapter===chapter&&v.grade==="C"&&
        cultureText(v.locator,80)&&new RegExp("^PDF [1-9][0-9]?[LR]，論"+names[name]+"题名后正文首句$").test(v.locator)&&
        cultureText(v.text,24)&&/^[\u3400-\u9fff]+$/.test(v.text))||
      data.editions[0].text!==data.editions[1].text)invalidResponse();
  return data as ShishangCultureResult;
}

export const yinDaoshiCultureKeys = ["印绶","倒食"] as const;
export type YinDaoshiCultureKey = typeof yinDaoshiCultureKeys[number];
export type YinDaoshiCultureResult = {
  status:"reviewed_culture_lookup"; scope:string; key:YinDaoshiCultureKey; historical_name:string;
  gloss:string; edition_note:string; editions:BaziCultureCitation[]; ai_enabled:false;
};
export async function lookupYinDaoshiCulture(name:YinDaoshiCultureKey):Promise<YinDaoshiCultureResult>{
  if(!yinDaoshiCultureKeys.includes(name))invalidResponse();
  const data=await requestJson("/api/v1/bazi/yin-daoshi-culture",{name});
  const editions=["国图明万历刻本","哈佛燕京约1735补刊本"];
  const names={印绶:"印綬",倒食:"倒食"};
  const scope="仅《三命通会》卷五印绶、倒食两篇传统名义及原书印绶举例；不提供个人测算、完整十神规则、格局或吉凶判断。";
  const chapter="卷五·論"+names[name];
  if(!isRecord(data)||!cultureKeys(data,["status","scope","key","historical_name","gloss","edition_note","editions","ai_enabled"])||
      data.status!=="reviewed_culture_lookup"||data.scope!==scope||data.key!==name||data.historical_name!==names[name]||data.ai_enabled!==false||
      !cultureText(data.gloss,180)||!cultureText(data.edition_note,160)||!Array.isArray(data.editions)||data.editions.length!==2||
      !data.editions.every((v,j)=>isRecord(v)&&cultureKeys(v,["edition","chapter","locator","text","grade"])&&
        v.edition===editions[j]&&v.chapter===chapter&&v.grade==="C"&&
        cultureText(v.locator,80)&&new RegExp("^PDF [1-9][0-9]?[LR]，論"+names[name]+"题名后正文首句$").test(v.locator)&&
        cultureText(v.text,name==="印绶"?25:7)&&v.text.length===(name==="印绶"?25:7)&&/^[\u3400-\u9fff]+$/.test(v.text))||
      data.editions[0].text!==data.editions[1].text)invalidResponse();
  return data as YinDaoshiCultureResult;
}

export const liurenCultureTerms = ["贵人","腾蛇","朱雀","六合","勾陈","青龙","天空","白虎","太常","玄武","太阴","天后","天乙","真武"];
type HeavenlyEvidence = {text:string;locator:string;grade:"C"};
export type LiurenHeavenlyCultureResult = {
  status:"reviewed_culture_lookup"; term:string;scope:string;ai_enabled:false;
  editions:{edition:string;grade:"C";count:number;leader:string;front:string[];back:string[];
    match:"listed"|"alias"|"uncertain_reading"|"empty_position"|"not_attested";
    evidence:HeavenlyEvidence[];context:HeavenlyEvidence[];note:string}[];
};
export async function lookupLiurenHeavenlyCulture(term:string):Promise<LiurenHeavenlyCultureResult>{
  if(!liurenCultureTerms.includes(term)) invalidResponse();
  const data=await requestJson("/api/v1/liuren/heavenly-generals-culture",{term});
  if(!isRecord(data)||!cultureKeys(data,["status","scope","term","editions","ai_enabled"])||
    data.status!=="reviewed_culture_lookup"||data.term!==term||data.ai_enabled!==false||!cultureText(data.scope,160)||
    !Array.isArray(data.editions)||data.editions.length!==2) invalidResponse();
  const labels=["六壬指南（国图1925校勘本）","梦溪笔谈（国图明刻本）"];
  const evidence=(v:unknown)=>isRecord(v)&&cultureKeys(v,["text","locator","grade"])&&v.grade==="C"&&
    cultureText(v.text,24)&&/^[\u3400-\u9fff]+$/.test(v.text)&&cultureText(v.locator,40)&&/^PDF (?:17；卷一七|18；卷一八|5)$/.test(v.locator);
  for(let i=0;i<2;i++){
    const e=data.editions[i];
    if(!isRecord(e)||!cultureKeys(e,["edition","grade","count","leader","front","back","match","evidence","context","note"])||
      e.edition!==labels[i]||e.grade!=="C"||e.count!==(i===0?12:11)||e.leader!=="貴人"||
      !Array.isArray(e.front)||e.front.length!==5||!e.front.every(x=>cultureText(x,16))||
      !Array.isArray(e.back)||e.back.length!==(i===0?6:5)||!e.back.every(x=>cultureText(x,16))||
      !["listed","alias","uncertain_reading","empty_position","not_attested"].includes(String(e.match))||
      !Array.isArray(e.evidence)||e.evidence.length!==(e.match==="not_attested"?0:1)||!e.evidence.every(evidence)||
      !Array.isArray(e.context)||e.context.length!==(i===0?1:3)||!e.context.every(evidence)||!cultureText(e.note,180)) invalidResponse();
    if(term==="天空"&&e.match!==(i===0?"listed":"empty_position")||
      term==="真武"&&e.match!==(i===0?"not_attested":"listed")||
      term==="玄武"&&e.match!==(i===0?"listed":"not_attested")||
      term==="天乙"&&e.match!==(i===0?"alias":"not_attested")||
      term==="腾蛇"&&e.match!=="uncertain_reading") invalidResponse();
  }
  return data as LiurenHeavenlyCultureResult;
}

/** Independent historical 八宅 vocabulary; never use a compass / natal value. */
export const bazhaiCultureTrigrams = ["坎","离","震","巽","乾","坤","艮","兑"] as const;
type BazhaiTrigram = typeof bazhaiCultureTrigrams[number];
export type BazhaiCultureCitation = {
  work: string; edition: string; locator: string;
  label: "東四宅"|"西四宅"|"東四位"|"西四位";
  text: string; grade: "C"; context: string;
};
export type BazhaiCultureResult = {
  status: "reviewed_bazhai_culture_lookup"; scope: string; trigram: BazhaiTrigram;
  citations: [BazhaiCultureCitation,BazhaiCultureCitation]; ai_enabled: false;
};
const bazhaiCultureScope = "仅两部不同古籍的八卦历史分组名目查阅，不推导住宅、出生、命宅、方位、吉凶或布局。";
const bazhaiGlyph = (trigram: BazhaiTrigram): string => trigram==="离"?"離":trigram==="兑"?"兌":trigram;
// Strictly allow the four reviewed short witness excerpts; never render this
// list on missing / invalid server data. These are two works, not two editions.
const bazhaiWitnesses = [
  {work:"八宅明鏡",edition:"清上海掃葉山房合刊",
    context:"本书卷上正文涉及宅、命；这里只抄东／西四宅名称，不据此判断人或住宅。",
    quotes:[
      {text:"坎離震巽東四宅",label:"東四宅",locator:"卷上二十一 · PDF 31"},
      {text:"乾坤艮兌西四宅",label:"西四宅",locator:"卷上二十一 · PDF 31"}
    ]},
  {work:"新刻東海王先生纂輯陽宅十書",edition:"明萬曆刻本",
    context:"原书用福元／生人历史名目，并非实际住宅坐向；不同著作不合并为统一宅法判断。",
    quotes:[
      {text:"震巽坎離宮為東四位",label:"東四位",locator:"上卷三十六 · PDF 41"},
      {text:"乾坤艮兌宮為西四位",label:"西四位",locator:"上卷四十四 · PDF 49"}
    ]}
] as const;
export async function lookupBazhaiCulture(trigram: string): Promise<BazhaiCultureResult> {
  if (!bazhaiCultureTrigrams.includes(trigram as BazhaiTrigram)) invalidResponse();
  const data = await requestJson("/api/v1/fengshui/bazhai-culture",{trigram});
  if (!isRecord(data) || !cultureKeys(data,["status","scope","trigram","citations","ai_enabled"]) ||
    data.status!=="reviewed_bazhai_culture_lookup" || data.scope!==bazhaiCultureScope ||
    data.trigram!==trigram || data.ai_enabled!==false || !Array.isArray(data.citations) ||
    data.citations.length!==2) invalidResponse();
  const glyph = bazhaiGlyph(trigram as BazhaiTrigram);
  if (!data.citations.every((c,i)=>{
    const w=bazhaiWitnesses[i];
    return isRecord(c) && cultureKeys(c,["work","edition","locator","label","text","grade","context"]) &&
      c.grade==="C" && c.work===w.work && c.edition===w.edition && c.context===w.context &&
      w.quotes.some(q=>q.text===c.text && q.label===c.label && q.locator===c.locator && q.text.slice(0,4).includes(glyph));
  })) invalidResponse();
  return data as BazhaiCultureResult;
}

/** Independent historical nomenclature lookup; never execute a calendar/chart. */
export const monthGeneralPairs = [["登明","亥"],["河魁","戌"],["从魁","酉"],["传送","申"],["小吉","未"],["胜光","午"],["太乙","巳"],["天罡","辰"],["太冲","卯"],["功曹","寅"],["大吉","丑"],["神后","子"]] as const;
export type MonthGeneralPair = typeof monthGeneralPairs[number];
export function bindMonthGeneral(value:unknown):MonthGeneralPair|null {
  if (!isRecord(value)) return null;
  return monthGeneralPairs.find(([name,branch])=>value.name===name&&value.branch===branch)??null;
}
export type MonthGeneralCultureResult = {
  status:"reviewed_culture_lookup";kind:"historical_month_general";name:string;branch:string;
  historical_term:string;historical_star_segment:string;edition:string;locator:string;grade:"C";
  evidence_fragments:string[];fragments_contiguous:boolean;scope:string;ai_enabled:false;personal_prediction:false;
};
export async function lookupMonthGeneralCulture(pair:MonthGeneralPair):Promise<MonthGeneralCultureResult>{
  const [name,branch]=pair;
  const data=await requestJson("/api/v1/liuren/month-general-culture",{kind:"historical_month_general",name,branch});
  if (!isRecord(data)||!cultureKeys(data,["status","kind","name","branch","historical_term","historical_star_segment","edition","locator","grade","evidence_fragments","fragments_contiguous","scope","ai_enabled","personal_prediction"])||
    data.status!=="reviewed_culture_lookup"||data.kind!=="historical_month_general"||data.name!==name||data.branch!==branch||
    data.ai_enabled!==false||data.personal_prediction!==false||data.grade!=="C"||
    data.edition!=="六壬指南（国图1925校勘本）"||!cultureText(data.locator,55)||!/^PDF 12；书内卷一二；正文c[1-8](?:–c[1-8])?$/.test(String(data.locator))||
    !cultureText(data.historical_term,8)||!cultureText(data.historical_star_segment,10)||
    !cultureText(data.scope,180)||!Array.isArray(data.evidence_fragments)||
    data.evidence_fragments.length!==(name==="神后"?2:1)||!data.evidence_fragments.every(x=>cultureText(x,70))||
    data.fragments_contiguous!==(data.evidence_fragments.length===1)) invalidResponse();
  return data as MonthGeneralCultureResult;
}
