import { ProfessionalTimeNavigation } from "./ProfessionalTimeNavigation";
import { professionalReportStatus } from "./professionalReportStatus";
import { LiurenMonthGeneralCulture } from "./LiurenMonthGeneralCulture";
import { LiurenPlateExplorer } from "./LiurenPlateExplorer";
import { QimenPalaceExplorer } from "./QimenPalaceExplorer";
import { ZiweiPalaceExplorer } from "./ZiweiPalaceExplorer";
import { YijingClassicalExcerpts } from "./YijingClassicalExcerpts";
import { YijingHexagramView } from "./YijingHexagramView";
import { compassQuery, formatSector, type FengshuiInput } from "./fengshuiPublic";
import { FengshuiCompassView } from "./FengshuiCompassView";
import { useEffect, useState } from "react";
import { Icon } from "../shared/Icon";
import { Link, useSearch } from "../shared/router";
import {
  Diagram,
  TOOL_CORE_EXPLAIN,
  ziweiCalendarText,
  hexText,
  lessonText,
  ResultWarnings,
} from "./DomainHomePage";
import { YIJING_HEXAGRAM_BITS, type DomainPage } from "./domainPages";
import {
  ApiError,
  executeFengshui,
  executeLiuren,
  executeQimen,
  executeYijing,
  executeZiwei,
} from "./api";
import type { ExecuteResponse } from "./api";
import {
  CoreInterpretation,
  DualLayer,
  DualLayerToggle,
  EvidenceSection,
  ProfessionalSection,
  TechnicalOnly,
} from "./DualLayer";
import "./pages.css";

const CURRENT_CHART_ANCHOR = "professional-current-chart";

// Only exact registered domain/variant pairs have a reader-facing name.
// This is presentation metadata, not a fallback rule or a calculation.
const PROFESSIONAL_METHODS: Record<string, readonly [string, string]> = {
  yijing: ["bottom-up-six-lines-v1", "周易六爻卦象结构（自下而上）"],
  liuren: ["daquan-nine-methods-lodged-stems-v1", "大六壬九宗门取传口径"],
  ziwei: ["quanshu-lunar-iztro-mutagen-v1", "紫微斗数农历安星口径"],
  qimen: ["qfdk-exact-term-midnight-v2", "奇门时家转盘（节气、午夜换日）"],
  fengshui: ["compass-half-open-explicit-epoch-v1", "二十四山方位扇区口径"],
};

function methodName(domain: string, variant: string): string {
  const item = PROFESSIONAL_METHODS[domain];
  return item?.[0] === variant ? item[1] : "服务返回口径（未登记名称）";
}

