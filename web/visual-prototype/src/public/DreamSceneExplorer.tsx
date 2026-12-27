import { useEffect, useRef, useState } from "react";
import { lookupDreamCulture, type DreamCultureMatch } from "./api";
import "./dream-scene-explorer.css";

// The titles and synthetic descriptions correspond to the existing
// reviewed cases (DREAM_KNOWLEDGE_BATCH_01/02/03/05 and the two Menglin narrow-scene admissions). This is only a
// discovery index, never an interpretation cache. Submit goes through
// the same reviewed API on both pages.
export const DREAM_SCENE_EXAMPLES = [
  { label: "蛇咬", scene: "蛇咬人", category: "动物", glyph: "巳", hint: "被蛇咬住手", example: "我梦见一条蛇咬住我的手" },
  { label: "入水", scene: "自在水中", category: "自然", glyph: "水", hint: "身处水中自在", example: "我梦见我在水里感到很自在" },
  { label: "火中", scene: "身在火中", category: "自然", glyph: "火", hint: "自己站在火里", example: "我梦见我站在火里" },
  { label: "飞天", scene: "人飞上天", category: "动作", glyph: "云", hint: "飞向天空", example: "我梦见我飞向天空" },
  { label: "坠井", scene: "人坠井中", category: "动作", glyph: "井", hint: "掉进井里", example: "我梦见我掉进井里" },
  { label: "乘龙", scene: "乘龙入水", category: "动物", glyph: "龙", hint: "骑龙进入水中", example: "我梦见我骑着一条龙进入河里" },
  { label: "游鱼", scene: "群鱼游水", category: "动物", glyph: "鱼", hint: "群鱼游水", example: "我梦见一群鱼在水里游" },
  { label: "新屋", scene: "屋宅更新", category: "家宅", glyph: "舍", hint: "自家房屋翻修", example: "我梦见我家的房子正在翻修" },
  { label: "兄弟", scene: "兄弟相打", category: "人物", glyph: "人", hint: "兄弟相打", example: "我梦见我的两个兄弟在打架" },
  { label: "拾钱", scene: "拾得钱物", category: "物品", glyph: "财", hint: "捡到钱币", example: "我梦见我捡到了钱" },
  { label: "死亡", scene: "见人死自死", category: "人物", glyph: "人", hint: "梦见自己死亡", example: "我梦见自己死了" },
  { label: "复活", scene: "死人复活", category: "人物", glyph: "生", hint: "梦见死者复活", example: "我梦见死人复活了" },
  { label: "掉牙", scene: "齿自落", category: "身体", glyph: "齿", hint: "牙齿自行掉落", example: "我梦见自己掉牙齿" },
  { label: "虎入宅", scene: "虎入宅中", category: "动物", glyph: "虎", hint: "老虎进入家中", example: "我梦见一只老虎跑进我家" },
  { label: "棺入宅", scene: "将棺入宅", category: "家宅", glyph: "舍", hint: "棺材被抬进家中", example: "我梦见棺材被抬进我家" },
  { label: "路遇雨", scene: "行路逢雨", category: "自然", glyph: "雨", hint: "在路上遇到雨", example: "我梦见在路上遇到雨" },
  { label: "天火烧门", scene: "天火烧门", category: "自然", glyph: "火", hint: "天火烧了家门", example: "我梦见天火烧了我家门" },
  { label: "蛇游水", scene: "蛇行水内", category: "动物", glyph: "巳", hint: "蛇在水里游动", example: "我梦见一条蛇在水里游" },
  { label: "桥跨大河", scene: "桥跨大河", category: "自然", glyph: "桥", hint: "桥横跨大河", example: "我梦见一座桥横跨大河" },
  { label: "古代会试", scene: "古代会试", category: "文化", glyph: "科", hint: "古代科举会试（非现代考试）", example: "我梦见我在古代参加科举会试" },
  { label: "婚礼称贺", scene: "婚礼称贺", category: "人物", glyph: "礼", hint: "本人婚礼受到宾客祝贺", example: "我梦见自己举行婚礼并受到宾客祝贺" },
  { label: "忽起大风", scene: "忽起大风", category: "自然", glyph: "风", hint: "突然刮起大风", example: "我梦见突然刮起大风" },
  { label: "檐水滴成冰", scene: "檐水滴成冰", category: "自然", glyph: "冰", hint: "屋檐滴水结成冰", example: "我梦见屋檐滴下的水结成冰" },
  { label: "亡故亲人和思念", scene: "亡故亲人和思念", category: "人物", glyph: "思", hint: "梦见已故亲友且自述思念", example: "梦见已故母亲，非常思念她" },
] as const;

type Example = typeof DREAM_SCENE_EXAMPLES[number];

const CATEGORIES = ["全部", ...new Set(DREAM_SCENE_EXAMPLES.map((item) => item.category))];

