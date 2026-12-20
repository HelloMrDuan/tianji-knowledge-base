/**
 * TJ-031.43 / E0452: public presentation token cleanup (frontend).
 *
 * Pure helper contracts — no page, no backend, no model. The render
 * mapping must strip internal task numbers / engineering caliber
 * words / constant None-0 field names from presentation text, label
 * relation kinds and structured facts in plain Chinese, and leave
 * normal Chinese prose (including 暂不可判) untouched.
 */
import { expect, test } from "@playwright/test";
import {
  boundaryItems,
  cleanPublicText,
  crossLayerNarrativeParagraphs,
  crossPersonNarrativeLines,
  narrativeSectionTitle,
  relationKindLabel,
  sectionLines,
  stringifyFacts,
} from "../src/public/presentation";

const TOKENS = [
  "TJ-017.2", "TJ-023.3", "production_limited", "stem_five_combination",
  "useful_god", "evidence_ids", "overall_effect", "score_adjustment",
  "unified_verdict", "not_evaluated", "compatibility_presentation",
  "bazi.phase2.ten_gods", "bazi.phase2.hidden_stems", "Q3-A",
  "foundations_v1.json", "Lane 1", "S-06",
];

test("cleanPublicText maps acceptance lines, keeps meaning", () => {
  const cleaned = cleanPublicText(
    "跨层效力（原局＋大运＋流年跨规则调用，TJ-017.2 真定义）：无已审规则，overall_effect 恒为 None。",
  );
  for (const token of TOKENS) expect(cleaned).not.toContain(token);
  expect(cleaned).toContain("跨层效力");
  expect(cleaned).toContain("暂不可判");

  const basis = cleanPublicText(
    "依据：bazi.phase2.ten_gods / bazi.phase2.hidden_stems；已开放门控 U1（旺衰）/ D-1（寅月真格）",
  );
  expect(basis).toContain("十神映射");
  expect(basis).toContain("藏干映射");
  expect(basis).not.toContain("bazi.phase2");
});

test("cleanPublicText leaves normal Chinese unchanged", () => {
  const text = "暂不可判：四柱为庚午、壬午、辛亥、壬辰，日主辛。";
  expect(cleanPublicText(text)).toBe(text);
  // Exact enum values are internal fields, not presentation text.
  expect(cleanPublicText("production_limited")).toBe("production_limited");
});

test("relation kinds and facts render with plain labels", () => {
  expect(relationKindLabel("stem_five_combination")).toBe("天干五合");
  expect(relationKindLabel("bazi.phase2.xianchi_lookup")).toBe("咸池查表");
  const facts = stringifyFacts({
    punishment: {
      status: "not_evaluated",
      reason: "刑表已登记为研究级事实，刑的效力未裁定。",
    },
    hits: [{
      tier: "day_context",
      relation_type: "stem_five_combination",
      rule_id: "R02",
      person_a_pillar: "day",
      person_b_pillar: "month",
      evidence_ids: ["E01"],
      overall_effect: null,
      useful_god: null,
      score_adjustment: 0,
    }],
  });
  for (const token of TOKENS) expect(facts).not.toContain(token);
  expect(facts).toContain("未评估");
  expect(facts).toContain("天干五合");
  expect(facts).toContain("甲方柱位：日柱");
});

test("section lines and boundary items are cleaned", () => {
  const lines = sectionLines({
    lines: ["统一喜用结论：暂不可判（unified_verdict 恒为 None，已裁定恒拒判）。"],
  });
  expect(lines[0]).toContain("暂不可判");
  expect(lines[0]).not.toContain("unified_verdict");
  const boundary = boundaryItems([
    "Q3-A 只记录、score_adjustment 恒为 0。",
    "格局用神恒未审（useful_god 恒 None）。",
  ]);
  for (const item of boundary) {
    for (const token of TOKENS) expect(item).not.toContain(token);
  }
});

test("TJ-031.50 exact abstain strings and aligned phrases map", () => {
  expect(cleanPublicText("TJ-017.2: no reviewed cross-layer efficacy rule"))
    .toBe("跨层效力无已审规则，本节不作效力判断");
  expect(cleanPublicText("TJ-023.3: annual yongshen derivation blocked"))
    .toBe("流年喜用推演未裁定，不作年度喜用判断");
  const cleaned = cleanPublicText(
    "成立判定：determination 恒 None，wealth_peer_officer 与 foodwound_seal_wealth 并列，research_only、public_release、status conditional、career_presentation。",
  );
  for (const token of ["determination", "wealth_peer_officer",
    "foodwound_seal_wealth", "research_only", "public_release",
    "status conditional", "career_presentation"]) {
    expect(cleaned).not.toContain(token);
  }
  expect(cleaned).toContain("成立判定恒未裁定");
  expect(cleaned).toContain("财—比劫—官杀对");
  expect(cleaned).toContain("事业财运呈现");
});

test("TJ-031.50 narrative heading/sentences/lines/title are cleaned", () => {
  const paragraphs = crossLayerNarrativeParagraphs({
    paragraphs: [{
      heading: "跨层叙述 TJ-017.2",
      sentences: [
        { text: "四柱为庚午、壬午、辛亥、壬辰，日主辛。" },
        { text: "综合效力：overall_effect 恒为 None。" },
      ],
    }],
  });
  expect(paragraphs).toHaveLength(1);
  expect(paragraphs[0].heading).not.toContain("TJ-017.2");
  expect(paragraphs[0].sentences[0]).toBe("四柱为庚午、壬午、辛亥、壬辰，日主辛。");
  expect(paragraphs[0].sentences[1]).not.toContain("overall_effect");
  expect(crossLayerNarrativeParagraphs(null)).toEqual([]);
  expect(crossLayerNarrativeParagraphs({ paragraphs: [] })).toEqual([]);

  const presentation = {
    sections: [
      {
        id: "cross_layer_narrative",
        title: "综合叙述（TJ-017.2）",
        content: {},
      },
      {
        id: "cross_person_narrative",
        title: "双方事实对照叙述",
        facts: {
          side_by_side: "甲方日主辛，乙方日主乙。",
          undecided: "统一结论：unified_verdict 恒为 None，已裁定恒拒判。",
        },
      },
    ],
  };
  expect(narrativeSectionTitle(presentation, "cross_layer_narrative", "综合叙述（事实层）"))
    .not.toContain("TJ-017.2");
  const lines = crossPersonNarrativeLines(presentation);
  expect(lines[0]).toBe("甲方日主辛，乙方日主乙。");
  expect(lines[1]).not.toContain("unified_verdict");
});
