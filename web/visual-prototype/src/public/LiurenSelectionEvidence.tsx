import type { ExecuteResponse } from "./api";
import "./liuren-selection-evidence.css";

const BRANCHES = [..."子丑寅卯辰巳午未申酉戌亥"];
const METHODS = ["贼克", "比用", "涉害", "遥克", "昴星", "别责", "八专", "伏吟", "返吟"];
const CONTROL_METHODS = ["贼克", "比用", "涉害"];
const object = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);
const branch = (value: unknown): value is string => typeof value === "string" && BRANCHES.includes(value);
const branches = (value: unknown): value is string[] => Array.isArray(value) && value.every(branch) && new Set(value).size === value.length;
const sameKeys = (left: Record<string, unknown>, right: Record<string, unknown>) => Object.keys(left).sort().join("|") === Object.keys(right).sort().join("|");
const validMethod = (value: unknown): value is string => typeof value === "string" && METHODS.includes(value);
const nonempty = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;
type DepthRow = { candidate: string; depth: number; earth: string };
type Selection = { candidates: string[]; lowerControls: boolean; distinct: number; submethod?: string; polarity?: string[]; depths?: DepthRow[]; remote?: string[] };

function validEnvelope(result: ExecuteResponse) {
  return result.domain === "liuren" && result.variant === "daquan-nine-methods-lodged-stems-v1" &&
    result.mode === "production" && result.deterministic === true && result.explanation_status === "disabled";
}

/** Validate only already-returned public structure. Never choose a transmission or recalculate a depth. */
function readSelection(result: ExecuteResponse): Selection | null {
  const chart = result.chart, s = chart.selection, method = chart.method;
  if (!validEnvelope(result) || !validMethod(method) || !object(s)) return null;
  if (!branches(s.control_candidates) || typeof s.lower_controls_upper !== "boolean" ||
      !Number.isInteger(s.distinct_uppers) || Number(s.distinct_uppers) < 1 || Number(s.distinct_uppers) > 4) return null;
  const lessons = chart.four_lessons;
  if (!Array.isArray(lessons) || lessons.length !== 4 || !lessons.every((row,i) => object(row) && row.lesson === i + 1 && branch(row.upper))) return null;
  const uppers = new Set(lessons.map(row => row.upper));
  if (uppers.size !== s.distinct_uppers || !s.control_candidates.every(candidate => uppers.has(candidate))) return null;
  if (s.lower_controls_upper && s.control_candidates.length === 0) return null;
  const transmissions = chart.transmissions;
  if (!Array.isArray(transmissions) || transmissions.length !== 3 || !transmissions.every(branch)) return null;

  const allowed = ["control_candidates", "lower_controls_upper", "distinct_uppers"];
  let submethod: string | undefined;
  if (CONTROL_METHODS.includes(method) || (method === "返吟" && s.control_candidates.length > 0)) {
    if (typeof s.selection_method !== "string" || !CONTROL_METHODS.includes(s.selection_method) ||
        (method !== "返吟" && s.selection_method !== method) || !s.control_candidates.includes(transmissions[0])) return null;
    submethod = s.selection_method;
    allowed.push("selection_method");
  } else if (method !== "伏吟" && s.control_candidates.length > 0) {
    return null;
  }
  if (submethod === "贼克" && s.control_candidates.length !== 1) return null;
  if ((submethod === "比用" || submethod === "涉害") && s.control_candidates.length < 2) return null;
  const output: Selection = { candidates: s.control_candidates, lowerControls: s.lower_controls_upper, distinct: Number(s.distinct_uppers), submethod };
  if (submethod === "比用") {
    allowed.push("polarity_candidates");
    if (!branches(s.polarity_candidates) || s.polarity_candidates.length !== 1 ||
        !s.polarity_candidates.every(v => output.candidates.includes(v)) || s.polarity_candidates[0] !== transmissions[0]) return null;
    output.polarity = s.polarity_candidates;
  }
  if (submethod === "涉害") {
    allowed.push("depths", "earth_positions");
    if (!object(s.depths) || !object(s.earth_positions) || !sameKeys(s.depths, s.earth_positions) ||
        Object.keys(s.depths).length < 2 || !object(chart.sky_plate)) return null;
    const sky = chart.sky_plate;
    if (!sameKeys(sky,Object.fromEntries(BRANCHES.map(b => [b, true]))) || !Object.values(sky).every(branch) || new Set(Object.values(sky)).size !== 12) return null;
    const depthRows: DepthRow[] = [];
    for (const [candidate, depth] of Object.entries(s.depths)) {
      const earth = s.earth_positions[candidate];
      if (!branch(candidate) || !output.candidates.includes(candidate) || !Number.isInteger(depth) || Number(depth) < 0 ||
          !branch(earth) || sky[earth] !== candidate) return null;
      depthRows.push({ candidate, depth: Number(depth), earth });
    }
    if (!depthRows.some(row => row.candidate === transmissions[0])) return null;
    output.depths = depthRows;
  }
  if (method === "遥克") {
    allowed.push("remote_candidates");
    if (!branches(s.remote_candidates) || s.remote_candidates.length < 1 || !s.remote_candidates.includes(transmissions[0]) ||
        !s.remote_candidates.every(v => uppers.has(v))) return null;
    output.remote = s.remote_candidates;
  }
  if (Object.keys(s).some(key => !allowed.includes(key))) return null;
  return output;
}

