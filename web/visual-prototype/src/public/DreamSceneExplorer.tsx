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
  { label: "猫捉老鼠", scene: "猫捉老鼠", category: "动物", glyph: "猫", hint: "猫捕捉老鼠", example: "梦见猫捉老鼠" },
  { label: "猫吞活鱼", scene: "猫吞活鱼", category: "动物", glyph: "猫", hint: "猫明确吞下活鱼", example: "梦见猫吞下一条活鱼" },
  { label: "狗咬人", scene: "狗咬人", category: "动物", glyph: "犬", hint: "狗咬了人", example: "梦见狗咬我" },
  { label: "两狗互咬", scene: "两狗互咬", category: "动物", glyph: "犬", hint: "两只狗彼此相咬", example: "梦见两只狗互相咬" },
  { label: "狗说人话", scene: "狗说人话", category: "动物", glyph: "犬", hint: "狗开口说人话", example: "梦见狗竟然口吐人言" },
  { label: "母猪生小猪", scene: "母猪生小猪", category: "动物", glyph: "猪", hint: "母猪分娩小猪", example: "梦见母猪生下小猪" },
  { label: "小孩骑马", scene: "小孩骑马", category: "动物", glyph: "马", hint: "小孩骑在马上", example: "梦见一个小孩骑马" },
  { label: "燕子梁间飞舞", scene: "燕子梁间飞舞", category: "动物", glyph: "燕", hint: "燕子在房梁间飞舞", example: "梦见燕子在房梁间飞舞" },
  { label: "燕子林木筑巢", scene: "燕子林木筑巢", category: "动物", glyph: "燕", hint: "燕子在树林中筑巢", example: "梦见燕子在林间树上筑巢" },
  { label: "钓得大鱼", scene: "钓得大鱼", category: "动物", glyph: "鱼", hint: "垂钓并实际钓得大鱼", example: "梦见钓到一条大鱼" },
  { label: "鱼飞在天", scene: "鱼飞在天", category: "动物", glyph: "鱼", hint: "鱼在天空飞行", example: "梦见鱼在天空飞" },
  { label: "怕雷捂耳", scene: "怕雷捂耳", category: "自然", glyph: "雷", hint: "因害怕雷声而捂住耳朵", example: "梦见怕雷声而捂住耳朵" },
  { label: "露中行走衣鞋湿", scene: "露中行走衣鞋湿", category: "自然", glyph: "露", hint: "露水中行走，衣服鞋履都湿", example: "梦见在露水中走路衣服和鞋都湿了" },
  { label: "雪落身上", scene: "雪落身上", category: "自然", glyph: "雪", hint: "雪落在自身", example: "梦见雪落在我身上" },
  { label: "卧在雪地", scene: "卧在雪地", category: "自然", glyph: "雪", hint: "自己躺在雪地上", example: "梦见自己躺在雪地上" },
  { label: "卧在椅上", scene: "卧在椅上", category: "动作", glyph: "椅", hint: "自己卧在椅上", example: "梦见自己躺在椅子上" },
  { label: "铺设被褥", scene: "铺设被褥", category: "动作", glyph: "褥", hint: "自己铺设被褥", example: "梦见铺被褥" },
  { label: "堂屋倾塌", scene: "堂屋倾塌", category: "家宅", glyph: "舍", hint: "堂屋明确倾倒塌陷", example: "梦见堂屋倾塌" },
  { label: "外人端坐堂屋主位", scene: "外人端坐堂屋主位", category: "家宅", glyph: "堂", hint: "外人坐在自家堂屋主人之位", example: "梦见外人端坐在自家堂屋主位像主人一样" },
  {"label": "科举看榜", "scene": "科举看榜", "category": "文化", "glyph": "榜", "hint": "查看古代科举榜，非现代成绩", "example": "梦见自己查看古代科举榜单"},
  {"label": "自家屋内起火", "scene": "自家屋内起火", "category": "家宅", "glyph": "火", "hint": "明确自家屋内起火", "example": "梦见我家屋内起火"},
  {"label": "邻火延烧自家", "scene": "邻火延烧自家", "category": "家宅", "glyph": "火", "hint": "邻家火延烧至自己房屋", "example": "梦见邻居家起火蔓延到我家房子"},
  {"label": "持火把行路", "scene": "持火把行路", "category": "动作", "glyph": "火", "hint": "手持火把赶路，不是手电筒", "example": "梦见自己举着火把在路上行走"},
  {"label": "盗贼入室后离开", "scene": "盗贼入室后离开", "category": "家宅", "glyph": "舍", "hint": "盗贼进入房间后明确离开", "example": "梦见小偷进入我家房间后又离开"},
  { label: "与人对坐流泪", scene: "与人对坐流泪", category: "人物", glyph: "泪", hint: "本人和他人相对而坐并流泪", example: "梦见和人对坐流泪" },
  { label: "放声大哭且流泪", scene: "放声大哭且流泪", category: "动作", glyph: "泪", hint: "本人放声大哭并有泪流下，非泛哭泣", example: "梦见自己放声大哭泪流满面" },
  {"label": "屋内乘船", "scene": "屋内乘船", "category": "舟船", "glyph": "舟", "hint": "明确本人在房间内部乘船", "example": "梦见我在房间里坐船"},
  {"label": "乘船看日月", "scene": "乘船看日月", "category": "舟船", "glyph": "舟", "hint": "乘船时观看太阳和月亮两者", "example": "梦见我乘船看日月"},
  {"label": "登舟渡关津", "scene": "登舟渡关津", "category": "舟船", "glyph": "舟", "hint": "明确登舟并渡过关津，非泛乘船过河", "example": "梦见登舟渡关津"},
  {"label": "船中饮酒", "scene": "船中饮酒", "category": "舟船", "glyph": "舟", "hint": "本人在船上饮酒", "example": "梦见我在船上喝酒"},
  {"label": "身卧小舟", "scene": "身卧小舟", "category": "舟船", "glyph": "舟", "hint": "本人卧在小舟中，不是泛乘船", "example": "梦见我躺在小船里"},
  {"label": "船舱漏水沾衣", "scene": "船舱漏水沾衣", "category": "舟船", "glyph": "舟", "hint": "船舱漏水并沾湿衣服", "example": "梦见船舱漏水弄湿我的衣服"},
  {"label": "江中覆舟获另一船救上岸", "scene": "江中覆舟获另一船救上岸", "category": "舟船", "glyph": "舟", "hint": "本人江中覆舟，由另一船救扶上岸", "example": "梦见我在江里翻船后被另一艘船救上岸"},
  {"label": "顺帆达岸", "scene": "顺帆达岸", "category": "舟船", "glyph": "舟", "hint": "明确帆船顺风并达岸", "example": "梦见顺帆达岸"},
  {"label": "大鱼在盆水中跳跃", "scene": "大鱼在盆水中跳跃", "category": "物品", "glyph": "盆", "hint": "鱼在盆里的水中跳跃，不等于鱼游泳、钓鱼或鱼跃出水面。", "example": "梦见一条大鱼在水盆里跳跃"},
  {"label": "洗澡后挂浴巾于门上", "scene": "洗澡后挂浴巾于门上", "category": "物品", "glyph": "巾", "hint": "洗澡与把巾挂到门上均需明确；不匹配泛洗澡或单独挂巾场景。", "example": "梦见我洗澡后把浴巾挂在门上"},
  {"label": "披被子当衣服", "scene": "披被子当衣服", "category": "物品", "glyph": "被", "hint": "将被子披作衣服，不能扩展为正常盖被、穿衣或被褥类泛释。", "example": "梦见披被作衣裳"},
  {"label": "把褥子当被子盖", "scene": "把褥子当被子盖", "category": "物品", "glyph": "褥", "hint": "明确把褥子用作被子，不匹配反向使用、普通盖被或铺褥；不保留相邻吉凶字样。", "example": "梦见将褥作被"},
  {"label": "与人相对举杯", "scene": "与人相对举杯", "category": "物品", "glyph": "杯", "hint": "明确彼此相向举杯，不意味着实际饮酒、祝酒、关系结果或现实事件。", "example": "梦见举杯相向"},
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
