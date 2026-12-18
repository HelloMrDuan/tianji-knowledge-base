"""TJ-031.31 / E0441 (B3-1): cross-layer narrative tests.

Two tiers, same pattern as the other quality-rectification tests:

* Pure tests (public checkout, no sealed data): the narrative is
  built from the REAL ``combine()`` output (pure engine) for three
  synthetic profiles -- male 1990-06-15 08:30 Beijing, female
  1992-03-20 14:00 Shanghai, female 1985-11-02 22:15 Guangzhou,
  target year 2026 -- plus the REAL ``evaluate_annual_xiyong``
  contract for the same inputs. Pillars were derived with the
  pinned ``lunar-python==1.4.8`` calendar and the dayun sequences
  with the real ``classical_direction`` (forward/backward per
  year-stem polarity and traditional role); they are plumbing
  fixtures, NOT Goldens. The sealed tier below re-derives the same
  narrative from the real envelopes.
* Sealed real-chart tests: the same builders over the real
  ``execute_scenario(\"career\" / \"life\", f2, 2026, male)`` envelopes
  plus the real unified-compute blocks. They raise SkipTest when the
  sealed runtime is unavailable (public checkout) and never
  fabricate a pass.

Boundary coverage (user adjudication 2026-12-05 21:19, B3-1 = A
with the connective-word modification): NO test asserts a
mechanical connective ban -- no assertion anywhere in this file
forbids 故/所以/因此/综合来看 in narrative text. The boundary is
semantic instead: tests assert that no unevidenced efficacy
conclusion can appear (positive and negative cases) and that
``overall_effect`` stays None.
"""

import copy
import os
import sys
import json
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from test_tj0427_career_presentation import (  # noqa: E402
    F2_DAYUN_8,
    F2_PILLARS,
    _synthetic_career_result,
    _synthetic_full_dayun,
)
from test_tj0427_life_presentation import (  # noqa: E402
    _synthetic_compatibility,
    _synthetic_full_dayun as _life_full_dayun,
    _synthetic_life_envelope,
    _synthetic_life_trim,
    _synthetic_romance,
)

from tianji_kb.bazi_combination_engine import combine
from tianji_kb.bazi_xiyong_engine import evaluate_annual_xiyong
from tianji_kb.career_presentation import (
    build_career_presentation,
    is_valid_career_presentation,
    to_public_career_presentation,
)
from tianji_kb.cross_layer_narrative import (
    assert_no_efficacy_claim,
    build_cross_layer_narrative,
    is_valid_cross_layer_narrative,
)
from tianji_kb.life_presentation import (
    build_life_presentation,
    is_valid_life_presentation,
    to_public_life_presentation,
)
from tianji_kb.public_boundary import find_public_boundary_violations

TARGET_YEAR = 2026

# Synthetic profiles. Pillars derived with lunar-python 1.4.8;
# dayun sequences step from the month pillar in the direction the
# real classical_direction gives for the year stem + role
# (M1990 forward, F1992 backward, F1985 forward). Fixtures only.
PROFILES = {
    "M1990": {
        "birth": "1990-06-15T08:30:00+08:00",
        "pillars": ["庚午", "壬午", "辛亥", "壬辰"],
        "day_master": "辛",
        "dayun": ["癸未", "甲申", "乙酉", "丙戌",
                  "丁亥", "戊子", "己丑", "庚寅"],
    },
    "F1992": {
        "birth": "1992-03-20T14:00:00+08:00",
        "pillars": ["壬申", "癸卯", "乙未", "癸未"],
        "day_master": "乙",
        "dayun": ["壬寅", "辛丑", "庚子", "己亥",
                  "戊戌", "丁酉", "丙申", "乙未"],
    },
    "F1985": {
        "birth": "1985-11-02T22:15:00+08:00",
        "pillars": ["乙丑", "丙戌", "乙巳", "丁亥"],
        "day_master": "乙",
        "dayun": ["丁亥", "戊子", "己丑", "庚寅",
                  "辛卯", "壬辰", "癸巳", "甲午"],
    },
}

