import { ProfessionalTimeNavigation } from "./ProfessionalTimeNavigation";
import { LiurenHeavenlyGeneralsCulture } from "./LiurenHeavenlyGeneralsCulture";
import { LiurenMonthGeneralCulture } from "./LiurenMonthGeneralCulture";
import { LiurenPlateExplorer } from "./LiurenPlateExplorer";
import { QimenPalaceExplorer } from "./QimenPalaceExplorer";
import { ZiweiPalaceExplorer } from "./ZiweiPalaceExplorer";
import { YijingClassicalExcerpts } from "./YijingClassicalExcerpts";
import { YijingHexagramView } from "./YijingHexagramView";
import { YijingClassicLibrary } from "./YijingClassicLibrary";
import { FengshuiBazhaiCulture } from "./FengshuiBazhaiCulture";
import { MOUNTAINS, formatSector } from "./fengshuiPublic";
import { FengshuiCompassView } from "./FengshuiCompassView";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, FormEvent } from "react";
import { Icon } from "../shared/Icon";
import { Link } from "../shared/router";
import {
  domainPages,
  YIJING_HEXAGRAM_BITS,
  YIJING_LINE_TO_CHANGING,
} from "./domainPages";
import type { DomainPage, FieldSpec } from "./domainPages";
import {
  ApiError,
  executeFengshui,
  executeLiuren,
  executeLiuyao,
  executeQimen,
  executeYijing,
  executeZiwei,
} from "./api";
import type { ExecuteResponse } from "./api";
import { makeLiuyaoInput, liuyaoDetailHref, readLiuyaoDetail } from "./liuyaoInput";
import { LiuyaoLiveReport } from "./LiuyaoLiveReport";
import {
  formatLunarMonth,
  lunarToSolar,
  validateLunarDate,
} from "./lunarConvert";
import { AiInterpretationSection } from "./AiInterpretationSection";
import {
  CoreInterpretation,
  DualLayer,
  DualLayerToggle,
  ProfessionalSection,
} from "./DualLayer";
import "./domain-home.css";

const lineLabels = ["初爻", "二爻", "三爻", "四爻", "五爻", "上爻"];
const lineNames: Record<string, string> = {
  "6": "老阴 · 动",
  "7": "少阳 · 静",
  "8": "少阴 · 静",
  "9": "老阳 · 动",
};
function initialValues(page: DomainPage) {
  return Object.fromEntries(
    page.fields.map((field) => [
      field.id,
      field.fixedValue || field.options?.[0] || "",
    ]),
  );
}
/**
 * TJ-031.4（Track A F3）：紫微工具页的出生日期解析。
 * 历法选“农历”时表单里的年月日是农历，必须先经 lunarConvert 换算为
 * 公历再提交——与场景页 birthProfile.toApiValue 是同一条换算路径
 * （birthProfile 同样从 ./lunarConvert 导入 lunarToSolar）。绝不把
 * 农历数字直接当公历提交。闰月出生：后端紫微对闰月 fail-closed
 * 拒绝（engine 校验），前端在此给出明确拒绝提示且不发请求，
 * 不把拒绝包装成已计算。
 */
