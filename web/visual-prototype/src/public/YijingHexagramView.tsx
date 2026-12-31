import "./yijing-hexagram-view.css";

const positions = ["初爻", "二爻", "三爻", "四爻", "五爻", "上爻"] as const;
const keys = ["original", "change", "opposite", "inverse", "nuclear"] as const;
const names = { original: "本卦", change: "变卦", opposite: "错卦", inverse: "综卦", nuclear: "互卦" } as const;
type HexKey = typeof keys[number];
type Hex = { number: number; name: string; binary: string; lower: string; upper: string };
const isBits = (x: unknown): x is string => typeof x === "string" && /^[01]{6}$/.test(x);
const isText = (x: unknown): x is string => typeof x === "string" && !!x.trim();
function readHex(x: unknown): Hex | null {
  if (!x || typeof x !== "object") return null;
  const { number, name, binary, lower, upper } = x as Record<string, unknown>;
  if (typeof number !== "number" || !Number.isInteger(number) || number < 1 || number > 64 || !isText(name) || !isBits(binary) || !isText(lower) || !isText(upper)) return null;
  return { number, name, binary, lower, upper };
}

/** Render only returned binary lines. The registered convention is bottom-to-top;
 * the displayed top row is line six. No client-side transformation or name lookup. */
export function YijingHexagramView({ chart, variant, bits, moving, chartAnchorId }: {
  chart: Record<string, unknown>; variant: string; bits: string; moving: number[]; chartAnchorId?: string;
}) {
  const data = Object.fromEntries(keys.map(key => [key, readHex(chart?.[key])])) as Record<HexKey, Hex | null>;
  const original = data.original, change = data.change;
  let unavailable = "";
  if (variant !== "bottom-up-six-lines-v1" || !isBits(bits) || !original || original.binary !== bits ||
      !Array.isArray(moving) || moving.some(n => !Number.isInteger(n) || n < 1 || n > 6) || new Set(moving).size !== moving.length) {
    unavailable = "本次返回的本卦或计算口径无法与提交资料核对，暂不绘制卦象图。";
  }
  // Compare corresponding *returned* lines with submitted positions to detect
  // a mismatched response. Never generate the changed or any derived hexagram.
  if (!unavailable && original && change && positions.some((_, i) => (original.binary[i] !== change.binary[i]) !== moving.includes(i + 1))) {
    unavailable = "本次返回的本卦、变卦爻形差异与提交动爻不一致，暂不绘制卦象图。";
  }
  function card(key: HexKey) {
    const hex = data[key], paired = !!change && (key === "original" || key === "change");
    return <article className="yj-hex-card" data-hex={key} key={key} aria-label={names[key]}>
      <h4>{names[key]}</h4>
      {!hex ? <p className="yj-hex-missing" role="note">本次未返回完整可核验卦象，暂不绘制。</p> : <>
        <p className="yj-hex-name">{hex.name}<small>第{hex.number}卦</small></p>
        <div className="yj-hex-lines" role="img" aria-label={`${names[key]}六爻，自下而上：${positions.map((p,i) => `${p}${hex.binary[i] === "1" ? "阳" : "阴"}${paired && moving.includes(i+1) ? "（动）" : ""}`).join("、")}`}>
          {[5,4,3,2,1,0].map(i => <div className={"yj-hex-line " + (hex.binary[i] === "1" ? "yj-yang" : "yj-yin") + (i === 3 ? " yj-upper-end" : "")} key={i} data-line={i+1} data-bit={hex.binary[i]} aria-hidden="true">
            <span className="yj-hex-position">{positions[i].slice(0,1)}</span>
            <span className="yj-hex-ink"><i />{hex.binary[i] === "0" && <i />}</span>
            <span className="yj-hex-moving">{paired && moving.includes(i + 1) ? "动" : ""}</span>
          </div>)}
        </div>
        <p className="yj-hex-trigrams">上卦 {hex.upper} · 下卦 {hex.lower}</p>
      </>}
    </article>;
  }
  return <figure className="yijing-hexagram-view" aria-label="本次返回的卦象图" id={chartAnchorId} data-professional-chart-target={chartAnchorId ? "true" : undefined} tabIndex={chartAnchorId ? -1 : undefined}>
    <figcaption>本次卦象图 <small>六爻自下而上：初爻在下，上爻在上</small></figcaption>
    {unavailable ? <p role="note">{unavailable}</p> : <>
      <div className="yj-hex-pair">{card("original")}{card("change")}</div>
      <p className="yj-hex-legend">实线为阳，断线为阴。{change ? (moving.length ? "“动”标示已核对的本次动爻位置。" : "本次无动爻。") : "变卦资料缺失，暂不标示动爻。"}</p>
      <div className="yj-hex-related">{keys.slice(2).map(card)}</div>
      <p className="yj-hex-legend">只转绘服务返回的五卦结构；不作吉凶、应期或占断选择。</p>
    </>}
  </figure>;
}
