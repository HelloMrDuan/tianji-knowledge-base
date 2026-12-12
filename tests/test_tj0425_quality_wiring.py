"""TJ-031.25 (R7-R11): backend wiring of already-computed abilities.

Two tiers, same pattern as the batch-5/4 lane tests:

* Synthetic fixtures (public checkout, no sealed data): the public
  projectors and the current-period locator are pure functions, so
  they are tested directly against REAL engine outputs for the f2
  pillars (甲辰/丙寅/乙巳/甲申) -- ``combine()``,
  ``evaluate_xiyong(..., flow_year=2026)`` and
  ``annual_lichun_boundaries`` are all pure engines. The
  branch-punishment projector is tested directly the same way, but
  it is retained capability only: R12 public wiring was withdrawn
  2026-12-05 (adjudication item 4), so no public scene carries
  punishment facts. The career presentation consumption is tested
  over Lane B's synthetic career result (copied with attribution
  from ``tests/test_tj0427_career_presentation.py``).
* Sealed real-chart tests: the same wiring over the real
  ``execute_scenario`` envelopes for the two synthetic birth
  instants (male 1990-06-15 08:30 Beijing, female 1992-03-20 14:00
  Shanghai, target year 2026). They raise SkipTest when the sealed
  runtime is unavailable (public checkout) and never fabricate a
  pass.

Fail-closed coverage: every projector rejects a forged governance
drift (overall_effect, efficacy registry, annual derivation,
unified verdict, punishment verdict/name keys); the locator only
determines a period outside every handover-uncertainty window and
never computes a start age or a single handover date; the public
projection keeps the new scenario keys, still strips the
chart-level ``branch_punishment_facts`` key, and releases
``dayun_presentation`` to yearly only (R9). The R12 withdrawal is
pinned here: no romance / career / compatibility envelope --
raw or projected -- carries any punishment-fact key.
"""

import copy
import json
import unittest

from tianji_kb.bazi_combination_engine import combine
from tianji_kb.bazi_core import hidden_stems
from tianji_kb.bazi_dayun_classical import classical_direction
from tianji_kb.bazi_dayun_public import (
    LIMITATIONS as DAYUN_LIMITATIONS,
    ROLE_SELECTION,
    RULES as DAYUN_RULES,
    SCOPE as DAYUN_SCOPE,
    SEQUENCE_DISCLOSURE,
    VALIDATION_RECORD,
    VARIANT as DAYUN_VARIANT,
)
from tianji_kb.bazi_pattern_public import (
    LIMITATIONS as PATTERN_LIMITATIONS,
    SCOPE_STATEMENT as PATTERN_SCOPE,
    TITLE as PATTERN_TITLE,
    VARIANT as PATTERN_VARIANT,
)
from tianji_kb.bazi_sanxing_facts import reviewed_branch_punishment_facts
from tianji_kb.bazi_strength_public import (
    LIMITATIONS as STRENGTH_LIMITATIONS,
    SCOPE_STATEMENT as STRENGTH_SCOPE,
    VARIANT as STRENGTH_VARIANT,
)
from tianji_kb.bazi_xiyong_engine import evaluate_xiyong
from tianji_kb.bazi_xiyong_public import (
    BINGYAO_SOURCE_ID,
    LIMITATIONS as XIYONG_LIMITATIONS,
    NO_UNIFIED_VERDICT_LINE,
    PAIR_IDS,
    PRESENTATION_SCOPE as XIYONG_SCOPE,
    SCOPE_STATEMENT as XIYONG_SCOPE_STATEMENT,
    TIAOHOU_SOURCE_ID,
    VARIANT as XIYONG_VARIANT,
)
from tianji_kb.career_presentation import (
    build_career_presentation,
    is_valid_career_presentation,
)
from tianji_kb.compatibility_presentation import (
    build_compatibility_presentation,
    is_valid_compatibility_presentation,
)
from tianji_kb.public_projection import project_execution
from tianji_kb.romance_presentation import (
    build_romance_presentation,
    is_valid_romance_presentation,
)
from tianji_kb.scenario_engine import execute_scenario
from tianji_kb.scenario_public_wiring import (
    CURRENT_PERIOD_VARIANT,
    clean_combination_relation_row,
    current_period_basis_for_combine,
    locate_current_period,
    observation_reference_for_target_year,
    parse_observation_instant,
    public_annual_xiyong,
    public_combination_summary,
    public_flow_boundary,
    public_punishment_facts,
    scope_rows_for_presentation,
)

F2_BIRTH = "2024-02-11T16:27:07+08:00"
F2_PILLARS = ["甲辰", "丙寅", "乙巳", "甲申"]
F2_BRANCHES = ["辰", "寅", "巳", "申"]
F2_STEMS = ["甲", "丙", "乙", "甲"]
F2_DAYUN_8 = [
    {"candidate_ganzhi": "丁卯", "period_index": 1, "ten_god": "食神"},
    {"candidate_ganzhi": "戊辰", "period_index": 2, "ten_god": "正财"},
    {"candidate_ganzhi": "己巳", "period_index": 3, "ten_god": "偏财"},
    {"candidate_ganzhi": "庚午", "period_index": 4, "ten_god": "正官"},
    {"candidate_ganzhi": "辛未", "period_index": 5, "ten_god": "七杀"},
    {"candidate_ganzhi": "壬申", "period_index": 6, "ten_god": "正印"},
    {"candidate_ganzhi": "癸酉", "period_index": 7, "ten_god": "偏印"},
    {"candidate_ganzhi": "甲戌", "period_index": 8, "ten_god": "劫财"},
]
TARGET_YEAR = 2026
TARGET_GANZHI = "丙午"
TARGET_BRANCH = "午"
TARGET_STEM = "丙"
TARGET_STEM_TEN_GOD = "伤官"

# Synthetic birth instants for the sealed live tests (the two
# rectification data sets; target year 2026). MALE_BIRTH sits in
# China's 1990 daylight-saving window, so its civil offset is
# +09:00, not +08:00 (the +08:00 spelling is rejected by the
# historical-timezone audit: Asia/Shanghai was UTC+9 that day).
MALE_BIRTH = "1990-06-15T08:30:00+09:00"
FEMALE_BIRTH = "1992-03-20T14:00:00+08:00"


def _real_combination(**kwargs):
    return combine(F2_PILLARS, "乙", F2_DAYUN_8, TARGET_YEAR, **kwargs)


def _real_annual_xiyong():
    return evaluate_xiyong(
        day_master="乙", month_branch="寅", pillars=F2_PILLARS,
        flow_year=TARGET_YEAR)["annual_xiyong"]


def _synthetic_flow_boundary():
    """Hand-built ``annual_lichun_boundaries`` shape for 2026.

    The real engine needs the sealed canonical calendar data, so the
    projector is tested here against the exact row shape the engine
    emits (verified from ``bazi_annual_reference.py``); the real
    engine output is covered by the yearly live test below. The
    instants are synthetic-but-valid Li Chun interval bounds; the
    ganzhi / ten god values are the real 2026 ones for day master 乙.
    """
    return {
        "variant": "bazi-annual-lichun-boundary-v1",
        "boundary_policy": ("Li Chun [start inclusive, next start "
                            "exclusive], provider seconds, "
                            "Asia/Shanghai"),
        "calendar_provider": "lunar-python==1.4.8",
        "rows": [{
            "gregorian_lichun_year": TARGET_YEAR,
            "start_inclusive": "2026-02-04T04:28:00+08:00",
            "end_exclusive": "2027-02-04T10:00:00+08:00",
            "ganzhi_in_interval": TARGET_GANZHI,
            "year_stem": TARGET_STEM,
            "year_branch": TARGET_BRANCH,
            "ten_god_relative_to_natal_day_stem": TARGET_STEM_TEN_GOD,
            "ganzhi_one_second_before_start": "乙巳",
            "ganzhi_at_start": TARGET_GANZHI,
            "ganzhi_one_second_before_end": TARGET_GANZHI,
            "ganzhi_at_end": "丁未",
            "boundary_precision": "provider_seconds",
            "timezone": "Asia/Shanghai",
            "calendar_provider": "lunar-python==1.4.8",
            "effective_natal_interaction": None,
            "annual_luck_prediction": None,
        }],
    }


