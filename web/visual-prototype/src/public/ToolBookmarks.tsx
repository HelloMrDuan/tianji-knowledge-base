import { useEffect, useState } from "react";
import { Icon } from "../shared/Icon";
import { Link } from "../shared/router";
import { domainPages } from "./domainPages";
import { scenarioProducts } from "./scenarioProducts";
import "./tool-bookmarks.css";
import { normalizeToolBookmarks } from "./toolBookmarkModel";

export const TOOL_BOOKMARK_KEY = "tianji.product.tool-bookmarks.v1";
const tools = [
  ...scenarioProducts.filter(p => p.status === "available" && p.href).map(p => ({
    id: `scene:${p.id}`, title: p.id === "dream" ? "梦象文化查阅" : p.name,
    href: p.id === "dream" ? "/dream-culture" : p.href!, glyph: p.glyph, group: "生活场景",
  })),
  ...domainPages.map(p => ({id: `domain:${p.id}`, title: `${p.name}专业工具`, href: `/${p.id}`, glyph: p.glyph, group: "专业排盘"})),
];
const allowed = new Set(tools.map(p => p.id));
export function validToolBookmarks(raw: unknown): string[] {
  return normalizeToolBookmarks(raw, tools.map(p => p.id));
}
function readToolBookmarks(): string[] {
  try { return validToolBookmarks(JSON.parse(localStorage.getItem(TOOL_BOOKMARK_KEY) || "[]")); }
  catch { return []; }
}
export function ToolBookmarks() {
  const [ids, setIds] = useState(readToolBookmarks);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === TOOL_BOOKMARK_KEY || event.key === null) setIds(readToolBookmarks());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  function toggle(id: string) {
    if (!allowed.has(id)) return;
    try {
      // Read current persisted preference, never resurrect a cleared or stale selection.
      const current = readToolBookmarks();
      const next = validToolBookmarks(current.includes(id) ? current.filter(x => x !== id) : [...current,id]);
      if (next.length) localStorage.setItem(TOOL_BOOKMARK_KEY, JSON.stringify(next));
      else localStorage.removeItem(TOOL_BOOKMARK_KEY);
      setIds(next);
      setNotice(next.includes(id) ? "已收藏工具入口" : "已取消工具收藏");
    } catch { setNotice("本机存储不可用，未能保存本次更改。"); }
  }
  return <section className="tool-bookmarks" aria-labelledby="tool-bookmarks-heading" data-testid="tool-bookmarks">
    <header><div><h2 id="tool-bookmarks-heading">常用工具</h2><p>只收藏入口，不保存输入、命盘、梦境或测算结果。收藏仅保存在当前浏览器。</p></div><span aria-label={`已收藏 ${ids.length} 个工具`}>{ids.length}/{tools.length}</span></header>
    {ids.length > 0 ? <ul className="tool-bookmark-saved" aria-label="已收藏的工具">
      {tools.filter(p => ids.includes(p.id)).map(p => <li key={p.id}><Link href={p.href}><span aria-hidden="true">{p.glyph}</span>{p.title}<Icon name="arrow" size={16}/></Link><button type="button" onClick={() => toggle(p.id)} aria-label={`移除工具收藏：${p.title}`}><Icon name="star" size={18}/></button></li>)}
    </ul> : <p className="tool-bookmark-empty">还没有收藏工具。下方选择常用场景，即可一键进入。</p>}
    <details><summary>管理工具收藏</summary>{["生活场景","专业排盘"].map(group => <div key={group}><h3>{group}</h3><div className="tool-bookmark-options">{tools.filter(p => p.group === group).map(p => <button key={p.id} type="button" aria-label={`收藏工具：${p.title}`} aria-pressed={ids.includes(p.id)} onClick={() => toggle(p.id)}><Icon name="star" size={16}/>{p.title}</button>)}</div></div>)}</details>
    <p role="status" className="tool-bookmark-status">{notice}</p>
  </section>;
}