export function DreamSceneExplorer({ prefix, dream, onSelect }: {
  prefix: "dream-culture-library" | "dream-interpret-example";
  dream: string;
  onSelect: (example: string) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const requestVersion = useRef(0);
  const openerRef = useRef<HTMLButtonElement | null>(null);
  const [selected, setSelected] = useState<Example | null>(null);
  const [entry, setEntry] = useState<DreamCultureMatch | null>(null);
  const [reading, setReading] = useState(false);
  const [readError, setReadError] = useState("");
  useEffect(() => () => { requestVersion.current += 1; }, []);

  async function readExample(item: Example, opener?: HTMLButtonElement) {
    // Only a fixed public example may be looked up. Never read, replace or
    // submit the user's narrative, and never infer a match from a category.
    if (opener) openerRef.current = opener;
    const version = ++requestVersion.current;
    setSelected(item);
    setEntry(null);
    setReadError("");
    setReading(true);
    if (!dialogRef.current?.open) dialogRef.current?.showModal();
    try {
      const data = await lookupDreamCulture(item.example);
      if (version !== requestVersion.current) return;
      const match = data.matches[0];
      const nonempty = (value: unknown) => typeof value === "string" && value.trim().length > 0;
      // Missing, ambiguous or mismatched replies cannot become a library entry.
      if (data.status !== "reviewed_cultural_matches" || data.matches.length !== 1 ||
          match?.scene !== item.scene || match.evidence_level !== "C" ||
          !nonempty(match.short_quote) || !nonempty(match.cultural_reading)) {
        setReadError("本次没有返回与此场景唯一且严格对应的已审核条目，暂不展示原文。");
      } else {
        setEntry(match);
      }
    } catch {
      if (version === requestVersion.current) setReadError("原典查阅暂不可用，请稍后重试。");
    } finally {
      if (version === requestVersion.current) setReading(false);
    }
  }

  function closeReader() {
    requestVersion.current += 1;
    setSelected(null);
    setEntry(null);
    setReadError("");
    setReading(false);
    openerRef.current?.focus();
  }

  const [category, setCategory] = useState("全部");
  const [keyword, setKeyword] = useState("");
  const normalized = keyword.trim();
  const items = DREAM_SCENE_EXAMPLES.filter((item) =>
    (category === "全部" || item.category === category) &&
    (!normalized || [item.label, item.scene, item.hint, item.example].some((value) => value.includes(normalized)))
  );
  const grid = prefix === "dream-culture-library" ? prefix + "-grid" : "dream-interpret-examples-grid";
  return (
    <>
      <div className="dream-scene-filters">
        <label>场景分类
          <select aria-label="场景分类" value={category} onChange={(event) => setCategory(event.target.value)}>
            {CATEGORIES.map((value) => <option key={value}>{value}</option>)}
          </select>
        </label>
        <label>检索示例
          <input aria-label="检索示例" type="search" value={keyword} maxLength={60} onChange={(event) => setKeyword(event.target.value)} placeholder="例如：蛇、雨、掉牙" />
        </label>
        <span role="status">显示 {items.length} / {DREAM_SCENE_EXAMPLES.length} 项</span>
      </div>
      <div className={grid}>
        {items.map((item) => (
          <div className="dream-scene-card" key={item.label}>
          <button
            type="button"
            className={prefix + "-item"}
            aria-label={`填入${item.label}梦境示例`}
            aria-pressed={dream === item.example}
            onClick={() => onSelect(item.example)}
          >
            <span className={prefix + "-glyph"} aria-hidden="true">{item.glyph}</span>
            <span className={prefix + "-copy"}>
              <strong>{item.label}</strong>
              <small>{item.hint}</small>
            </span>
            <span className={prefix + "-arrow"} aria-hidden="true">↗</span>
          </button>
          <button className="dream-scene-read" type="button" aria-haspopup="dialog"
            aria-label={`独立查阅${item.scene}原典`}
            onClick={(event) => void readExample(item, event.currentTarget)}>
            查阅此条原典
          </button>
          </div>
        ))}
      </div>
      <dialog ref={dialogRef} className="dream-scene-reader" aria-labelledby={`${prefix}-reader-title`}
        onClose={closeReader} onCancel={() => { requestVersion.current += 1; }}>
        <div className="dream-scene-reader-head">
          <span className="eyebrow">已审场景 · 独立文化查阅</span>
          <button type="button" className="dream-scene-read" autoFocus onClick={() => dialogRef.current?.close()}>返回原查找</button>
        </div>
        <h3 id={`${prefix}-reader-title`}>{selected?.scene ?? "梦象原典"}</h3>
        {selected && <p>具体所指：{selected.hint}。仅查目录中的公开示例，不提交或修改你填写的梦境。</p>}
        {reading && <p role="status">正在查阅此条已审核梦象…</p>}
        {readError && <p role="alert">{readError}</p>}
        {entry && selected && <article data-testid="dream-scene-reader-entry">
          <h4>古籍原文短引</h4>
          <blockquote>{entry.short_quote}</blockquote>
          <h4>文化记载</h4>
          <p>{entry.cultural_reading}</p>
          <h4>典籍出处与审核状态</h4>
          <p>出处：{typeof entry.source_title === "string" && entry.source_title.trim() ? entry.source_title : "本次未返回来源书名"} · C级审核证据</p>
          <p>版本、卷页未由本接口返回，不补造出处；传统文化记录并非个人吉凶预测或心理、医学诊断。</p>
          <h4>同类已审场景目录</h4>
          <p>仅按目录分类供另行查阅，不代表这些场景含义相同或与你的叙述匹配。</p>
          <div className="dream-scene-related">
            {DREAM_SCENE_EXAMPLES.filter(other => other.category === selected.category && other.scene !== selected.scene).map(other =>
              <button key={other.scene} type="button" className="dream-scene-read"
                aria-label={`继续查阅${other.scene}原典`} onClick={() => void readExample(other)}>{other.scene}</button>)}
            {DREAM_SCENE_EXAMPLES.filter(other => other.category === selected.category && other.scene !== selected.scene).length === 0 && <span>暂无同类其他已审核示例。</span>}
          </div>
        </article>}
      </dialog>
      {items.length === 0 && <p className="dream-scene-no-results">没有对应的已审示例。你仍可在下方写下所见梦境，实际查阅审核知识库。</p>}
    </>
  );
}
