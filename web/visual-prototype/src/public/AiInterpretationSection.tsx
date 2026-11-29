import { useEffect, useRef, useState } from "react";
import {
  fetchAiStatus,
  requestAiInterpretation,
  type AiInterpretRequestBody,
  type AiInterpretation,
  type AiVendorStatus,
} from "./api";
import "./ai-interpretation.css";

/**
 * TJ-031.20 (E0428, Lane B): AI 解读共用区块。
 *
 * - 先读 GET /api/v1/ai/status：未启用时如实展示“AI 解读尚未启用”，
 *   不展示任何模拟内容，也不发起模型调用。
 * - 已启用时只在用户点击“生成 AI 解读”后才请求一次
 *   POST /api/v1/ai/interpret；解读文本与引用全部来自服务端返回，
 *   失败时只展示诚实提示，确定性结果不受影响。
 * - 引用只展示服务端已校验的逐字引文（quote + source_title），
 *   从不由前端拼凑典籍出处。
 */
export function AiInterpretationSection({
  scene,
  getRequest,
}: {
  scene: string;
  getRequest: () => AiInterpretRequestBody;
}) {
  const [status, setStatus] = useState<AiVendorStatus | null>(null);
  const [statusFailed, setStatusFailed] = useState(false);
  const [result, setResult] = useState<AiInterpretation | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const requestVersion = useRef(0);

  useEffect(() => {
    let cancelled = false;
    fetchAiStatus()
      .then((data) => {
        if (!cancelled) setStatus(data);
      })
      .catch(() => {
        if (!cancelled) setStatusFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function generate() {
    const version = ++requestVersion.current;
    setLoading(true);
    setError("");
    setResult(null);
    try {
      const data = await requestAiInterpretation(scene, getRequest());
      if (version === requestVersion.current) setResult(data);
    } catch (cause) {
      if (version === requestVersion.current)
        setError(cause instanceof Error ? cause.message : "AI 解读请求失败，请稍后再试。");
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }

  const aiStatus = statusFailed
    ? "unavailable"
    : status === null
      ? "loading"
      : status.ai_enabled
        ? "enabled"
        : "not_enabled";

  return (
    <section
      className="ai-interpretation"
      aria-label="AI 解读状态"
      data-testid="ai-interpretation-section"
      data-ai-status={aiStatus}
    >
      <span className="eyebrow">AI 解读</span>
      {aiStatus === "loading" && (
        <>
          <h3>正在确认 AI 状态…</h3>
          <p>正在读取 AI 解读是否启用，请稍候。</p>
        </>
      )}
      {aiStatus === "unavailable" && (
        <>
          <h3>暂不可用</h3>
          <p>AI 状态暂不可用，请稍后再试。确定性结果不受影响。</p>
        </>
      )}
      {aiStatus === "not_enabled" && (
        <>
          <h3>未启用</h3>
          <p>AI 解读尚未启用。本页展示的是确定性计算结果，不是 AI 生成；待公开 AI 获批后才会在此呈现受控 AI 解读。</p>
        </>
      )}
      {aiStatus === "enabled" && !result && !loading && (
        <>
          <h3>AI 解读已启用</h3>
          <p>AI 只解读上方已经算出的确定性结果，不重新排盘、不新增判断。</p>
          <button className="button primary" type="button" onClick={generate}>
            生成 AI 解读
          </button>
        </>
      )}
      {aiStatus === "enabled" && loading && (
        <>
          <h3>正在生成 AI 解读…</h3>
          <p>只解读已算出的确定性结果，请稍候。</p>
        </>
      )}
      {error && <p role="alert" className="ai-interpretation-error">{error}</p>}
      {result && result.status === "interpreted" && result.text && (
        <>
          <h3>AI 解读</h3>
          <p className="ai-interpretation-text">{result.text}</p>
          {result.citations.length > 0 && (
            <ul className="ai-interpretation-citations">
              {result.citations.map((citation, index) => (
                <li key={index}>
                  <span>“{citation.quote}”</span>
                  {citation.source_title && <small>出处：{citation.source_title}</small>}
                </li>
              ))}
            </ul>
          )}
          <p className="ai-interpretation-notice">{result.notice}</p>
          <button className="button outlined" type="button" onClick={generate} disabled={loading}>
            重新生成
          </button>
        </>
      )}
      {result && result.status === "degraded" && (
        <>
          <h3>AI 解读暂时不可用</h3>
          <p>{result.notice}</p>
          <button className="button outlined" type="button" onClick={generate} disabled={loading}>
            再试一次
          </button>
        </>
      )}
      {result && result.status === "not_enabled" && (
        <>
          <h3>未启用</h3>
          <p>{result.notice}</p>
        </>
      )}
    </section>
  );
}