def _synthetic_reviewed_relations():
    """Hand-built ``reviewed_relations`` shape for the f2 pillars.

    Same reason as the flow-boundary fixture: the real engine needs
    the sealed canonical foundations data. The pair contents are the
    real f2 facts (verified against the engine's pair tables in this
    session: 巳申六合, 寅申六冲, 寅巳六害, no 五合, no 三合).
    """
    return {
        "stem_five_combinations": [],
        "branch_six_harmonies": [{
            "pillars": ["day", "hour"], "branches": ["巳", "申"],
            "traditional_result_element": "水"}],
        "branch_six_harms": [{
            "pillars": ["month", "day"], "branches": ["寅", "巳"]}],
        "branch_six_clashes": [{
            "pillars": ["month", "hour"], "branches": ["寅", "申"]}],
        "branch_triple_harmonies": [],
        "spouse_palace": {
            "pillar": "day", "day_branch": "巳",
            "label": "日支（传统配偶宫结构位）"},
    }


def _real_punishment_facts():
    return reviewed_branch_punishment_facts(F2_BRANCHES)


def _all_keys(value):
    if isinstance(value, dict):
        for key, item in value.items():
            yield key
            yield from _all_keys(item)
    elif isinstance(value, list):
        for item in value:
            yield from _all_keys(item)


def _locate_rows():
    """Three Sanming periods with overlapping start intervals."""
    return [
        {"period_index": 1, "candidate_ganzhi": "丁卯",
         "start_interval": {
             "earliest": "2024-02-11T16:27:07+08:00",
             "latest": "2034-02-11T16:27:07+08:00"}},
        {"period_index": 2, "candidate_ganzhi": "戊辰",
         "start_interval": {
             "earliest": "2033-01-01T00:00:00+08:00",
             "latest": "2035-01-01T00:00:00+08:00"}},
        {"period_index": 3, "candidate_ganzhi": "己巳",
         "start_interval": {
             "earliest": "2043-01-01T00:00:00+08:00",
             "latest": "2045-01-01T00:00:00+08:00"}},
    ]


# --- Lane B synthetic career fixture (copied with attribution) -----
# Hand-derived Ten-God positions for f2 (day master 乙), standard
# hidden-stem tables. Synthetic plumbing fixture only -- NOT a Golden.

_F2_GROUPS = {
    "wealth": ("财星", ["正财", "偏财"], "我克", 0, [
        ("year", "hidden_stem", "戊", "正财"),
        ("month", "hidden_stem", "戊", "正财"),
        ("day", "hidden_stem", "戊", "正财"),
        ("hour", "hidden_stem", "戊", "正财"),
    ]),
    "authority": ("官杀", ["正官", "七杀"], "克我", 0, [
        ("day", "hidden_stem", "庚", "正官"),
        ("hour", "hidden_stem", "庚", "正官"),
    ]),
    "output": ("食伤", ["食神", "伤官"], "我生", 1, [
        ("month", "hidden_stem", "丙", "伤官"),
        ("day", "hidden_stem", "丙", "伤官"),
    ]),
    "resource": ("印星", ["正印", "偏印"], "生我", 0, [
        ("year", "hidden_stem", "癸", "偏印"),
        ("hour", "hidden_stem", "壬", "正印"),
    ]),
    "peers": ("比劫", ["比肩", "劫财"], "同我", 3, [
        ("year", "hidden_stem", "乙", "比肩"),
        ("month", "hidden_stem", "甲", "劫财"),
    ]),
}
_F2_VISIBLE = {
    "wealth": [], "authority": [],
    "output": [("month", "visible_stem", "丙", "伤官")],
    "resource": [],
    "peers": [("year", "visible_stem", "甲", "劫财"),
              ("day", "visible_stem", "乙", "比肩"),
              ("hour", "visible_stem", "甲", "劫财")],
}


def _synthetic_career_result():
    """Lane B's synthetic career result, verbatim (target 2026)."""
    pillars = []
    for name, ganzhi in zip(("year", "month", "day", "hour"), F2_PILLARS):
        pillars.append({
            "name": name, "ganzhi": ganzhi,
            "stem": {"value": ganzhi[0], "ten_god": "比肩"},
            "branch": {"value": ganzhi[1], "hidden_stems": []},
        })
    groups = {}
    cards = []
    for group_id, (label, ten_gods, relation, _v, hidden) in \
            _F2_GROUPS.items():
        occurrences = [
            {"pillar": pillar, "layer": layer, "stem": stem,
             "ten_god": ten_god}
            for pillar, layer, stem, ten_god
            in _F2_VISIBLE[group_id] + hidden]
        visible = len(_F2_VISIBLE[group_id])
        groups[group_id] = {
            "label": label, "ten_gods": list(ten_gods),
            "occurrences": occurrences,
            "visible_count": visible, "hidden_count": len(hidden),
        }
        cards.append({
            "group_id": group_id, "label": label,
            "ten_gods": list(ten_gods),
            "five_element_relation": relation,
            "traditional_structure_definition": "合成夹具释义。",
            "natal_presence": "both_layers" if visible and hidden
                              else "visible_only" if visible
                              else "hidden_only",
            "visible_count": visible, "hidden_count": len(hidden),
            "observation": "合成夹具观察。",
            "target_year_stem_matches_group": group_id == "output",
            "target_year_note": None,
            "source_rule_ids": ["bazi.phase2.ten_gods",
                                "bazi.phase2.hidden_stems"],
            "evidence_ids": [],
            "interpretation_level":
                "reviewed_structural_relation_only",
            "personal_prediction": False,
        })
    return {
        "natal": {
            "pillars": pillars,
            "day_master": {"stem": "乙", "element": "木",
                           "polarity": "阴"},
        },
        "structure_groups": groups,
        "interpretation_cards": cards,
        "target_year": {
            "year": TARGET_YEAR, "ganzhi": TARGET_GANZHI,
            "stem": TARGET_STEM, "branch": TARGET_BRANCH,
            "stem_ten_god": TARGET_STEM_TEN_GOD,
            "structure_group": "output",
            "structure_group_label": "食伤",
        },
        "strength_presentation": {
            "variant": STRENGTH_VARIANT, "status": "not_judgeable",
            "day_master": "乙", "month_branch": "寅",
            "scope_statement": STRENGTH_SCOPE,
            "limitations": list(STRENGTH_LIMITATIONS),
            "reason": "out_of_scope",
        },
        "pattern_presentation": {
            "variant": PATTERN_VARIANT, "title": PATTERN_TITLE,
            "status": "not_judgeable",
            "day_master": "乙", "month_branch": "寅",
            "scope_statement": PATTERN_SCOPE,
            "limitations": list(PATTERN_LIMITATIONS),
            "reason": "pilot_uncertain",
        },
        "xiyong_presentation": {
            "variant": XIYONG_VARIANT,
            "presentation_scope": XIYONG_SCOPE,
            "day_master": "乙", "month_branch": "寅",
            "blocks": {
                "tiaohou": {
                    "system": "tiaohou", "source_label": "《穷通宝鉴》",
                    "state": "not_judgeable",
                    "lines": ["合成夹具：调候未命中。"],
                    "evidence": {"source_id": TIAOHOU_SOURCE_ID},
                },
                "bingyao": {
                    "system": "bingyao", "source_label": "《神峰通考》",
                    "state": "not_judgeable",
                    "lines": ["合成夹具：病药未触发。"],
                    "evidence": {"source_id": BINGYAO_SOURCE_ID},
                    "pairs": [
                        {"pair_id": pair_id, "determination": None,
                         "medicine_effect_status": "unadjudicated",
                         "efficacy_state": "not_judgeable"}
                        for pair_id in PAIR_IDS],
                },
            },
            "relations": [],
            "relations_closing_line": NO_UNIFIED_VERDICT_LINE,
            "unified_verdict": None,
            "public_enabled": True,
            "ai_enabled": False,
            "scope_statement": XIYONG_SCOPE_STATEMENT,
            "limitations": list(XIYONG_LIMITATIONS),
        },
    }


