import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { Icon } from "../shared/Icon";
import { Link } from "../shared/router";
import { AiInterpretationSection } from "./AiInterpretationSection";
import { lookupDreamCulture, type DreamCultureResponse } from "./api";
import {
  CoreInterpretation,
  DualLayer,
  DualLayerToggle,
  EvidenceSection,
  ProfessionalSection,
  UndecidedNote,
} from "./DualLayer";
import { joinSentences } from "./plainSummary";
import "./dream-culture.css";

import { DREAM_SCENE_EXAMPLES, DreamSceneExplorer } from "./DreamSceneExplorer";

// TJ-019.1: incomplete demand topics; exam has two reviewed narrow ancient scenes, marriage one.
// in WBS listing order (static priority). No demand-count data exists,
// so no dynamic ranking is claimed and no counts are shown.
const MATRIX_TOPICS = [
  { label: "被追" },
  { label: "故人", partial: true, detail: "限梦见已故亲友且明确自述思念；其他场景尚缺" },
  { label: "考试", partial: true, detail: "限古代科举会试、科举看榜；现代考试及其他场景尚缺" },
  { label: "结婚", partial: true, detail: "限本人婚礼受人庆贺；其他场景尚缺" },
  { label: "怀孕" },
  { label: "工作" },
  { label: "死亡", partial: true, detail: "限见人死亡、自身死亡及死者复活；其他场景尚缺" },
] as const;

