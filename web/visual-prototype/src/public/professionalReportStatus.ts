import type { ExecuteResponse } from "./api";

type State = "preview" | "pending" | "failed";
type Block = { number: string; title: string; status: string; note: string };
const record = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;

/** Display only response facts. This is not an interpretation or a rule evaluator. */
export function professionalReportStatus(
  result: ExecuteResponse | null, state: State, method = "", hasLimitations = false,
): Block[] {
  if (!result) {
    const status = state === "failed" ? "未生成" : state === "pending" ? "等待结果" : "尚未计算";
    const note = state === "failed" ? "本次未取得计算结果，不展示旧结果。" :
      state === "pending" ? "等待本次计算结果返回。" : "提交资料后才会计算，此处不是实际结果。";
    return [
      {number:"三", title:"结构摘要", status, note},
      {number:"四", title:"规则与依据", status, note},
      {number:"五", title:"AI 解读", status:"本页不展示", note:"本页不生成 AI 解读。"},
    ];
  }
  const rules = result.rule_matches.filter(row =>
    record(row) && typeof row.rule_id === "string" && /^R\d+$/.test(row.rule_id) &&
    typeof row.matched === "boolean");
  const evidenceRows = Object.values(result.evidence);
  const citations = evidenceRows.filter(row =>
    record(row) && row.evidence_level === "C" && text(row.classic_title) && text(row.original_text));
  const malformedRules = rules.length !== result.rule_matches.length;
  let evidenceNote = `本次响应返回 ${rules.length} 条可核验规则记录、${citations.length} 条含书名及原文短引的 C 级依据。`;
  if (malformedRules) evidenceNote += "其余规则记录格式无法核验，未计入。";
  evidenceNote += "这里只说明返回记录，不作个人吉凶裁定。";
  const ai = result.explanation_status === "disabled" ?
    {status:"未启用", note:"本次计算未启用 AI 解读。先核对盘面与典籍依据。"} :
    result.explanation_status === "failed" ?
    {status:"未生成", note:"本次 AI 解读未成功，本页不生成替代解释。"} :
    result.explanation_status === "succeeded" ?
    {status:"本页不展示", note:"本页只展示确定性计算及已审资料，不展示 AI 解读内容。"} :
    {status:"状态未确认", note:"本次响应未提供可识别的 AI 解读状态，本页不展示 AI 解读。"};
  return [
    {number:"三",title:"结构摘要",status:"已返回",note:`采用口径：${method}。${hasLimitations ? "范围与限制见核心解读。" : "本次未返回额外限制。"}`},
    {number:"四",title:"规则与依据",status:rules.length || citations.length ? "已返回记录" : "无可核验记录",note:evidenceNote},
    {number:"五",title:"AI 解读",...ai},
  ];
}