def _synthetic_dayun_first_period():
    """Minimal first-period-only dayun trim (Lane B shape)."""
    direction = classical_direction(F2_PILLARS, "乙", "male")
    return {
        "variant": DAYUN_VARIANT, "status": "presented",
        "role": {"traditional_role": "male",
                 "selection": ROLE_SELECTION},
        "methods": {},
        "method_options": [],
        "evidence": {
            "composition_chain": [],
            "rules": [dict(rule) for rule in DAYUN_RULES],
            "sequence_disclosure": dict(SEQUENCE_DISCLOSURE),
            "validation": dict(VALIDATION_RECORD),
        },
        "scope": list(DAYUN_SCOPE),
        "limitations": list(DAYUN_LIMITATIONS),
        "direction": direction,
    }


class ObservationTests(unittest.TestCase):
    def test_parse_date_reads_noon_shanghai(self):
        parsed = parse_observation_instant("2026-07-01")
        self.assertEqual(parsed.isoformat(), "2026-07-01T12:00:00+08:00")

    def test_parse_aware_iso_is_kept(self):
        parsed = parse_observation_instant("2026-03-20T14:00:00+08:00")
        self.assertEqual(parsed.isoformat(), "2026-03-20T14:00:00+08:00")

    def test_parse_naive_or_garbage_fails_closed(self):
        for bad in ("2026-07-01T12:00:00", "not a date", "", None, 2026):
            with self.assertRaises(ValueError, msg=repr(bad)):
                parse_observation_instant(bad)

    def test_reference_instant_for_target_year(self):
        self.assertEqual(
            observation_reference_for_target_year(2026).isoformat(),
            "2026-07-01T12:00:00+08:00")

    def test_locate_determined_outside_uncertainty_window(self):
        located = locate_current_period(
            _locate_rows(),
            parse_observation_instant("2030-06-01"))
        self.assertEqual(located["status"], "determined")
        self.assertEqual(located["period_index"], 1)
        self.assertEqual(located["candidate_period_indices"], [1])
        self.assertEqual(located["period_ganzhi"], "丁卯")
        self.assertEqual(located["variant"], CURRENT_PERIOD_VARIANT)
        self.assertIn("不折算起运岁数", located["scope"])
        self.assertNotIn("start_age", list(_all_keys(located)))
        self.assertNotIn("start_date", list(_all_keys(located)))
        for key in _all_keys(located):
            self.assertNotIn("age", key.lower())

    def test_locate_handover_window_is_ambiguous(self):
        located = locate_current_period(
            _locate_rows(),
            parse_observation_instant("2034-06-01"))
        self.assertEqual(located["status"], "handover_ambiguous")
        self.assertIsNone(located["period_index"])
        self.assertEqual(located["candidate_period_indices"], [1, 2])

    def test_locate_before_first_period(self):
        located = locate_current_period(
            _locate_rows(),
            parse_observation_instant("2020-01-01"))
        self.assertEqual(located["status"], "before_first_period")
        self.assertIsNone(located["period_index"])

    def test_locate_missing_interval_is_unresolved(self):
        rows = _locate_rows()
        rows[1]["start_interval"] = None
        located = locate_current_period(
            rows, parse_observation_instant("2030-06-01"))
        self.assertEqual(located["status"], "unresolved")
        self.assertIsNone(located["period_index"])

    def test_locate_malformed_rows_fail_closed(self):
        for rows in ([], [{"period_index": 1,
                           "start_interval": {"earliest": "2030-01-01",
                                              "latest": "2031-01-01"}}],
                     [{"period_index": 1,
                       "start_interval": {
                           "earliest": "2031-01-01T00:00:00+08:00",
                           "latest": "2030-01-01T00:00:00+08:00"}}]):
            with self.assertRaises(ValueError, msg=repr(rows)):
                locate_current_period(
                    rows, parse_observation_instant("2030-06-01"))

    def test_locate_missing_interval_is_unresolved_not_an_error(self):
        # A row without a start_interval is a missing interval, not a
        # malformed row: the answer is unresolved, never an exception.
        located = locate_current_period(
            [{"period_index": 1}],
            parse_observation_instant("2030-06-01"))
        self.assertEqual(located["status"], "unresolved")

    def test_basis_for_combine_requires_determined(self):
        located = locate_current_period(
            _locate_rows(), parse_observation_instant("2030-06-01"))
        basis = current_period_basis_for_combine(located)
        self.assertIn("[", basis)
        self.assertIn(")", basis)
        ambiguous = locate_current_period(
            _locate_rows(), parse_observation_instant("2034-06-01"))
        with self.assertRaises(ValueError):
            current_period_basis_for_combine(ambiguous)


class CombinationProjectionTests(unittest.TestCase):
    def test_summary_carries_scopes_and_keeps_effect_none(self):
        summary = public_combination_summary(_real_combination())
        self.assertIsNone(summary["overall_effect"])
        self.assertIsNone(summary["effects"]["overall_effect"])
        self.assertEqual(
            summary["effects"]["cross_layer_efficacy"]["status"],
            "no_reviewed_rules")
        self.assertEqual(
            summary["effects"]["cross_layer_efficacy"][
                "rules_registered"], [])
        self.assertEqual(summary["target_year"], TARGET_YEAR)
        self.assertEqual(
            summary["relation_summary"]["total"],
            len(summary["structural_relations"]))
        self.assertEqual(
            summary["effects"]["conditional_count"],
            len(summary["effects"]["conditional_effects"]))
        # No research consumption blocks, no internal identifiers.
        for banned in ("strength", "pattern", "xiyong",
                       "rule_ids", "evidence_ids"):
            self.assertNotIn(banned, list(_all_keys(summary)))
        scopes = {row["scope"]
                  for row in summary["structural_relations"]}
        self.assertEqual(
            scopes,
            {"dayun_x_natal", "flow_x_natal", "dayun_x_flow",
             "dayun_x_flow_x_natal"})
        # The raw summary's scope_coverage key is renamed in the
        # public copy (it contains the substring "age").
        self.assertNotIn("scope_coverage",
                         summary["relation_summary"])
        self.assertIn("scope_counts", summary["relation_summary"])

    def test_summary_with_determined_period_records_mapping(self):
        located = locate_current_period(
            _locate_rows(), parse_observation_instant("2030-06-01"))
        # The f2 dayun rows have no intervals, so combine() can only
        # record the caller-selected period, never derive the mapping.
        combination = _real_combination(
            current_period_index=1,
            current_period_basis=current_period_basis_for_combine(
                located),
            current_period_basis_kind="dayun_compose_interval")
        summary = public_combination_summary(combination)
        self.assertEqual(
            summary["dayun"]["current_period_index"], 1)
        self.assertEqual(
            summary["dayun"]["period_year_mapping"], "caller_selected")
        detail = summary["dayun"]["period_year_mapping_detail"]
        self.assertNotIn("start_age_computed", detail)
        self.assertNotIn("handover_single_date_computed", detail)
        self.assertEqual(detail["status"], "caller_selected")
        self.assertEqual(len(detail["per_period"]), 8)
        self.assertEqual(detail["per_period"][0],
                         {"period_index": 1, "mapping": "current"})

    def test_scope_rows_are_capped_with_total_kept(self):
        block = scope_rows_for_presentation(
            _real_combination(), "flow_x_natal")
        self.assertEqual(block["total"], len(block["rows"]))
        self.assertLessEqual(block["carried"], 12)
        for row in block["rows"]:
            self.assertNotIn("rule_ids", list(_all_keys(row)))
            self.assertIsNone(row["effect"]["verdict"])

    def test_forged_overall_effect_is_rejected(self):
        forged = copy.deepcopy(_real_combination())
        forged["overall_effect"] = {"verdict": "favorable"}
        with self.assertRaises(ValueError):
            public_combination_summary(forged)
        forged = copy.deepcopy(_real_combination())
        forged["effects"]["overall_effect"] = {"verdict": "favorable"}
        with self.assertRaises(ValueError):
            public_combination_summary(forged)

    def test_forged_efficacy_registry_is_rejected(self):
        forged = copy.deepcopy(_real_combination())
        forged["effects"]["cross_layer_efficacy"]["rules_registered"] = [
            "bazi.phase2.combination"]
        with self.assertRaises(ValueError):
            public_combination_summary(forged)

    def test_forged_relation_verdict_is_rejected(self):
        forged = copy.deepcopy(_real_combination())
        forged["structural_relations"][0]["effect"]["verdict"] = \
            "favorable"
        with self.assertRaises(ValueError):
            public_combination_summary(forged)

    def test_group_row_without_sides_is_cleaned(self):
        summary = public_combination_summary(_real_combination())
        group_rows = [row for row in summary["structural_relations"]
                      if row["side_a"] is None]
        self.assertTrue(group_rows)
        for row in group_rows:
            self.assertIn("member_sides", row["detail"])


