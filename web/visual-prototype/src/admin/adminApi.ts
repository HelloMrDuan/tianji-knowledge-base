const apiBase = (import.meta.env.VITE_TIANJI_API_BASE || "").replace(/\/$/, "");

/** Error carrying the HTTP status so pages can branch on 401/403/404. */
export class AdminApiError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = "AdminApiError";
    this.status = status;
    this.code = code;
  }
}

/**
 * Map an admin HTTP failure to a distinct user-facing message by status
 * code first (TJ-026.3): 401 prompts re-entering the token, 403 reports
 * insufficient scope, 404 reports a missing page/endpoint. Body codes only
 * refine the 503 case; the three states must never collapse into one
 * generic fallback.
 */
export function adminErrorMessage(
  status: number,
  code: string | undefined,
  fallback: string,
): string {
  if (status === 401) {
    return "后台访问令牌无效或缺失，请重新输入令牌。";
  }
  if (status === 403) {
    return "令牌权限不足，无法访问该受控数据（scope 不足）。";
  }
  if (status === 404) {
    return "受控页或端点不存在。";
  }
  if (status === 503 && code === "admin_auth_not_configured") {
    return "服务端尚未配置后台只读令牌。";
  }
  return fallback;
}

function throwAdminError(response: Response, data: Record<string, unknown>): never {
  const detail = (data?.detail ?? {}) as Record<string, unknown>;
  const code = typeof detail.code === "string" ? detail.code : undefined;
  const fallback =
    typeof detail.message === "string"
      ? detail.message
      : `请求失败（HTTP ${response.status}）`;
  throw new AdminApiError(
    response.status,
    adminErrorMessage(response.status, code, fallback),
    code,
  );
}

export type AdminConflictEvidence = {
  source_id: string;
  section_id: string;
  classic_id: string;
  classic_title: string;
  chapter_id: string;
  chapter_title: string;
  locator: string;
  original_text: string;
  evidence_level: string;
  source_url: string;
  commit: string;
};

export type AdminConflictPosition = {
  id: string;
  label: string;
  position: string;
  section_ids: string[];
};

export type AdminConflictRecord = {
  id: string;
  domain: string;
  name: string;
  kind: string;
  status: string;
  dimension: string;
  positions: AdminConflictPosition[];
  production_policy: string;
  executable_policy: string;
  confidence: string;
  evidence: AdminConflictEvidence[];
};

export type AdminConflictResponse = {
  api_version: string;
  read_only: boolean;
  public_release: boolean;
  records: AdminConflictRecord[];
};

export async function fetchAdminConflicts(token: string): Promise<AdminConflictResponse> {
  const response = await fetch(`${apiBase}/api/v1/admin/governance/conflicts`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throwAdminError(response, data);
  }
  return data as AdminConflictResponse;
}


export type AdminRuleBinding = {
  id: string;
  domain: string;
  name: string;
  variant: string;
  execution_status: string;
  validation_status: string;
  golden_case_ids: string[];
  evidence_scope: string;
};

export type AdminRuleRecord = {
  id: string;
  domain: string;
  name: string;
  execution_status: string;
  school: string;
  variant: string;
  difference: string;
  exceptions: string[];
  confidence: string;
  phase2_bindings: AdminRuleBinding[];
  evidence: AdminConflictEvidence[];
};

export type AdminEvidenceRecord = {
  id: string;
  domain: string;
  name: string;
  classic_id: string;
  classic_title: string;
  chapter_id: string;
  chapter_title: string;
  source_id: string;
  locator: string;
  original_text: string;
  evidence_level: string;
  source_url: string;
  commit: string;
  review: {
    status: string;
    method: string;
    scope: string;
  };
  used_by_entity_ids: string[];
  phase2_rule_ids: string[];
};

