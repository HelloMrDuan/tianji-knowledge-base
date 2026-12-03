import type { ScenarioExecuteResponse } from "./api";
import "./consumer-result-summary.css";

export type ConsumerScenario = "daily" | "yearly" | "romance" | "career";

type Report = {
  title: string;
  lead: string;
  facts: Array<{ label: string; value: string }>;
  boundary: string;
};

function verifiedEvidenceCount(response: ScenarioExecuteResponse): number {
  return Object.values(response.evidence || {}).filter((row) => (
    typeof row?.classic_title === "string" && row.classic_title.trim() &&
    typeof row?.original_text === "string" && row.original_text.trim()
  )).length;
}

/**
 * TJ-031.22 remediation Lane E (fix #3)：这块不再复述场景事实。
 * 干支、十神、咸池命中、地支关系等数字已经在上方的核心解读里给过，
 * 这里再列一遍只是重复。本块只保留三样东西：状态行（限定版 · 不编
 * 吉凶）、一句“这里只写边界”的说明、以及各场景自己的“目前不能断言”
 * 行；证据条数只作指向（“具体引用见下方”），不复述任何计算事实。
 * 保留 (scenario, response) 签名与 Report 形状（含空 facts），四处
 * 调用点（daily/yearly/career/romance，各属 A/B lane）不用改动。
 * 注意：旧 spec consumer-result-summary.spec.ts 曾要求摘要里出现 dl
 * 与流年干支（:30-31、末 test），那正是本次要去掉的重复——见 Lane F
 * 待修清单，不要为迁就旧断言把事实加回来。
 */
export function buildConsumerReport(
  scenario: ConsumerScenario,
  _response: ScenarioExecuteResponse,
): Report {
  void _response;
  const lead = "上方核心解读已给出本次计算的关键结构；这里不再重复数字，只写这份结果的边界。";
  if (scenario === "daily") {
    return {
      title: "今日运势 · 已核算的部分",
      lead,
      facts: [],
      boundary: "尚不能据此判断今天运气好坏、宜忌或是否有桃花事件。",
    };
  }
  if (scenario === "yearly") {
    return {
      title: "流年运势 · 先看真实关系",
      lead,
      facts: [],
      boundary: "没有完成旺衰、喜用及大运的综合裁定，不能推导全年吉凶、财富或婚期。",
    };
  }
  if (scenario === "romance") {
    return {
      title: "桃花姻缘 · 本次核对结果",
      lead,
      facts: [],
      boundary: "结构命中或未命中都不等于现实中会不会恋爱；正缘、婚期、婚姻吉凶尚无足够审定依据。",
    };
  }
  return {
    title: "事业财运 · 本次核对结果",
    lead,
    facts: [],
    boundary: "十神位置和出现次数不能直接预测升职、收入、投资回报；旺衰、格局、喜用与大运仍待完整审定。",
  };
}

export function ConsumerResultSummary({
  scenario, response,
}: {
  scenario: ConsumerScenario;
  response: ScenarioExecuteResponse;
}) {
  const report = buildConsumerReport(scenario, response);
  const sources = verifiedEvidenceCount(response);
  return (
    <section
      className="consumer-result-summary"
      aria-label="本次测算摘要"
      data-testid="consumer-result-summary"
    >
      <div className="consumer-result-summary-header">
        <span className="eyebrow">先读这份结果 · 只写边界</span>
        <span className="consumer-result-status">限定版 · 不编吉凶</span>
      </div>
      <h2>{report.title}</h2>
      <p className="consumer-result-lead">{report.lead}</p>
      <div className="consumer-result-bottom">
        <p><strong>目前不能断言：</strong>{report.boundary}</p>
        <small>{sources
          ? `本次响应包含 ${sources} 条具有原文与书名的审核来源；具体引用及适用条件见下方。`
          : "本次没有收到可展示的完整审核短引；只能查看返回的计算事实，不补充解释。"}
        </small>
      </div>
    </section>
  );
}