class ConditionalVerdictProjectionTests(unittest.TestCase):
    """#605 fix round: engine conditional-verdict rows must project,
    forged verdicts must still fail (sealed acceptance 4ecd649 FAILED
    4734/6/44/38: the public guard tripped on real conditional rows).

    The engine's conditional verdicts are existence / model-caliber
    labels (marked ``not_an_efficacy_verdict``), never efficacy
    verdicts -- but the public surface must not carry any verdict
    label at all, so the projection strips engine-marked labels and
    the guard still rejects everything else.
    """

    def _pattern_v2(self, god):
        return {
            "variant": "bazi-pattern-engine-v2",
            "research_only": True,
            "public": False,
            "ai": False,
            "day_master": "乙",
            "month_branch": "寅",
            "results": {
                "established_one": {
                    "pattern": god + "格",
                    "state": "established",
                    "evidence": [],
                    "rule_ids": ["bazi.phase2.ren_yin_true_pattern"],
                    "limitations": [],
                },
            },
        }

    def test_engine_conditional_rows_project_with_verdict_none(self):
        # F2 dayun period 4 (庚午) carries ten-god 正官 for day
        # master 乙, so an established 正官格 yields real conditional
        # rows from combine() itself.
        combination = _real_combination(
            pattern=self._pattern_v2("正官"))
        verdict_rows = [row for row in combination["structural_relations"]
                        if row["effect"]["verdict"] is not None]
        self.assertTrue(verdict_rows)
        for row in verdict_rows:
            self.assertEqual(row["effect"]["status"], "conditional")
        summary = public_combination_summary(combination)
        self.assertEqual(
            len(summary["structural_relations"]),
            len(combination["structural_relations"]))
        for row in summary["structural_relations"]:
            self.assertIsNone(row["effect"]["verdict"])
        # The projection never mutates the engine's own block.
        self.assertTrue(any(
            row["effect"]["verdict"] is not None
            for row in combination["structural_relations"]))
        # The career path projects the same rows per scope.
        scoped = scope_rows_for_presentation(
            combination, "dayun_x_natal")
        self.assertTrue(scoped["rows"])
        for row in scoped["rows"]:
            self.assertIsNone(row["effect"]["verdict"])

    def test_conditional_label_without_marker_is_rejected(self):
        # A verdict label from the engine's closed set, but without
        # the engine's not_an_efficacy_verdict marker, is a forgery:
        # the projection must not strip it.
        forged = copy.deepcopy(_real_combination())
        forged["structural_relations"][0]["effect"]["verdict"] = \
            "stem_matches_established_pattern_god"
        with self.assertRaises(ValueError):
            public_combination_summary(forged)

    def test_guard_still_rejects_direct_verdict_row(self):
        combination = _real_combination(
            pattern=self._pattern_v2("正官"))
        verdict_rows = [row for row in combination["structural_relations"]
                        if row["effect"]["verdict"] is not None]
        self.assertTrue(verdict_rows)
        with self.assertRaises(ValueError):
            clean_combination_relation_row(verdict_rows[0])


class AnnualXiyongProjectionTests(unittest.TestCase):
    def test_projects_existence_contrast_only(self):
        projected = public_annual_xiyong(_real_annual_xiyong())
        self.assertIsNone(projected["derivation"])
        self.assertIsNone(projected["unified_verdict"])
        self.assertEqual(projected["status"],
                         "contract_only_pending_rules")
        self.assertEqual(set(projected["flow_references"]),
                         {"tiaohou", "bingyao", "fuyi",
                          "pattern_yongshen"})
        # The fuyi candidate-stem list is a research column: dropped.
        self.assertNotIn("natal_fuyi_modern_candidate_stems",
                         list(_all_keys(projected)))
        self.assertIn("TJ-023.3", projected["scope"])
        self.assertEqual(projected["flow_year"]["target_year"],
                         TARGET_YEAR)

    def test_forged_derivation_is_rejected(self):
        forged = copy.deepcopy(_real_annual_xiyong())
        forged["derivation"] = {"useful_god": "丙"}
        with self.assertRaises(ValueError):
            public_annual_xiyong(forged)
        forged = copy.deepcopy(_real_annual_xiyong())
        forged["unified_verdict"] = "丙"
        with self.assertRaises(ValueError):
            public_annual_xiyong(forged)


class FlowBoundaryProjectionTests(unittest.TestCase):
    def test_projects_interval_facts_only(self):
        projected = public_flow_boundary(_synthetic_flow_boundary())
        self.assertEqual(len(projected["rows"]), 1)
        row = projected["rows"][0]
        self.assertEqual(row["gregorian_lichun_year"], TARGET_YEAR)
        self.assertEqual(row["ganzhi_in_interval"], TARGET_GANZHI)
        for banned in ("ganzhi_one_second_before_start",
                       "ganzhi_one_second_before_end",
                       "effective_natal_interaction",
                       "annual_luck_prediction"):
            self.assertNotIn(banned, list(_all_keys(projected)))

    def test_forged_variant_is_rejected(self):
        forged = copy.deepcopy(_synthetic_flow_boundary())
        forged["variant"] = "other-variant"
        with self.assertRaises(ValueError):
            public_flow_boundary(forged)


