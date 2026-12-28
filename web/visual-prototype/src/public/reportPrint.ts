/** Print the mounted report only, without moving/copying personal data or
 * changing the screen, opening disclosures, recalculating, or exporting
 * through a server. Markup is scoped to the native print media. */
export function prepareReportPrint(root: HTMLElement): () => void {
  if (!root.isConnected || !document.body.contains(root) || root.closest("form")) {
    throw new Error("report is not a mounted standalone result");
  }
  const marks: Array<[Element, string]> = [];
  const mark = (element: Element, attr: string) => {
    if (!element.hasAttribute(attr)) {
      element.setAttribute(attr, "");
      marks.push([element, attr]);
    }
  };
  let active = true;
  const cleanup = () => {
    if (!active) return;
    active = false;
    window.removeEventListener("afterprint", cleanup);
    window.removeEventListener("pagehide", cleanup);
    for (const [element, attr] of marks.reverse()) element.removeAttribute(attr);
  };
  try {
    // Record screen-hidden elements so a print-specific viewport breakpoint
    // will not inadvertently reveal a previously hidden report pane.
    for (const element of root.querySelectorAll("*")) {
      const style = getComputedStyle(element);
      if (element.hasAttribute("hidden") || style.display === "none" || style.visibility !== "visible") {
        mark(element, "data-tj-print-hidden");
      }
    }
    for (let parent = root.parentElement; parent; parent = parent.parentElement) {
      mark(parent, "data-tj-print-path");
      if (parent === document.body) break;
    }
    mark(root, "data-tj-print-root");
    window.addEventListener("afterprint", cleanup, { once: true });
    window.addEventListener("pagehide", cleanup, { once: true });
    return cleanup;
  } catch (error) {
    cleanup();
    throw error;
  }
}
