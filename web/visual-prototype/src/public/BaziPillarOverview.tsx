import "./bazi-pillar-overview.css";

const order = ["year", "month", "day", "hour"] as const;
type Pillar = typeof order[number];
const pillarLabels: Record<Pillar,string> = {year:"年柱",month:"月柱",day:"日柱",hour:"时柱"};
function provided(value: unknown): string {
  return typeof value==="string"&&value.trim()?value:"—";
}
// An index of the same standard chart facts already used by the full
// four-pillar cards below. No calendar derivation, rule lookup, or
// supplementation of omitted fields happens here.
export function BaziPillarOverview({pillars}:{pillars:unknown}) {
  const records=Array.isArray(pillars)?pillars:[];
  const rows=order.map(name=>{
    const matches=records.filter(row=>row?.name===name);
    return {name,pillar:matches.length===1?matches[0]:null};
  });
  return <div className="bazi-pillar-overview">
    <div className="bazi-pillar-overview-heading"><strong>四柱速览</strong><span>标准排盘 · 日柱高亮仅定位</span></div>
    <table aria-label="四柱基础速览" className="bazi-pillar-overview-table">
      <thead><tr><th scope="col">位置</th>{rows.map(({name,pillar})=><th key={name} scope="col" className={name==="day"?"overview-day":""}><span>{pillarLabels[name]}</span><b>{provided(pillar?.ganzhi)}</b></th>)}</tr></thead>
      <tbody>
        <tr><th scope="row">天干</th>{rows.map(({name,pillar})=><td key={name} data-pillar={name} data-fact="stem" className={name==="day"?"overview-day":""}>{provided(pillar?.stem?.value)}</td>)}</tr>
        <tr><th scope="row">十神</th>{rows.map(({name,pillar})=><td key={name} data-pillar={name} data-fact="ten-god" className={name==="day"?"overview-day":""}>{provided(pillar?.stem?.ten_god)}</td>)}</tr>
        <tr><th scope="row">地支</th>{rows.map(({name,pillar})=><td key={name} data-pillar={name} data-fact="branch" className={name==="day"?"overview-day":""}>{provided(pillar?.branch?.value)}</td>)}</tr>
        <tr><th scope="row">藏干</th>{rows.map(({name,pillar})=>{
          const hidden=pillar?.branch?.hidden_stems;
          return <td key={name} data-pillar={name} data-fact="hidden" className={name==="day"?"overview-day":""}>
            {Array.isArray(hidden)&&hidden.length>0?hidden.map((item: any,i: number)=><span className="overview-hidden-pair" key={i}><b>{provided(item?.stem)}</b><span>{provided(item?.ten_god)}</span></span>):<span>{Array.isArray(hidden)?"未列藏干":"—"}</span>}
          </td>;
        })}</tr>
      </tbody>
    </table>
    <small className="bazi-pillar-overview-note">— 表示本次未提供的字段；详细四柱仍见后面的命盘概览。仅陈列结构，不作吉凶判断。</small>
  </div>;
}