class PunishmentProjectionTests(unittest.TestCase):
    def test_projects_facts_without_names_or_verdicts(self):
        projected = public_punishment_facts(_real_punishment_facts())
        self.assertIsNone(projected["names"])
        self.assertNotIn("evidence_refs", list(_all_keys(projected)))
        for banned in ("verdict", "efficacy", "effect", "valence",
                       "degree", "score", "established"):
            self.assertNotIn(banned, list(_all_keys(projected)))
        # f2 branches 辰/寅/巳/申: 寅巳六害 is not a punishment; the
        # directed cycle 申→寅→巳→申 is present in full.
        self.assertTrue(projected["directed_pairs"])
        for pair in projected["directed_pairs"]:
            self.assertIn("attestation_grade", pair)
        for group in projected["group_configurations"]:
            self.assertIn(group["completeness"],
                          ("full", "partial", "single"))

    def test_forged_names_or_verdict_keys_are_rejected(self):
        forged = copy.deepcopy(_real_punishment_facts())
        forged["names"] = {"申寅巳": "无恩之刑"}
        with self.assertRaises(ValueError):
            public_punishment_facts(forged)
        forged = copy.deepcopy(_real_punishment_facts())
        forged["directed_pairs"][0]["verdict"] = "harmful"
        with self.assertRaises(ValueError):
            public_punishment_facts(forged)

    def test_reviewed_relations_shape_for_romance(self):
        relations = _synthetic_reviewed_relations()
        self.assertEqual(
            {(row["branches"][0], row["branches"][1])
             for row in relations["branch_six_harmonies"]},
            {("巳", "申")})
        self.assertEqual(
            {(row["branches"][0], row["branches"][1])
             for row in relations["branch_six_clashes"]},
            {("寅", "申")})
        self.assertEqual(
            {(row["branches"][0], row["branches"][1])
             for row in relations["branch_six_harms"]},
            {("寅", "巳")})
        self.assertEqual(relations["stem_five_combinations"], [])
        self.assertEqual(relations["branch_triple_harmonies"], [])


class CareerPresentationWiringTests(unittest.TestCase):
    def _linked(self):
        return build_career_presentation(
            _synthetic_career_result(),
            combination=_real_combination(),
            annual_xiyong=public_annual_xiyong(_real_annual_xiyong()),
            flow_boundary=public_flow_boundary(
                _synthetic_flow_boundary()),
            current_period=locate_current_period(
                _locate_rows(), parse_observation_instant("2030-06-01")))

    def test_new_content_keys_land_in_linkage_section(self):
        presentation = self._linked()
        self.assertTrue(is_valid_career_presentation(presentation))
        linkage = presentation["sections"][2]
        self.assertEqual(linkage["id"], "natal_luck_linkage")
        content = linkage["content"]
        self.assertIn("relation_summary", content)
        self.assertIn("scopes", content)
        self.assertEqual(set(content["scopes"]),
                         {"flow_x_natal", "dayun_x_flow",
                          "dayun_x_flow_x_natal"})
        for scope in content["scopes"].values():
            self.assertLessEqual(scope["carried"], 12)
            self.assertEqual(scope["total"], len(scope["rows"]))
        self.assertIn("flow_year_boundary_check", content)
        self.assertEqual(
            content["flow_year_boundary_check"]["status"],
            "not_checked")
        self.assertIn("annual_xiyong", content)
        self.assertIsNone(content["annual_xiyong"]["derivation"])
        self.assertIn("flow_boundary", content)
        self.assertEqual(content["flow_boundary"]["rows"][0][
            "ganzhi_in_interval"], TARGET_GANZHI)
        self.assertIn("current_period", content)
        self.assertEqual(content["current_period"]["status"],
                         "determined")
        for banned in ("start_age", "end_age", "start_date",
                       "end_date", "candidate_stems", "score",
                       "useful_god"):
            self.assertNotIn(banned, list(_all_keys(presentation)))

    def test_annual_xiyong_without_combination_still_carries(self):
        presentation = build_career_presentation(
            _synthetic_career_result(),
            annual_xiyong=public_annual_xiyong(_real_annual_xiyong()))
        self.assertTrue(is_valid_career_presentation(presentation))
        content = presentation["sections"][2]["content"]
        self.assertIn("annual_xiyong", content)
        self.assertNotIn("relation_summary", content)


# --- Sealed live tests (skip when the sealed runtime is absent) -----

_LIVE_CACHE = {}


def _live(test, scenario_id, inputs):
    """Shared real-backend envelope, computed once per input shape."""
    key = (scenario_id, tuple(sorted(inputs.items())))
    if key not in _LIVE_CACHE:
        try:
            _LIVE_CACHE[key] = execute_scenario(scenario_id, inputs)
        except Exception as error:  # sealed data absent locally
            test.skipTest("live scenario needs sealed data: %s" % error)
    return _LIVE_CACHE[key]


def _bazi_inputs(birth, role=None, target_year=None,
                 observation_date=None):
    inputs = {"birth_value": birth}
    if role is not None:
        inputs["traditional_role"] = role
    if target_year is not None:
        inputs["target_year"] = target_year
    if observation_date is not None:
        inputs["observation_date"] = observation_date
    return inputs