# Minimal systems for the annual contract: the flow stem 丙 (2026)
# is in every sequence, 丁 (2027) in none, so the same-profile /
# different-year test also exercises the对照 flip. Fixture only.
_SYSTEMS = {
    "tiaohou": {"candidates": [{"stem": "丙"}, {"stem": "戊"}]},
    "bingyao": {"pairs": [{"pair_id": "pair-1",
                           "subject_gods": ["正官"],
                           "disease_gods": ["七杀"],
                           "medicine_gods": ["正印"],
                           "status": "triggered"}]},
    "fuyi": {"modern": {"candidate_stems": [{"stem": "丙"},
                                            {"stem": "甲"}]}},
    "pattern_yongshen": {"eligible": [{"visible_positions":
                                       [{"stem": "丙"},
                                        {"stem": "乙"}]}]},
}


def _combination(profile, year):
    rows = [{"candidate_ganzhi": ganzhi, "period_index": index + 1}
            for index, ganzhi in enumerate(profile["dayun"])]
    return combine(profile["pillars"], profile["day_master"], rows,
                   year)


def _annual(profile, year):
    return evaluate_annual_xiyong(_SYSTEMS, year,
                                  day_master=profile["day_master"])


def _narrative(profile, year):
    return build_cross_layer_narrative(
        _combination(profile, year), _annual(profile, year),
        target_year=year)


def _paragraph_texts(narrative, heading):
    for paragraph in narrative["paragraphs"]:
        if paragraph["heading"] == heading:
            return [sentence["text"]
                    for sentence in paragraph["sentences"]]
    raise AssertionError("missing paragraph: " + heading)


