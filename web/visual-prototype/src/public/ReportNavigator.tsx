import { useId, useEffect, useRef, useState, type RefObject } from "react";
import { Icon } from "../shared/Icon";
import "./report-navigator.css";
import { prepareReportPrint } from "./reportPrint";

/** UI-only reporting index: reads explicit section labels from the current
 * mounted report. It neither reads prediction data nor duplicates evidence.
 * Nested detail cards remain under their parent chapter in the index. */
type Chapter = { element: HTMLElement; label: string; kind: string };
function collect(root: HTMLElement): Chapter[] {
  const sections = [...root.querySelectorAll<HTMLElement>("[data-report-section]")];
  const candidates = sections.flatMap(element => {
    // An inner DualLayer (if any) owns its own index. Do not index a hidden
    // or a nested subsection, even when a professional section is expanded.
    if (element.closest(".dual-layer") !== root) return [];
    const nested = !!element.parentElement?.closest("[data-report-section]");
    // Nested evidence is necessary when a screen (e.g. 人生总览) has no
    // separate top-level evidence chapter. Prefer the top-level one when
    // it exists, keeping the public directory compact.
    if (nested && element.dataset.reportKind !== "evidence") return [];
    // A chapter in a native closed disclosure remains a valid destination
    // (e.g. 八字典籍依据 inside the audit accordion). Use the outermost
    // closed disclosure for visibility; CSS-hidden/unmounted tabs still fail.
    let visibleRoot: HTMLElement = element;
    for (let parent = element.parentElement; parent && parent !== root; parent = parent.parentElement) {
      if (parent.hidden || getComputedStyle(parent).display === "none") return [];
      if (parent instanceof HTMLDetailsElement && !parent.open) visibleRoot = parent;
    }
    if (element.hidden || getComputedStyle(element).display === "none" || !visibleRoot.getClientRects().length) return [];
    const label = element.dataset.reportSection?.trim();
    if (!label) return [];
    return [{ element, label, kind: element.dataset.reportKind || "chapter", nested }];
  });
  const topEvidence = candidates.some(item => !item.nested && item.kind === "evidence");
  return candidates.filter(item => !item.nested || !topEvidence).map(({element,label,kind}) => ({element,label,kind}));
}
export function ReportNavigator({ container, printable = false }: { container: RefObject<HTMLDivElement | null>; printable?: boolean }) {
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [expanded, setExpanded] = useState(false);
  const controlsId = useId();
  const cleanupPrint = useRef<(() => void) | null>(null);
  const [printError, setPrintError] = useState(false);
  useEffect(() => () => cleanupPrint.current?.(), [printable]);
  function printCurrent() {
    const root = container.current;
    if (!printable || !root?.isConnected || !collect(root).some(item => item.kind === "core")) return;
    setPrintError(false);
    if (!window.confirm("仅打印当前已展开的解读区域，不含其他页面。文件可能含个人资料；请自行保管，并关闭浏览器打印页眉页脚，避免保存网址参数。继续打印或另存 PDF？")) return;
    cleanupPrint.current?.();
    try {
      cleanupPrint.current = prepareReportPrint(root);
      window.print();
    } catch {
      cleanupPrint.current?.();
      setPrintError(true);
    }
  }
  useEffect(() => {
    const root = container.current;
    if (!root) return;
    const sync = () => {
      const next = collect(root);
      if (!next.some(item => item.kind === "core")) setExpanded(false);
      setChapters(prev => prev.length === next.length && prev.every((item, i) => item.element === next[i].element && item.label === next[i].label && item.kind === next[i].kind) ? prev : next);
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-report-section", "data-report-kind", "hidden", "open", "class"] });
    return () => observer.disconnect();
  }, [container]);
  const core = chapters.find(item => item.kind === "core");
  // Before a result (e.g. yearly's initial shared wrapper) the directory
  // must stay absent. A report with no other chapter needs no directory.
  if (!core || (!printable && chapters.length < 2)) return null;
  const evidence = chapters.find(item => item.kind === "evidence");

  function jump(item: Chapter) {
    setExpanded(false);
    const target = item.element;
    if (!target.isConnected || !container.current?.contains(target)) return;
    const detail = target.querySelector<HTMLDetailsElement>(":scope > details");
    // A clicked section is an explicit request to read that section. Open
    // its ancestor native disclosures and own disclosure; never switch to pro & never render
    // TechnicalOnly content in public mode.
    for (let parent = target.parentElement; parent && parent !== container.current; parent = parent.parentElement) {
      if (parent instanceof HTMLDetailsElement) parent.open = true;
    }
    if (detail) detail.open = true;
    requestAnimationFrame(() => {
      if (!target.isConnected || !container.current?.contains(target)) return;
      const focus = detail?.querySelector<HTMLElement>(":scope > summary") || target;
      if (!focus.hasAttribute("tabindex") && focus === target) focus.tabIndex = -1;
      focus.focus({ preventScroll: true });
      target.scrollIntoView({ block: "start", behavior: "instant" });
    });
  }
  const ordered = [core, ...chapters.filter(item => item !== core)];
  return <nav className="report-navigator" aria-label="本报告章节导航" data-testid="report-navigator" onKeyDown={event => {
    if (event.key === "Escape" && expanded) {
      setExpanded(false);
      event.currentTarget.querySelector<HTMLButtonElement>(".report-directory-toggle")?.focus();
      event.preventDefault();
    }
  }}>
    <div className="report-navigator-bar">
      <button type="button" className="report-directory-toggle" aria-expanded={expanded} aria-controls={controlsId} onClick={event => {
        if (!expanded) {
          const nav = event.currentTarget.closest(".report-navigator");
          requestAnimationFrame(() => { if (nav?.isConnected && nav.getBoundingClientRect().top > 10) nav.scrollIntoView({ block: "start", behavior: "instant" }); });
        }
        setExpanded(value => !value);
      }}>
        <Icon name="menu" size={17} /><span>报告目录<small>{chapters.length} 节</small></span><Icon name="chevron" size={13} />
      </button>
      <button type="button" className="report-quick-jump" aria-label="跳转到核心解读" onClick={() => jump(core)}>核心</button>
      {evidence && <button type="button" className="report-quick-jump" aria-label="跳转到典籍或依据" onClick={() => jump(evidence)}>依据</button>}
      {printable && <button type="button" className="report-quick-jump report-print-button" onClick={printCurrent} aria-label="打印当前解读或另存 PDF">打印/PDF</button>}
      {printError && <span role="status">未能打开打印窗口，请重试。</span>}
    </div>
    <div id={controlsId} className="report-navigator-list" hidden={!expanded}>
      <ol>{ordered.map((item, index) => <li key={index}>
        <button type="button" onClick={() => jump(item)}><span>{String(index + 1).padStart(2, "0")}</span>{item.label}<Icon name="chevron" size={14} /></button>
      </li>)}</ol>
    </div>
  </nav>;
}
