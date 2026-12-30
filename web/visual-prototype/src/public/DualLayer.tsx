/**
 * TJ-031.22 全站双层模式共享壳。
 *
 * - 大众解读（public，默认）/ 专业详解（pro）一键切换，选择保存在
 *   localStorage["tianji.dual-layer-mode"]，全站共用。
 * - 大众模式：只展示核心解读、分类分析与可视化；专业内容收进默认折叠的
 *   ProfessionalSection / EvidenceSection，只给一句白话摘要。
 * - 技术字段（规则编号、内部状态码、技术契约、trace/JSON）一律包在
 *   <TechnicalOnly> 里：大众模式下根本不进 DOM，专业模式才渲染。
 * - 未决结论不用连续堆积的“暂不可判断”：各页把多条未决合并成一句
 *   <UndecidedNote> 自然中文，详情只在专业详解里展开。
 * - 本文件只管呈现层：不计算、不改口径、不碰后端与密封数据。
 */
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import "./dual-layer.css";
import "./report-core-art.css";
import { ReportNavigator } from "./ReportNavigator";

export type DualLayerMode = "public" | "pro";

export const DUAL_LAYER_MODE_KEY = "tianji.dual-layer-mode";

export function resolveDualLayerMode(raw: string | null | undefined): DualLayerMode {
  return raw === "pro" ? "pro" : "public";
}

const DualLayerContext = createContext<{
  mode: DualLayerMode;
  setMode: (mode: DualLayerMode) => void;
}>({ mode: "public", setMode: () => {} });

export function useDualLayerMode() {
  const ctx = useContext(DualLayerContext);
  return {
    mode: ctx.mode,
    setMode: ctx.setMode,
    isPublic: ctx.mode === "public",
    isPro: ctx.mode === "pro",
  };
}

export function DualLayer({ children, printable = false }: { children: ReactNode; printable?: boolean }) {
  const layerRef = useRef<HTMLDivElement>(null);
  const [mode, setModeState] = useState<DualLayerMode>("public");
  useEffect(() => {
    try {
      setModeState(resolveDualLayerMode(window.localStorage.getItem(DUAL_LAYER_MODE_KEY)));
    } catch {
      /* 存储不可用时只本次生效，默认大众模式 */
    }
  }, []);
  function setMode(next: DualLayerMode) {
    setModeState(next);
    try {
      window.localStorage.setItem(DUAL_LAYER_MODE_KEY, next);
    } catch {
      /* 存储不可用时只本次生效 */
    }
  }
  return (
    <DualLayerContext.Provider value={{ mode, setMode }}>
      <div ref={layerRef} className="dual-layer" data-mode={mode}>
        <ReportNavigator container={layerRef} printable={printable} />
        {children}
      </div>
    </DualLayerContext.Provider>
  );
}

/** 每页结果区顶部的一键切换：大众解读 / 专业详解。 */
export function DualLayerToggle() {
  const { mode, setMode } = useDualLayerMode();
  return (
    <div
      className="dual-layer-toggle"
      role="tablist"
      aria-label="解读模式切换"
      data-testid="dual-layer-toggle"
      data-mode={mode}
    >
      <button
        type="button"
        role="tab"
        aria-selected={mode === "public"}
        className={mode === "public" ? "active" : ""}
        onClick={() => setMode("public")}
      >
        大众解读
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={mode === "pro"}
        className={mode === "pro" ? "active" : ""}
        onClick={() => setMode("pro")}
      >
        专业详解
      </button>
    </div>
  );
}