class LiveWiringTests(unittest.TestCase):
    def test_bazi_profile_with_target_year_carries_combination(self):
        envelope = _live(
            self, "bazi-profile",
            _bazi_inputs(MALE_BIRTH, "male", TARGET_YEAR))
        result = envelope["result"]
        summary = result["combination_summary"]
        self.assertIsNone(summary["overall_effect"])
        self.assertEqual(summary["target_year"], TARGET_YEAR)
        self.assertIn("structural_relations", summary)
        current = result["current_period"]
        self.assertEqual(current["variant"], CURRENT_PERIOD_VARIANT)
        self.assertIn(current["status"], (
            "determined", "handover_ambiguous", "before_first_period",
            "unresolved"))
        self.assertIn("不折算起运岁数", current["scope"])
        for key in _all_keys(current):
            self.assertNotIn("age", key.lower())
        self.assertIn("target_year", result)
        self.assertIn("flow_year", result)
        self.assertIn("flow_boundary", result)

    def test_bazi_profile_without_target_year_is_unchanged(self):
        envelope = _live(
            self, "bazi-profile", _bazi_inputs(MALE_BIRTH, "male"))
        result = envelope["result"]
        self.assertNotIn("combination_summary", result)
        self.assertNotIn("current_period", result)

    def test_yearly_with_role_carries_dayun_and_flow(self):
        envelope = _live(
            self, "yearly",
            _bazi_inputs(MALE_BIRTH, "male", TARGET_YEAR))
        result = envelope["result"]
        dayun = result["dayun_presentation"]
        self.assertEqual(dayun["status"], "presented")
        self.assertEqual(len(dayun["methods"]["sanming"]["entries"]), 8)
        self.assertIn("flow_boundary", result)
        self.assertEqual(
            result["flow_boundary"]["rows"][0]["ganzhi_in_interval"],
            TARGET_GANZHI)
        self.assertIn("current_period", result)
        # Flow-branch ten god: the ten god of the flow branch's main
        # hidden stem (本气) relative to the day master.
        profile = _live(
            self, "bazi-profile",
            _bazi_inputs(MALE_BIRTH, "male", TARGET_YEAR))
        day_master = profile["result"]["natal"]["day_master"]["stem"]
        self.assertEqual(
            result["target_year"]["flow_branch_ten_god"],
            hidden_stems(
                result["target_year"]["branch"],
                day_master)[0]["ten_god"])
        # The yearly dayun must be the same 8-period timeline the
        # bazi-profile gate presents for the same birth and role.
        self.assertEqual(
            [entry["candidate_ganzhi"] for entry in
             dayun["methods"]["sanming"]["entries"]],
            [entry["candidate_ganzhi"] for entry in
             profile["result"]["dayun_presentation"]["methods"][
                 "sanming"]["entries"]])

    def test_yearly_without_role_has_no_dayun(self):
        envelope = _live(
            self, "yearly", _bazi_inputs(MALE_BIRTH, None, TARGET_YEAR))
        self.assertNotIn("dayun_presentation", envelope["result"])

    def test_yearly_explicit_observation_is_echoed(self):
        envelope = _live(
            self, "yearly",
            _bazi_inputs(MALE_BIRTH, "male", TARGET_YEAR,
                         observation_date="2026-03-20"))
        current = envelope["result"]["current_period"]
        self.assertEqual(current["observation"],
                         "2026-03-20T12:00:00+08:00")
        self.assertEqual(current["observation_kind"], "explicit_input")

    def test_romance_carries_natal_and_annual_relations(self):
        envelope = _live(
            self, "romance",
            _bazi_inputs(FEMALE_BIRTH, "female", TARGET_YEAR))
        result = envelope["result"]
        natal = result["natal_relations"]
        self.assertEqual(set(natal), {
            "stem_five_combinations", "branch_six_harmonies",
            "branch_six_harms", "branch_six_clashes",
            "branch_triple_harmonies", "spouse_palace"})
        annual = result["annual_branch_relations"]
        self.assertEqual(annual["pairs_checked"], 4)
        self.assertEqual(len(annual["relations"]), 4)
        self.assertEqual(
            result["target_year"]["flow_stem_ten_god"],
            result["target_year"]["stem_ten_god"])
        # Spouse-palace day-only block is unchanged (still 1 pair).
        self.assertEqual(
            result["spouse_palace_year_relations"]["pairs_checked"], 1)
        # R12 WITHDRAWN 2026-12-05 (adjudication item 4): no
        # punishment-fact key reaches the public envelope.
        self.assertNotIn("reviewed_branch_punishment_facts", result)
        self.assertNotIn("branch_punishment_facts",
                         list(_all_keys(result)))

    def test_career_carries_annual_xiyong_and_boundary(self):
        envelope = _live(
            self, "career",
            _bazi_inputs(MALE_BIRTH, "male", TARGET_YEAR))
        result = envelope["result"]
        annual = result["annual_xiyong"]
        self.assertIsNone(annual["derivation"])
        self.assertIsNone(annual["unified_verdict"])
        self.assertNotIn("natal_fuyi_modern_candidate_stems",
                         list(_all_keys(annual)))
        self.assertIn("flow_boundary", result)
        self.assertIn("current_period", result)
        # R12 WITHDRAWN 2026-12-05 (adjudication item 4): no
        # punishment-fact key reaches the public envelope.
        self.assertNotIn("reviewed_branch_punishment_facts", result)
        self.assertNotIn("branch_punishment_facts",
                         list(_all_keys(result)))
        presentation = result["career_presentation"]
        self.assertTrue(is_valid_career_presentation(presentation))
        content = presentation["sections"][2]["content"]
        self.assertIn("relation_summary", content)
        self.assertIn("annual_xiyong", content)
        self.assertIn("flow_boundary", content)
        self.assertIn("current_period", content)

    def test_life_carries_annual_xiyong_boundary_and_period(self):
        envelope = _live(
            self, "life",
            _bazi_inputs(FEMALE_BIRTH, "female", TARGET_YEAR))
        result = envelope["result"]
        self.assertIn("annual_xiyong", result)
        self.assertIn("flow_boundary", result)
        self.assertIn("current_period", result)
        self.assertIsNone(result["annual_xiyong"]["derivation"])
        presentation = result["life_presentation"]
        career_theme = presentation["themes"]["career"]
        linkage = next(
            section for section in career_theme["sections"]
            if section["id"] == "natal_luck_linkage")
        self.assertIn("annual_xiyong", linkage["content"])
        self.assertIn("flow_boundary", linkage["content"])
        self.assertIn("current_period", linkage["content"])

    def test_compatibility_with_target_year_carries_summaries(self):
        envelope = _live(self, "compatibility", {
            "person_a_birth_value": MALE_BIRTH,
            "person_b_birth_value": FEMALE_BIRTH,
            "person_a_traditional_role": "male",
            "person_b_traditional_role": "female",
            "target_year": TARGET_YEAR,
        })
        result = envelope["result"]
        summaries = result["combination_summaries"]
        self.assertEqual(set(summaries), {"person_a", "person_b"})
        for summary in summaries.values():
            self.assertIsNone(summary["overall_effect"])
        # R12 WITHDRAWN 2026-12-05 (adjudication item 4): no
        # punishment-fact key reaches the public envelope.
        self.assertNotIn("reviewed_branch_punishment_facts", result)
        self.assertNotIn("branch_punishment_facts",
                         list(_all_keys(result)))

    def test_no_scene_envelope_carries_punishment_facts(self):
        # R12 WITHDRAWN 2026-12-05 (adjudication item 4): the
        # regression pin for the withdrawal -- no romance, career
        # or compatibility envelope, raw or projected, carries any
        # punishment-fact key. Fails on the pre-withdrawal code
        # (which set the scenario-level key in all three scenes).
        cases = (
            ("romance", _bazi_inputs(FEMALE_BIRTH, "female",
                                     TARGET_YEAR)),
            ("career", _bazi_inputs(MALE_BIRTH, "male", TARGET_YEAR)),
            ("compatibility", {
                "person_a_birth_value": MALE_BIRTH,
                "person_b_birth_value": FEMALE_BIRTH,
                "person_a_traditional_role": "male",
                "person_b_traditional_role": "female",
                "target_year": TARGET_YEAR,
            }),
        )
        for scenario_id, inputs in cases:
            envelope = _live(self, scenario_id, inputs)
            for label, result in (
                    ("raw", envelope["result"]),
                    ("projected", project_execution(
                        copy.deepcopy(envelope))["result"])):
                self.assertNotIn(
                    "reviewed_branch_punishment_facts", result,
                    "%s %s envelope carries punishment facts"
                    % (scenario_id, label))
                self.assertNotIn(
                    "branch_punishment_facts", list(_all_keys(result)),
                    "%s %s envelope carries a chart punishment key"
                    % (scenario_id, label))

    def test_day_scenes_share_the_natal_chart(self):
        profile = _live(
            self, "bazi-profile", _bazi_inputs(MALE_BIRTH, "male"))
        day_master = profile["result"]["natal"]["day_master"]["stem"]
        scenes = (
            ("daily", {"birth_value": MALE_BIRTH,
                       "target_date": "2026-07-01"}),
            ("weekly", {"birth_value": MALE_BIRTH,
                        "anchor_date": "2026-06-29"}),
            ("monthly", {"birth_value": MALE_BIRTH,
                         "target_month": "2026-07"}),
        )
        for scenario_id, inputs in scenes:
            envelope = _live(self, scenario_id, inputs)
            self.assertEqual(
                envelope["result"]["natal"]["day_master"]["stem"],
                day_master)


class ProjectionSurvivalTests(unittest.TestCase):
    def test_projection_keeps_new_keys_and_strips_chart_facts(self):
        envelope = _live(
            self, "career",
            _bazi_inputs(MALE_BIRTH, "male", TARGET_YEAR))
        projected = project_execution(copy.deepcopy(envelope))
        result = projected["result"]
        for key in ("annual_xiyong", "flow_boundary", "current_period"):
            self.assertIn(key, result)
        self.assertIsNone(
            result["annual_xiyong"]["derivation"])
        # R12 WITHDRAWN 2026-12-05 (adjudication item 4): the
        # scenario-level punishment key is gone too, raw and
        # projected.
        self.assertNotIn("reviewed_branch_punishment_facts", result)
        self.assertNotIn("branch_punishment_facts",
                         list(_all_keys(result)))
        # A forged chart-level punishment key is still stripped.
        forged = copy.deepcopy(envelope)
        forged["result"]["chart"] = {
            "branch_punishment_facts": {
                "directed_pairs": [], "group_configurations": [],
                "self_punishments": [], "names": None}}
        projected = project_execution(forged)
        self.assertNotIn(
            "branch_punishment_facts",
            projected["result"].get("chart") or {})

    def test_projection_releases_dayun_to_yearly_only(self):
        yearly = _live(
            self, "yearly",
            _bazi_inputs(MALE_BIRTH, "male", TARGET_YEAR))
        projected = project_execution(copy.deepcopy(yearly))
        self.assertIn("dayun_presentation", projected["result"])
        romance = _live(
            self, "romance",
            _bazi_inputs(FEMALE_BIRTH, "female", TARGET_YEAR))
        projected = project_execution(copy.deepcopy(romance))
        self.assertNotIn("dayun_presentation", projected["result"])

    def test_live_presentations_validate(self):
        romance = _live(
            self, "romance",
            _bazi_inputs(FEMALE_BIRTH, "female", TARGET_YEAR))
        self.assertTrue(is_valid_romance_presentation(
            build_romance_presentation(romance)))
        from tianji_kb.compatibility_presentation import (
            build_compatibility_presentation_for_births,
        )
        presentation = build_compatibility_presentation_for_births(
            MALE_BIRTH, FEMALE_BIRTH,
            person_a_traditional_role="male",
            person_b_traditional_role="female",
            target_year=TARGET_YEAR)
        self.assertTrue(
            is_valid_compatibility_presentation(presentation))
        relations = next(
            section for section in presentation["sections"]
            if section["id"] == "relations")
        self.assertIn("combination_summaries",
                      relations["facts"])