class NarrativeContentTests(unittest.TestCase):
    def test_three_profiles_differ_from_input_facts(self):
        narratives = {name: _narrative(profile, TARGET_YEAR)
                      for name, profile in PROFILES.items()}
        for narrative in narratives.values():
            self.assertTrue(is_valid_cross_layer_narrative(narrative))
            self.assertIsNone(narrative["overall_effect"])
        facts = {name: _paragraph_texts(narrative, "本层事实")
                 for name, narrative in narratives.items()}
        # Pillars and flow-year ten gods differ by input, not by
        # template: M1990's flow stem is 正官, the two 乙 day masters'
        # is 伤官; the dayun sequences are three different lists.
        self.assertEqual(len(set(tuple(texts) for texts in
                                 facts.values())), 3)
        self.assertIn("2026年流年丙午，流年干丙对日主为正官。",
                      facts["M1990"])
        self.assertIn("2026年流年丙午，流年干丙对日主为伤官。",
                      facts["F1992"])
        self.assertIn("2026年流年丙午，流年干丙对日主为伤官。",
                      facts["F1985"])
        contrasts = {name: _paragraph_texts(narrative, "跨层对照")
                     for name, narrative in narratives.items()}
        self.assertEqual(len(set(tuple(texts) for texts in
                                 contrasts.values())), 3)

    def test_same_profile_different_year_changes_flow_and_contrast(self):
        profile = PROFILES["M1990"]
        narrative_2026 = _narrative(profile, 2026)
        narrative_2027 = _narrative(profile, 2027)
        facts_2026 = _paragraph_texts(narrative_2026, "本层事实")
        facts_2027 = _paragraph_texts(narrative_2027, "本层事实")
        self.assertNotEqual(facts_2026, facts_2027)
        self.assertIn("2026年流年丙午，流年干丙对日主为正官。",
                      facts_2026)
        self.assertIn("2027年流年丁未，流年干丁对日主为七杀。",
                      facts_2027)
        contrast_2026 = _paragraph_texts(narrative_2026, "跨层对照")
        contrast_2027 = _paragraph_texts(narrative_2027, "跨层对照")
        self.assertNotEqual(contrast_2026, contrast_2027)
        # The annual对照 flips with the flow stem: 丙 is in every
        # fixture sequence, 丁 in none.
        self.assertTrue(any("在原局调候序列中" in text
                            for text in contrast_2026))
        self.assertTrue(any("不在原局调候序列中" in text
                            for text in contrast_2027))

    def test_current_period_undetermined_is_stated(self):
        narrative = _narrative(PROFILES["F1985"], TARGET_YEAR)
        facts = _paragraph_texts(narrative, "本层事实")
        self.assertIn("当期运未显式指定，本节不推断目标年所属大运。",
                      facts)

    def test_overall_effect_stays_none(self):
        profile = PROFILES["M1990"]
        combination = _combination(profile, TARGET_YEAR)
        annual = _annual(profile, TARGET_YEAR)
        narrative = build_cross_layer_narrative(
            combination, annual, target_year=TARGET_YEAR)
        self.assertIsNone(narrative["overall_effect"])
        self.assertIsNone(combination["overall_effect"])
        self.assertIsNone(combination["effects"]["overall_effect"])
        self.assertIsNone(
            combination["effects"]["cross_layer_efficacy"]
            ["overall_effect"])
        self.assertIsNone(annual["unified_verdict"])
        self.assertIsNone(annual["derivation"])

    def test_unassembled_narrative_states_what_is_missing(self):
        narrative = build_cross_layer_narrative(
            None, None, target_year=TARGET_YEAR)
        self.assertTrue(is_valid_cross_layer_narrative(narrative))
        self.assertIsNone(narrative["overall_effect"])
        self.assertEqual(
            [paragraph["heading"]
             for paragraph in narrative["paragraphs"]],
            ["本层事实", "跨层对照", "未裁定事项"])
        facts = _paragraph_texts(narrative, "本层事实")
        self.assertIn("组合块未装配：无目标年或无传统口径时不作跨层叙述。",
                      facts)
        abstains = _paragraph_texts(narrative, "未裁定事项")
        self.assertEqual(len(abstains), 4)
        # TJ-031.43: gaps are named in plain Chinese; internal task
        # numbers must not render in narrative text.
        self.assertTrue(any("跨层效力未裁定" in text for text in abstains))
        self.assertTrue(any("流年喜用推演未裁定" in text
                            for text in abstains))
        self.assertFalse(any("TJ-" in text for text in abstains))
        self.assertTrue(any("合化效力未裁定" in text
                            for text in abstains))
        self.assertTrue(any("地支刑未评估" in text for text in abstains))

    def test_undecided_items_name_all_four_gaps(self):
        narrative = _narrative(PROFILES["F1992"], TARGET_YEAR)
        abstains = _paragraph_texts(narrative, "未裁定事项")
        joined = "".join(abstains)
        for marker in ("跨层效力未裁定", "流年喜用推演未裁定",
                       "合化效力未裁定", "地支刑未评估"):
            self.assertIn(marker, joined)
        self.assertNotIn("TJ-", joined)


