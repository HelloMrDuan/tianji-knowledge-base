"""B8/B9 fact layer (TJ-031.34, E0444): presence-only linkage facts.

Two areas, same honesty split as the other quality-rectification
tests:

* ``B8NarrativeTests``: the compatibility presentation's new
  ``cross_person_narrative`` section (B3-A mode: two persons' facts
  side by side + conditional narrative + refusal items listed).
  Local tests run against the synthetic compatibility fixture from
  ``test_tj0427_compatibility_presentation`` (plumbing fixture, NOT
  a real chart); the live test builds the narrative over the real
  f2 + 1995-06-15 pair and skips cleanly without the sealed runtime.
* ``B9FactLinkageTests``: the romance scenario's new ``fact_linkage``
  block and its presentation section. Local tests run against the
  synthetic romance envelope fixture from
  ``test_tj0427_romance_presentation``; the live test checks the
  block mirrors this request's own unified assembly and skips
  cleanly without the sealed runtime.

Boundary (user adjudication 2026-12-05 21:19, B8/B9 = A for the fact
layer): only presence facts are presented. No efficacy conclusion
(B8-E1/E2/E3, B9-E1/E2/E3) is implemented, no unified verdict is
produced, and ``overall_effect`` is untouched. Tests assert the
narrative / linkage text carries no efficacy wording and that any
forged status fails closed.
"""

import copy
import json
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_tj0427_compatibility_presentation import (  # noqa: E402
    _synthetic_bundle,
    _synthetic_compatibility_result,
)
from test_tj0427_romance_presentation import (  # noqa: E402
    _fixture_envelope,
)

from tianji_kb.compatibility_presentation import (
    build_compatibility_presentation,
    build_compatibility_presentation_for_births,
    is_valid_compatibility_presentation,
)
from tianji_kb.romance_presentation import (
    build_romance_presentation,
    is_valid_romance_presentation,
)

F2_BIRTH = "2024-02-11T16:27:07+08:00"
B_BIRTH = "1995-06-15T08:30:00+08:00"

# Efficacy wording that must never appear in the new fact-layer text
# (the compatibility limitations may carry "适合" in a negation, but
# the narrative / linkage facts themselves must not).
EFFICACY_WORDS = ("适合", "缘分高低", "评分", "得分", "%", "婚期",
                  "正缘", "一定会", "必然")


def _compat_section(presentation, section_id):
    return next(s for s in presentation["sections"]
                if s["id"] == section_id)


def _romance_section(presentation, section_id):
    return next(s for s in presentation["sections"]
                if s["id"] == section_id)


def _romance_fact(section, label):
    return next(f for f in section["facts"] if f["label"] == label)