class RomancePresentationWiringTests(unittest.TestCase):
    """TJ-031.25 R10: romance presentation consumes natal relations,
    the four-pair annual relations and the flow-stem ten god.

    The envelope fixture is copied from Lane B's
    ``test_tj0427_romance_presentation._fixture_envelope`` (chart
    己卯 / 丁丑 / 甲子 / 庚午, 2026 丙午) with the TJ-031.25
    flow-stem ten-god keys added to ``target_year``. The natal
    relations are the verified reviewed relations for that chart:
    甲己合化土, 子丑合化土, 丑午六害, 子午六冲.
    """

    def _envelope(self):
        envelope = {
            "scenario_id": "romance",
            "status": "production_limited",
            "public_release": False,
            "deterministic": True,
            "limitations": ["structure facts only"],
            "result": {
                "release_scope": "xianchi_structure_only",
                "natal": {
                    "pillars": [
                        {"name": "year", "ganzhi": "己卯",
                         "stem": {"value": "己", "ten_god": "七杀"},
                         "branch": {"value": "卯",
                                    "hidden_stems": [
                                        {"stem": "乙",
                                         "ten_god": "比肩"}]}},
                        {"name": "month", "ganzhi": "丁丑",
                         "stem": {"value": "丁", "ten_god": "食神"},
                         "branch": {"value": "丑",
                                    "hidden_stems": [
                                        {"stem": "己",
                                         "ten_god": "正财"},
                                        {"stem": "癸",
                                         "ten_god": "正印"},
                                        {"stem": "辛",
                                         "ten_god": "正官"}]}},
                        {"name": "day", "ganzhi": "甲子",
                         "stem": {"value": "甲", "ten_god": "日主"},
                         "branch": {"value": "子",
                                    "hidden_stems": [
                                        {"stem": "癸",
                                         "ten_god": "正印"}]}},
                        {"name": "hour", "ganzhi": "庚午",
                         "stem": {"value": "庚", "ten_god": "正官"},
                         "branch": {"value": "午",
                                    "hidden_stems": [
                                        {"stem": "丁",
                                         "ten_god": "伤官"},
                                        {"stem": "己",
                                         "ten_god": "正财"}]}},
                    ],
                    "day_master": {"stem": "甲", "element": "木"},
                },
                "xianchi": {
                    "targets": {"year_branch": "子", "day_branch": "酉"},
                    "natal_matches": [
                        {"basis": "year_branch", "pillar": "day",
                         "target_branch": "子"},
                    ],
                    "source_warning": "年支与日支两个起查基准分别展示。",
                },
                "target_year": {"year": 2026, "ganzhi": "丙午",
                                "branch": "午", "stem": "丙",
                                "stem_ten_god": "食神",
                                "flow_stem_ten_god": "食神"},
                "target_year_activation": {
                    "year_branch_basis": {"target_branch": "子",
                                          "target_year_branch": "午",
                                          "matched": False},
                    "day_branch_basis": {"target_branch": "酉",
                                         "target_year_branch": "午",
                                         "matched": False},
                },
                "spouse_palace_year_relations": {
                    "natal_day_branch": "子",
                    "target_year_branch": "午",
                    "pairs_checked": 1,
                    "relations": [{"relation_type": "clash",
                                   "natal_branch": "子",
                                   "flow_branch": "午",
                                   "natal_pillar": "day"}],
                    "interpretation_allowed": False,
                },
                # B9 fact linkage (TJ-031.34, E0444): presence-only
                # block the presentation now requires fail-closed.
                "fact_linkage": {
                    "scope":
                        "strength_pattern_xiyong_dayun_presence_only",
                    "strength": {"status": "computed",
                                 "note": "旺衰事实只报在场与否；"
                                         "完整呈现见八字命理页。"},
                    "pattern": {"status": "computed",
                                "note": "格局事实只报在场与否；"
                                        "完整呈现见八字命理页。"},
                    "xiyong": {"status": "computed",
                               "note": "喜用事实只报在场与否；"
                                       "完整呈现见八字命理页。"},
                    "dayun": {"status": "not_assembled",
                              "note": "未选择传统口径，大运未计算。"},
                    "note": "以上四项只报在场与否，与本页桃花结构事实"
                            "并列呈现；不由其中任何一项推断桃花旺衰、"
                            "婚姻结果或大运影响。",
                },
            },
        }
        return envelope

    def _natal_relations(self):
        return {
            "stem_five_combinations": [{
                "pillars": ["year", "day"], "stems": ["己", "甲"],
                "traditional_result_element": "土"}],
            "branch_six_harmonies": [{
                "pillars": ["month", "day"], "branches": ["丑", "子"],
                "traditional_result_element": "土"}],
            "branch_six_harms": [{
                "pillars": ["month", "hour"],
                "branches": ["丑", "午"]}],
            "branch_six_clashes": [{
                "pillars": ["day", "hour"],
                "branches": ["子", "午"]}],
            "branch_triple_harmonies": [],
            "spouse_palace": {"pillar": "day", "day_branch": "子",
                              "label": "日支（传统配偶宫结构位）"},
        }

    def _annual_branch_relations(self):
        return {
            "scope": "reviewed_annual_branch_pairs_all_pillars",
            "flow_branch": "午",
            "natal_branches_checked": 4,
            "pairs_checked": 4,
            "relations": [
                {"relation_type": "harm", "natal_pillar": "month",
                 "natal_branch": "丑", "flow_branch": "午"},
                {"relation_type": "clash", "natal_pillar": "day",
                 "natal_branch": "子", "flow_branch": "午"},
            ],
            "counts": {"harm": 1, "clash": 1},
            "evidence_ids": [],
            "reviewed_rule_ids": [],
            "interpretation_allowed": False,
            "limitations": ["只列已审成对事实，不作婚恋推断。"],
        }

    def _facts(self, presentation, section_id):
        section = next(s for s in presentation["sections"]
                       if s["id"] == section_id)
        return {fact["label"]: fact["value"]
                for fact in section["facts"]}

    def test_natal_relations_facts_rendered(self):
        presentation = build_romance_presentation(
            self._envelope(),
            natal_relations=self._natal_relations(),
            annual_branch_relations=self._annual_branch_relations())
        self.assertTrue(is_valid_romance_presentation(presentation))
        natal = self._facts(presentation, "natal_marriage_structure")
        self.assertEqual(natal["原局天干五合"], "己（年柱）与甲（日柱）合化土")
        self.assertEqual(natal["原局地支六合"], "丑（月柱）与子（日柱）合化土")
        self.assertEqual(natal["原局地支六害"], "丑（月柱）与午（时柱）相害")
        self.assertEqual(natal["原局地支六冲"], "子（日柱）与午（时柱）相冲")

    def test_linkage_facts_render_flow_stem_and_four_pairs(self):
        presentation = build_romance_presentation(
            self._envelope(),
            natal_relations=self._natal_relations(),
            annual_branch_relations=self._annual_branch_relations())
        linkage = self._facts(presentation, "dayun_liunian_linkage")
        self.assertEqual(linkage["流年天干十神"],
                         "食神（流年天干 丙 相对日主 甲）")
        self.assertIn("共核对 4 对", linkage["流年地支 × 原局四柱"])
        self.assertIn("六害", linkage["流年地支 × 原局四柱"])
        self.assertIn("六冲", linkage["流年地支 × 原局四柱"])
        # The day-only spouse palace block is unchanged.
        self.assertIn("夫妻宫 × 流年", linkage)

    def test_annual_relations_with_wrong_pair_count_rejected(self):
        annual = self._annual_branch_relations()
        annual["pairs_checked"] = 3
        with self.assertRaises(ValueError):
            build_romance_presentation(
                self._envelope(),
                natal_relations=self._natal_relations(),
                annual_branch_relations=annual)

    def test_presentation_carries_no_internal_references(self):
        presentation = build_romance_presentation(
            self._envelope(),
            natal_relations=self._natal_relations(),
            annual_branch_relations=self._annual_branch_relations())
        serialized = json.dumps(presentation, ensure_ascii=False)
        for forbidden in ("evidence_ids", "rule_id", "trace",
                          "reviewed_rule_ids"):
            self.assertNotIn(forbidden, serialized)