type Citation = { id: string; title: string; text: string; titleExcerpt: boolean; textExcerpt: boolean };
function readMethodEvidence(result: ExecuteResponse): { rule: string; citations: Citation[] } | null {
  if (!validEnvelope(result) || !validMethod(result.chart.method) || !Array.isArray(result.rule_matches) || !object(result.evidence)) return null;
  const matches = result.rule_matches.filter(row => object(row) && row.kind === "algorithm_selection");
  if (matches.length !== 1) return null;
  const row = matches[0];
  if (row.matched !== true || typeof row.rule_id !== "string" || !/^R\d{2,}$/.test(row.rule_id) ||
      !Array.isArray(row.evidence_ids) || row.evidence_ids.length === 0 || new Set(row.evidence_ids).size !== row.evidence_ids.length ||
      !row.evidence_ids.every(id => typeof id === "string" && /^E\d{2,}$/.test(id) && Object.prototype.hasOwnProperty.call(result.evidence,id))) return null;
  // The actual selection match repeats the executed method's rule alias. Correlate the two
  // public response-local entries before attributing any evidence, without exposing internal IDs.
  const executed = result.rule_matches.filter(r => object(r) && r.kind === "executed_calculation" && r.matched === true && r.rule_id === row.rule_id);
  if (executed.length !== 1 || !Array.isArray(executed[0].evidence_ids) ||
      JSON.stringify(executed[0].evidence_ids) !== JSON.stringify(row.evidence_ids)) return null;
  const citations: Citation[] = [];
  for (const id of row.evidence_ids) {
    const ref = result.evidence[id];
    if (!object(ref)) return null;
    if (ref.evidence_level !== "C") continue;
    if (!nonempty(ref.classic_title) || !nonempty(ref.original_text) ||
        typeof ref.classic_title_excerpt !== "boolean" || typeof ref.original_text_excerpt !== "boolean") return null;
    citations.push({ id, title: ref.classic_title, text: ref.original_text, titleExcerpt: ref.classic_title_excerpt, textExcerpt: ref.original_text_excerpt });
  }
  return citations.length > 0 ? { rule: row.rule_id, citations } : null;
}

export function LiurenSelectionEvidence({ result }: { result: ExecuteResponse }) {
  const data = readSelection(result);
  const methodEvidence = data ? readMethodEvidence(result) : null;
  return <section className="liuren-selection-evidence" aria-label="九宗门取传依据">
    <header><h3>九宗门 · 本次取传依据</h3><p>查看本次实际起课返回的选法条件、候选上神与对应古籍短引，不是其他八法的命断，也不是重新取传。</p></header>
    {data ? <>
      <p className="liuren-selection-method" data-method={result.chart.method}>取传法：<strong>{result.chart.method}</strong></p>
      <dl className="liuren-selection-facts">
        <div><dt>四课不同上神数量</dt><dd data-selection-distinct>{data.distinct}</dd></div>
        <div><dt>存在下神克上神</dt><dd data-selection-lower>{data.lowerControls ? "是" : "否"}</dd></div>
        <div><dt>克候选上神</dt><dd data-selection-candidates>{data.candidates.length ? data.candidates.join("、") : "本次无"}</dd></div>
        {data.submethod && <div><dt>{result.chart.method === "返吟" ? "返吟中的克候选选择法" : "克候选选择法"}</dt><dd data-selection-submethod>{data.submethod}</dd></div>}
        {data.polarity && <div><dt>比用同阴阳候选</dt><dd data-selection-polarity>{data.polarity.join("、")}</dd></div>}
        {data.remote && <div><dt>遥克候选上神</dt><dd data-selection-remote>{data.remote.join("、")}</dd></div>}
      </dl>
      {data.depths && <div className="liuren-selection-depths" role="group" aria-label="涉害实际比较">
        <h4>涉害候选比较</h4><p>以下深度为后端原值，未另行计算，也不将数字大小解释为吉凶。</p>
        <div className="liuren-selection-depth-grid">{data.depths.map(row => <article key={row.candidate} data-depth-candidate={row.candidate}>
          <strong>上神 {row.candidate}</strong><span>落地盘 <b data-depth-earth>{row.earth}</b></span><span>涉害深度 <b data-depth-value>{row.depth}</b></span>
        </article>)}</div>
      </div>}
    </> : <p className="liuren-selection-unavailable" role="status">本次取传条件未完整返回或资料不一致，不补算候选、取传分支或涉害深度。</p>}
    <div className="liuren-selection-citations">
      <h4>本次选法的专属典籍依据</h4>
      {methodEvidence ? <>
        <p data-selection-rule>本次计算内规则编号：{methodEvidence.rule}（仅本报告内有效）</p>
        {methodEvidence.citations.map(c => <blockquote key={c.id} data-selection-evidence={c.id}>
          <strong data-citation-title>{c.title}</strong><span className="liuren-selection-grade">C级{c.titleExcerpt ? " · 书名截取" : ""}{c.textExcerpt ? " · 原文截取" : " · 短引"}</span>
          <p data-citation-text>{c.text}</p>
        </blockquote>)}
      </> : <p>本次响应未返回可完整匹配该选法的C级短引，不把其他计算步骤的来源当作取传证据。</p>}
    </div>
    <p>没有命断、应期或天将推演。特殊三传保留后端原值，不以通用递推替代。</p>
  </section>;
}