function resolveZiweiSolarDate(
  values: Record<string, string>,
): { date: string } | { error: string } {
  if (values.calendar !== "农历") return { date: values.date };
  if (values.leapMonth === "闰月") {
    return {
      error:
        "紫微斗数暂不支持闰月出生的排盘：闰月出生的安星口径尚未确定，后端对闰月同样拒绝。本次未提交计算。",
    };
  }
  const [year, month, day] = values.date.split("-").map(Number);
  if (!year || !month || !day) return { error: "请填写出生日期与时间。" };
  if (!validateLunarDate(year, month, day, false)) {
    return {
      error: `农历 ${year} 年 ${month} 月没有 ${day} 日，请检查日期后重试。`,
    };
  }
  const solar = lunarToSolar({ year, month, day, isLeapMonth: false });
  const pad = (n: number) => String(n).padStart(2, "0");
  return { date: `${solar.year}-${pad(solar.month)}-${pad(solar.day)}` };
}
export function Diagram({ page }: { page: DomainPage }) {
  if (page.id === "bazi")
    return (
      <div className="pillar-illustration" aria-hidden="true">
        {["年", "月", "日", "时"].map((label) => (
          <div key={label}>
            <span>{label}柱</span>
            <i>天干</i>
            <b>地支</b>
          </div>
        ))}
        <small>示意文字 · 非命盘</small>
      </div>
    );
  if (page.id === "qimen")
    return (
      <div className="palace-illustration" aria-hidden="true">
        {[
          "巽 · 四",
          "离 · 九",
          "坤 · 二",
          "震 · 三",
          "中 · 五",
          "兑 · 七",
          "艮 · 八",
          "坎 · 一",
          "乾 · 六",
        ].map((name) => (
          <span key={name}>{name}</span>
        ))}
      </div>
    );
  if (page.id === "ziwei")
    return (
      <div className="star-illustration" aria-hidden="true">
        {[
          "命宫",
          "兄弟",
          "夫妻",
          "子女",
          "财帛",
          "疾厄",
          "迁移",
          "仆役",
          "官禄",
          "田宅",
          "福德",
          "父母",
        ].map((name, i) => (
          <span key={name} style={{ "--star-index": i } as CSSProperties}>
            {name}
          </span>
        ))}
        <div>
          星垣<i>十二宫</i>
        </div>
      </div>
    );
  if (page.id === "liuren")
    return (
      <div className="lesson-illustration" aria-hidden="true">
        <div>
          {["一课", "二课", "三课", "四课"].map((name) => (
            <span key={name}>{name}</span>
          ))}
        </div>
        <i>↓</i>
        <div>
          {["初传", "中传", "末传"].map((name) => (
            <span key={name}>{name}</span>
          ))}
        </div>
      </div>
    );
  if (page.id === "fengshui")
    return (
      <div className="compass-illustration" aria-hidden="true">
        <div className="compass-ring">
          <span>北 · 0°</span>
          <span>东 · 90°</span>
          <span>南 · 180°</span>
          <span>西 · 270°</span>
          <i />
        </div>
      </div>
    );
  if (page.id === "yijing")
    return (
      <div className="trigram-illustration" aria-hidden="true">
        <div>
          {["☰", "☱", "☲", "☳", "☴", "☵", "☶", "☷"].map((glyph) => (
            <span key={glyph}>{glyph}</span>
          ))}
        </div>
        <i>三爻为卦 · 两卦成六爻</i>
      </div>
    );
  return (
    <div className="line-illustration" aria-hidden="true">
      {[true, true, false, true, false, true].map((yang, index) => (
        <div key={index}>
          <small>{lineLabels[5 - index]}</small>
          <span className={yang ? "solid" : "broken"}>
            <i />
            <i />
          </span>
        </div>
      ))}
    </div>
  );
}
function Field({
  field,
  value,
  onChange,
}: {
  field: FieldSpec;
  value: string;
  onChange: (value: string) => void;
}) {
  const id = "field-" + field.id;
  const hintId = id + "-hint";
  return (
    <div
      className={
        "entry-field " + (field.kind === "textarea" ? "field-full" : "")
      }
    >
      <label htmlFor={id}>
        {field.label}
        {field.required && <span aria-hidden="true"> *</span>}
      </label>
      {field.kind === "select" ? (
        <select
          id={id}
          value={value}
          disabled={field.disabled}
          onChange={(e) => onChange(e.target.value)}
          aria-describedby={field.hint ? hintId : undefined}
        >
          {field.options?.map((option) => (
            <option key={option}>{option}</option>
          ))}
        </select>
      ) : field.kind === "textarea" ? (
        <textarea
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={field.placeholder}
          rows={3}
          aria-describedby={field.hint ? hintId : undefined}
        />
      ) : (
        <input
          id={id}
          type={field.kind || "text"}
          value={field.fixedValue || value}
          readOnly={Boolean(field.fixedValue)}
          onChange={(e) => onChange(e.target.value)}
          placeholder={field.placeholder}
          required={field.required}
          min={field.min}
          max={field.max}
          step={field.step}
          aria-describedby={field.hint ? hintId : undefined}
        />
      )}
      {field.hint && <small id={hintId}>{field.hint}</small>}
    </div>
  );
}
export function hexText(hex: Record<string, unknown> | undefined): string {
  if (!hex || typeof hex.name !== "string") return "—";
  return `${hex.name} · 第${hex.number}卦 · 下卦${hex.lower} / 上卦${hex.upper}`;
}
/**
 * TJ-031.22 remediation Lane E：每门工具核心解读的白话说明句，只描述
 * 结构本身（各派生项是怎样从本卦、本局、测量角度得出的），不作吉凶
 * 推断。依据：后端 transform 对 opposite/inverse/nuclear 的位运算定义
 * （src/tianji_kb/operations/yijing.py:12-17：错卦逐爻翻转、综卦倒序、
 * 互卦取中间四爻）；liuren_chart.py:96-98 的 method/transmissions 取传；
 * ziwei_chart.py:7 的十二宫表；qimen_chart.py:31-33 的
 * chief_star/chief_door；fengshui.py:17-27 的半开扇区表。
 * ResultTemplatePage 共用同一份文案，不在 plainSummary.ts 里另起一份。
 */
export const TOOL_CORE_EXPLAIN: Record<string, string> = {
  yijing:
    "错卦是本卦六爻阴阳全部互换所得之卦；综卦是把本卦上下颠倒所得之卦；互卦是取本卦中间四爻另成之卦。",
  liuren:
    "月将由本次占时的节气定出；三传是按取传法依次取出的三个传，初传、中传、末传按顺序排列。",
  ziwei:
    "命宫与身宫是十二宫中的定位标记，可能位于同一宫；安星就是把各星曜按宫位落到对应的地支上，命宫干支标出命宫所在的地支。",
  qimen:
    "值符是本局的主星，值使是本局的主门；局数与元标出本次起局所用的局法。",
  fengshui:
    "二十四山是把罗盘一周划为二十四个方位扇区：测量角度落入哪一扇区，便属哪一山；对向是与本向相对的另一山。",
};
export function lessonText(lesson: Record<string, unknown> | undefined): string {
  if (!lesson) return "—";
  return `${lesson.upper} / ${lesson.lower}`;
}
/**
 * 紫微采用春节农历年界，公用历法的 year_ganzhi 是立春参考年。
 * 使用后端已算安星年字段，不从农历年份或立春年推算旧响应的安星年；
 * 农历月份仍由 formatLunarMonth 文字化。
 */
export function ziweiCalendarText(
  cal: Record<string, any> | null | undefined,
): string {
  const actualYear = typeof cal?.ziwei_year_ganzhi === "string" && cal.ziwei_year_ganzhi.trim()
    ? cal.ziwei_year_ganzhi : "未提供";
  const referenceYear = typeof cal?.year_ganzhi === "string" && cal.year_ganzhi.trim()
    ? cal.year_ganzhi : "未提供";
  const parts = [`春节安星年 ${actualYear}`, `立春参考年 ${referenceYear}`];
  if (!cal) return parts.join(" · ");
  parts.push(
    `月 ${cal.month_ganzhi || "—"}`,
    `日 ${cal.day_ganzhi || "—"}`,
    `时 ${cal.hour_ganzhi || "—"}`,
  );
  if (
    typeof cal.lunar_year === "number" &&
    typeof cal.lunar_month === "number" &&
    typeof cal.lunar_day === "number"
  ) {
    try {
      parts.push(
        `农历 ${cal.lunar_year} 年${formatLunarMonth(cal.lunar_month)}${cal.lunar_day} 日`,
      );
    } catch {
      // 历法字段异常时只显示干支部分，不猜测农历日期。
    }
  }
  return parts.join(" · ");
}
/**
 * TJ-031.8：warnings 如实逐条渲染（与场景页 live-warning 同一视觉
 * 语言）。此前工具页/结果页对 warnings 零渲染，紫微、奇门的证据
 * 等级 caveat 用户完全看不到；warnings 为空时不渲染任何占位。
 */
