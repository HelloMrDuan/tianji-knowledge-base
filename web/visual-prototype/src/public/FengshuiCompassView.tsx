import { formatSector, MOUNTAINS } from "./fengshuiPublic";
import "./fengshui-compass-view.css";

type Sector = { mountain: string; start: number; end: number; center: number; wrap: boolean };
function angle(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value < 360;
}
function sector(value: unknown, mountain: unknown): Sector | null {
  if (!value || typeof value !== "object" || typeof mountain !== "string" || !MOUNTAINS.includes(mountain)) return null;
  const { mountain: name, start_degrees: start, end_degrees: end, center_degrees: center, wraps_zero: wrap } = value as Record<string, unknown>;
  // Validate the returned 15° sector geometry, never assign a mountain from a degree.
  if (name !== mountain || !angle(start) || !angle(end) || !angle(center) || typeof wrap !== "boolean" ||
      start !== (center + 352.5) % 360 || end !== (center + 7.5) % 360 || wrap !== (start > end)) return null;
  return { mountain, start, end, center, wrap };
}
function contains(row: Sector, degrees: number) {
  return row.wrap ? degrees >= row.start || degrees < row.end : degrees >= row.start && degrees < row.end;
}
function readFacts(chart: Record<string, unknown>) {
  const degrees = chart.degrees;
  const own = sector(chart.sector, chart.mountain);
  const other = sector(chart.opposite_sector, chart.opposite);
  if (!angle(degrees) || !own || !other || own.mountain === other.mountain || !contains(own, degrees) ||
      other.center !== (own.center + 180) % 360 || !contains(other, (degrees + 180) % 360)) return null;
  return { degrees, own, other };
}

const origin = 150;
const point = (degrees: number, radius: number): [number, number] => {
  const radians = degrees * Math.PI / 180;
  return [origin + radius * Math.sin(radians), origin - radius * Math.cos(radians)];
};
function sectorPath(row: Sector) {
  const a = point(row.start, 104), b = point(row.end, 104);
  const c = point(row.end, 54), d = point(row.start, 54);
  return `M ${a.join(" ")} A 104 104 0 0 1 ${b.join(" ")} L ${c.join(" ")} A 54 54 0 0 0 ${d.join(" ")} Z`;
}

/** Only redraws the two returned, checked sectors. No client-side mountain assignment. */
export function FengshuiCompassView({ chart }: { chart: Record<string, unknown> }) {
  const facts = readFacts(chart);
  if (!facts) return <p className="fengshui-compass-unavailable" role="note">方位图暂不可绘制：本次返回的角度或扇区边界缺失、互相不符，请以完整返回资料为准。</p>;
  const { own, other, degrees } = facts;
  const tip = point(degrees, 84);
  const left = point(degrees - 5, 70);
  const right = point(degrees + 5, 70);
  const names = [{ angle: 0, txt: "北 0°" }, { angle: 90, txt: "东 90°" }, { angle: 180, txt: "南 180°" }, { angle: 270, txt: "西 270°" }];
  return <figure className="fengshui-compass-view" aria-label="本次返回的二十四山测向方位图">
    <figcaption className="fengshui-compass-title">本次测向图 <small>北 0° · 顺时针增大</small></figcaption>
    <div className="fengshui-compass-layout">
      <svg className="fengshui-compass-svg" viewBox="0 0 300 300" aria-hidden="true" focusable="false">
        <circle cx={origin} cy={origin} r="108" className="compass-outline" />
        <circle cx={origin} cy={origin} r="51" className="compass-guide" />
        {names.map(({angle, txt}) => {
          const [x,y] = point(angle, 126); const [x1,y1] = point(angle, 96); const [x2,y2] = point(angle, 112);
          return <g key={angle}><line x1={x1} y1={y1} x2={x2} y2={y2} className="compass-guide" />
            <text x={x} y={y} dominantBaseline="central" textAnchor="middle" className="compass-cardinal">{txt}</text></g>;
        })}
        <path d={sectorPath(other)} className="compass-opposite" data-sector="opposite" />
        <path d={sectorPath(own)} className="compass-own" data-sector="own" />
        <line x1={origin} y1={origin} x2={tip[0]} y2={tip[1]} className="compass-measurement" />
        <polygon points={[tip,left,right].map(p => p.join(",")).join(" ")} className="compass-arrow" data-angle={degrees} />
        <circle cx={origin} cy={origin} r="4" className="compass-arrow" />
      </svg>
      <div className="fengshui-compass-legend">
        <p><span className="compass-key compass-key-angle" aria-hidden="true">↑</span><span>定位角度 <strong>{degrees}°</strong></span></p>
        <p><span className="compass-key compass-key-own" aria-hidden="true">■</span><span>本向 <strong>{own.mountain}</strong><small>{formatSector(chart.sector)}</small></span></p>
        <p><span className="compass-key compass-key-opposite" aria-hidden="true">□</span><span>对向 <strong>{other.mountain}</strong><small>{formatSector(chart.opposite_sector)}</small></span></p>
      </div>
    </div>
    <p className="fengshui-compass-note">仅转绘本次返回的两个扇区；其余方位未标注，不表示吉凶。扇区含起点、不含终点。按山名查阅显示返回的中心角；图示不是设备电子罗盘。</p>
  </figure>;
}
