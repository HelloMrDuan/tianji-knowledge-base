import { Dialog } from "../shared/Dialog";
import { Icon } from "../shared/Icon";
import { Link } from "../shared/router";
import { domainPages } from "./domainPages";
import { scenarioProducts } from "./scenarioProducts";

// Same approved public homepage priorities, no extra routes or ability claims.
const priority = ["daily", "weekly", "monthly", "yearly", "romance", "career", "bazi-profile", "dream", "compatibility", "life", "question"];
const displayNames: Record<string, string> = {
  daily: "今日运势", weekly: "本周运势", monthly: "本月运势", yearly: "流年运势",
  "bazi-profile": "八字命理", dream: "解梦", compatibility: "缘分合盘",
};
export function isScenePath(path: string) {
  return scenarioProducts.some(item => item.href === path) || path === "/dream-culture" ||
    domainPages.some(item => path === `/${item.id}` || path === `/${item.id}/result`);
}

export function SceneNavigator({ path, onClose }: { path: string; onClose: () => void }) {
  return <Dialog className="scene-navigator public-dialog" title="选择测算场景" onClose={onClose}>
    <nav aria-label="全部测算入口">
      <section>
        <h3>生活场景</h3>
        <div className="scene-navigator-grid">
          {priority.map(id => {
            const item = scenarioProducts.find(p => p.id === id)!;
            return <Link key={id} href={item.href!} onClick={onClose}
              aria-current={path === item.href ? "page" : undefined}>
              <span className="scene-navigator-glyph" aria-hidden="true">{item.glyph}</span>
              <span>{displayNames[id] || item.name}</span>
              <Icon name="chevron" size={14} />
            </Link>;
          })}
        </div>
      </section>
      <section>
        <h3>专业排盘</h3>
        <div className="scene-navigator-grid">
          {domainPages.map(item => <Link key={item.id} href={`/${item.id}`} onClick={onClose}
            aria-current={path === `/${item.id}` ? "page" : undefined}>
            <span className="scene-navigator-glyph" aria-hidden="true">{item.glyph}</span>
            <span>{item.name}</span>
            <Icon name="chevron" size={14} />
          </Link>)}
        </div>
      </section>
    </nav>
  </Dialog>;
}
