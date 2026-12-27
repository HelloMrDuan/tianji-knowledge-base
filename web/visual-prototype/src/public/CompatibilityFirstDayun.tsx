/** 双人首运只转述本次已审定合盘响应；不定位当前运，也不补算流年、流月。 */
export type CompatDayunMethod = "sanming" | "shenfeng";

export const compatDayunMethodLabels: Record<CompatDayunMethod, string> = {
  sanming: "三命口径",
  shenfeng: "神峰口径",
};

type Row = Record<string, unknown>;
const object = (value: unknown): Row | null =>
  value !== null && typeof value === "object" && !Array.isArray(value) ? value as Row : null;

type FirstDayunReadout =
  | { status: "not_available" | "not_provided" | "unresolved" | "unverified"; message: string }
  | {
      status: "first";
      ganzhi: string;
      tenGod: string | null;
      direction: string | null;
      interval: { earliest: string; latest: string; upperIncluded: boolean } | null;
    };

const text = (value: unknown) => typeof value === "string" && value.trim() ? value : null;
const ganZhi = /^[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]$/;
const isoInstant = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

/** Select the explicitly identified first entry, never index zero of an
 * unverified list. The server's exact range and upper-inclusion flag
 * are copied; missing/malformed dates don't become an inferred endpoint. */
export function readCompatFirstDayun(facts: unknown, side: "a" | "b", method: CompatDayunMethod): FirstDayunReadout {
  const scope = object(facts);
  const person = object(scope?.["person_" + side]);
  if (!scope || scope.periods_opened !== "first_only" || !person) {
    return { status: "not_provided", message: "本次未提供该方首运呈现。" };
  }
  if (person.status === "not_available" && !person.methods) {
    return { status: "not_available", message: "未选择传统大运口径，本次未计算。" };
  }
  if (person.status === "not_provided" && !person.methods) {
    return { status: "not_provided", message: "本次未提供该方首运呈现。" };
  }
  const view = object(object(person.methods)?.[method]);
  if (!view || view.method !== method) {
    return { status: "unverified", message: "本口径首运未能核验。" };
  }
  if ((person.status === "presented" || person.status === "unresolved") && view.status === "unresolved") {
    return { status: "unresolved", message: "交运时间暂不可判。不以近似值填充。" };
  }
  const firstEntries = Array.isArray(view.entries) ? view.entries.filter(e => object(e)?.period_index === 1) : [];
  const entry = firstEntries.length === 1 ? object(firstEntries[0]) : null;
  if (person.status !== "presented" || view.status !== "converted" ||
      !entry || typeof entry.ganzhi !== "string" || !ganZhi.test(entry.ganzhi)) {
    return { status: "unverified", message: "本口径首运未能核验。" };
  }
  const value = object(entry.start_interval);
  const earliest = text(value?.earliest), latest = text(value?.latest);
  // Date parsing only validates/display guards. It never formats a new
  // date or calculates an age, period, or interaction.
  const interval = entry.state === "interval" && earliest && latest &&
    isoInstant.test(earliest) && isoInstant.test(latest) &&
    Number.isFinite(Date.parse(earliest)) && Number.isFinite(Date.parse(latest)) &&
    Date.parse(earliest) <= Date.parse(latest) && typeof value?.max_inclusive === "boolean"
      ? { earliest, latest, upperIncluded: value.max_inclusive } : null;
  const direction = object(view.direction);
  const directionLabel = direction?.value === "forward" && direction.label === "顺行" ? "顺行"
    : direction?.value === "backward" && direction.label === "逆行" ? "逆行" : null;
  return {
    status: "first",
    ganzhi: entry.ganzhi,
    tenGod: text(entry.ten_god_relative_to_natal_day_stem),
    direction: directionLabel,
    interval,
  };
}

export function CompatFirstDayunReadout({ data }: { data: FirstDayunReadout }) {
  if (data.status !== "first") return <p className="compat-first-dayun-status" data-dayun-state={data.status}>{data.message}</p>;
  return (
    <div className="compat-first-dayun-readout" data-dayun-state="first">
      <p className="compat-first-dayun-value"><strong data-dayun-ganzhi>第 1 运 {data.ganzhi}</strong>
        {data.direction && <span>{data.direction}</span>}{data.tenGod && <span>{data.tenGod}</span>}
      </p>
      {data.interval ? (
        <div className="compat-first-dayun-interval" aria-label="首运交运区间">
          <small>交运区间</small>
          <span>{data.interval.earliest}</span>
          <span>至 {data.interval.latest}</span>
          <small>{data.interval.upperIncluded ? "（含上限）" : "（不含上限）"}</small>
        </div>
      ) : <p className="compat-first-dayun-status">交运区间未能核验，不填近似值。</p>}
    </div>
  );
}

export function CompatibilityFirstDayunOverview({
  facts, names, method, onMethod,
}: {
  facts: unknown;
  names: { a: string; b: string };
  method: CompatDayunMethod;
  onMethod: (method: CompatDayunMethod) => void;
}) {
  function openDetails() {
    const section = document.getElementById("compat-dayun");
    const details = section?.closest("details");
    const summary = details?.querySelector<HTMLElement>(":scope > summary");
    if (!section || !details || !summary) return;
    details.open = true;
    summary.focus({ preventScroll: true });
    details.scrollIntoView({ block: "start", behavior: "instant" });
  }
  return (
    <section className="compat-first-dayun-overview" aria-label="双方首运概览" data-testid="compat-first-dayun-overview" data-report-section="双方首运概览">
      <span className="eyebrow">双方并列 · 只读本次排盘</span>
      <h2>双方首运概览</h2>
      <p className="compat-first-dayun-scope">这里只显示第 1 运及交运区间，不定位当下所处大运，不展开流年或流月。</p>
      <div className="compat-first-dayun-methods" role="group" aria-label="首运比较口径">
        {(["sanming", "shenfeng"] as const).map(value => (
          <button key={value} type="button" aria-pressed={method === value} onClick={() => onMethod(value)}>{compatDayunMethodLabels[value]}</button>
        ))}
      </div>
      <div className="compat-first-dayun-people">
        {(["a", "b"] as const).map(side => (
          <article key={side} data-dayun-person={side}>
            <h3><small>{side === "a" ? "甲方" : "乙方"}</small>{names[side]}</h3>
            <CompatFirstDayunReadout data={readCompatFirstDayun(facts, side, method)} />
          </article>
        ))}
      </div>
      <button type="button" className="compat-first-dayun-details" onClick={openDetails} aria-controls="compat-dayun">查看双方首运详解</button>
    </section>
  );
}
