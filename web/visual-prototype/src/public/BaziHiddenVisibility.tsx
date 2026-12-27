import "./bazi-hidden-visibility.css";

const order = ["year", "month", "day", "hour"] as const;
type Pillar = typeof order[number];
const name: Record<Pillar,string> = {year:"年柱",month:"月柱",day:"日柱",hour:"时柱"};
const validPillar = (value: unknown): value is Pillar => typeof value === "string" && order.includes(value as Pillar);
const validStem = (value: unknown): value is string => typeof value === "string" && /^[甲乙丙丁戊己庚辛壬癸]$/.test(value);
const validBranch = (value: unknown): value is string => typeof value === "string" && /^[子丑寅卯辰巳午未申酉戌亥]$/.test(value);
export type BaziHiddenVisibilityRow = { hidden_pillar: Pillar; branch: string; hidden_stem: string; visible_pillars: Pillar[] };

// A display-only validation of the existing released position facts. Do not
// search for matching stems or derive missing relations from the chart.
export function readBaziHiddenVisibilityRows(pillars: unknown, strength: any): BaziHiddenVisibilityRow[] | null {
  const relation = strength?.hidden_to_visible;
  if (strength?.factor_variant !== "ditiansui-root-visibility-v1" ||
      relation?.day_stem_excluded !== true || relation?.siling_proven !== false ||
      typeof relation.scope !== "string" || !relation.scope.trim() ||
      !Array.isArray(relation.positions) || !Array.isArray(pillars) || pillars.length !== 4) return null;
  const index = new Map<Pillar, any>();
  for (const p of pillars) {
    if (!validPillar(p?.name) || index.has(p.name) || !validStem(p?.stem?.value) ||
        !validBranch(p?.branch?.value) || !Array.isArray(p.branch.hidden_stems)) return null;
    index.set(p.name, p);
  }
  const seen = new Set<string>();
  for (const row of relation.positions) {
    if (!validPillar(row?.hidden_pillar) || !validBranch(row.branch) || !validStem(row.hidden_stem) ||
        !Array.isArray(row.visible_pillars) || !row.visible_pillars.length ||
        row.visible_pillars.some((p: unknown) => !validPillar(p) || p === "day") ||
        new Set(row.visible_pillars).size !== row.visible_pillars.length) return null;
    const hidden = index.get(row.hidden_pillar), key = row.hidden_pillar + ":" + row.hidden_stem;
    if (seen.has(key) || hidden.branch.value !== row.branch ||
        !hidden.branch.hidden_stems.some((h: any) => h?.stem === row.hidden_stem) ||
        row.visible_pillars.some((p: Pillar) => index.get(p).stem.value !== row.hidden_stem)) return null;
    seen.add(key);
  }
  return relation.positions;
}

export function BaziHiddenVisibility({ rows }: { rows: BaziHiddenVisibilityRow[] | null }) {
  if (rows === null) return <p className="bazi-hidden-missing" role="status">本次未返回完整、对应四柱的藏干显现位置，不补算关系。</p>;
  return <details className="bazi-hidden-visibility" data-testid="bazi-hidden-visibility">
    <summary>藏干同字显现定位 · {rows.length} 处</summary>
    <p>藏干与年、月、时干同字显现的位置；只列本次后端返回的关系。日干是日主参照，不参与本项。</p>
    {rows.length > 0 ? <table aria-label="藏干与天干同字显现关系" className="bazi-hidden-matrix">
      <thead><tr><th scope="col">藏干来源</th>{order.map(p=><th scope="col" key={p}>{name[p]}<br/>天干</th>)}</tr></thead>
      <tbody>{rows.map(r=><tr key={r.hidden_pillar+":"+r.hidden_stem} data-hidden-pillar={r.hidden_pillar} data-hidden-stem={r.hidden_stem}>
        <th scope="row">{name[r.hidden_pillar]}<br/>{r.branch}藏{r.hidden_stem}</th>
        {order.map(p=><td key={p} data-visible-pillar={p} data-state={p==="day"?"excluded":r.visible_pillars.includes(p)?"present":"not-listed"}>
          {p==="day"?"不参与":r.visible_pillars.includes(p)?<strong>显{r.hidden_stem}</strong>:"未列"}
        </td>)}
      </tr>)}</tbody>
    </table> : <p role="status">本次已返回显现位置清单，未列任何位置。</p>}
    <small>未列只表示本次关系行未列此柱，不等于无效。显现不等于得势、司令、成格或取用，不判断旺衰喜忌。</small>
  </details>;
}