class B8NarrativeTests(unittest.TestCase):
    """Compatibility cross-person narrative (B3-A mode)."""

    def test_narrative_section_present_in_order_with_fixture_facts(self):
        presentation = build_compatibility_presentation(
            _synthetic_compatibility_result(),
            person_a=_synthetic_bundle(),
            person_b=_synthetic_bundle())
        self.assertTrue(is_valid_compatibility_presentation(presentation))
        self.assertEqual(
            [s["id"] for s in presentation["sections"]],
            ["charts", "relations", "patterns_and_xiyong", "dayun",
             "cross_person_narrative", "inference_boundary"])
        narrative = _compat_section(presentation,
                                    "cross_person_narrative")
        self.assertEqual(narrative["caliber"], "structure_fact")
        facts = narrative["facts"]
        self.assertEqual(
            facts["side_by_side"],
            "甲方日主 乙（木），四柱甲辰、丙寅、乙巳、甲申；乙方日主 丁"
            "（火），四柱乙亥、壬午、丁酉、丁未。双方格局、喜用、大运"
            "事实见「双方格局与喜用」「双方大运」两节。")
        self.assertEqual(
            facts["presentations"],
            "甲方——旺衰暂不可判、格局暂不可判、喜用已呈现、大运首运"
            "未提供；乙方——旺衰暂不可判、格局暂不可判、喜用已呈现、"
            "大运首运未提供。")
        self.assertEqual(
            facts["cross_person"],
            "日主互看十神：甲方看乙方为食神，乙方看甲方为偏印；日干"
            "五合未命中；日支关系命中 1 处；咸池交叉对照命中 0 处；"
            "跨柱关系矩阵命中 1 处（核心 1 处）。")
        self.assertIn("统一喜用裁决恒为无结论", facts["undecided"])
        self.assertIn("合盘总体关系结论不立项", facts["undecided"])
        self.assertIsNone(presentation["unified_verdict"])
        text = json.dumps(facts, ensure_ascii=False)
        for word in EFFICACY_WORDS:
            self.assertNotIn(word, text,
                             "efficacy wording %r in narrative" % word)

    def test_narrative_reports_missing_bundles_honestly(self):
        presentation = build_compatibility_presentation(
            _synthetic_compatibility_result())
        self.assertTrue(is_valid_compatibility_presentation(presentation))
        narrative = _compat_section(presentation,
                                    "cross_person_narrative")
        self.assertIn("旺衰未提供、格局未提供、喜用未提供、大运首运未提供",
                      narrative["facts"]["presentations"])
        self.assertIn("统一喜用裁决恒为无结论",
                      narrative["facts"]["undecided"])

    def test_narrative_strength_conflict_presented_honestly(self):
        # Real strength gate state (bazi_strength_public): a
        # blocking conflict yields status "conflict" with no
        # verdict. The narrative must state it as-is, not error
        # and not relabel it as a judgement.
        bundle = _synthetic_bundle()
        bundle["profile_result"]["strength_presentation"]["status"] = \
            "conflict"
        presentation = build_compatibility_presentation(
            _synthetic_compatibility_result(),
            person_a=bundle, person_b=_synthetic_bundle())
        self.assertTrue(is_valid_compatibility_presentation(presentation))
        narrative = _compat_section(presentation,
                                    "cross_person_narrative")
        self.assertIn("甲方——旺衰存在冲突未裁定",
                      narrative["facts"]["presentations"])
        self.assertIn("乙方——旺衰暂不可判",
                      narrative["facts"]["presentations"])
        self.assertIsNone(presentation["unified_verdict"])

    def test_narrative_both_strength_conflict_keeps_all_dimensions(self):
        # Public-CI contract regression (user incremental review
        # item 5): BOTH persons in strength conflict must still
        # return the full presentation -- conflict stated as-is for
        # each side, no strength verdict picked, and every other
        # computed dimension (charts, relations, pattern, xiyong,
        # dayun, boundary) preserved exactly.
        bundles = []
        for _ in range(2):
            bundle = _synthetic_bundle()
            bundle["profile_result"]["strength_presentation"][
                "status"] = "conflict"
            bundles.append(bundle)
        presentation = build_compatibility_presentation(
            _synthetic_compatibility_result(),
            person_a=bundles[0], person_b=bundles[1])
        self.assertTrue(is_valid_compatibility_presentation(presentation))
        self.assertEqual(
            [s["id"] for s in presentation["sections"]],
            ["charts", "relations", "patterns_and_xiyong", "dayun",
             "cross_person_narrative", "inference_boundary"])
        narrative = _compat_section(presentation,
                                    "cross_person_narrative")
        self.assertEqual(
            narrative["facts"]["presentations"],
            "甲方——旺衰存在冲突未裁定、格局暂不可判、喜用已呈现、"
            "大运首运未提供；乙方——旺衰存在冲突未裁定、格局暂不可判、"
            "喜用已呈现、大运首运未提供。")
        self.assertEqual(
            narrative["facts"]["cross_person"],
            "日主互看十神：甲方看乙方为食神，乙方看甲方为偏印；日干"
            "五合未命中；日支关系命中 1 处；咸池交叉对照命中 0 处；"
            "跨柱关系矩阵命中 1 处（核心 1 处）。")
        charts = _compat_section(presentation, "charts")["facts"]
        self.assertEqual(charts["person_a"]["day_master"]["stem"], "乙")
        self.assertEqual(charts["person_b"]["day_master"]["stem"], "丁")
        px = _compat_section(
            presentation, "patterns_and_xiyong")["facts"]
        for person in ("person_a", "person_b"):
            self.assertEqual(px[person]["strength"]["status"],
                             "conflict")
            self.assertNotIn("classification", px[person]["strength"])
            self.assertEqual(px[person]["pattern"]["status"],
                             "not_judgeable")
            self.assertIsNone(px[person]["xiyong"]["unified_verdict"])
        self.assertIsNone(presentation["unified_verdict"])
        text = json.dumps(narrative["facts"], ensure_ascii=False)
        self.assertNotIn("旺衰已呈现", text)

    def test_narrative_status_words_cover_all_legal_statuses(self):
        # Public-CI contract regression (user incremental review
        # items 3+5): every status the approved gates actually emit
        # must map to its exact honest word -- strength
        # (bazi_strength_public: presented/not_judgeable/conflict),
        # pattern (bazi_pattern_public:
        # presented/not_judgeable/abstained), dayun
        # (bazi_dayun_public: presented/unresolved, plus the
        # builder's not_available), xiyong phase-1 (no top-level
        # status counts as presented; absent counts not_provided).
        # Anything outside this set still fails closed (see
        # test_narrative_unknown_status_fails_closed).
        cases = [
            ("strength_presentation", "presented", "旺衰已呈现"),
            ("strength_presentation", "not_judgeable", "旺衰暂不可判"),
            ("strength_presentation", "conflict",
             "旺衰存在冲突未裁定"),
            ("pattern_presentation", "presented", "格局已呈现"),
            ("pattern_presentation", "not_judgeable", "格局暂不可判"),
            ("pattern_presentation", "abstained", "格局不作呈现"),
        ]
        for key, status, word in cases:
            with self.subTest(key=key, status=status):
                bundle = _synthetic_bundle()
                bundle["profile_result"][key]["status"] = status
                presentation = build_compatibility_presentation(
                    _synthetic_compatibility_result(),
                    person_a=bundle, person_b=_synthetic_bundle())
                narrative = _compat_section(
                    presentation, "cross_person_narrative")
                self.assertIn("甲方——", narrative["facts"]
                              ["presentations"])
                self.assertIn(word, narrative["facts"]
                              ["presentations"].split("；")[0])
        for status, word in (("presented", "大运首运已呈现"),
                             ("unresolved", "大运首运未裁定"),
                             ("not_available", "大运首运未提供")):
            with self.subTest(key="dayun_first_period",
                              status=status):
                bundle = _synthetic_bundle()
                bundle["dayun_first_period"] = {"status": status}
                presentation = build_compatibility_presentation(
                    _synthetic_compatibility_result(),
                    person_a=bundle, person_b=_synthetic_bundle())
                narrative = _compat_section(
                    presentation, "cross_person_narrative")
                self.assertIn(word, narrative["facts"]
                              ["presentations"].split("；")[0])
        # Xiyong absent -> not_provided word; present phase-1 object
        # (no top-level status) -> presented word.
        bundle = _synthetic_bundle()
        del bundle["profile_result"]["xiyong_presentation"]
        presentation = build_compatibility_presentation(
            _synthetic_compatibility_result(),
            person_a=bundle, person_b=_synthetic_bundle())
        narrative = _compat_section(presentation,
                                    "cross_person_narrative")
        self.assertIn("喜用未提供",
                      narrative["facts"]["presentations"].split("；")[0])
        self.assertIn("喜用已呈现",
                      narrative["facts"]["presentations"].split("；")[1])

    def test_narrative_pattern_abstained_presented_honestly(self):
        # Real pattern gate state (bazi_pattern_public): abstention
        # means no pattern presentation is made at all.
        bundle = _synthetic_bundle()
        bundle["profile_result"]["pattern_presentation"]["status"] = \
            "abstained"
        presentation = build_compatibility_presentation(
            _synthetic_compatibility_result(),
            person_a=bundle, person_b=_synthetic_bundle())
        self.assertTrue(is_valid_compatibility_presentation(presentation))
        narrative = _compat_section(presentation,
                                    "cross_person_narrative")
        self.assertIn("甲方——旺衰暂不可判、格局不作呈现",
                      narrative["facts"]["presentations"])

    def test_narrative_unknown_status_fails_closed(self):
        bundle = _synthetic_bundle()
        bundle["profile_result"]["strength_presentation"]["status"] = \
            "weird_status"
        with self.assertRaises(ValueError):
            build_compatibility_presentation(
                _synthetic_compatibility_result(), person_a=bundle)

    def test_live_narrative_builds_over_real_pair(self):
        try:
            from tianji_kb.runtime_catalog import RuntimeUnavailable
        except Exception as exc:  # noqa: BLE001 - no runtime, skip
            raise unittest.SkipTest(
                "runtime catalog unavailable: %s" % exc)
        try:
            presentation = build_compatibility_presentation_for_births(
                F2_BIRTH, B_BIRTH)
        except RuntimeUnavailable as exc:
            raise unittest.SkipTest(
                "sealed runtime unavailable locally: %s" % exc)
        self.assertTrue(is_valid_compatibility_presentation(presentation))
        narrative = _compat_section(presentation,
                                    "cross_person_narrative")
        self.assertIn("甲方日主 乙", narrative["facts"]["side_by_side"])
        self.assertIn("乙方日主 丁", narrative["facts"]["side_by_side"])
        self.assertIn("日主互看十神",
                      narrative["facts"]["cross_person"])
        text = json.dumps(narrative["facts"], ensure_ascii=False)
        for word in EFFICACY_WORDS:
            self.assertNotIn(word, text,
                             "efficacy wording %r in narrative" % word)
        self.assertIsNone(presentation["unified_verdict"])


