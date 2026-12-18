/**
 * TJ-031.24 (E0432): shared presentation blocks for the quality
 * rectification, first batch (R1–R6).
 *
 * Every block renders backend-provided strings only. No block computes
 * divination, invents a verdict, or adds a score / rating / prediction.
 * When the backend did not return a value, the block renders nothing
 * for that value (fail-closed) instead of a hand-written substitute.
 */
import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { TechnicalOnly } from "./DualLayer";
import {
  boundaryItems,
  careerNarrative,
  cleanPublicText,
  relationKindLabel,
  conclusionItems,
  crossLayerNarrativeParagraphs,
  crossPersonNarrativeLines,
  narrativeSectionTitle,
  dayunEvidence,
  glossaryNote,
  isRecord,
  sectionFacts,
  sectionLines,
  sectionUndecided,
  stringifyFacts,
  traceFactRows,
  type AnyRecord,
} from "./presentation";
import "./presentation-blocks.css";

// ---------------------------------------------------------- conclusion (R5)

export function ConclusionCard({ presentation, excludeIds = [] }: { presentation: unknown; excludeIds?: string[] }) {
  const items = conclusionItems(presentation).filter((item) => !excludeIds.includes(item.id));
  if (items.length === 0) return null;
  return (
    <section className="qb-conclusion" aria-label="结论卡">
      <span className="eyebrow">结论先行 · 每条都可回到下面核对</span>
      <h2>先看结论，再看依据</h2>
      <ol>
        {items.map((item) => (
          <li key={item.id}>
            <strong>{item.title}</strong>
            <p>{item.summary}</p>
            <span className="qb-evidence-tag">证据：{item.title}</span>
            {item.basis && <small>依据：{item.basis}</small>}
          </li>
        ))}
      </ol>
    </section>
  );
}

// ------------------------------------------------------------ boundary (R3)

/**
 * The page's single boundary note (R3). `sources` are backend lists
 * only (limitations / not_claimed / undecided reasons). Renders
 * nothing when every list is empty.
 */
export function BoundaryNote({
  sources,
  heading = "本页边界",
}: {
  sources: Array<unknown>;
  heading?: string;
}) {
  const items = boundaryItems(...sources);
  if (items.length === 0) return null;
  return (
    <section className="qb-boundary" aria-label="本页边界">
      <h3>{heading}</h3>
      <ul>
        {items.map((item, index) => (
          <li key={index}>{item}</li>
        ))}
      </ul>
    </section>
  );
}

// ------------------------------------------------------------- glossary (R6)