export function DreamCulturePage() {
  const [dream, setDream] = useState("");
  const [result, setResult] = useState<DreamCultureResponse | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const requestVersion = useRef(0);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  function changeDream(value: string) {
    requestVersion.current += 1;
    setDream(value);
    setResult(null);
    setError("");
    setLoading(false);
  }

  function chooseExample(value: string) {
    changeDream(value);
    // Long mobile catalogues must not start a competing smooth scroll when
    // the user selects consecutive cards. Keep keyboard focus and position.
    textareaRef.current?.focus({ preventScroll: true });
    textareaRef.current?.scrollIntoView({ behavior: "instant", block: "center" });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const clean = dream.trim();
    if (clean.length < 2 || clean.length > 500) {
      setResult(null);
      setError("请填写 2—500 字的梦境叙述。");
      return;
    }
    const version = ++requestVersion.current;
    setLoading(true);
    setError("");
    setResult(null);
    try {
      const data = await lookupDreamCulture(clean);
      if (version === requestVersion.current) setResult(data);
    } catch (cause) {
      if (version === requestVersion.current)
        setError(cause instanceof Error ? cause.message : "梦象查阅失败。");
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }

  return (
    <div className="dream-culture-page">
      <div className="breadcrumb">
        <Link href="/">生活场景</Link>
        <Icon name="chevron" size={12} />
        <span>传统梦象查阅</span>
      </div>
      <section className="dream-culture-hero">
        <span className="eyebrow">梦境有象 · 典籍可查</span>
        <h1>昨夜一梦，古书如何记载？</h1>
        <p>写下你记得的梦境细节，我们仅检索已经人工审核的传统梦象条目。这里呈现的是古代文化中的象征说法，不是预测，也不是心理或医学诊断。</p>
        <span className="dream-culture-stamp" aria-hidden="true">梦</span>
      </section>

      <section className="dream-culture-layout">
        <form className="dream-culture-form" onSubmit={submit}>
          <label htmlFor="dream-narrative">我梦见了……</label>
          <textarea
            id="dream-narrative"
            ref={textareaRef}
            aria-label="梦境叙述"
            name="dream_text"
            minLength={2}
            maxLength={500}
            required
            rows={6}
            value={dream}
            onChange={(event) => changeDream(event.target.value)}
            placeholder="例如：我梦见被蛇咬了。请尽量描述实际梦见的画面。"
          />
          <div className="dream-culture-example">
            <span>不知道怎么写？试试带有否定与新梦象的真实检索示例。</span>
            <button type="button" onClick={() => changeDream("我梦见没有被蛇咬但我梦见我捡到了钱。")}>
              填入多场景示例
            </button>
          </div>
          <div className="dream-culture-form-bottom">
            <span>{dream.length} / 500 字 · 内容仅用于本次查阅，不在本站保存</span>
            <button className="button primary" type="submit" disabled={loading}>
              {loading ? "正在查阅审核条目…" : "查阅梦象"}
              {!loading && <Icon name="arrow" size={16} />}
            </button>
          </div>
          {error && <p role="alert" className="dream-culture-error">{error}</p>}
        </form>
        <aside className="dream-culture-aside">
          <span className="eyebrow">查阅边界</span>
          <h2>有证据才有解释</h2>
          <p>同样是蛇梦，“见蛇”与“被蛇咬”不是同一个场景。否定、转述或不明确的语句不会强行推断。</p>
          <p>传统文本可能含有吉凶措辞，这些都只是历史文化记载，并非对个人未来的判断。</p>
        </aside>
      </section>


      {!result && !loading && !error && <section className="dream-culture-placeholder">
        <strong>检索尚未开始</strong>
        <p>输入梦境后才会向真实知识检索服务发起请求，不使用预制的“万能解梦”。</p>
      </section>}

      {result && <section className="dream-culture-results" aria-live="polite">
        <DualLayer printable>
          <DualLayerToggle />
          <div className="dream-culture-result-head">
            <div>
              <span className="eyebrow">已审核典籍 · 文化参考</span>
              <h2>梦象查阅结果</h2>
            </div>
            <span>{result.matches.length} 条命中</span>
          </div>

          <CoreInterpretation locateOnArrival title="核心解读">
            {result.matches.length === 0 ? (
              <>
                <p className="dual-core-lead">本次没有查到与你描述严格匹配的已审核梦象。</p>
                <p>“暂无可核验的对应条目”只说明现有知识库尚未审核与你描述严格匹配的梦境场景，因此不会猜测或编造含义。</p>
                <p>你可以补充梦中的具体动作，再查阅一次。</p>
              </>
            ) : (
              <>
                <p className="dual-core-lead">{`本次查阅命中 ${result.matches.length} 条已审核梦象。`}</p>
                <p>每条梦象是一条已经人工审核的传统梦象条目：它只说明古籍里如何记载这个梦中画面，并附一句原文短引与出处；这是一句可以读的文化说法，不是对现实的预测。</p>
                <p>{`第一条“${result.matches[0].scene}”：${result.matches[0].cultural_reading}`}</p>
                <p>
                  {joinSentences([
                    `古籍短引：“${result.matches[0].short_quote}”`,
                    result.matches[0].source_title ? `，出自《${result.matches[0].source_title}》。` : "。",
                  ])}
                </p>
              </>
            )}
          </CoreInterpretation>

          <AiInterpretationSection
            scene="dream"
            getRequest={() => ({ dream_text: dream.trim() })}
          />

          {result.matches.length === 0 ? (
            <div className="dream-culture-empty">
              <h3>暂无可核验的对应条目</h3>
              <UndecidedNote text="现有知识库尚未审核与你描述严格匹配的梦境场景，因此不会猜测或编造含义。你可以补充梦中的具体动作，再查阅一次。" />
            </div>
          ) : result.matches.map((item, index) => (
            <details key={index} className="dream-culture-match">
              <summary>
                <span className="dream-culture-match-index">梦象 {String(index + 1).padStart(2, "0")}</span>
                <h3>{item.scene}</h3>
              </summary>
              {item.matched_texts?.length > 0 && (
                <p className="dream-culture-input-proof">
                  <strong>对应梦中原话：</strong>{item.matched_texts.join("；")}
                </p>
              )}
              <p>{item.cultural_reading}</p>
              <blockquote>“{item.short_quote}”</blockquote>
              <small>出处：{item.source_title || "未标注"} · 审核证据等级 {item.evidence_level} · 传统文化用语</small>
            </details>
          ))}
          {result.unreviewed_topics.length > 0 && (
            <ProfessionalSection
              id="dream-culture-unreviewed"
              title="未获审核的梦境主题"
              summary="有些梦境细节尚无审核解释，详情见专业详解。"
            >
              <p>以下只是您输入中的主题识别，不是古籍解释，也不代表这些事情会发生。</p>
              <ul>
                {result.unreviewed_topics.map((topic) => (
                  <li key={topic.label}>
                    <strong>{topic.label}</strong>
                    <span>{topic.matched_texts.join("；")}</span>
                    <small>尚无严格对应的已审核条目</small>
                  </li>
                ))}
              </ul>
            </ProfessionalSection>
          )}
          {result.matches.length > 0 && (
            <EvidenceSection
              id="dream-culture-evidence"
              title="典籍依据"
              summary={`本次返回 ${result.matches.length} 条已审核梦象短引，按场景逐条列出；同一书名不代表独立版本。`}
            >
              <ul className="dream-culture-evidence-list">
                {/* Return one citation per matched scene. Identical source titles do not
                    make two distinct quotations or scenes interchangeable. */}
                {result.matches.map((item, index) => (
                  <li key={`${item.scene}-${index}`}>
                    <strong>{item.scene} · {item.source_title || "书名未标注"}</strong>
                    <span>“{item.short_quote}”</span>
                    <small>审核证据等级 {item.evidence_level}</small>
                  </li>
                ))}
              </ul>
            </EvidenceSection>
          )}
          <p className="dream-culture-notice">文化限界：{result.notice}</p>
        </DualLayer>
      </section>}

      <section className="dream-culture-library" aria-label="已审核梦象示例">
        <div className="dream-culture-library-head">
          <div>
            <span className="eyebrow">{DREAM_SCENE_EXAMPLES.length} 种有据可查的具体梦境</span>
            <h2>循象入梦 · 从具体场景开始</h2>
          </div>
          <p>选场景可填入描述，也可独立查阅此条原文，不影响当前梦境和检索结果。</p>
        </div>
        <DreamSceneExplorer prefix="dream-culture-library" dream={dream} onSelect={chooseExample} />
        <p className="dream-culture-library-foot">分类仅供查找，不代表全部类型都已审核。同一动物或物品的不同动作，未必对应相同古籍条目。</p>
      </section>

      {/* TJ-019.1 高频梦境需求矩阵：独立分类排队视图，不改动下方
          的未审核主题列表逻辑。矩阵内不得出现原典文本、吉凶断言
          与医疗/孕育推断；每项均明文"无精确动作原典，不产解释"。 */}
      <section className="dream-culture-matrix" aria-label="高频梦境需求矩阵">
        <div className="dream-culture-matrix-head">
          <span className="eyebrow">覆盖状态 · 分类排队</span>
          <h2>高频梦境需求矩阵</h2>
        </div>
        <p className="dream-culture-matrix-intro">
          以下是待补充的主题；有些仅有很窄的已审核场景，其他描述不能套用对应条目。
          矩阵仅做分类排队，不产解释。
        </p>
        <ul className="dream-culture-matrix-list">
          {MATRIX_TOPICS.map((topic) => (
            <li key={topic.label} className="dream-culture-matrix-item">
              <strong>{topic.label}</strong>
              <span>{"partial" in topic ? "部分已审核" : "未审核"}</span>
              <small>{"partial" in topic ? topic.detail : "无精确动作原典，不产解释"}</small>
            </li>
          ))}
        </ul>
        <p className="dream-culture-matrix-foot">
          排队顺序为固定顺序，不代表需求数量；如需查阅，请描述梦中的具体动作。
        </p>
      </section>


    </div>
  );
}