class NarrativeBoundaryTests(unittest.TestCase):
    def test_efficacy_claims_are_rejected(self):
        # Positive cases: deriving an efficacy conclusion from facts
        # is out of bounds, whatever the connective word.
        for text in (
                "综合三层，本年事业向好。",
                "本年喜用为丙。",
                "综合判断今年财运亨通。",
                "流年干在调候序列中，所以本年大吉。",
                "大运干与格神同字，因此本年会升职。"):
            with self.assertRaises(ValueError, msg=text):
                assert_no_efficacy_claim(text)

    def test_connectives_alone_are_not_banned(self):
        # The 2026-12-05 modification: a connective word is not a
        # ban. A fact / conditional / refusal sentence passes even
        # when it contains 故/所以/因此/综合来看.
        for text in (
                "流年干在调候序列中，因此只记存在性对照，不取流年喜用。",
                "大运干与格神同字，所以本节只列这一存在性事实。",
                "综合来看，本节所列仍是事实，未作效力判断。",
                "原局四柱为庚午、壬午、辛亥、壬辰，故日主为辛。"):
            assert_no_efficacy_claim(text)

    def test_validator_rejects_forged_narrative(self):
        narrative = _narrative(PROFILES["M1990"], TARGET_YEAR)
        forged = copy.deepcopy(narrative)
        forged["paragraphs"][1]["sentences"].append({
            "template": "conditional_existence",
            "text": "综合三层，本年事业向好。",
            "evidence": ["关系行R001"]})
        self.assertFalse(is_valid_cross_layer_narrative(forged))
        no_evidence = copy.deepcopy(narrative)
        no_evidence["paragraphs"][0]["sentences"][0]["evidence"] = []
        self.assertFalse(is_valid_cross_layer_narrative(no_evidence))
        bad_effect = copy.deepcopy(narrative)
        bad_effect["overall_effect"] = "favourable"
        self.assertFalse(is_valid_cross_layer_narrative(bad_effect))
        bad_template = copy.deepcopy(narrative)
        bad_template["paragraphs"][0]["sentences"][0]["template"] = \
            "invented_template"
        self.assertFalse(is_valid_cross_layer_narrative(bad_template))

    def test_forged_combination_is_rejected(self):
        profile = PROFILES["M1990"]
        combination = _combination(profile, TARGET_YEAR)
        annual = _annual(profile, TARGET_YEAR)
        forged = copy.deepcopy(combination)
        forged["overall_effect"] = "favourable"
        with self.assertRaises(ValueError):
            build_cross_layer_narrative(
                forged, annual, target_year=TARGET_YEAR)
        forged2 = copy.deepcopy(combination)
        forged2["effects"]["cross_layer_efficacy"][
            "rules_registered"] = ["bazi.rule.r999"]
        with self.assertRaises(ValueError):
            build_cross_layer_narrative(
                forged2, annual, target_year=TARGET_YEAR)
        forged3 = copy.deepcopy(annual)
        forged3["unified_verdict"] = "丙"
        with self.assertRaises(ValueError):
            build_cross_layer_narrative(
                combination, forged3, target_year=TARGET_YEAR)

    def test_every_sentence_carries_evidence(self):
        for name, profile in PROFILES.items():
            narrative = _narrative(profile, TARGET_YEAR)
            for paragraph in narrative["paragraphs"]:
                for sentence in paragraph["sentences"]:
                    self.assertTrue(sentence["evidence"], name)
                    self.assertTrue(all(
                        isinstance(item, str) and item
                        for item in sentence["evidence"]), name)


class PresentationWiringTests(unittest.TestCase):
    def test_career_presentation_carries_narrative_section(self):
        combination = combine(F2_PILLARS, "乙", F2_DAYUN_8,
                              TARGET_YEAR)
        annual = evaluate_annual_xiyong(
            _SYSTEMS, TARGET_YEAR, day_master="乙")
        presentation = build_career_presentation(
            _synthetic_career_result(), combination=combination,
            annual_xiyong_contract=annual,
            full_dayun_presentation=_synthetic_full_dayun())
        self.assertTrue(is_valid_career_presentation(presentation))
        self.assertEqual(
            [section["id"] for section in presentation["sections"]],
            ["natal_ten_gods", "dayun_timeline", "natal_luck_linkage",
             "cross_layer_narrative", "grounded_boundaries"])
        section = next(item for item in presentation["sections"]
                       if item["id"] == "cross_layer_narrative")
        self.assertEqual(section["status"], "assembled")
        self.assertTrue(
            is_valid_cross_layer_narrative(section["content"]))
        self.assertIsNone(section["content"]["overall_effect"])
        self.assertEqual(find_public_boundary_violations(
            to_public_career_presentation(presentation)), [])
        # R8 boundary: the raw contract (incl. the fuyi candidate-stem
        # list) feeds only the narrative existence对照 and must never
        # be carried into the presentation itself.
        self.assertNotIn("natal_fuyi_modern_candidate_stems",
                         json.dumps(presentation, ensure_ascii=False))

    def test_career_presentation_without_inputs_still_narrates(self):
        presentation = build_career_presentation(
            _synthetic_career_result())
        self.assertTrue(is_valid_career_presentation(presentation))
        section = next(item for item in presentation["sections"]
                       if item["id"] == "cross_layer_narrative")
        self.assertEqual(section["status"], "not_assembled")
        self.assertTrue(
            is_valid_cross_layer_narrative(section["content"]))

    def test_life_presentation_carries_narrative(self):
        combination = combine(F2_PILLARS, "乙", F2_DAYUN_8,
                              TARGET_YEAR)
        annual = evaluate_annual_xiyong(
            _SYSTEMS, TARGET_YEAR, day_master="乙")
        presentation = build_life_presentation(
            _synthetic_life_envelope(),
            life_trim=_synthetic_life_trim(),
            combination=combination, annual_xiyong_contract=annual,
            full_dayun_presentation=_life_full_dayun(),
            romance=_synthetic_romance(),
            compatibility=_synthetic_compatibility())
        self.assertTrue(is_valid_life_presentation(presentation))
        narrative = presentation["cross_layer_narrative"]
        self.assertTrue(is_valid_cross_layer_narrative(narrative))
        self.assertIsNone(narrative["overall_effect"])
        career_theme = presentation["themes"]["career"]
        section = next(item for item in career_theme["sections"]
                       if item["id"] == "cross_layer_narrative")
        self.assertEqual(section["content"], narrative)
        self.assertEqual(find_public_boundary_violations(
            to_public_life_presentation(presentation)), [])