const resultSections: Record<string, [string, string[]]> = {
  bazi: ["四柱关系", ["四柱与藏干", "五行分布", "十神关系", "起运口径"]],
  qimen: [
    "九宫盘层",
    ["地盘与天盘", "星盘与门盘", "神盘", "值符与值使", "日时干支与范围"],
  ],
  ziwei: [
    "十二宫星曜",
    ["命宫与身宫", "十二宫", "主星与辅星", "四化版本", "排盘历法", "大限口径"],
  ],
  liuren: ["四课三传", ["天地盘", "四课", "三传", "贵人与天将"]],
  yijing: ["卦爻结构", ["本卦与上下卦", "爻位", "错卦与综卦", "互卦与变卦"]],
  fengshui: ["方位定位", ["测量角度", "坐向关系", "二十四山", "扇区边界"]],
};
export function ResultTemplatePage({ page }: { page: DomainPage }) {
  const search = useSearch();
  // A browser history jump may skip the entry form and land on a different
  // query of this same result route. Reset all result/preview/error state and
  // cancel the prior response via the existing effect cleanup.
  return <ResultContent key={page.id + search} page={page} query={search} />;
}
function ResultContent({ page, query }: { page: DomainPage; query: string }) {
  const [state, setState] = useState("empty");
  const [title, fields] = resultSections[page.id];
  // B012: 周易 / 六壬结果页在带参数时进入真实模式：据 URL 参数向真实
  // 后端请求计算并渲染；无参数时为诚实空态，失败时为诚实失败态，
  // 绝不把门禁拒绝或空态包装成已计算，也绝不编造吉凶结论。
  // B014: 紫微 / 奇门 / 风水结果页同样接通。
  const connected =
    page.id === "yijing" ||
    page.id === "liuren" ||
    page.id === "ziwei" ||
    page.id === "qimen" ||
    page.id === "fengshui";
  const search = connected ? new URLSearchParams(query) : null;
  let yijingInput: { bits: string; changing_lines: number[] } | null = null;
  let liurenInput: { value: string } | null = null;
  let ziweiInput: { value: string; year_boundary: "lunar-new-year" } | null =
    null;
  let qimenInput: { value: string } | null = null;
  let fengshuiInput: FengshuiInput | null = null;
  let paramError = "";
  // A professional result link must identify a single request, not select
  // the first value from an ambiguous or silently ignored parameter.
  const unknownQueryKey = (allowed: string[]) =>
    search !== null && [...search.keys()].some(key => !allowed.includes(key));
  if (page.id === "yijing" && search) {
    const bits = search.get("bits") || "";
    const changingRaw = search.get("changing_lines") || "";
    const tokens = changingRaw === "" ? [] : changingRaw.split(",");
    if (unknownQueryKey(["bits", "changing_lines"]) || !/^[01]{6}$/.test(bits) || search.getAll("bits").length !== 1) {
      paramError = "卦象参数不完整，请返回录入页重新提交。";
    } else if (search.getAll("changing_lines").length > 1 ||
               tokens.some(n => !/^[1-6]$/.test(n)) ||
               new Set(tokens).size !== tokens.length) {
      // Reject the whole invalid mask rather than silently calculate a different one.
      paramError = "动爻参数无效：须为不重复的初爻至上爻，请返回录入页重新提交。";
    } else {
      yijingInput = { bits, changing_lines: tokens.map(Number).sort((a, b) => a - b) };
    }
  }
  if (page.id === "liuren" && search) {
    const value = search.get("value") || "";
    if (!value.trim() || search.getAll("value").length !== 1 || unknownQueryKey(["value"])) {
      paramError = "占时参数不完整或存在歧义，请返回录入页重新提交。";
    } else {
      liurenInput = { value };
    }
  }
  if (page.id === "ziwei" && search) {
    const value = search.get("value") || "";
    if (!value.trim() || search.getAll("value").length !== 1 || search.getAll("year_boundary").length !== 1 ||
        unknownQueryKey(["value", "year_boundary"]) || search.get("year_boundary") !== "lunar-new-year") {
      paramError = "安星参数不完整或存在歧义，请返回录入页重新提交。";
    } else {
      ziweiInput = { value, year_boundary: "lunar-new-year" };
    }
  }
  if (page.id === "qimen" && search) {
    const value = search.get("value") || "";
    if (!value.trim() || search.getAll("value").length !== 1 || unknownQueryKey(["value"])) {
      paramError = "占时参数不完整或存在歧义，请返回录入页重新提交。";
    } else {
      qimenInput = { value };
    }
  }
  if (page.id === "fengshui" && search) {
    fengshuiInput = compassQuery(search);
    if (!fengshuiInput) paramError = "请仅提供一个有效角度或山名，返回录入页重新提交。";
  }
  const realMode =
    connected &&
    (yijingInput !== null ||
      liurenInput !== null ||
      ziweiInput !== null ||
      qimenInput !== null ||
      fengshuiInput !== null);
  // An explicitly requested detail must not look like an interactive design
  // preview if its parameters are incomplete, or while a request is pending.
  const detailMode = connected && query.length > 0;
  const previewMode = !detailMode;
  const [result, setResult] = useState<ExecuteResponse | null>(null);
  const [fetchError, setFetchError] = useState(paramError);
  useEffect(() => {
    if (!realMode) return;
    let cancelled = false;
    const request = yijingInput
      ? executeYijing(yijingInput)
      : liurenInput
        ? executeLiuren(liurenInput)
        : ziweiInput
          ? executeZiwei(ziweiInput)
          : qimenInput
            ? executeQimen(qimenInput)
            : executeFengshui(fengshuiInput as FengshuiInput);
    request
      .then((data) => {
        if (!cancelled) setResult(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setResult(null);
          setFetchError(
            err instanceof ApiError
              ? err.message
              : "计算请求失败，请稍后重试。",
          );
        }
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Describe the very same parsed input used by the execute request. Never
  // derive an additional chart or echo an arbitrary QR/query string as a date.
  // An actual timestamp retains its timezone offset; lunar Ziwei data here is
  // the converted solar input, not a new assertion about the birth calendar.
  const submitted: Array<[string, string]> = [];
  let submittedOffset = "待核对";
  const lineLabels = ["初爻", "二爻", "三爻", "四爻", "五爻", "上爻"];
  if (yijingInput) {
    submitted.push(["所选本卦", Object.entries(YIJING_HEXAGRAM_BITS).find(([, bits]) => bits === yijingInput!.bits)?.[0] || "—"]);
    submitted.push(["动爻（初爻至上爻）", yijingInput.changing_lines.map(n => lineLabels[n - 1]).join("、") || "无动爻"]);
  } else if (ziweiInput || qimenInput || liurenInput) {
    const value = (ziweiInput || qimenInput || liurenInput)!.value;
    // Valid ISO datetime syntax only. A direct malformed URL is sent to the
    // existing backend validation, never echoed into the user-facing summary.
    const readable = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:[+-]\d{2}:\d{2}|Z)$/.test(value);
    submitted.push([ziweiInput ? "公历提交时刻" : "提交占时", readable ? value.replace("T", " ") : "时间格式待核对"]);
    if (readable) submittedOffset = value.endsWith("Z") ? "UTC+00:00" : `UTC${value.slice(-6)}`;
    if (ziweiInput) submitted.push(["年界", "春节安星年"]);
  } else if (fengshuiInput) {
    submitted.push("degrees" in fengshuiInput ? ["提交测量角度", `${fengshuiInput.degrees}°`] : ["所选山名", fengshuiInput.mountain]);
  }
  const statusText = result ? "已计算" : detailMode && fetchError ? (realMode ? "计算失败" : "资料无效") : realMode ? "计算中" : "尚未提交";
  // 真实模式下的字段槽位：只填后端实际返回的结构；贵人与天将一栏
  // 填后端返回的限界声明本身，绝不虚构天将排布。
  function slotValue(field: string): string {
    if (!result) return "";
    const chart = result.chart;
    if (page.id === "yijing") {
      if (field === "本卦与上下卦") return hexText(chart.original);
      if (field === "爻位") {
        const labels = ["初爻", "二爻", "三爻", "四爻", "五爻", "上爻"];
        return yijingInput?.changing_lines.length
          ? `动爻：${yijingInput.changing_lines.map(n => labels[n - 1]).join("、")} · 变卦 ${hexText(chart.change)}`
          : "全卦，无变爻";
      }
      if (field === "错卦与综卦")
        return `错卦 ${hexText(chart.opposite)} · 综卦 ${hexText(chart.inverse)}`;
      if (field === "互卦与变卦")
        return `互卦 ${hexText(chart.nuclear)} · 变卦 ${hexText(chart.change)}`;
      return "";
    }
    if (page.id === "ziwei") {
      if (field === "命宫与身宫")
        return `命宫 ${chart.life_palace || "—"} · 身宫 ${chart.body_palace || "—"} · 命宫干支 ${chart.life_ganzhi || "—"} · ${chart.bureau ? `${chart.bureau.element}${chart.bureau.number}局` : "—"}`;
      if (field === "十二宫")
        return chart.palaces
          ? Object.entries(chart.palaces)
              .map(([palace, branch]) => `${palace}→${branch}`)
              .join(" · ")
          : "";
      if (field === "主星与辅星") {
        const major = chart.major_stars
          ? Object.entries(chart.major_stars)
              .map(([star, branch]) => `${star}→${branch}`)
              .join(" · ")
          : "";
        const aux = chart.auxiliary_stars
          ? Object.entries(chart.auxiliary_stars)
              .map(([star, branch]) => `${star}→${branch}`)
              .join(" · ")
          : "";
        return `主星 ${major}；辅星 ${aux}；辅星口径 ${chart.auxiliary_variant || "—"}`;
      }
      if (field === "排盘历法") return ziweiCalendarText(result.calendar);
      if (field === "四化版本") {
        const four = chart.four_transformations
          ? Object.entries(chart.four_transformations)
              .map(([kind, star]) => `${kind}→${star}`)
              .join(" · ")
          : "";
        return `${chart.mutagen_variant || "—"} · ${four}；${chart.mutagen_evidence || ""}`;
      }
      if (field === "大限口径") return chart.input_scope || "";
      return "";
    }
    if (page.id === "qimen") {
      if (field === "地盘与天盘") {
        const earth = chart.earth_plate
          ? Object.entries(chart.earth_plate)
              .map(([palace, stem]) => `${palace}→${stem}`)
              .join(" · ")
          : "";
        const sky = chart.sky_plate
          ? Object.entries(chart.sky_plate)
              .map(([palace, stem]) => `${palace}→${stem}`)
              .join(" · ")
          : "";
        return `${chart.dun || "—"} · 第${chart.bureau || "—"}局 · ${chart.yuan || "—"} · 节气 ${chart.calendar?.solar_term || "—"}；地盘 ${earth}；天盘 ${sky}`;
      }
      if (field === "星盘与门盘") {
        const stars = chart.star_positions
          ? Object.entries(chart.star_positions)
              .map(([star, palace]) => `${star}→${palace}`)
              .join(" · ")
          : "";
        const doors = chart.door_positions
          ? Object.entries(chart.door_positions)
              .map(([door, palace]) => `${door}→${palace}`)
              .join(" · ")
          : "";
        return `星 ${stars}；门 ${doors}`;
      }
      if (field === "神盘")
        return chart.deity_positions
          ? Object.entries(chart.deity_positions)
              .map(([deity, palace]) => `${deity}→${palace}`)
              .join(" · ")
          : "";
      if (field === "值符与值使")
        return `值符 ${(chart.chief_star?.names || []).join(" / ") || "—"}（${chart.chief_star?.palace || "—"}宫） · 值使 ${chart.chief_door?.name || "—"}（${chart.chief_door?.palace || "—"}宫）；${chart.center_star_policy || ""}`;
      if (field === "日时干支与范围")
        return `日干支 ${chart.day_ganzhi || "—"} · 时干支 ${chart.hour_ganzhi || "—"} · 符头地支 ${chart.futou_branch || "—"}；${chart.scope || ""}`;
      return "";
    }
    if (page.id === "fengshui") {
      if (field === "测量角度") return `${chart.degrees ?? "—"}°`;
      if (field === "坐向关系")
        return `对向 ${chart.opposite || "—"} · 卦 ${chart.trigram || "—"}（${chart.trigram_element || "—"}）`;
      if (field === "二十四山")
        return `${chart.mountain || "—"}（${chart.mountain_element || "—"}）`;
      if (field === "扇区边界")
        return `本向 ${chart.mountain || "—"}：${formatSector(chart.sector)}；对向 ${chart.opposite || "—"}：${formatSector(chart.opposite_sector)}。左闭右开；绝对元运未接入生产。`;
      return "";
    }
    if (field === "天地盘")
      return chart.sky_plate
        ? Object.entries(chart.sky_plate)
            .map(([earth, sky]) => `${earth}→${sky}`)
            .join(" · ")
        : "";
    if (field === "四课")
      return (chart.four_lessons || [])
        .map(
          (lesson: Record<string, unknown>, i: number) =>
            `${["一", "二", "三", "四"][i]}课 ${lessonText(lesson)}`,
        )
        .join(" · ");
    if (field === "三传")
      return `${chart.method || ""} · 初传 ${chart.transmissions?.[0] || "—"} · 中传 ${chart.transmissions?.[1] || "—"} · 末传 ${chart.transmissions?.[2] || "—"}`;
    if (field === "贵人与天将")
      return (chart.limitations || []).join("；") || "天将未实现";
    return "";
  }
  // TJ-031.22：真实结果的核心解读标题与白话说明，只组合后端已返回的
  // 字段，不推断、不编造；与下方分栏展示的同一份字段保持一致。
  function coreHeadline(): string {
    if (!result) return "";
    if (page.id === "yijing") return `本卦 ${hexText(result.chart.original)}`;
    if (page.id === "liuren")
      return `月将 ${result.chart.month_general?.name || "—"}（${result.chart.month_general?.branch || "—"}） · 取传 ${result.chart.method || "—"} · 初传 ${result.chart.transmissions?.[0] || "—"} · 中传 ${result.chart.transmissions?.[1] || "—"} · 末传 ${result.chart.transmissions?.[2] || "—"}`;
    if (page.id === "ziwei")
      return `命宫 ${result.chart.life_palace || "—"} · 身宫 ${result.chart.body_palace || "—"} · ${result.chart.bureau ? `${result.chart.bureau.element}${result.chart.bureau.number}局` : "—"}`;
    if (page.id === "qimen")
      return `${result.chart.dun || "—"}第${result.chart.bureau || "—"}局 · 值符 ${(result.chart.chief_star?.names || []).join(" / ") || "—"} · 值使 ${result.chart.chief_door?.name || "—"}`;
    return `${result.chart.degrees ?? "—"}° · ${result.chart.mountain || "—"}（${result.chart.mountain_element || "—"}） · 对向 ${result.chart.opposite || "—"}`;
  }
  // 核心标题只承载真实关键字段。固定白话解释与本次返回的范围、
  // 限制分开排版，避免把证据边界连成一长段。
  function coreBody(): string {
    if (!result) return "";
    return TOOL_CORE_EXPLAIN[page.id] || "";
  }
  // Preserve all real response limitations verbatim, including the separate
  // Liuren chart limitations; identical text is shown once, never paraphrased.
  const resultLimitations = result ? [...new Set([
    ...(page.id === "yijing" ? ["仅卦象结构，不作吉凶推断。"] : []),
    ...(result.limitations || []),
    ...(page.id === "liuren" && Array.isArray(result.chart.limitations)
      ? result.chart.limitations.filter((v: unknown): v is string => typeof v === "string") : []),
  ])] : [];
  return (
    <div className={"template-result" + (detailMode ? " template-result--detail" : "")}>
      <div className="breadcrumb">
        <Link href={"/" + page.id}>{page.name}</Link>
        <Icon name="chevron" size={12} />
        <span>{detailMode ? "排盘结果" : "结果页设计"}</span>
      </div>
      <header className="domain-heading">
        <div className="domain-seal">{page.glyph}</div>
        <div>
          <span className="eyebrow">{page.en} · RESULT</span>
          <h1>{page.name} · {detailMode ? "排盘结果" : "结果工作台"}</h1>
          <p>{detailMode ? "先核对本次资料，再查阅结构与依据。" : "结构、解释与依据分层阅读，每一步都可回溯。"}</p>
        </div>
        <Link className="button outlined" href={"/" + page.id}>
          重新录入
          <Icon name="arrow" size={16} />
        </Link>
      </header>
      {previewMode && (
      <div className="preview-state-bar">
        <span>设计状态预览</span>
        <div role="group" aria-label="结果状态">
          {[
            ["empty", "等待资料"],
            ["loading", "计算中"],
            ["error", "计算失败"],
          ].map(([id, label]) => (
            <button
              key={id}
              aria-pressed={state === id}
              onClick={() => setState(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      )}
      <div className="result-layout">
        <DualLayer printable={!!(realMode && result)}>
        <div className="result-content">
          <section className="result-basic">
            <div className="result-section-heading">
              <div>
                <span>一</span>
                <h2>基础信息</h2>
              </div>
            </div>
            {detailMode && submitted.length > 0 && <dl className="submitted-details" aria-label="本次提交资料">
              {submitted.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
            </dl>}
            <div className="basic-grid">
              <div>
                <span>资料状态</span>
                <strong>{statusText}</strong>
              </div>
              <div>
                <span>采用口径</span>
                <strong>
                  {realMode && result ? methodName(page.id, result.variant) : "随真实结果返回"}
                </strong>
                {realMode && result && <small className="professional-method-id">版本：{result.variant}</small>}
              </div>
              <div>
                <span>
                  {detailMode && (ziweiInput || qimenInput || liurenInput) ? "提交时差" : detailMode ? "资料类型" : page.fields.some((field) => field.id === "timezone") ? "固定时区" : "输入资料"}
                </span>
                <strong>
                  {detailMode && (ziweiInput || qimenInput || liurenInput) ? submittedOffset : detailMode ? (yijingInput ? "卦象与动爻" : fengshuiInput ? "方位参数" : "待核对") : page.fields.some((field) => field.id === "timezone") ? "北京时间（UTC+8）" : "待核对"}
                </strong>
              </div>
              <div>
                <span>服务连接</span>
                <strong>
                  {realMode && result ? "真实后端" : detailMode && fetchError ? (realMode ? "请求未取得结果" : "未发出请求") : realMode ? "真实后端请求中" : "设计预览"}
                </strong>
              </div>
            </div>
          </section>
          <section className="template-chart">
            <div className="result-section-heading">
              <div>
                <span>二</span>
                <h2>{title}</h2>
              </div>
              <small>
                {result ? "真实计算结果" : detailMode ? statusText : "固定结构图 · 非计算结果"}
              </small>
            </div>
            <div className={"template-chart-body" + (detailMode ? " template-chart-body--detail" : "")}>
              {previewMode && <Diagram page={page} />}
              {realMode && result ? (
                <div className="template-state" role="status">
                  <DualLayerToggle />
                  <CoreInterpretation locateOnArrival eyebrow="真实计算完成" title={coreHeadline()}>
                    {(page.id === "qimen" || page.id === "ziwei" || page.id === "liuren" || page.id === "yijing") && <button type="button" className="professional-chart-jump" aria-controls={CURRENT_CHART_ANCHOR} onClick={() => {
                      // User-initiated jump to the existing response-backed chart; never select or recalculate a palace.
                      const target = document.getElementById(CURRENT_CHART_ANCHOR);
                      if (!target) return;
                      target.focus({preventScroll:true});
                      target.scrollIntoView({block:"start",behavior:"instant"});
                    }}>{page.id === "yijing" ? "查看本次卦象图" : `查看${page.id === "qimen" ? "九宫" : page.id === "ziwei" ? "十二宫" : "四课三传"}盘面资料`} <Icon name="arrow" size={16} /></button>}
                    {coreBody() ? <p>{coreBody()}</p> : null}
                    {resultLimitations.length > 0 && <div className="professional-scope" aria-label="本次计算范围与限制">
                      <strong>本次计算范围与限制</strong>
                      <ul>{resultLimitations.map(line => <li key={line}>{line}</li>)}</ul>
                    </div>}
                    {page.id === "fengshui" && <>
                      <p>本向 {result.chart.mountain}：{formatSector(result.chart.sector)}</p>
                      <p>对向 {result.chart.opposite}：{formatSector(result.chart.opposite_sector)}</p>
                      <p>左闭右开：[ 包含起点，) 不含终点。</p>
                    </>}
                    <p>先看核心结论，再按各栏核对盘面；详细推演过程见下方折叠区。</p>
                  </CoreInterpretation>
                  {page.id === "fengshui" && <FengshuiCompassView chart={result.chart} />}
                  {page.id === "ziwei" && <ZiweiPalaceExplorer result={result} chartAnchorId={CURRENT_CHART_ANCHOR} />}
                  {(page.id === "qimen" || page.id === "liuren") && <ProfessionalTimeNavigation domain={page.id} query={query} />}
                  {page.id === "qimen" && <QimenPalaceExplorer result={result} chartAnchorId={CURRENT_CHART_ANCHOR} />}
                  {page.id === "liuren" && <><LiurenPlateExplorer result={result} chartAnchorId={CURRENT_CHART_ANCHOR} /><LiurenMonthGeneralCulture monthGeneral={result.chart.month_general}/></>}
                  {page.id === "yijing" && yijingInput && <YijingHexagramView chart={result.chart} variant={result.variant} bits={yijingInput.bits} moving={yijingInput.changing_lines} chartAnchorId={CURRENT_CHART_ANCHOR} />}
                  {page.id === "yijing" && yijingInput && <YijingClassicalExcerpts chart={result.chart} moving={yijingInput.changing_lines} />}
                  <ResultWarnings warnings={result.warnings} />
                  <Link className="text-action" href={"/" + page.id}>
                    前往资料录入
                    <Icon name="arrow" size={16} />
                  </Link>
                </div>
              ) : detailMode ? (
                <div className="template-state" role="status">
                  <span className="eyebrow">
                    {fetchError ? "暂未取得结果" : "正在计算"}
                  </span>
                  <h3>
                    {fetchError ? "计算未完成，请保留原始资料" : "等待计算结果"}
                  </h3>
                  {fetchError && <p className="detail-request-error" role="alert">{fetchError}</p>}
                  <p>
                    {fetchError
                      ? "失败时不展示旧盘面或生成替代结论。可返回录入页重新核对。"
                      : "正在向真实后端请求计算结果，请稍候。"}
                  </p>
                  <Link className="text-action" href={"/" + page.id}>
                    前往资料录入
                    <Icon name="arrow" size={16} />
                  </Link>
                </div>
              ) : (
                <div className="template-state" role="status">
                  <span className="eyebrow">
                    {state === "error"
                      ? "暂未取得结果"
                      : state === "loading"
                        ? "正在核对输入"
                        : "从准确的资料开始"}
                  </span>
                  <h3>
                    {state === "error"
                      ? "计算未完成，请保留原始资料"
                      : state === "loading"
                        ? "等待计算结果"
                        : "这里将呈现你的盘面"}
                  </h3>
                  <p>
                    {state === "error"
                      ? "失败时不展示旧盘面或生成替代结论。可返回录入页重新核对。"
                      : state === "loading"
                        ? "此状态用于展示等待布局，没有发起计算请求。"
                        : connected
                          ? "尚未提交资料。请返回录入页填写后提交，方可看到真实计算结果。"
                          : "实际结果尚未接入。结构图仅帮助理解各部分的位置。"}
                  </p>
                  <Link className="text-action" href={"/" + page.id}>
                    前往资料录入
                    <Icon name="arrow" size={16} />
                  </Link>
                </div>
              )}
            </div>
            {/* TJ-031.22 remediation Lane E：逐栏盘面原来在默认视图里
                把核心标题的同一份字段值再列一遍。收进默认折叠的
                ProfessionalSection，大众模式只留一句摘要，专业模式
                再展开核对。内容仍在 DOM 里（口径 variant id 仍是盘面
                本身的读数，不进 TechnicalOnly），tj0318 的
                toContainText 断言不受影响。 */}
            <ProfessionalSection
              id="result-fields"
              title="各栏盘面"
              summary="按各栏核对盘面：与核心解读同一份计算结果"
            >
            <div className="result-field-slots">
              {fields.map((field, i) => (
                <div key={field}>
                  <span>0{i + 1}</span>
                  <h3>{field}</h3>
                  <p>
                    {realMode && result
                      ? slotValue(field)
                      : detailMode && fetchError
                        ? "计算失败，未生成结果"
                        : realMode
                          ? "正在计算……"
                          : "等待真实结果"}
                  </p>
                </div>
              ))}
            </div>
            </ProfessionalSection>
          </section>
          {professionalReportStatus(realMode ? result : null,
            detailMode && fetchError ? "failed" : realMode ? "pending" : "preview",
            result ? methodName(page.id, result.variant) : "", resultLimitations.length > 0,
          ).map(({number, title, status, note}) => (
            <section className="result-placeholder" key={number} aria-label={title}>
              <div className="result-section-heading">
                <div><span>{number}</span><h2>{title}</h2></div>
                <small>{status}</small>
              </div>
              <p>{note}</p>
            </section>
          ))}
          <EvidenceSection
            id="result-trace"
            title="推演过程"
            summary={
              realMode && result
                ? "按顺序记录输入校验、采用版本、规则执行与输出追踪"
                : "真实服务接入后呈现推演过程"
            }
          >
            {realMode && result ? (
              <TechnicalOnly>
                <ol>
                  {result.trace.map((step, i) => (
                    <li key={i}>
                      {step.step || `计算步骤 ${String(i + 1).padStart(2, "0")}`}
                    </li>
                  ))}
                </ol>
              </TechnicalOnly>
            ) : (
              <p>
                真实服务接入后，按顺序呈现输入校验、采用版本、规则执行与输出追踪。
              </p>
            )}
          </EvidenceSection>
        </div>
        </DualLayer>
        <aside className="template-aside">
          <span className="eyebrow">阅读次序</span>
          <h2>先核盘，后释义。</h2>
          {page.steps.map(([name, note], i) => (
            <div key={name}>
              <span>0{i + 1}</span>
              <h3>{name}</h3>
              <p>{note}</p>
            </div>
          ))}
          <Link className="text-action" href="/history">
            历史记录
            <Icon name="clock" size={16} />
          </Link>
          <p className="sample-note">
            本次排盘不会自动加入本站历史记录。
          </p>
        </aside>
      </div>
    </div>
  );
}