async function fetchProtectedRecords<T>(path: string, token: string): Promise<T[]> {
  const response = await fetch(`${apiBase}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throwAdminError(response, data);
  }
  return Array.isArray(data?.records) ? (data.records as T[]) : [];
}

export function fetchAdminRules(token: string): Promise<AdminRuleRecord[]> {
  return fetchProtectedRecords<AdminRuleRecord>("/api/v1/admin/governance/rules", token);
}

export function fetchAdminEvidence(token: string): Promise<AdminEvidenceRecord[]> {
  return fetchProtectedRecords<AdminEvidenceRecord>("/api/v1/admin/governance/evidence", token);
}


export type AdminClassicChapter = {
  id: string;
  name: string;
  locator: string;
  reviewed_section_count: number;
  section_ids: string[];
};

export type AdminClassicRecord = {
  id: string;
  domain: string;
  name: string;
  body_stage: string;
  source_id: string;
  source_title: string;
  evidence_level: string;
  source_url: string;
  commit: string;
  rights_basis: string;
  review_scope: string;
  chapter_count: number;
  reviewed_section_count: number;
  phase2_rule_ids: string[];
  chapters: AdminClassicChapter[];
};

export function fetchAdminClassics(token: string): Promise<AdminClassicRecord[]> {
  return fetchProtectedRecords<AdminClassicRecord>("/api/v1/admin/governance/classics", token);
}


export type AdminChapterRecord = {
  id: string;
  domain: string;
  name: string;
  locator: string;
  classic_id: string;
  classic_title: string;
  body_stage: string;
  source_id: string;
  source_title: string;
  evidence_level: string;
  source_url: string;
  commit: string;
  rights_basis: string;
  review_scope: string;
  reviewed_section_count: number;
  section_ids: string[];
  used_by_entity_ids: string[];
  phase2_rule_ids: string[];
};

export function fetchAdminChapters(token: string): Promise<AdminChapterRecord[]> {
  return fetchProtectedRecords<AdminChapterRecord>("/api/v1/admin/governance/chapters", token);
}


export type AdminTermEvidence = {
  source_id: string;
  section_id: string;
  classic_id: string;
  classic_title: string;
  chapter_id: string;
  chapter_title: string;
  locator: string;
  evidence_level: string;
};

export type AdminTermRecord = {
  id: string;
  domain: string;
  name: string;
  aliases: string[];
  definition: string;
  confidence: string;
  definition_kind: string;
  production_interpretation: boolean | null;
  related_terms: string[];
  related_rule_ids: string[];
  phase2_rule_ids: string[];
  evidence: AdminTermEvidence[];
};

export function fetchAdminTerms(token: string): Promise<AdminTermRecord[]> {
  return fetchProtectedRecords<AdminTermRecord>("/api/v1/admin/governance/terms", token);
}


export type AdminSourceRecord = {
  id: string;
  title: string;
  author: string | null;
  era: string | null;
  repository: string | null;
  url: string;
  commit: string;
  license: string | null;
  public_domain: boolean | null;
  retrieved_at: string | null;
  evidence_level: string;
  kind: string;
  rights_basis: string;
  review_scope: string;
  domains: string[];
  classic_ids: string[];
  chapter_ids: string[];
  section_count: number;
  entity_count: number;
};

export function fetchAdminSources(token: string): Promise<AdminSourceRecord[]> {
  return fetchProtectedRecords<AdminSourceRecord>("/api/v1/admin/governance/sources", token);
}


export type AdminLayerRecord = {
  id: "raw" | "quarantine" | "canonical";
  name: string;
  tracked_file_count: number;
  classic_count: number;
  entity_count: number;
  domain_count: number;
  domains: string[];
  protected_file_count: number;
  registered_ingestion_sources: number;
  ingestion_modes: Record<string, number>;
  production_queryable: boolean;
  promotion_policy: string;
  release_policy: string;
};

export function fetchAdminLayers(token: string): Promise<AdminLayerRecord[]> {
  return fetchProtectedRecords<AdminLayerRecord>("/api/v1/admin/governance/layers", token);
}


export type AdminAlgorithmRecord = {
  id: string;
  domain: string;
  variant: string;
  provider: string;
  scope: string;
  unresolved: string[];
  rule_count: number;
  executable_rule_count: number;
  validated_rule_count: number;
  golden_case_ids: string[];
  phase1_rule_ids: string[];
  production_ready: boolean;
  deterministic: boolean;
  ai_may_compute_chart: boolean;
};

export function fetchAdminAlgorithms(token: string): Promise<AdminAlgorithmRecord[]> {
  return fetchProtectedRecords<AdminAlgorithmRecord>("/api/v1/admin/governance/algorithms", token);
}


export type AdminProviderRecord = {
  id: string;
  driver: string;
  allowed_drivers: string[];
  status: "disabled" | "incomplete" | "invalid" | "configured";
  configured: boolean;
  endpoint_origin: string;
  endpoint_host: string;
  model: string;
  api_key_present: boolean;
  api_key_exposed: false;
  timeout_seconds: number | null;
  max_output_tokens: number | null;
  prompt_version: string;
  live_connectivity_verified: false;
  automatic_release_allowed: false;
};

export function fetchAdminProvider(token: string): Promise<AdminProviderRecord[]> {
  return fetchProtectedRecords<AdminProviderRecord>("/api/v1/admin/system/provider", token);
}

/**
 * TJ-031.20 (E0428, Lane B): AI 解读服务供应商状态（只读）。
 * GET /api/v1/ai/status 是公开只读端点，不需要后台令牌、不返回
 * 任何凭据；供应商缺席时如实返回不可用，不编造数值。
 */
export type AiVendorStatusEntry = {
  name?: string;
  access_ok?: boolean;
  models?: string[];
  quota?: string;
  balance?: string;
  expiry?: string;
  notes?: string;
};

export type AiVendorStatus = {
  api_version: "v1";
  ai_enabled: boolean;
  vendor_available: boolean;
  vendors: AiVendorStatusEntry[];
  message: string;
};

export async function fetchAiVendorStatus(): Promise<AiVendorStatus> {
  const response = await fetch(`${apiBase}/api/v1/ai/status`, {
    method: "GET",
    cache: "no-store",
  });
  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    throw new AdminApiError(response.status, "AI 供应商状态读取失败。");
  }
  if (!response.ok || !data || typeof data !== "object") {
    throw new AdminApiError(response.status, "AI 供应商状态读取失败。");
  }
  const body = data as Record<string, unknown>;
  if (body.api_version !== "v1" || typeof body.ai_enabled !== "boolean" ||
      typeof body.vendor_available !== "boolean" ||
      !Array.isArray(body.vendors) ||
      typeof body.message !== "string") {
    throw new AdminApiError(response.status, "AI 供应商状态合同不匹配。");
  }
  return body as unknown as AiVendorStatus;
}


export type AdminPromptRecord = {
  id: string;
  version: string;
  sha256: string;
  instruction: string;
  instruction_length: number;
  selected: boolean;
  configured_selection: string;
  selection_registered: boolean;
  default: boolean;
  production_eligible: boolean;
  immutable: boolean;
  automatic_release_allowed: false;
};

export function fetchAdminPrompts(token: string): Promise<AdminPromptRecord[]> {
  return fetchProtectedRecords<AdminPromptRecord>("/api/v1/admin/system/prompts", token);
}

export type AdminDreamResearchCandidate = {
  term_id: string;
  symbol: string;
  scene: string;
  original_text_short_quote: string;
  interpretation: string;
  evidence_level: string;
  evidence_ids: string[];
  personal_prediction: false;
};

export type AdminDreamResearchResponse = {
  api_version: "v1";
  read_only: true;
  public_release: false;
  research_only: true;
  result: {
    domain: "dream";
    mode: "research";
    status: string;
    matched_interpretations: AdminDreamResearchCandidate[];
    evidence: Record<string, Record<string, unknown>>;
    limitations: string[];
    public_enabled: false;
    ai_enabled: false;
    chart_generated: false;
  };
};

export async function runAdminDreamResearch(
  token: string,
  dreamText: string,
): Promise<AdminDreamResearchResponse> {
  const response = await fetch(`${apiBase}/api/v1/admin/research/dream`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ dream_text: dreamText }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = (data?.detail ?? {}) as Record<string, unknown>;
    const code = typeof detail.code === "string" ? detail.code : undefined;
    if (code === "reviewed_retrieval_unavailable") {
      throw new AdminApiError(
        response.status,
        "已审核梦象检索索引不可用，请先验证生产运行时。",
        code,
      );
    }
    throwAdminError(response, data);
  }
  if (data?.public_release !== false || data?.research_only !== true ||
      data?.result?.public_enabled !== false || data?.result?.ai_enabled !== false) {
    throw new Error("服务端未遵守解梦研究权限合同，拒绝展示。");
  }
  return data as AdminDreamResearchResponse;
}

export type AdminDreamAiClaim = {
  text: string;
  evidence_ids: string[];
  quotes: { evidence_id: string; text: string }[];
  citations: { evidence_id: string; source_ref: Record<string, unknown> }[];
};

export type AdminDreamAiElement = {
  term_id: string;
  symbol: string;
  scene: string;
  source: string;
  evidence_ids: string[];
  interpretation: string;
  original_text_short_quote: string;
  evidence_level: string;
};

export type AdminDreamAiExplainResponse = {
  api_version: "v1";
  read_only: true;
  public_release: false;
  research_only: true;
  ai_enabled: false;
  result: {
    dream_text: string;
    elements: AdminDreamAiElement[];
    verdict: string;
    ai_enabled: false;
    personal_prediction: false;
    claims: AdminDreamAiClaim[];
    evidence: Record<string, Record<string, unknown>>;
    limitations: string[];
    reason: string | null;
  };
};

export async function runAdminDreamAiExplain(
  token: string,
  dreamText: string,
): Promise<AdminDreamAiExplainResponse> {
  const response = await fetch(`${apiBase}/api/v1/admin/research/dream/ai-explain`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ dream_text: dreamText }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = (data?.detail ?? {}) as Record<string, unknown>;
    const code = typeof detail.code === "string" ? detail.code : undefined;
    if (code === "reviewed_retrieval_unavailable") {
      throw new AdminApiError(
        response.status,
        "已审核梦象检索索引不可用，请先验证生产运行时。",
        code,
      );
    }
    throwAdminError(response, data);
  }
  if (data?.public_release !== false || data?.research_only !== true ||
      data?.ai_enabled !== false || data?.result?.ai_enabled !== false) {
    throw new Error("服务端未遵守解梦研究权限合同，拒绝展示。");
  }
  return data as AdminDreamAiExplainResponse;
}

export type AdminWriteProbeOperation = "draft" | "approve" | "publish";

export type AdminWriteProbeResponse = {
  api_version: string;
  probe: boolean;
  operation: AdminWriteProbeOperation;
  role: string;
  write_applied: boolean;
  note: string;
};

/**
 * TJ-026.4 batch 1: controlled write checkpoint. The probe never applies
 * a write; the frontend enforces write_applied === false and refuses to
 * display anything else. Errors reuse the TJ-026.3 status branching
 * (adminErrorMessage) — no separate error copy is introduced here.
 */
export async function runAdminWriteProbe(
  token: string,
  operation: AdminWriteProbeOperation,
): Promise<AdminWriteProbeResponse> {
  const response = await fetch(`${apiBase}/api/v1/admin/write/probe`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ operation }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throwAdminError(response, data);
  }
  if (data?.probe !== true || data?.write_applied !== false) {
    throw new Error("服务端未遵守写探针合同（探针不得产生真实写入），拒绝展示。");
  }
  return data as AdminWriteProbeResponse;
}

export type AdminAuditEntry = {
  who: string;
  when: string;
  what: string;
  outcome: "allowed" | "denied";
  detail: string | null;
};

export type AdminAuditResponse = {
  api_version: string;
  read_only: boolean;
  public_release: boolean;
  entries: AdminAuditEntry[];
};

/**
 * TJ-026.4 batch 1: audit reads are gated server-side by the TJ-026.3
 * read token's system scope; this function only forwards the token the
 * user entered (never persisted) and the server's status branching.
 */
export async function fetchAdminAudit(
  token: string,
): Promise<AdminAuditResponse> {
  const response = await fetch(`${apiBase}/api/v1/admin/system/audit`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throwAdminError(response, data);
  }
  return data as AdminAuditResponse;
}

export type AdminDraftTransition = {
  action: string;
  role: string;
  at: string;
  version?: number;
  // TJ-028.3: short human reason recorded on the transition (and the
  // audit record) when supplied; absent on older transitions.
  reason?: string;
};

export type AdminDraftVersion = {
  version: number;
  title: string;
  body: string;
  action: string;
  role: string;
  at: string;
};

export type AdminDraft = {
  id: string;
  title: string;
  body: string;
  author_role: string;
  status: "draft" | "submitted" | "approved" | "rejected" | "published";
  // Server-persisted immutable draft-type marker (TJ-028.3
  // closeout): "dream_ai" for AI dream review drafts, null for
  // ordinary drafts. The review list keys on it, never on the
  // editable body's kind field.
  review_kind?: string | null;
  created_at: string;
  updated_at: string;
  transitions: AdminDraftTransition[];
  versions: AdminDraftVersion[];
};

export type AdminDraftResponse = {
  api_version: string;
  draft: AdminDraft;
  storage: string;
  storage_note: string;
};

export type AdminDraftListResponse = {
  api_version: string;
  drafts: AdminDraft[];
  storage: string;
  storage_note: string;
};

export type AdminDraftAction = "submit" | "approve" | "reject" | "publish";

/**
 * TJ-026.4 batch 2: draft approval flow. Every function forwards only
 * the user-entered role token (component state only, never persisted)
 * and reuses the TJ-026.3 status branching (adminErrorMessage) — no
 * separate error copy is introduced here. Draft content is only ever
 * sent to the role-gated draft endpoints, never to a public endpoint.
 */
async function draftRequest(
  token: string,
  path: string,
  init?: RequestInit,
): Promise<Record<string, unknown>> {
  const response = await fetch(`${apiBase}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  const data = (await response.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  if (!response.ok) {
    throwAdminError(response, data);
  }
  return data;
}

export async function listAdminDrafts(
  token: string,
): Promise<AdminDraftListResponse> {
  const data = await draftRequest(token, "/api/v1/admin/drafts");
  if (!Array.isArray(data?.drafts)) {
    throw new Error("服务端未返回草稿列表，拒绝展示。");
  }
  return data as unknown as AdminDraftListResponse;
}

export async function createAdminDraft(
  token: string,
  title: string,
  body: string,
): Promise<AdminDraftResponse> {
  const data = await draftRequest(token, "/api/v1/admin/drafts", {
    method: "POST",
    body: JSON.stringify({ title, body }),
  });
  if (typeof (data?.draft as AdminDraft | undefined)?.id !== "string") {
    throw new Error("服务端未返回草稿，拒绝展示。");
  }
  return data as unknown as AdminDraftResponse;
}

export async function editAdminDraft(
  token: string,
  id: string,
  patch: { title?: string; body?: string },
): Promise<AdminDraftResponse> {
  const data = await draftRequest(token, `/api/v1/admin/drafts/${id}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
  if (typeof (data?.draft as AdminDraft | undefined)?.id !== "string") {
    throw new Error("服务端未返回草稿，拒绝展示。");
  }
  return data as unknown as AdminDraftResponse;
}

export async function actOnAdminDraft(
  token: string,
  id: string,
  action: AdminDraftAction,
  reason?: string,
): Promise<AdminDraftResponse> {
  const data = await draftRequest(
    token,
    `/api/v1/admin/drafts/${id}/${action}`,
    {
      method: "POST",
      body: JSON.stringify(reason === undefined ? {} : { reason }),
    },
  );
  if (typeof (data?.draft as AdminDraft | undefined)?.id !== "string") {
    throw new Error("服务端未返回草稿，拒绝展示。");
  }
  return data as unknown as AdminDraftResponse;
}

/**
 * TJ-028.3: dream review drafts. A review draft is an ordinary draft
 * whose body is JSON {"kind": "dream_ai_review", "result": ...}; the
 * helpers below only parse that marker client-side — the server
 * re-validates the embedded result at creation and at approve/publish
 * time. The role token is component state only, never persisted.
 */
export type DreamReviewResult = AdminDreamAiExplainResponse["result"];

export function parseDreamReviewResult(
  draft: AdminDraft,
): DreamReviewResult | null {
  try {
    const parsed = JSON.parse(draft.body) as Record<string, unknown>;
    if (parsed?.kind !== "dream_ai_review") {
      return null;
    }
    const result = parsed.result as DreamReviewResult | undefined;
    if (
      !result ||
      typeof result !== "object" ||
      result.verdict !== "explained"
    ) {
      return null;
    }
    return result;
  } catch {
    return null;
  }
}

export async function saveDreamReviewDraft(
  token: string,
  result: DreamReviewResult,
): Promise<AdminDraftResponse> {
  const data = await draftRequest(
    token,
    "/api/v1/admin/research/dream/review-drafts",
    { method: "POST", body: JSON.stringify(result) },
  );
  if (typeof (data?.draft as AdminDraft | undefined)?.id !== "string") {
    throw new Error("服务端未返回草稿，拒绝展示。");
  }
  return data as unknown as AdminDraftResponse;
}

/**
 * TJ-026.4 batch 3: rollback a draft to a version snapshot. The
 * dedicated endpoint (not the generic /{action} route) carries the
 * version in the body; role gating is publisher-only server-side,
 * and a 403 here surfaces through the same reused TJ-026.3 branching
 * (throwAdminError) as every other denied draft write. The token is
 * component state only, never persisted.
 */
export async function rollbackAdminDraft(
  token: string,
  id: string,
  version: number,
): Promise<AdminDraftResponse> {
  const data = await draftRequest(token, `/api/v1/admin/drafts/${id}/rollback`, {
    method: "POST",
    body: JSON.stringify({ version }),
  });
  if (typeof (data?.draft as AdminDraft | undefined)?.id !== "string") {
    throw new Error("服务端未返回草稿，拒绝展示。");
  }
  return data as unknown as AdminDraftResponse;
}