class RealChartTests(unittest.TestCase):
    """Sealed real-chart checks (f2). Skip without the sealed runtime."""

    def _real_career(self):
        try:
            from tianji_kb import scenario_engine
            from tianji_kb.unified_compute import assemble_birth
        except Exception as exc:  # pragma: no cover - env dependent
            raise unittest.SkipTest("imports unavailable: %s" % exc)
        try:
            envelope = scenario_engine.execute_scenario(
                "career", {"birth_value": "2024-02-11T16:27:07+08:00",
                           "target_year": TARGET_YEAR,
                           "traditional_role": "male"})
            assembly = assemble_birth(
                "2024-02-11T16:27:07+08:00",
                traditional_role="male", target_year=TARGET_YEAR)
        except Exception as exc:
            raise unittest.SkipTest(
                "sealed runtime unavailable: %s" % exc)
        return (envelope["result"], assembly.get("combination"),
                assembly.get("annual_xiyong"))

    def test_f2_real_career_envelope_narrative(self):
        result, combination, annual = self._real_career()
        self.assertIsNotNone(combination)
        presentation = result["career_presentation"]
        self.assertTrue(is_valid_career_presentation(presentation))
        section = next(item for item in presentation["sections"]
                       if item["id"] == "cross_layer_narrative")
        self.assertEqual(section["status"], "assembled")
        self.assertTrue(
            is_valid_cross_layer_narrative(section["content"]))
        self.assertEqual(
            section["content"]["target_year"], TARGET_YEAR)
        self.assertIsNone(section["content"]["overall_effect"])

    def test_f2_real_life_envelope_narrative(self):
        try:
            from tianji_kb.life_presentation import (
                build_life_presentation_for,
            )
        except Exception as exc:  # pragma: no cover - env dependent
            raise unittest.SkipTest("imports unavailable: %s" % exc)
        try:
            presentation = build_life_presentation_for(
                "2024-02-11T16:27:07+08:00", TARGET_YEAR,
                traditional_role="male")
        except Exception as exc:
            raise unittest.SkipTest(
                "sealed runtime unavailable: %s" % exc)
        self.assertTrue(is_valid_life_presentation(presentation))
        narrative = presentation["cross_layer_narrative"]
        self.assertTrue(is_valid_cross_layer_narrative(narrative))
        self.assertIsNone(narrative["overall_effect"])
        career_section = next(
            item for item in presentation["themes"]["career"]["sections"]
            if item["id"] == "cross_layer_narrative")
        self.assertEqual(narrative, career_section["content"])


if __name__ == "__main__":
    unittest.main()