/** 核心解读卡：每页第一屏，先给一句话主要结论，再给 2–4 句白话要点。 */
export function CoreInterpretation({
  eyebrow,
  title,
  children,
  locateOnArrival = false,
}: {
  eyebrow?: string;
  title: string;
  children: ReactNode;
  locateOnArrival?: boolean;
}) {
  const coreRef = useRef<HTMLElement>(null);
  // Only pages that mount a newly requested live report opt in. A theme,
  // interpretation-mode, or late evidence update never repositions the reader.
  useEffect(() => {
    if (!locateOnArrival) return;
    let frame = 0;
    let cancelled = false;
    let remainingFrames = 24;
    let deadline = 0;
    let alignedY = 0;
    const inputs = ["pointerdown", "touchstart", "wheel", "keydown"] as const;
    const stop = () => {
      cancelled = true;
      window.cancelAnimationFrame(frame);
      for (const name of inputs) window.removeEventListener(name, stop, true);
    };
    for (const name of inputs) window.addEventListener(name, stop, { capture: true, passive: true });
    const verifyArrival = () => {
      const core = coreRef.current;
      if (cancelled || !core?.isConnected || document.activeElement !== core) return stop();
      // The new directory and browser scroll anchoring can settle after the
      // first frame. Correct an obscured result only during initial arrival,
      // never while the reader is interacting or after the bounded window.
      const heading = core.querySelector("h2")?.getBoundingClientRect();
      const lead = core.querySelector(".dual-core-lead")?.getBoundingClientRect();
      const directory = core.closest(".dual-layer")?.querySelector(".report-navigator")?.getBoundingClientRect();
      const mobileNav = document.querySelector(".mobile-bottom-nav")?.getBoundingClientRect();
      const bottom = mobileNav && mobileNav.height > 0 && mobileNav.top > 0 ? Math.min(window.innerHeight, mobileNav.top) : window.innerHeight;
      // Once the reader or an explicit navigation has gone deeper than the
      // freshly aligned heading, do not pull the page back to the core.
      // A rollback towards the form remains eligible for bounded correction.
      if (heading && window.scrollY > alignedY + 1 && heading.bottom <= Math.max(0, directory?.bottom ?? 0)) return stop();
      if (heading && (heading.top < Math.max(0, directory?.bottom ?? 0) || heading.bottom > bottom || (lead && lead.top + 16 > bottom))) {
        core.scrollIntoView({ block: "start", behavior: "instant" });
        alignedY = window.scrollY;
      }
      if (--remainingFrames > 0 && performance.now() < deadline) frame = window.requestAnimationFrame(verifyArrival);
      else stop();
    };
    frame = window.requestAnimationFrame(() => {
      const core = coreRef.current;
      if (cancelled || !core?.isConnected) return stop();
      deadline = performance.now() + 400;
      core.focus({ preventScroll: true });
      core.scrollIntoView({ block: "start", behavior: "instant" });
      alignedY = window.scrollY;
      frame = window.requestAnimationFrame(verifyArrival);
    });
    return stop;
  }, [locateOnArrival]);
  return (
    <section ref={coreRef} tabIndex={locateOnArrival ? -1 : undefined} className="dual-core" aria-label="核心解读" data-report-section="核心解读" data-report-kind="core" data-testid="core-interpretation">
      {eyebrow ? <span className="eyebrow">{eyebrow}</span> : null}
      <h2>{title}</h2>
      <div className="dual-core-body">{children}</div>
    </section>
  );
}

/**
 * 专业详解区：大众模式默认折叠，只显示一句白话摘要；专业模式默认展开。
 *  children 内部的技术字段必须再包一层 <TechnicalOnly>，大众模式下不进 DOM。
 */
export function ProfessionalSection({
  id,
  title,
  summary,
  children,
}: {
  id: string;
  title: string;
  summary: string;
  children: ReactNode;
}) {
  const { isPro } = useDualLayerMode();
  return (
    <section className="dual-professional" aria-label={title} data-report-section={title} data-report-kind="detail" data-testid="professional-section">
      <details open={isPro}>
        <summary>
          <span className="dual-professional-title">{title}</span>
          <span className="dual-professional-summary">{summary}</span>
          <span className="dual-professional-hint" aria-hidden="true"><span className="when-closed">展开查看</span><span className="when-open">收起</span></span>
        </summary>
        <div className="dual-professional-body" id={id}>
          {children}
        </div>
      </details>
    </section>
  );
}

/** 典籍依据与计算说明：默认折叠，来源与适用条件完整保留。 */
export function EvidenceSection({
  id,
  title,
  summary,
  children,
}: {
  id: string;
  title: string;
  summary: string;
  children: ReactNode;
}) {
  const { isPro } = useDualLayerMode();
  return (
    <section className="dual-evidence" aria-label={title} data-report-section={title} data-report-kind="evidence" data-testid="evidence-section">
      <details open={isPro}>
        <summary>
          <span className="dual-professional-title">{title}</span>
          <span className="dual-professional-summary">{summary}</span>
          <span className="dual-professional-hint" aria-hidden="true"><span className="when-closed">展开查看</span><span className="when-open">收起</span></span>
        </summary>
        <div className="dual-professional-body" id={id}>
          {children}
        </div>
      </details>
    </section>
  );
}

/** 只在专业详解模式渲染：规则编号、内部状态码、技术契约、trace、JSON 原文。 */
export function TechnicalOnly({ children }: { children: ReactNode }) {
  const { isPro } = useDualLayerMode();
  if (!isPro) return null;
  return <>{children}</>;
}

/**
 * 未决结论的一句自然中文说明。各页把同一主题的多条未决合并成一句放在这里，
 * 不要在页面上连续堆积多段“暂不可判断”。
 */
export function UndecidedNote({ text }: { text: string }) {
  return (
    <p className="dual-undecided" data-testid="undecided-note">
      {text}
    </p>
  );
}