export function GlossaryTerm({ term, children }: { term: string; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const note = glossaryNote(term);
  if (!note) return <>{children ?? term}</>;
  return (
    <span className="qb-glossary">
      <button
        type="button"
        className="qb-glossary-term"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {children ?? term}
      </button>
      {open && <span className="qb-glossary-note">{note}</span>}
    </span>
  );
}

// ------------------------------------------------------------ how to read (R6)

/**
 * "结果怎么看": reading guidance only — how to read the page, never
 * what the result means. Static UI text, not divination content.
 */
export function HowToRead({ points }: { points: string[] }) {
  if (points.length === 0) return null;
  return (
    <details className="qb-howto" aria-label="结果怎么看">
      <summary>结果怎么看</summary>
      <ol>
        {points.map((point, index) => (
          <li key={index}>{point}</li>
        ))}
      </ol>
    </details>
  );
}

// -------------------------------------------------------- classics module (R6)

export type ClassicQuote = {
  id: string;
  title: string;
  quote: string;
  grade: string;
  excerpt: boolean;
};

export function ClassicsModule({ quotes }: { quotes: ClassicQuote[] }) {
  const [query, setQuery] = useState("");
  // Quote expansion uses buttons, not nested <details>/<summary>:
  // the enclosing EvidenceSection already owns the single <summary>
  // the dual-layer specs select on.
  const [openIds, setOpenIds] = useState<ReadonlySet<string>>(new Set());
  const filtered = useMemo(() => {
    const needle = query.trim();
    if (!needle) return quotes;
    return quotes.filter((item) => item.title.includes(needle) || item.quote.includes(needle));
  }, [quotes, query]);
  if (quotes.length === 0) return null;
  return (
    <section className="qb-classics" aria-label="典籍依据（可检索）">
      <h3>典籍依据（可检索）</h3>
      <label>
        <span>检索典籍原文</span>
        <input
          type="search"
          value={query}
          placeholder="输入书名或原文中的词，如 三命通会"
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      {filtered.length === 0 ? (
        <p>没有命中“{query.trim()}”的典籍短引。</p>
      ) : (
        <ul>
          {filtered.map((item) => {
            const open = openIds.has(item.id);
            return (
              <li key={item.id} className="live-evidence">
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() =>
                    setOpenIds((prev) => {
                      const next = new Set(prev);
                      if (next.has(item.id)) next.delete(item.id);
                      else next.add(item.id);
                      return next;
                    })
                  }
                >
                  {item.title} · {item.grade}
                </button>
                {open && (
                  <blockquote>
                    <p>
                      {item.quote}
                      {item.excerpt ? "（节选）" : ""}
                    </p>
                  </blockquote>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

// ------------------------------------------------------- timeline overview (R5)

export type TimelineLayer = {
  label: string;
  text: string | null;
  missingNote: string;
};

/**
 * Three-layer overview: current dayun · this year liunian · this month.
 * Each layer renders only when the page already computed that fact;
 * a missing layer says so plainly. No 顺/慎/平 rating, no score:
 * the backend computes none of those.
 */
export function TimelineOverview({ layers }: { layers: [TimelineLayer, TimelineLayer, TimelineLayer] }) {
  return (
    <section className="qb-timeline" aria-label="时间轴总览">
      <span className="eyebrow">时间轴总览 · 只列已算出的层</span>
      <h2>当前大运 · 今年流年 · 本月</h2>
      <div className="qb-timeline-layers">
        {layers.map((layer) => (
          <article key={layer.label}>
            <small>{layer.label}</small>
            {layer.text ? <strong>{layer.text}</strong> : <p>{layer.missingNote}</p>}
          </article>
        ))}
      </div>
    </section>
  );
}

// ------------------------------------------------------------- trace facts (R2)

export function TraceFacts({ trace }: { trace: unknown }) {
  const rows = traceFactRows(trace);
  if (rows.length === 0) return null;
  return (
    <section className="qb-trace" aria-label="计算步骤明细">
      <h3>计算步骤明细</h3>
      <ol>
        {rows.map((row, index) => (
          <li key={index}>
            <strong>{row.step}</strong>
            {row.facts ? <p>{row.facts}</p> : <p>本步骤未附带事实明细。</p>}
          </li>
        ))}
      </ol>
    </section>
  );
}

// ----------------------------------------------------------- dayun evidence (R2)

export function DayunEvidence({ presentation }: { presentation: unknown }) {
  const info = dayunEvidence(presentation);
  if (!info) return null;
  if (info.role === null && info.methodOptions.length === 0 && info.compositionChain.length === 0 && info.rules.length === 0) return null;
  return (
    <details className="qb-dayun-evidence" aria-label="大运呈现的依据与口径">
      <summary>大运呈现的依据与口径</summary>
      {info.role !== null && <p>传统口径：{info.role === "male" ? "男命" : info.role === "female" ? "女命" : info.role}。</p>}
      {info.methodOptions.length > 0 && (
        <p>
          口径选项（取自后端呈现）：
          {info.methodOptions.map((option) => cleanPublicText(option.label)).join("、")}。
        </p>
      )}
      {info.compositionChain.length > 0 && (
        <p>合成链路：{info.compositionChain.join(" → ")}。</p>
      )}
      {info.rules.length > 0 && (
        <ul>
          {info.rules.map((rule) => (
            <li key={rule.id || rule.text}>
              {rule.id ? `${rule.id}：` : ""}
              {rule.text}
            </li>
          ))}
        </ul>
      )}
      {info.validation && <p>核验：{info.validation}</p>}
    </details>
  );
}

// ------------------------------------------- generic presentation sections (R1)

/**
 * Verbatim renderer for a server-side presentation object: title,
 * summary/lines, facts, basis, undecided. Only the listed section ids
 * render; anything else in the object is ignored, never re-shaped.
 * Dict-shaped `facts` (compatibility sections) render in mass mode
 * only through their backend-written note strings; the full dict
 * (which carries internal keys) renders in the professional layer,
 * or only there when `factsInProOnly` is set.
 */
export function PresentationSectionList({
  presentation,
  ids,
  heading,
  factsInProOnly = false,
}: {
  presentation: unknown;
  ids: string[];
  heading: string;
  factsInProOnly?: boolean;
}) {
  if (!presentation || typeof presentation !== "object") return null;
  const sections = (presentation as AnyRecord).sections;
  if (!Array.isArray(sections)) return null;
  const picked = sections.filter(
    (section): section is AnyRecord =>
      typeof section === "object" && section !== null && typeof (section as AnyRecord).id === "string" && ids.includes((section as AnyRecord).id),
  );
  if (picked.length === 0) return null;
  return (
    <section className="qb-presentation" aria-label={heading}>
      <span className="eyebrow">服务端呈现对象 · 原文转写</span>
      <h2>{heading}</h2>
      {picked.map((section) => {
        const lines = sectionLines(section);
        const facts = sectionFacts(section);
        const undecided = sectionUndecided(section);
        const dictFacts = isRecord(section.facts) ? section.facts : null;
        const massNotes: string[] = [];
        if (dictFacts) {
          const relationsNote = isRecord(dictFacts.relations_between_persons)
            ? dictFacts.relations_between_persons.note
            : null;
          if (typeof relationsNote === "string" && relationsNote.trim()) massNotes.push(relationsNote);
          const punishmentReason = isRecord(dictFacts.punishment) ? dictFacts.punishment.reason : null;
          if (typeof punishmentReason === "string" && punishmentReason.trim()) massNotes.push(punishmentReason);
        }
        const factsBody = dictFacts ? (
          <FactsText facts={dictFacts} />
        ) : facts.length > 0 ? (
          <dl>
            {facts.map((fact, index) => (
              <div key={index}>
                <dt>{fact.label}</dt>
                <dd>{fact.value}</dd>
              </div>
            ))}
          </dl>
        ) : null;
        return (
          <article key={section.id} aria-label={typeof section.title === "string" ? section.title : section.id}>
            <h3>{typeof section.title === "string" ? section.title : section.id}</h3>
            {typeof section.summary === "string" && section.summary.trim() && <p>{cleanPublicText(section.summary)}</p>}
            {lines.map((line, index) => (
              <p key={index}>{line}</p>
            ))}
            {massNotes.map((note, index) => (
              <p key={`mn-${index}`}>{cleanPublicText(note)}</p>
            ))}
            {factsInProOnly || dictFacts ? (
              <TechnicalOnly>{factsBody}</TechnicalOnly>
            ) : (
              factsBody
            )}
            {typeof section.basis === "string" && section.basis.trim() && (
              <p className="qb-basis">依据：{cleanPublicText(section.basis)}</p>
            )}
            {Array.isArray(section.basis_rules) && section.basis_rules.length > 0 && (
              <p className="qb-basis">依据规则：{section.basis_rules.map((rule: string) => relationKindLabel(rule)).join("、")}。</p>
            )}
            {undecided.length > 0 && (
              <ul className="qb-undecided">
                {undecided.map((item, index) => (
                  <li key={index}>{item}</li>
                ))}
              </ul>
            )}
            {isRecord(section.content) && typeof section.content.note === "string" && (
              <p>{cleanPublicText(section.content.note)}</p>
            )}
          </article>
        );
      })}
      {typeof (presentation as AnyRecord).scope_statement === "string" && (
        <p className="qb-basis">{cleanPublicText((presentation as AnyRecord).scope_statement)}</p>
      )}
    </section>
  );
}

/** Render `stringifyFacts` output for a structured facts object. */
export function FactsText({ facts }: { facts: unknown }) {
  const text = stringifyFacts(facts);
  if (!text) return null;
  return <p>{text}</p>;
}

// ------------------------------------------------ narrative (TJ-031.41)

/**
 * TJ-031.41 (E0450): dedicated rendering for the backend narrative
 * sections the final acceptance found in the API but on no page.
 * Mass layer, verbatim backend sentences only: the frontend adds no
 * conclusion, no direction word and no placeholder — when the
 * backend sent no narrative, nothing renders. The professional layer
 * does not repeat the section.
 */
export function CrossLayerNarrativeSection({
  narrative,
  title,
}: {
  narrative: unknown;
  title: string;
}) {
  const paragraphs = crossLayerNarrativeParagraphs(narrative);
  if (paragraphs.length === 0) return null;
  return (
    <section className="qb-narrative" aria-label={title} data-testid="cross-layer-narrative">
      <span className="eyebrow">综合叙述 · 只组织已算事实，不下效力结论</span>
      <h2>{title}</h2>
      {paragraphs.map((paragraph) => (
        <article key={paragraph.heading} aria-label={paragraph.heading}>
          <h3>{paragraph.heading}</h3>
          {paragraph.sentences.map((sentence, index) => (
            <p key={index}>{sentence}</p>
          ))}
        </article>
      ))}
    </section>
  );
}

/** Career page entry: narrative from `career_presentation` section. */
export function CareerNarrativeSection({ presentation }: { presentation: unknown }) {
  return (
    <CrossLayerNarrativeSection
      narrative={careerNarrative(presentation)}
      title={narrativeSectionTitle(presentation, "cross_layer_narrative", "综合叙述（事实层）")}
    />
  );
}

/** Compatibility page entry: the four cross-person fact sentences. */
export function CrossPersonNarrativeSection({ presentation }: { presentation: unknown }) {
  const lines = crossPersonNarrativeLines(presentation);
  if (lines.length === 0) return null;
  const title = narrativeSectionTitle(presentation, "cross_person_narrative", "双方事实对照叙述");
  return (
    <section className="qb-narrative" aria-label={title} data-testid="cross-person-narrative">
      <span className="eyebrow">双方事实对照 · 只并列已算事实，不作综合结论</span>
      <h2>{title}</h2>
      {lines.map((line, index) => (
        <p key={index}>{line}</p>
      ))}
    </section>
  );
}