class B9FactLinkageTests(unittest.TestCase):
    """Romance presence-only fact linkage (strength / pattern /
    xiyong / dayun)."""

    def test_fact_linkage_section_matches_envelope(self):
        presentation = build_romance_presentation(_fixture_envelope())
        self.assertTrue(is_valid_romance_presentation(presentation))
        self.assertEqual(
            [s["id"] for s in presentation["sections"]],
            ["peach_blossom_spouse_star_palace",
             "natal_marriage_structure", "dayun_liunian_linkage",
             "fact_linkage"])
        section = _romance_section(presentation, "fact_linkage")
        self.assertEqual(section["caliber"], "structure_only")
        self.assertEqual(
            _romance_fact(section, "旺衰事实")["value"],
            "已计算；旺衰事实只报在场与否；完整呈现见八字命理页。")
        self.assertEqual(
            _romance_fact(section, "格局事实")["value"],
            "已计算；格局事实只报在场与否；完整呈现见八字命理页。")
        self.assertEqual(
            _romance_fact(section, "喜用事实")["value"],
            "已计算；喜用事实只报在场与否；完整呈现见八字命理页。")
        self.assertEqual(
            _romance_fact(section, "大运事实")["value"],
            "未计算；未选择传统口径，大运未计算。")
        self.assertIn("其中已计算 3 项、未计算 1 项，均不作推断。",
                      section["summary"])
        self.assertIn("桃花旺衰判断",
                      [u["item"] for u in section["undecided"]])
        text = json.dumps(section, ensure_ascii=False)
        for word in EFFICACY_WORDS:
            self.assertNotIn(word, text,
                             "efficacy wording %r in linkage" % word)

    def test_fact_linkage_absent_fails_closed(self):
        envelope = _fixture_envelope()
        del envelope["result"]["fact_linkage"]
        with self.assertRaises(ValueError):
            build_romance_presentation(envelope)

    def test_fact_linkage_bad_status_fails_closed(self):
        envelope = _fixture_envelope()
        envelope["result"]["fact_linkage"]["strength"]["status"] = \
            "maybe"
        with self.assertRaises(ValueError):
            build_romance_presentation(envelope)

    def test_live_fact_linkage_mirrors_assembly(self):
        try:
            from tianji_kb import scenario_engine
            from tianji_kb.runtime_catalog import RuntimeUnavailable
            from tianji_kb.unified_compute import assemble_birth
        except Exception as exc:  # noqa: BLE001 - no runtime, skip
            raise unittest.SkipTest(
                "runtime catalog unavailable: %s" % exc)
        for role in (None, "female"):
            inputs = {"birth_value": F2_BIRTH, "target_year": 2026}
            if role is not None:
                inputs["traditional_role"] = role
            try:
                envelope = scenario_engine.execute_scenario(
                    "romance", inputs)
                assembly = assemble_birth(
                    F2_BIRTH, traditional_role=role, target_year=2026)
            except RuntimeUnavailable as exc:
                raise unittest.SkipTest(
                    "sealed runtime unavailable locally: %s" % exc)
            linkage = envelope["result"]["fact_linkage"]
            research = assembly["research"]
            for block in ("strength", "pattern", "xiyong"):
                expected = ("computed"
                            if research.get(block) is not None
                            else "not_computed")
                self.assertEqual(linkage[block]["status"], expected,
                                 "%s presence drifted" % block)
            expected_dayun = ("assembled"
                              if assembly.get("dayun") is not None
                              else "not_assembled")
            self.assertEqual(linkage["dayun"]["status"], expected_dayun)
            self.assertTrue(is_valid_romance_presentation(
                envelope["result"]["romance_presentation"]))


if __name__ == "__main__":
    unittest.main()