class CompatibilityPresentationWiringTests(unittest.TestCase):
    """TJ-031.25 R7: compatibility presentation carries the compact
    per-person combination summary block.

    The result fixture is copied from Lane B's
    ``test_tj0427_compatibility_presentation`` synthetic fixture
    (same shape, same values); the combination summary is the real
    projected ``combine()`` output for the f2 chart.
    """

    def _result(self):
        return {
            "report_version": "compatibility-structure-v5",
            "person_a": {
                "pillars": _synthetic_pillars(F2_PILLARS),
                "day_master": {"stem": "乙", "element": "木",
                               "polarity": "阴"},
                "xianchi_targets": {"year_branch": "酉",
                                    "day_branch": "午"},
                "spouse_palace": {"day_branch": "巳"},
                "natal_triple_harmonies": [],
                "traditional_spouse_star_lens": None,
            },
            "person_b": {
                "pillars": _synthetic_pillars(
                    ["乙亥", "壬午", "丁酉", "丁未"]),
                "day_master": {"stem": "丁", "element": "火",
                               "polarity": "阴"},
                "xianchi_targets": {"year_branch": "酉",
                                    "day_branch": "午"},
                "spouse_palace": {"day_branch": "酉"},
                "natal_triple_harmonies": [],
                "traditional_spouse_star_lens": None,
            },
            "day_master_relations": {
                "a_sees_b": {"subject_day_master": "乙",
                             "other_day_master": "丁",
                             "ten_god": "食神"},
                "b_sees_a": {"subject_day_master": "丁",
                             "other_day_master": "乙",
                             "ten_god": "偏印"},
            },
            "xianchi_cross_matches": {
                "a_targets_vs_b": {"targets": {"year_branch": "酉",
                                               "day_branch": "午"},
                                   "other_branches": {
                                       "year_branch": "亥",
                                       "day_branch": "酉"},
                                   "matches": []},
                "b_targets_vs_a": {"targets": {"year_branch": "酉",
                                               "day_branch": "午"},
                                   "other_branches": {
                                       "year_branch": "辰",
                                       "day_branch": "巳"},
                                   "matches": []},
            },
            "reviewed_cross_relations": {
                "day_master_five_combination": {
                    "matched": False, "stems": ["乙", "丁"],
                    "traditional_result_element": None},
                "spouse_palace_relation": {
                    "person_a_day_branch": "巳",
                    "person_b_day_branch": "酉",
                    "relations": [{"kind": "six_harmony",
                                   "branches": ["巳", "酉"],
                                   "traditional_result_element": "金"}]},
            },
            "relation_evidence_matrix": [{
                "id": "cross-pillar-relation-matrix",
                "label": "双方四柱跨柱关系矩阵",
                "scope": "cross",
                "status": "matched",
                "facts": {},
                "derived_from_rule_ids": [
                    "bazi.phase2.stem_five_combinations",
                    "bazi.phase2.branch_six_harmonies",
                    "bazi.phase2.branch_six_harms",
                    "bazi.phase2.branch_six_clashes",
                ],
                "evidence_ids": [],
                "interpretation_allowed": False,
            }],
            "cross_relation_matrix": {
                "hits": [{"tier": "core",
                          "relation_type": "six_harmony",
                          "rule_id":
                              "bazi.phase2.branch_six_harmonies",
                          "person_a_pillar": "day",
                          "person_b_pillar": "day",
                          "branches": ["巳", "酉"],
                          "traditional_result_element": "金"}],
                "summary": {"core": 1, "day_context": 0,
                            "supplemental": 0,
                            "stem_five_combination": 0, "six_harmony": 1,
                            "harm": 0, "clash": 0},
                "tier_policy": {"core": "双方日柱直接关系",
                                "day_context": "一方日柱与另一方其他柱关系",
                                "supplemental": "双方其他柱之间的辅助结构"},
                "interpretation_allowed": False,
            },
            "release_scope": "two_person_structure_only",
        }

    def test_combination_summaries_block_is_compact(self):
        located = locate_current_period(
            _locate_rows(), parse_observation_instant("2030-06-01"))
        summary = public_combination_summary(_real_combination(
            current_period_index=1,
            current_period_basis=current_period_basis_for_combine(
                located),
            current_period_basis_kind="dayun_compose_interval"))
        presentation = build_compatibility_presentation(
            self._result(), combination_summaries={
                "person_a": summary, "person_b": None})
        self.assertTrue(
            is_valid_compatibility_presentation(presentation))
        relations = presentation["sections"][1]["facts"]
        block_a = relations["combination_summaries"]["person_a"]
        self.assertEqual(block_a["status"], "structure_only")
        self.assertIsNone(block_a["overall_effect"])
        self.assertEqual(block_a["total_relations"], 60)
        self.assertEqual(block_a["counts_by_scope"]["dayun_x_natal"], 44)
        block_b = relations["combination_summaries"]["person_b"]
        self.assertEqual(block_b["status"], "not_provided")

    def test_forged_overall_effect_rejected(self):
        located = locate_current_period(
            _locate_rows(), parse_observation_instant("2030-06-01"))
        summary = public_combination_summary(_real_combination(
            current_period_index=1,
            current_period_basis=current_period_basis_for_combine(
                located),
            current_period_basis_kind="dayun_compose_interval"))
        summary["overall_effect"] = "favourable"
        with self.assertRaises(ValueError):
            build_compatibility_presentation(
                self._result(), combination_summaries={
                    "person_a": summary, "person_b": None})


def _synthetic_pillars(ganzhi_list):
    """SYNTHETIC plumbing fixture copied from Lane B's compatibility
    test file: four pillars in scenario shape. NOT a real chart."""
    pillars = []
    for name, ganzhi in zip(("year", "month", "day", "hour"),
                            ganzhi_list):
        pillars.append({
            "name": name,
            "ganzhi": ganzhi,
            "stem": {"value": ganzhi[0], "ten_god": "比肩"},
            "branch": {"value": ganzhi[1], "hidden_stems": []},
        })
    return pillars


if __name__ == "__main__":
    unittest.main()