export function ResultWarnings({ warnings }: { warnings?: string[] }) {
  if (!warnings || warnings.length === 0) return null;
  return (
    <>
      {warnings.map((line) => (
        <p key={line} className="result-warning">
          {line}
        </p>
      ))}
    </>
  );
}
export function DomainHomePage({ page }: { page: DomainPage }) {
  const [values, setValues] = useState(() => initialValues(page));
  const [lines, setLines] = useState(["", "", "", "", "", ""]);
  const [yijingMultiple, setYijingMultiple] = useState<number[]>([]);
  const [summary, setSummary] = useState<[string, string][] | null>(null);
  // Keep the result and the exact submitted detail URL together. A later edit
  // cannot turn an older response into the result for different inputs.
  const [completed, setCompleted] = useState<{
    data: ExecuteResponse;
    href: string;
  } | null>(null);
  const result = completed?.data ?? null;
  const resultHref = completed?.href ?? "";
  const liuyaoSubmitted = page.id === "liuyao" && resultHref ? readLiuyaoDetail(resultHref.split("?")[1] || "") : null;
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [linesOpen, setLinesOpen] = useState(false);
  const requestVersion = useRef(0);
  const switcherRef = useRef<HTMLElement>(null);
  // Preserve the compact single-row tool bar, but reveal the current tool
  // on direct entry or width changes. Never scroll the document, move focus,
  // or reset an intentional horizontal swipe merely because results render.
  useLayoutEffect(() => {
    const nav = switcherRef.current;
    const active = nav?.querySelector<HTMLElement>('a[aria-current="page"]');
    if (!nav || !active) return;
    const reveal = () => {
      if (nav.scrollWidth <= nav.clientWidth) return;
      const bounds = nav.getBoundingClientRect();
      const link = active.getBoundingClientRect();
      const left = bounds.left + nav.clientLeft;
      const right = left + nav.clientWidth;
      if (link.left < left) nav.scrollLeft += Math.floor(link.left - left);
      else if (link.right > right) nav.scrollLeft += Math.ceil(link.right - right);
    };
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(nav);
    observer.observe(active);
    return () => observer.disconnect();
  }, [page.id]);
  // PublicApp keys this page by domain; unmount invalidates pending callbacks.
  useEffect(() => () => { requestVersion.current += 1; }, []);
  function invalidateResult() {
    requestVersion.current += 1;
    setCompleted(null);
    setError("");
    setLoading(false);
  }
  const connected =
    page.id === "liuyao" ||
    page.id === "yijing" ||
    page.id === "liuren" ||
    page.id === "ziwei" ||
    page.id === "qimen" ||
    page.id === "fengshui";
  function update(id: string, value: string) {
    if (id === "line" && value !== "多动爻（自选）") setYijingMultiple([]);
    setValues((prev) => ({ ...prev, [id]: value }));
    setSummary(null);
    invalidateResult();
  }
  function yijingMovingLines() {
    return values.line === "多动爻（自选）" ? yijingMultiple : (YIJING_LINE_TO_CHANGING[values.line] ?? []);
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (page.id === "liuyao" && (lines.length !== 6 || lines.some((value) => !/^[6789]$/.test(value)))) {
      setError("请录入初爻到上爻的全部六个爻值。");
      setLinesOpen(true);
      return;
    }
    if (!connected) {
      const entries: [string, string][] = page.fields
        .filter((field) => field.id !== "leapMonth" || values.calendar === "农历")
        .filter((field) => field.fixedValue || values[field.id])
        .map((field) => [field.label, field.fixedValue || values[field.id]]);
      setSummary(entries);
      setError("");
      return;
    }
    // B012: 周易 / 六壬提交即真实后端计算。B014: 紫微 / 奇门 / 风水
    // 同样接通。校验失败不发请求；计算失败只显示错误，绝不展示旧结果
    // 或把拒绝包装成已计算（闰月、绝对元运等门禁拒绝均走此失败态）。
    setSummary(null);
    invalidateResult();
    const version = requestVersion.current;
    // Construct the detail URL from the same normalized input as the request,
    // including the converted solar date for lunar-calendar Ziwei input.
    let href: string;
    let request: Promise<ExecuteResponse>;
    if (page.id === "liuyao") {
      const input = makeLiuyaoInput(values.date, values.time, lines);
      if (!input) {
        setError("请检查起卦日期、北京时间以及初爻至上爻的全部六个爻值。");
        return;
      }
      href = liuyaoDetailHref(input);
      request = executeLiuyao(input);
    } else if (page.id === "yijing") {
      const bits = YIJING_HEXAGRAM_BITS[values.hexagram];
      if (!bits) {
        setError("请选择一个六十四卦。");
        return;
      }
      const changing_lines = yijingMovingLines();
      if (values.line === "多动爻（自选）" && changing_lines.length < 2) {
        setError("多动爻须至少选择两个爻位；仅一爻时请选相应单爻。");
        return;
      }
      href = `/yijing/result?bits=${bits}&changing_lines=${changing_lines.join(",")}`;
      request = executeYijing({ bits, changing_lines });
    } else if (page.id === "liuren") {
      if (!values.date || !values.time) {
        setError("请填写占时日期与时间。");
        return;
      }
      const value = `${values.date}T${values.time}:00+08:00`;
      href = `/liuren/result?value=${encodeURIComponent(value)}`;
      request = executeLiuren({ value });
    } else if (page.id === "ziwei") {
      if (!values.date || !values.time) {
        setError("请填写出生日期与时间。");
        return;
      }
      const resolved = resolveZiweiSolarDate(values);
      if ("error" in resolved) {
        setError(resolved.error);
        return;
      }
      const value = `${resolved.date}T${values.time}:00+08:00`;
      const year_boundary = "lunar-new-year";
      href = `/ziwei/result?value=${encodeURIComponent(value)}&year_boundary=${year_boundary}`;
      request = executeZiwei({ value, year_boundary });
    } else if (page.id === "qimen") {
      if (!values.date || !values.time) {
        setError("请填写占时日期与时间。");
        return;
      }
      const value = `${values.date}T${values.time}:00+08:00`;
      href = `/qimen/result?value=${encodeURIComponent(value)}`;
      request = executeQimen({ value });
    } else {
      // Mountain name resolves on the existing reviewed server-side compass.
      if (values.compassMode === "按山名查阅") {
        if (!MOUNTAINS.includes(values.mountain)) {
          setError("请选择二十四山中的山名。");
          return;
        }
        href = `/fengshui/result?mountain=${encodeURIComponent(values.mountain)}`;
        request = executeFengshui({ mountain: values.mountain });
      } else {
      const degrees = Number(values.bearing);
      if (!values.bearing || !Number.isFinite(degrees) || degrees < 0 || degrees >= 360) {
        setError("请填写 0 至 359.99 之间的测量角度。");
        return;
      }
      href = `/fengshui/result?degrees=${encodeURIComponent(degrees)}`;
      request = executeFengshui({ degrees });
      }
    }
    setLoading(true);
    try {
      const data = await request;
      if (version === requestVersion.current) setCompleted({ data, href });
    } catch (err) {
      if (version !== requestVersion.current) return;
      setCompleted(null);
      setError(
        err instanceof ApiError
          ? err.message
          : "计算请求失败，请稍后重试。",
      );
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }
  function sample() {
    setValues({ ...page.sample });
    setYijingMultiple([]);
    setLines(["9", "7", "7", "7", "7", "7"]);
    setSummary(null);
    invalidateResult();
  }
  function reset() {
    setValues(initialValues(page));
    setYijingMultiple([]);
    setLines(["", "", "", "", "", ""]);
    setSummary(null);
    invalidateResult();
  }
  return (
    <div className={"domain-home domain-" + page.id}>
      <div className="breadcrumb">
        <Link href="/">推演工具</Link>
        <Icon name="chevron" size={12} />
        <span>{page.name}</span>
      </div>
      <nav ref={switcherRef} className="domain-switcher" aria-label="工具切换">
        {domainPages.map((item) => (
          <Link
            key={item.id}
            href={"/" + item.id}
            aria-current={item.id === page.id ? "page" : undefined}
          >
            <span>{item.glyph}</span>
            {item.name}
          </Link>
        ))}
      </nav>
      <header className="domain-heading">
        <div className="domain-seal" aria-hidden="true">
          {page.glyph}
        </div>
        <div>
          <span className="eyebrow">
            {page.name} · {page.en}
          </span>
          <h1>{page.title}</h1>
          <p>{page.introduction}</p>
          {page.id === "yijing" && <a className="yijing-study-jump" href="#yijing-study">按卦名查阅原典 →</a>}
        </div>
        <span className="entry-number">
          0{domainPages.indexOf(page) + 1}
          <small>七门 · 各循其法</small>
        </span>
      </header>
      <div className="entry-layout">
        <section className="entry-workspace">
          {page.id === "bazi" ? (
            <div className="bazi-professional-handoff">
              <span className="eyebrow">一 · 共用正式排盘</span>
              <h2>进入八字基础档案</h2>
              <p>专业八字与生活场景的八字基础档案使用同一套已接入的真实排盘。只需在八字基础档案填写一次出生资料，再按大众解读或专业详解查阅结果。</p>
              <Link className="button primary bazi-professional-cta" href="/bazi-profile">
                进入真实八字排盘 <Icon name="arrow" size={18} />
              </Link>
              <p className="bazi-professional-note">已有本机出生资料可继续使用；进入页面不会自动计算。四柱、日主、十神与藏干为当前正式能力，未裁定结论不提前生成。</p>
            </div>
          ) : <>
          <div className="entry-panel-heading">
            <div>
              <span className="eyebrow">一 · 准备资料</span>
              <h2>{page.formTitle}</h2>
              <p>{page.formNote}</p>
            </div>
            <button className="sample-fill" type="button" onClick={sample}>
              <Icon name="file" size={16} />
              填入示例
            </button>
          </div>
          <form onSubmit={submit}>
            <div className="entry-fields">
              {page.fields
                .filter(
                  (field) =>
                    (field.id !== "leapMonth" || values.calendar === "农历") &&
                    (page.id !== "fengshui" ||
                      ((field.id !== "mountain" || values.compassMode === "按山名查阅") &&
                       (field.id !== "bearing" || values.compassMode !== "按山名查阅"))),
                )
                .map((field) => (
                  <Field
                    field={field}
                    key={field.id}
                    value={values[field.id] || ""}
                    onChange={(value) => update(field.id, value)}
                  />
                ))}
            </div>
            {page.id === "yijing" && values.line === "多动爻（自选）" && (
              <fieldset className="line-entry" aria-label="多动爻选择">
                <legend>选择动爻（初爻至上爻）</legend>
                <ol>
                  {lineLabels.map((label, index) => (
                    <li key={label}>
                      <label>
                        <input
                          type="checkbox"
                          checked={yijingMultiple.includes(index + 1)}
                          onChange={(event) => {
                            const checked = event.target.checked;
                            setYijingMultiple(prev => (
                              checked ? [...prev, index + 1].sort((a, b) => a - b) : prev.filter(n => n !== index + 1)
                            ));
                            invalidateResult();
                          }}
                        /> {label}
                      </label>
                    </li>
                  ))}
                </ol>
                <p>已选 {yijingMultiple.length} 爻。只作阴阳变化计算，不表示采用多动爻占断规则。</p>
              </fieldset>
            )}
            {page.id === "liuyao" && (
              <div
                className={"line-entry " + (linesOpen ? "line-entry-open" : "")}
              >
                <div>
                  <h3>六次爻值</h3>
                  <span>初爻在下 · 上爻在上</span>
                </div>
                <ol>
                  {lineLabels.map((label, index) => (
                    <li key={label}>
                      <label htmlFor={"line-" + index}>{label}</label>
                      <select
                        id={"line-" + index}
                        value={lines[index]}
                        onChange={(e) => {
                          setLines((prev) =>
                            prev.map((value, i) =>
                              i === index ? e.target.value : value,
                            ),
                          );
                          setSummary(null);
                          invalidateResult();
                        }}
                      >
                        <option value="">请选择</option>
                        {Object.entries(lineNames).map(([value, name]) => (
                          <option key={value} value={value}>
                            {value} · {name}
                          </option>
                        ))}
                      </select>
                    </li>
                  ))}
                </ol>
                <p>
                  6 / 9 为动爻，7 / 8 为静爻。保留真实录入顺序，不随机生成。
                </p>
              </div>
            )}
            {error && (
              <p className="entry-error" role="alert">
                {error}
              </p>
            )}
            <div className="entry-submit-row">
              <button className="button primary" type="submit">
                确认资料
                <Icon name="arrow" size={18} />
              </button>
              <button className="entry-reset" type="button" onClick={reset}>
                清空
              </button>
            </div>
            <p className="entry-status">
              <Icon name="shield" size={15} />
              {connected
                  ? "已接入真实计算；结果仅为卦象 / 盘面结构，不作吉凶推断。"
                  : "当前为设计预览，仅展示输入摘要；不生成真实盘面。"}
            </p>
            {page.id === "liuyao" && <Link className="liuyao-inquiry-link" href="/ask">前往一事占问，可逐次起卦（切换后需重新填写）</Link>}
          </form>
          {summary && (
            <section
              className="entry-summary"
              aria-label="输入资料摘要"
              role="status"
            >
              <div>
                <Icon name="check" size={19} />
                <h3>资料已确认</h3>
                <span>尚未计算</span>
              </div>
              <dl>
                {summary.map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
              <p>以上是你在当前页面填写的资料。真实计算与解读服务尚未接入。</p>
              <Link href={"/" + page.id + "/result"} className="text-action">
                {page.id === "liuyao"
                    ? "另外查看固定六爻样例"
                    : "查看结果页设计"}
                <Icon name="arrow" size={16} />
              </Link>
            </section>
          )}
          {loading && (
            <p className="entry-status" role="status">
              正在计算……
            </p>
          )}
          {result && page.id === "liuyao" && liuyaoSubmitted && (
            <div>
              <LiuyaoLiveReport result={result}
                input={liuyaoSubmitted}
                question={values.subject || ""}
                professional />
              <div className="liuyao-detail-actions">
                <Link href={resultHref} className="text-action">查看完整结果页<Icon name="arrow" size={16} /></Link>
                <small>结果链接仅含起卦时间与爻值，不含阅读备注。</small>
              </div>
            </div>
          )}
          {result && page.id === "yijing" && (
            <DualLayer printable>
            <section
              className="entry-summary entry-result"
              aria-label="周易真实计算结果"
              role="status"
            >
              <DualLayerToggle />
              <div>
                <Icon name="check" size={19} />
                <h3>真实计算结果</h3>
                <span>仅卦象结构 · 不作吉凶推断</span>
              </div>
              <CoreInterpretation eyebrow="真实计算 · 仅卦象结构" title="周易 · 本次起卦结果">
                <p className="dual-core-lead">
                  本卦{hexText(result.chart.original)}；变卦{hexText(result.chart.change)}。
                </p>
                <p>本次动爻：{yijingMovingLines().map(n => lineLabels[n - 1]).join("、") || "无动爻"}。</p>
                <p>
                  错卦{hexText(result.chart.opposite)}；综卦{hexText(result.chart.inverse)}；互卦
                  {hexText(result.chart.nuclear)}。
                </p>
                <p>{TOOL_CORE_EXPLAIN.yijing}</p>
                <p>仅卦象结构，不作吉凶推断。</p>
              </CoreInterpretation>
              <YijingHexagramView chart={result.chart} variant={result.variant} bits={YIJING_HEXAGRAM_BITS[values.hexagram]} moving={yijingMovingLines()} />
              <AiInterpretationSection
                scene="yijing"
                getRequest={() => ({
                  input: {
                    bits: YIJING_HEXAGRAM_BITS[values.hexagram],
                    changing_lines: yijingMovingLines(),
                  },
                })}
              />
              <YijingClassicalExcerpts chart={result.chart} moving={yijingMovingLines()} />
              <ProfessionalSection
                id="yijing-chart"
                title="完整卦象"
                summary="本卦、变卦、错卦、综卦与互卦的全部排盘数据"
              >
              <dl>
                <div>
                  <dt>本卦</dt>
                  <dd>{hexText(result.chart.original)}</dd>
                </div>
                <div>
                  <dt>变卦</dt>
                  <dd>{hexText(result.chart.change)}</dd>
                </div>
                <div>
                  <dt>错卦</dt>
                  <dd>{hexText(result.chart.opposite)}</dd>
                </div>
                <div>
                  <dt>综卦</dt>
                  <dd>{hexText(result.chart.inverse)}</dd>
                </div>
                <div>
                  <dt>互卦</dt>
                  <dd>{hexText(result.chart.nuclear)}</dd>
                </div>
              </dl>
              </ProfessionalSection>
              <Link href={resultHref} className="text-action">
                查看完整结果页
                <Icon name="arrow" size={16} />
              </Link>
            </section>
            </DualLayer>
          )}
          {result && page.id === "liuren" && (
            <DualLayer printable>
            <section
              className="entry-summary entry-result"
              aria-label="六壬真实计算结果"
              role="status"
            >
              <DualLayerToggle />
              <div>
                <Icon name="check" size={19} />
                <h3>真实计算结果</h3>
                <span>仅盘面结构 · 不作吉凶推断</span>
              </div>
              <CoreInterpretation eyebrow="真实计算 · 仅盘面结构" title="大六壬 · 本次占时结果">
                <p className="dual-core-lead">
                  月将{result.chart.month_general?.name || "—"}（
                  {result.chart.month_general?.branch || "—"}） · 取传法
                  {result.chart.method || "—"}。
                </p>
                <p>
                  初传 {result.chart.transmissions?.[0] || "—"} · 中传{" "}
                  {result.chart.transmissions?.[1] || "—"} · 末传{" "}
                  {result.chart.transmissions?.[2] || "—"}。
                </p>
                <p>{TOOL_CORE_EXPLAIN.liuren}</p>
                <p>仅盘面结构，不作吉凶推断。</p>
              </CoreInterpretation>
              <ProfessionalTimeNavigation domain="liuren" query={resultHref.split("?")[1] || ""} />
              <p><a href="#liuren-month-general-culture">独立查阅本次月将的古籍</a></p>
              <LiurenPlateExplorer result={result} />
              <ProfessionalSection
                id="liuren-chart"
                title="完整盘面"
                summary="月将、取传法、三传、四课与天地盘的全部排盘数据"
              >
              <dl>
                <div>
                  <dt>月将</dt>
                  <dd>
                    {result.chart.month_general?.name || "—"}（
                    {result.chart.month_general?.branch || "—"} ·{" "}
                    {(result.chart.month_general?.terms || []).join(" / ")}
                    ）
                  </dd>
                </div>
                <div>
                  <dt>取传法</dt>
                  <dd>{result.chart.method || "—"}</dd>
                </div>
                <div>
                  <dt>三传</dt>
                  <dd>
                    初传 {result.chart.transmissions?.[0] || "—"} · 中传{" "}
                    {result.chart.transmissions?.[1] || "—"} · 末传{" "}
                    {result.chart.transmissions?.[2] || "—"}
                  </dd>
                </div>
                <div>
                  <dt>四课</dt>
                  <dd>
                    一课 {lessonText(result.chart.four_lessons?.[0])} · 二课{" "}
                    {lessonText(result.chart.four_lessons?.[1])} · 三课{" "}
                    {lessonText(result.chart.four_lessons?.[2])} · 四课{" "}
                    {lessonText(result.chart.four_lessons?.[3])}
                  </dd>
                </div>
                <div>
                  <dt>天地盘</dt>
                  <dd>
                    {result.chart.sky_plate
                      ? Object.entries(result.chart.sky_plate)
                          .map(([earth, sky]) => `${earth}→${sky}`)
                          .join(" · ")
                      : "—"}
                  </dd>
                </div>
              </dl>
              </ProfessionalSection>
              {(result.chart.limitations || []).map((line: string) => (
                <p key={line}>{line}</p>
              ))}
              <Link href={resultHref} className="text-action">
                查看完整结果页
                <Icon name="arrow" size={16} />
              </Link>
            </section>
            </DualLayer>
          )}
          {result && page.id === "ziwei" && (
            <DualLayer printable>
            <section
              className="entry-summary entry-result"
              aria-label="紫微真实计算结果"
              role="status"
            >
              <DualLayerToggle />
              <div>
                <Icon name="check" size={19} />
                <h3>真实计算结果</h3>
                <span>仅安星结构 · 不作吉凶推断</span>
              </div>
              <CoreInterpretation eyebrow="真实计算 · 仅安星结构" title="紫微斗数 · 本次安星结果">
                <p className="dual-core-lead">
                  命宫 {result.chart.life_palace || "—"} · 身宫{" "}
                  {result.chart.body_palace || "—"} · 命宫干支{" "}
                  {result.chart.life_ganzhi || "—"}。
                </p>
                <p>
                  {result.chart.bureau
                    ? `${result.chart.bureau.element}${result.chart.bureau.number}局`
                    : "—"}
                  ；排盘历法 {ziweiCalendarText(result.calendar)}。
                </p>
                <p>{TOOL_CORE_EXPLAIN.ziwei}</p>
                <p>仅安星结构，不作吉凶推断。</p>
              </CoreInterpretation>
              <ZiweiPalaceExplorer result={result} />
              <ProfessionalSection
                id="ziwei-chart"
                title="完整星盘"
                summary="十二宫、主星、辅星、四化与排盘历法的全部安星数据"
              >
              <dl>
                <div>
                  <dt>命宫与身宫</dt>
                  <dd>
                    命宫 {result.chart.life_palace || "—"} · 身宫{" "}
                    {result.chart.body_palace || "—"} · 命宫干支{" "}
                    {result.chart.life_ganzhi || "—"}
                  </dd>
                </div>
                <div>
                  <dt>局数</dt>
                  <dd>
                    {result.chart.bureau
                      ? `${result.chart.bureau.element}${result.chart.bureau.number}局`
                      : "—"}
                  </dd>
                </div>
                <div>
                  <dt>十二宫</dt>
                  <dd>
                    {result.chart.palaces
                      ? Object.entries(result.chart.palaces)
                          .map(([palace, branch]) => `${palace}→${branch}`)
                          .join(" · ")
                      : "—"}
                  </dd>
                </div>
                <div>
                  <dt>主星</dt>
                  <dd>
                    {result.chart.major_stars
                      ? Object.entries(result.chart.major_stars)
                          .map(([star, branch]) => `${star}→${branch}`)
                          .join(" · ")
                      : "—"}
                  </dd>
                </div>
                <div>
                  <dt>辅星</dt>
                  <dd>
                    {result.chart.auxiliary_stars
                      ? Object.entries(result.chart.auxiliary_stars)
                          .map(([star, branch]) => `${star}→${branch}`)
                          .join(" · ")
                      : "—"}
                  </dd>
                </div>
                <div>
                  <dt>辅星口径</dt>
                  <dd>{result.chart.auxiliary_variant || "—"}</dd>
                </div>
                <div>
                  <dt>四化</dt>
                  <dd>
                    {result.chart.four_transformations
                      ? Object.entries(result.chart.four_transformations)
                          .map(([kind, star]) => `${kind}→${star}`)
                          .join(" · ")
                      : "—"}
                    （{result.chart.mutagen_variant || "—"}）
                  </dd>
                </div>
                <div>
                  <dt>排盘历法</dt>
                  <dd>{ziweiCalendarText(result.calendar)}</dd>
                </div>
              </dl>
              </ProfessionalSection>
              {result.chart.input_scope && <p>{result.chart.input_scope}</p>}
              {result.chart.mutagen_evidence && (
                <p>{result.chart.mutagen_evidence}</p>
              )}
              <p>
                闰月输入将被拒绝（仅非闰月农历）；大限流年、庙旺吉凶不在此基本盘中。
              </p>
              <ResultWarnings warnings={result.warnings} />
              {(result.limitations || []).map((line: string) => (
                <p key={line}>{line}</p>
              ))}
              <Link href={resultHref} className="text-action">
                查看完整结果页
                <Icon name="arrow" size={16} />
              </Link>
            </section>
            </DualLayer>
          )}
          {result && page.id === "qimen" && (
            <DualLayer printable>
            <section
              className="entry-summary entry-result"
              aria-label="奇门真实计算结果"
              role="status"
            >
              <DualLayerToggle />
              <div>
                <Icon name="check" size={19} />
                <h3>真实计算结果</h3>
                <span>仅盘面结构 · 不作吉凶推断</span>
              </div>
              <CoreInterpretation eyebrow="真实计算 · 仅盘面结构" title="奇门遁甲 · 本次起局结果">
                <p className="dual-core-lead">
                  {result.chart.dun || "—"} · 第{result.chart.bureau || "—"}局 ·{" "}
                  {result.chart.yuan || "—"} · 节气{" "}
                  {result.chart.calendar?.solar_term || "—"}。
                </p>
                <p>
                  值符{" "}
                  {(result.chart.chief_star?.names || []).join(" / ") || "—"}（
                  {result.chart.chief_star?.palace || "—"}宫） · 值使{" "}
                  {result.chart.chief_door?.name || "—"}（
                  {result.chart.chief_door?.palace || "—"}宫）。
                </p>
                <p>{TOOL_CORE_EXPLAIN.qimen}</p>
                <p>仅盘面结构，不作吉凶推断。</p>
              </CoreInterpretation>
              <ProfessionalTimeNavigation domain="qimen" query={resultHref.split("?")[1] || ""} />
              <QimenPalaceExplorer result={result} />
              <ProfessionalSection
                id="qimen-chart"
                title="完整盘面"
                summary="局法、值符值使、九星、八门与八神的全部排盘数据"
              >
              <dl>
                <div>
                  <dt>局法</dt>
                  <dd>
                    {result.chart.dun || "—"} · 第{result.chart.bureau || "—"}局 ·{" "}
                    {result.chart.yuan || "—"} · 节气{" "}
                    {result.chart.calendar?.solar_term || "—"} · 日干支{" "}
                    {result.chart.day_ganzhi || "—"} · 时干支{" "}
                    {result.chart.hour_ganzhi || "—"}
                  </dd>
                </div>
                <div>
                  <dt>值符与值使</dt>
                  <dd>
                    值符{" "}
                    {(result.chart.chief_star?.names || []).join(" / ") || "—"}（
                    {result.chart.chief_star?.palace || "—"}宫） · 值使{" "}
                    {result.chart.chief_door?.name || "—"}（
                    {result.chart.chief_door?.palace || "—"}宫）
                  </dd>
                </div>
                <div>
                  <dt>九星</dt>
                  <dd>
                    {result.chart.star_positions
                      ? Object.entries(result.chart.star_positions)
                          .map(([star, palace]) => `${star}→${palace}`)
                          .join(" · ")
                      : "—"}
                  </dd>
                </div>
                <div>
                  <dt>八门</dt>
                  <dd>
                    {result.chart.door_positions
                      ? Object.entries(result.chart.door_positions)
                          .map(([door, palace]) => `${door}→${palace}`)
                          .join(" · ")
                      : "—"}
                  </dd>
                </div>
                <div>
                  <dt>八神</dt>
                  <dd>
                    {result.chart.deity_positions
                      ? Object.entries(result.chart.deity_positions)
                          .map(([deity, palace]) => `${deity}→${palace}`)
                          .join(" · ")
                      : "—"}
                  </dd>
                </div>
              </dl>
              </ProfessionalSection>
              {result.chart.scope && <p>{result.chart.scope}</p>}
              {result.chart.center_star_policy && (
                <p>{result.chart.center_star_policy}</p>
              )}
              <p>超接置闰未实现；本结果不含置闰、超神接气、暗干与格局占断。</p>
              <ResultWarnings warnings={result.warnings} />
              {(result.limitations || []).map((line: string) => (
                <p key={line}>{line}</p>
              ))}
              <Link href={resultHref} className="text-action">
                查看完整结果页
                <Icon name="arrow" size={16} />
              </Link>
            </section>
            </DualLayer>
          )}
          {result && page.id === "fengshui" && (
            <DualLayer printable>
            <section
              className="entry-summary entry-result"
              aria-label="风水真实计算结果"
              role="status"
            >
              <DualLayerToggle />
              <div>
                <Icon name="check" size={19} />
                <h3>真实计算结果</h3>
                <span>仅方位结构 · 不作吉凶推断</span>
              </div>
              <CoreInterpretation eyebrow="真实计算 · 仅方位结构" title="风水 · 本次测向结果">
                <p className="dual-core-lead">
                  定位角度 {result.chart.degrees ?? "—"}° · 二十四山{" "}
                  {result.chart.mountain || "—"}（
                  {result.chart.mountain_element || "—"}）。
                </p>
                <p>
                  卦 {result.chart.trigram || "—"}（
                  {result.chart.trigram_element || "—"}） · 对向{" "}
                  {result.chart.opposite || "—"}。
                </p>
                <p>本向角界：{formatSector(result.chart.sector)}</p>
                <p>对向角界：{formatSector(result.chart.opposite_sector)}</p>
                <p>左闭右开：[ 包含起点，) 不含终点。</p>
                <p>{TOOL_CORE_EXPLAIN.fengshui}</p>
                <p>仅方位结构，不作吉凶推断。</p>
              </CoreInterpretation>
              <FengshuiCompassView chart={result.chart} />
              <ProfessionalSection
                id="fengshui-chart"
                title="完整测向"
                summary="测量角度、二十四山、卦象与对向的全部测向数据"
              >
              <dl>
                <div>
                  <dt>测量角度</dt>
                  <dd>{result.chart.degrees ?? "—"}°</dd>
                </div>
                <div>
                  <dt>二十四山</dt>
                  <dd>
                    {result.chart.mountain || "—"}（
                    {result.chart.mountain_element || "—"}）
                  </dd>
                </div>
                <div>
                  <dt>卦象</dt>
                  <dd>
                    {result.chart.trigram || "—"}（
                    {result.chart.trigram_element || "—"}）
                  </dd>
                </div>
                <div>
                  <dt>对向</dt>
                  <dd>{result.chart.opposite || "—"}</dd>
                </div>
              </dl>
              </ProfessionalSection>
              <p>
                绝对元运未接入生产：本结果不含元运期数；元运口径需显式研究纪元，另立任务确立。
              </p>
              <ResultWarnings warnings={result.warnings} />
              {(result.limitations || []).map((line: string) => (
                <p key={line}>{line}</p>
              ))}
              <Link href={resultHref} className="text-action">
                查看完整结果页
                <Icon name="arrow" size={16} />
              </Link>
            </section>
            </DualLayer>
          )}
          </>}
        </section>
        <aside className="entry-aside">
          <div className="entry-diagram">
            <span className="eyebrow">观其结构</span>
            <Diagram page={page} />
            <h2>{page.diagram}</h2>
            <p>固定布局示意 · 不随输入计算</p>
          </div>
          <div className="entry-reading">
            <span className="eyebrow">二 · 读懂结果</span>
            <h2>先看结构，再循来由</h2>
            <ol>
              {page.steps.map(([title, detail], i) => (
                <li key={title}>
                  <span>0{i + 1}</span>
                  <div>
                    <h3>{title}</h3>
                    <p>{detail}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
          <Link className="entry-example" href={page.id === "bazi" ? "/bazi-profile" : "/" + page.id + "/result"}>
            <span>从结构开始</span>
            <strong>
              {page.id === "bazi" ? "真实四柱基础档案" : page.id === "liuyao" ? "乾为天 → 天风姤" : page.name + "结果页"}
            </strong>
            <p>
              {page.id === "bazi"
                ? "共用正式排盘 · 四柱 / 十神 / 藏干 / 典籍依据"
                : page.id === "liuyao"
                  ? "完整固定视觉示例"
                  : "查看布局与等待、失败状态"}
            </p>
            <Icon name="arrow" size={20} />
          </Link>
        </aside>
      </div>
      {page.id === "liuren" && <><LiurenMonthGeneralCulture monthGeneral={result?.chart.month_general}/><LiurenHeavenlyGeneralsCulture /></>}
      {page.id === "yijing" && <YijingClassicLibrary />}
      {page.id === "fengshui" && <FengshuiBazhaiCulture />}
      <section className="entry-guide">
        <div>
          <span className="eyebrow">开始之前</span>
          <h2>把边界，也看清</h2>
          <div className="entry-tags">
            {page.tags.map((tag) => (
              <span key={tag}>{tag}</span>
            ))}
          </div>
        </div>
        <div className="entry-questions">
          {page.questions.map(([question, answer]) => (
            <details key={question}>
              <summary>
                {question}
                <Icon name="chevron" size={16} />
              </summary>
              <p>{answer}</p>
            </details>
          ))}
        </div>
      </section>
      <div className="entry-return">
        <Link className="text-action" href="/">
          返回全部工具
          <Icon name="arrow" size={16} />
        </Link>
        <p>{page.id === "liuyao" ? "仅起卦时间与爻值发送到本次排盘接口；备注不发送、不写入结果链接或历史。" : "资料仅存在当前页面，不上传、不写入历史记录。"}</p>
      </div>
    </div>
  );
}
