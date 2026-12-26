import { presentationSection } from "./presentation";
import "./career-cross-layer-relations.css";

// R7 already-public, capped structural rows only. Transcribe allowed
// symbols and fixed labels; never match or recalculate relations.
const SCOPES = { flow_x_natal: "流年与原局", dayun_x_flow: "大运与流年（逐运）", dayun_x_flow_x_natal: "大运、流年与原局（三层组）" } as const;
type Scope = keyof typeof SCOPES;
const KINDS = { stem_five_element: "天干五行", stem_five_combination: "天干五合", branch_six_harmony: "地支六合", branch_harm: "地支六害", branch_clash: "地支六冲", branch_triple_harmony: "地支三合", branch_directional_meeting: "地支方位会" } as const;
type Kind = keyof typeof KINDS;
const PILLARS = { year: "年柱", month: "月柱", day: "日柱", hour: "时柱" } as const;
const DIRECTIONS = { same: "同五行", generates: "前者生后者", generated_by: "后者生前者", controls: "前者克后者", controlled_by: "后者克前者" } as const;
type RecordValue = Record<string, unknown>;
type Member = { layer: "natal" | "dayun" | "flow_year"; stem: string; branch: string; tenGod: string; position: string };
type Row = { id: string; kind: Kind; period: number | null; members: Member[]; detail: string };
const record = (v: unknown): v is RecordValue => !!v && typeof v === "object" && !Array.isArray(v);
const own = (o: object, key: unknown): key is string => typeof key === "string" && Object.hasOwn(o, key);
const count = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
const period = (v: unknown): v is number => count(v) && v >= 1 && v <= 8;
const symbol = (v: unknown, allowed: string): v is string => typeof v === "string" && v.length === 1 && allowed.includes(v);
const equalArray = (a: unknown, b: string[]): boolean => Array.isArray(a) && a.length === b.length && a.every((v, i) => v === b[i]);
function member(raw: unknown, rowPeriod: number | null): Member | null {
  if (!record(raw) || !symbol(raw.stem, "甲乙丙丁戊己庚辛壬癸") ||
      !symbol(raw.branch, "子丑寅卯辰巳午未申酉戌亥") || !symbol(raw.stem_element, "木火土金水") ||
      typeof raw.stem_ten_god !== "string" ||
      !["日主","比肩","劫财","食神","伤官","偏财","正财","七杀","正官","偏印","正印"].includes(raw.stem_ten_god)) return null;
  let position: string;
  if (raw.layer === "natal" && own(PILLARS, raw.pillar) && !("period_index" in raw)) {
    position = "原局" + PILLARS[raw.pillar as keyof typeof PILLARS];
  } else if (raw.layer === "dayun" && period(raw.period_index) && raw.period_index === rowPeriod && !("pillar" in raw)) {
    position = "第 " + raw.period_index + " 运";
  } else if (raw.layer === "flow_year" && !("pillar" in raw) && !("period_index" in raw)) {
    position = "流年";
  } else return null;
  return { layer: raw.layer, stem: raw.stem, branch: raw.branch, tenGod: raw.stem_ten_god, position };
}
function row(raw: unknown, scope: Scope): Row | null {
  if (!record(raw) || raw.scope !== scope || !own(KINDS, raw.kind) ||
      typeof raw.id !== "string" || !/^R[0-9]+$/.test(raw.id) ||
      !record(raw.effect) || raw.effect.verdict !== null ||
      (raw.effect.status !== "abstain" && raw.effect.status !== "conditional") ||
      typeof raw.effect.reason !== "string" || !raw.effect.reason.trim() ||
      !record(raw.detail) || !Array.isArray(raw.conditions) ||
      !raw.conditions.every(c => record(c) && typeof c.id === "string" && typeof c.statement === "string" && typeof c.status === "string")) return null;
  if (scope === "flow_x_natal" ? raw.period_index !== null : !period(raw.period_index)) return null;
  const rowPeriod = raw.period_index as number | null, kind = raw.kind as Kind;
  const group = kind === "branch_triple_harmony" || kind === "branch_directional_meeting";
  let members: Member[];
  if (group) {
    if (scope === "dayun_x_flow" || raw.side_a !== null || raw.side_b !== null ||
        !Array.isArray(raw.detail.member_sides) || raw.detail.member_sides.length !== 3) return null;
    const list = raw.detail.member_sides.map(m => member(m, rowPeriod));
    if (list.some(m => !m)) return null;
    members = list as Member[];
    const branches = members.map(m => m.branch);
    if (new Set(branches).size !== 3 || !equalArray(raw.detail.branches, branches) ||
        !symbol(raw.detail.traditional_result_element, "木火土金水")) return null;
    // Engine chooses one side per branch, using the first occurrence.
    // A duplicated branch can collapse layers; never invent a member.
    if (scope === "flow_x_natal" && members.some(m => m.layer === "dayun")) return null;
    if (scope === "dayun_x_flow_x_natal" &&
        (!members.some(m => m.layer === "dayun") || !members.some(m => m.layer === "natal"))) return null;
  } else {
    if (scope === "dayun_x_flow_x_natal") return null;
    const a = member(raw.side_a, rowPeriod), b = member(raw.side_b, rowPeriod);
    if (!a || !b ||
        (scope === "flow_x_natal" ? a.layer !== "flow_year" || b.layer !== "natal" : a.layer !== "dayun" || b.layer !== "flow_year")) return null;
    members = [a, b];
    if (kind.startsWith("stem_") ? !equalArray(raw.detail.stems, members.map(m => m.stem)) :
      !equalArray(raw.detail.branches, members.map(m => m.branch))) return null;
  }
  let detail = "";
  if (kind === "stem_five_element") {
    if (!own(DIRECTIONS, raw.detail.direction_from_a_to_b)) return null;
    detail = DIRECTIONS[raw.detail.direction_from_a_to_b as keyof typeof DIRECTIONS];
  } else if (kind === "stem_five_combination" || kind === "branch_six_harmony" || group) {
    // Preserve the one expressly disputed reviewed 午未 pairing verbatim; do not select either element.
    const disputedWuWei = kind === "branch_six_harmony" && raw.detail.traditional_result_element === "火/土(有争议)" &&
      members.map(m => m.branch).sort().join("") === ["午", "未"].sort().join("");
    if (!symbol(raw.detail.traditional_result_element, "木火土金水") && !disputedWuWei) return null;
    detail = "传统配属五行：" + raw.detail.traditional_result_element + "（不判定合化）";
  }
  return { id: raw.id, kind, period: rowPeriod, members, detail };
}
function parseGroup(raw: unknown, scope: Scope) {
  if (!record(raw) || !count(raw.total) || !count(raw.carried) ||
      raw.carried > 12 || raw.total < raw.carried || !Array.isArray(raw.rows) || raw.rows.length !== raw.carried) return null;
  const rows = raw.rows.map(r => row(r, scope));
  if (rows.some(r => !r) || new Set(rows.map(r => r?.id)).size !== rows.length) return null;
  return { total: raw.total, carried: raw.carried, rows: rows as Row[] };
}
export function CareerCrossLayerRelations({ presentation }: { presentation: unknown }) {
  const section = presentationSection(presentation, "natal_luck_linkage");
  const content = section?.content;
  const scopes = record(content) ? content.scopes : undefined;
  return (
    <section className="career-cross-layer" aria-label="跨层结构关系查阅">
      <h3>跨层结构关系查阅</h3>
      <p>只查阅本次返回的结构事实，不作效力判断。不将候选运序视为当期运，也不预测事业、收入或投资结果。</p>
      {section?.status === "not_assembled" ? (
        <p>本次未装配跨层结构，不等于没有命中。可选择传统大运口径后重新计算。</p>
      ) : scopes === undefined ? (
        <p>本次未返回跨层关系明细，不补算或推断。</p>
      ) : section?.status !== "assembled" || !record(content) || content.overall_effect !== null ||
          !Array.isArray(content.rules_registered) || content.rules_registered.length !== 0 ||
          !record(scopes) || Object.keys(scopes).some(k => !own(SCOPES, k)) ? (
        <p role="status">返回内容格式异常，无法核验跨层关系明细。</p>
      ) : (
        <>
          {(Object.keys(SCOPES) as Scope[]).map(scope => {
            const data = parseGroup(scopes[scope], scope);
            if (!data) return <div key={scope} data-cross-layer-scope={scope} className="career-cross-layer-invalid">
              <strong>{SCOPES[scope]}</strong>
              <p>{scopes[scope] === undefined ? "本范围未返回关系明细" : "返回内容格式异常"}，不补写。</p>
            </div>;
            return (
              <details key={scope} data-cross-layer-scope={scope}>
                <summary><span>{SCOPES[scope]}</span><span>返回 {data.carried}/{data.total} 条</span></summary>
                {data.total === 0 && <p>本范围没有返回命中关系。</p>}
                {data.total > data.carried && <p>另有 {data.total - data.carried} 条未返回，本次最多查阅12条。</p>}
                {data.rows.length > 0 && <ol>
                  {data.rows.map(r => <li key={r.id} data-cross-layer-row="" data-cross-layer-kind={r.kind}>
                    <strong>{KINDS[r.kind]}{r.period !== null ? " · 第 " + r.period + " 运" : ""}</strong>
                    <div>{r.members.map((m, i) => <span key={i}>{m.position} {m.stem}{m.branch}（{m.tenGod}）</span>)}</div>
                    {r.detail && <p>{r.detail}</p>}
                  </li>)}
                </ol>}
              </details>
            );
          })}
          <p>本次原典依据见下方「典籍依据」；这里的关系行没有逐行原典引用，不据此补写引文。</p>
        </>
      )}
    </section>
  );
}
