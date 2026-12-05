"""B2 daily linkage (TJ-031.27, E0436): observation-instant flow attribution.

Part A runs in a public checkout (calendar provider + local ten-god
implementation only). Part B needs the sealed production runtime and
skips cleanly where it is unavailable; it runs in sealed acceptance.
"""
import copy
import json
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from unittest.mock import patch
from zoneinfo import ZoneInfo

from tianji_kb.bazi_liuri import (
    flow_year_for_observation,
    hour_branch_for_hour,
    hour_facts,
    resolve_flow_month,
)
from tianji_kb.bazi_xiyong_engine import (
    evaluate_annual_xiyong,
    evaluate_daily_xiyong,
    public_daily_xiyong_presence,
)

ROOT = Path(__file__).resolve().parents[1]


def _sealed_runtime_available():
    try:
        from tianji_kb.runtime_catalog import load_catalog

        load_catalog(ROOT)
        return True
    except Exception:  # noqa: BLE001 - public checkout has no runtime
        return False


SEALED = _sealed_runtime_available()

BIRTH_MALE = "1990-06-15T08:30:00+09:00"  # June 1990 Shanghai is DST +09:00 (China 1986-1991 summer DST, D1 adjudication); +08:00 is rejected by audit_birth_instant in sealed runs (see test_tj0435_b1_liuyue.py)
BIRTH_FEMALE = "1992-03-20T14:00:00+08:00"
SHANGHAI = ZoneInfo("Asia/Shanghai")

SYSTEMS = {
    "tiaohou": {"status": "matched",
                "candidates": [{"stem": "丙"}, {"stem": "甲"}]},
    "fuyi": {"modern": {"candidate_stems": [{"stem": "壬"}]}},
    "bingyao": {"pairs": [
        {"pair_id": "p1", "subject_gods": ["正官"], "disease_gods": [],
         "medicine_gods": ["正印"], "status": "triggered"}]},
    "pattern_yongshen": {"eligible": [
        {"visible_positions": [{"stem": "丙"}]}]},
}


def _noon(date_text):
    return datetime.fromisoformat(date_text + "T12:00:00+08:00")


class FlowYearAttributionTests(unittest.TestCase):
    """R11 mouth: pre-Li-Chun days belong to the previous solar-term year."""

    def test_january_day_belongs_to_previous_flow_year(self):
        out = flow_year_for_observation(_noon("2026-01-15"),
                                        day_master="辛")
        self.assertEqual(out["flow_year"], 2025)
        self.assertEqual(out["ganzhi"], "乙巳")
        self.assertTrue(out["boundary_cross_checked"])

    def test_february_day_after_lichun_belongs_to_new_flow_year(self):
        out = flow_year_for_observation(_noon("2026-02-05"),
                                        day_master="辛")
        self.assertEqual(out["flow_year"], 2026)
        self.assertEqual(out["ganzhi"], "丙午")

    def test_lichun_instant_flips_the_year_within_one_second(self):
        from tianji_kb.bazi_annual_reference import _li_chun_of

        lichun = _li_chun_of(2026)
        before = flow_year_for_observation(lichun - timedelta(seconds=1),
                                           day_master="辛")
        after = flow_year_for_observation(lichun + timedelta(seconds=1),
                                          day_master="辛")
        self.assertEqual(before["ganzhi"], "乙巳")
        self.assertEqual(after["ganzhi"], "丙午")
        self.assertEqual(before["lichun_interval"]["end_exclusive"],
                         lichun.isoformat())
        self.assertEqual(after["lichun_interval"]["start_inclusive"],
                         lichun.isoformat())

    def test_no_july_first_reference_anywhere_in_the_block(self):
        out = flow_year_for_observation(_noon("2026-01-15"),
                                        day_master="辛")
        self.assertNotIn("07-01", json.dumps(out, ensure_ascii=False))
        self.assertEqual(out["derivation"], "observation_instant")

    def test_2099_after_lichun_reports_missing_cross_check(self):
        out = flow_year_for_observation(_noon("2099-06-15"),
                                        day_master="辛")
        self.assertEqual(out["ganzhi"], "己未")
        self.assertFalse(out["boundary_cross_checked"])
        self.assertIsNone(out["flow_year"])
        self.assertIsNone(out["lichun_interval"])

    def test_naive_observation_fails_closed(self):
        with self.assertRaises(ValueError):
            flow_year_for_observation(
                datetime(2026, 1, 15, 12, 0, 0), day_master="辛")


class HourLayerTests(unittest.TestCase):
    def test_hour_branch_mapping(self):
        self.assertEqual(hour_branch_for_hour(10), "巳")
        self.assertEqual(hour_branch_for_hour(1), "丑")
        self.assertEqual(hour_branch_for_hour(12), "午")

    def test_zi_hours_have_no_branch(self):
        self.assertIsNone(hour_branch_for_hour(23))
        self.assertIsNone(hour_branch_for_hour(0))

    def test_invalid_hour_fails_closed(self):
        for bad in (24, -1, "10", 10.5, None):
            with self.subTest(bad=bad):
                with self.assertRaises(ValueError):
                    hour_branch_for_hour(bad)

    def test_hour_facts_from_explicit_hour_only(self):
        facts = hour_facts("辛", "辛", 10)
        self.assertEqual(facts["status"], "computed")
        self.assertEqual(facts["hour_ganzhi"], "癸巳")
        self.assertEqual(facts["hour_stem_ten_god"], "食神")

    def test_hour_facts_not_provided_and_zi_uncertain(self):
        self.assertEqual(hour_facts("辛", "辛", None)["status"],
                         "not_provided")
        zi = hour_facts("辛", "辛", 23)
        self.assertEqual(zi["status"], "uncertain_zi_hour")
        self.assertNotIn("hour_ganzhi", zi)


class FlowMonthHookTests(unittest.TestCase):
    def test_resolved_via_real_b1_after_rebase(self):
        # B1 (#608) merged into main b9677ec6: the hook now resolves
        # through the real flow_month_interval, no stubbing.
        out = resolve_flow_month(_noon("2026-02-05"))
        self.assertEqual(out["status"], "resolved")
        self.assertEqual(out["month_ganzhi"], "庚寅")
        self.assertEqual(out["derivation"], "observation_instant")
        self.assertEqual(out["start_inclusive"],
                         "2026-02-04T04:02:08+08:00")
        self.assertEqual(out["end_exclusive"],
                         "2026-03-05T21:59:00+08:00")

    def test_pending_when_loader_returns_none(self):
        with patch("tianji_kb.bazi_liuri._load_flow_month_interval",
                   return_value=None):
            out = resolve_flow_month(_noon("2026-02-05"))
        self.assertEqual(out["status"], "pending_b1_rebase")

    def test_resolved_via_stubbed_b1_entry(self):
        from tianji_kb.calendar import calendar

        observation = _noon("2026-02-05")
        month_ganzhi = calendar(observation)["month_ganzhi"]

        def stub(year, branch):
            return {
                "start_inclusive": "2026-02-04T04:02:08+08:00",
                "end_exclusive": "2026-03-05T16:07:00+08:00",
                "ganzhi": month_ganzhi,
            }

        with patch("tianji_kb.bazi_liuri._load_flow_month_interval",
                   return_value=stub):
            out = resolve_flow_month(observation)
        self.assertEqual(out["status"], "resolved")
        self.assertEqual(out["month_ganzhi"], month_ganzhi)
        self.assertEqual(out["derivation"], "observation_instant")

    def test_ganzhi_mismatch_degrades_to_unresolved(self):
        def stub(year, branch):
            return {
                "start_inclusive": "2026-02-04T04:02:08+08:00",
                "end_exclusive": "2026-03-05T16:07:00+08:00",
                "ganzhi": "甲子",
            }

        with patch("tianji_kb.bazi_liuri._load_flow_month_interval",
                   return_value=stub):
            out = resolve_flow_month(_noon("2026-02-05"))
        self.assertEqual(out["status"], "unresolved")


class DailyXiyongTests(unittest.TestCase):
    def test_presence_flags_against_synthetic_systems(self):
        out = evaluate_daily_xiyong(SYSTEMS, "丙午", day_master="辛")
        self.assertEqual(out["variant"], "bazi-xiyong-daily-contract-v1")
        self.assertIsNone(out["unified_verdict"])
        refs = out["flow_references"]
        self.assertTrue(
            refs["tiaohou"]["flow_stem_in_natal_tiaohou_sequence"])
        self.assertFalse(
            refs["fuyi"]["flow_stem_in_natal_fuyi_modern_candidates"])
        self.assertTrue(refs["pattern_yongshen"]["flow_stem_in_pattern_basis"])
        self.assertEqual(
            refs["bingyao"]["pairs"][0]["flow_ten_god_role_in_pair"],
            "subject")

    def test_daily_matches_annual_for_the_same_flow_stem(self):
        # 2026 flow stem is 丙; a 丙 day must give the same presence flags.
        daily = evaluate_daily_xiyong(SYSTEMS, "丙午", day_master="辛")
        annual = evaluate_annual_xiyong(SYSTEMS, 2026, day_master="辛")
        self.assertEqual(
            daily["flow_references"]["tiaohou"][
                "flow_stem_in_natal_tiaohou_sequence"],
            annual["flow_references"]["tiaohou"][
                "flow_stem_in_natal_tiaohou_sequence"])
        self.assertEqual(
            daily["flow_references"]["fuyi"][
                "flow_stem_in_natal_fuyi_modern_candidates"],
            annual["flow_references"]["fuyi"][
                "flow_stem_in_natal_fuyi_modern_candidates"])

    def test_missing_systems_yield_unknown_presence(self):
        out = evaluate_daily_xiyong({}, "丙午", day_master="辛")
        refs = out["flow_references"]
        self.assertIsNone(
            refs["tiaohou"]["flow_stem_in_natal_tiaohou_sequence"])
        self.assertIsNone(
            refs["fuyi"]["flow_stem_in_natal_fuyi_modern_candidates"])
        self.assertEqual(refs["bingyao"]["pairs"], [])

    def test_public_projection_keeps_only_presence_facts(self):
        out = public_daily_xiyong_presence(
            evaluate_daily_xiyong(SYSTEMS, "丙午", day_master="辛"))
        self.assertEqual(out["status"], "computed")
        self.assertIsNone(out["unified_verdict"])
        self.assertNotIn("pending_detail", out)
        self.assertNotIn("pending_readiness", out)
        self.assertTrue(out["tiaohou"]["present"])
        self.assertEqual(out["tiaohou"]["sequence_stems"], ["丙", "甲"])
        self.assertEqual(out["bingyao"]["roles"],
                         [{"pair_id": "p1", "role": "subject",
                           "pair_status": "triggered"}])

    def test_public_projection_rejects_drift(self):
        good = evaluate_daily_xiyong(SYSTEMS, "丙午", day_master="辛")
        bad = copy.deepcopy(good)
        bad["unified_verdict"] = "丙"
        with self.assertRaises(ValueError):
            public_daily_xiyong_presence(bad)
        bad = copy.deepcopy(good)
        bad["variant"] = "other"
        with self.assertRaises(ValueError):
            public_daily_xiyong_presence(bad)

    def test_invalid_inputs_fail_closed(self):
        with self.assertRaises(ValueError):
            evaluate_daily_xiyong(SYSTEMS, "丙", day_master="辛")
        with self.assertRaises(ValueError):
            evaluate_daily_xiyong(SYSTEMS, "丙午", day_master="X")
        with self.assertRaises(ValueError):
            evaluate_daily_xiyong([], "丙午", day_master="辛")


@unittest.skipUnless(SEALED, "sealed runtime unavailable in this checkout")
class DailyLinkageSealedTests(unittest.TestCase):
    """End-to-end daily linkage; runs in sealed acceptance only."""

    def setUp(self):
        from tianji_kb import scenario_engine

        self.engine = scenario_engine

    def daily(self, birth, target_date, **extra):
        payload = {"birth_value": birth, "target_date": target_date}
        payload.update(extra)
        return self.engine.execute_scenario("daily", payload)

    def test_pre_lichun_day_links_to_previous_flow_year(self):
        out = self.daily(BIRTH_MALE, "2026-01-15")
        linkage = out["result"]["flow_year_linkage"]
        self.assertEqual(linkage["flow_year"]["year"], 2025)
        self.assertEqual(linkage["flow_year"]["ganzhi"], "乙巳")
        self.assertNotIn("07-01", json.dumps(linkage, ensure_ascii=False))
        self.assertIn("流年乙巳", out["result"]["summary"]["text"])

    def test_post_lichun_day_links_to_new_flow_year(self):
        out = self.daily(BIRTH_MALE, "2026-02-05")
        linkage = out["result"]["flow_year_linkage"]
        self.assertEqual(linkage["flow_year"]["ganzhi"], "丙午")
        self.assertIn("流年丙午", out["result"]["summary"]["text"])

    def test_pair_facts_match_independent_reviewed_tables(self):
        from tianji_kb.bazi_core import (
            reviewed_branch_pair_relations,
            stem_five_combination,
        )

        for target_date in ("2026-01-15", "2026-02-05", "2026-10-04"):
            with self.subTest(target_date=target_date):
                out = self.daily(BIRTH_MALE, target_date)
                result = out["result"]
                day_stem = result["target_day"]["stem"]
                day_branch = result["target_day"]["branch"]
                linkage = result["flow_year_linkage"]
                flow_stem = linkage["flow_year"]["stem"]
                flow_branch = linkage["flow_year"]["branch"]
                combo = stem_five_combination(day_stem, flow_stem)
                self.assertEqual(
                    linkage["stem_pair"]["five_combination"]["matched"],
                    combo["matched"])
                self.assertEqual(
                    linkage["stem_pair"]["same_stem"],
                    day_stem == flow_stem)
                expected = reviewed_branch_pair_relations(
                    day_branch, flow_branch)
                self.assertEqual(
                    [h["relation_type"]
                     for h in linkage["branch_pair_hits"]],
                    [r["kind"] for r in expected])
                for hit in linkage["branch_pair_hits"]:
                    self.assertTrue(hit["evidence_ids"])
                    self.assertTrue(
                        set(hit["evidence_ids"]) <= set(out["evidence"]))

    def test_flow_year_agrees_with_lichun_boundaries(self):
        from tianji_kb.bazi_annual_reference import annual_lichun_boundaries

        out = self.daily(BIRTH_FEMALE, "2026-01-15")
        linkage = out["result"]["flow_year_linkage"]
        bounds = annual_lichun_boundaries(
            out["result"]["natal"]["day_master"]["stem"], [2025])
        self.assertEqual(bounds["rows"][0]["ganzhi_in_interval"],
                         linkage["flow_year"]["ganzhi"])

    def test_xiyong_presence_is_presence_only(self):
        out = self.daily(BIRTH_MALE, "2026-02-05")
        presence = out["result"]["flow_day_xiyong_presence"]
        self.assertEqual(presence["status"], "computed")
        self.assertIsNone(presence["unified_verdict"])
        self.assertIn(presence["tiaohou"]["present"], (True, False, None))
        self.assertIn(presence["fuyi"]["present"], (True, False, None))
        self.assertIn(presence["pattern_yongshen"]["present"],
                      (True, False, None))

    def test_dayun_role_key_rejected_by_daily_contract(self):
        # The role key stays scoped to bazi-profile and the standalone
        # dayun sub-function (test_tj0173 pin, TJ-031.25 fix round):
        # daily refuses it, so the dayun listing stays
        # traditional_role_not_given until the R11/A10 wiring lands.
        with self.assertRaises(ValueError) as caught:
            self.daily(BIRTH_MALE, "2026-02-05",
                       traditional_role="male")
        self.assertIn("do not match the reviewed contract",
                      str(caught.exception))
        out = self.daily(BIRTH_MALE, "2026-02-05")
        self.assertEqual(out["result"]["dayun_linkage"]["status"],
                         "traditional_role_not_given")
        # The 8-period timeline the listing will enumerate once wired,
        # pinned here against the reviewed classical timeline.
        from tianji_kb.bazi_dayun_compose import classical_dayun_timeline

        timeline = classical_dayun_timeline(
            BIRTH_MALE, traditional_role="male", periods=8,
            birth_time_precision="second", include_shenfeng=True)
        self.assertEqual(len(timeline["sequence"]["rows"]), 8)

    def test_dayun_without_role_is_not_inferred(self):
        out = self.daily(BIRTH_MALE, "2026-02-05")
        self.assertEqual(out["result"]["dayun_linkage"]["status"],
                         "traditional_role_not_given")
        with self.assertRaises(ValueError) as caught:
            self.daily(BIRTH_MALE, "2026-02-05",
                       traditional_role="unknown")
        self.assertIn("do not match the reviewed contract",
                      str(caught.exception))

    def test_flow_month_resolved_via_b1(self):
        # B1 (#608) merged into main b9677ec6: the hook resolves
        # through the real flow_month_interval.
        out = self.daily(BIRTH_MALE, "2026-02-05")
        linkage = out["result"]["flow_month_linkage"]
        self.assertEqual(linkage["status"], "resolved")
        self.assertEqual(linkage["flow_month"]["ganzhi"], "庚寅")

    def test_hour_layer_explicit_only(self):
        out = self.daily(BIRTH_MALE, "2026-02-05", target_hour=10)
        hour = out["result"]["hour_layer"]
        self.assertEqual(hour["status"], "computed")
        self.assertEqual(hour["hour_ganzhi"][1], hour["hour_branch"])
        self.assertEqual(
            hour["natal_branch_structure"]["flow_branch"],
            hour["hour_branch"])
        self.assertEqual(
            hour["natal_branch_structure"]["evaluated_pairs"], 4)
        self.assertEqual(
            self.daily(BIRTH_MALE, "2026-02-05")["result"]["hour_layer"][
                "status"], "not_provided")
        zi = self.daily(BIRTH_MALE, "2026-02-05", target_hour=23)
        self.assertEqual(zi["result"]["hour_layer"]["status"],
                         "uncertain_zi_hour")
        self.assertNotIn("hour_ganzhi", zi["result"]["hour_layer"])
        with self.assertRaises(ValueError):
            self.daily(BIRTH_MALE, "2026-02-05", target_hour=25)

    def test_observation_instant_pins_lichun_boundary(self):
        from tianji_kb.bazi_annual_reference import _li_chun_of

        lichun = _li_chun_of(2026)
        before = self.daily(
            BIRTH_MALE, "2026-02-04",
            observation_date=(lichun - timedelta(seconds=1)).isoformat())
        after = self.daily(
            BIRTH_MALE, "2026-02-04",
            observation_date=(lichun + timedelta(seconds=1)).isoformat())
        self.assertEqual(
            before["result"]["flow_year_linkage"]["flow_year"]["ganzhi"],
            "乙巳")
        self.assertEqual(
            after["result"]["flow_year_linkage"]["flow_year"]["ganzhi"],
            "丙午")

    def test_observation_date_must_match_target_day(self):
        with self.assertRaises(ValueError):
            self.daily(BIRTH_MALE, "2026-02-05",
                       observation_date="2026-02-06T12:00:00+08:00")
        with self.assertRaises(ValueError):
            self.daily(BIRTH_MALE, "2026-02-05",
                       observation_date="2026-02-05T12:00:00")

    def test_strength_block_states_no_derivation(self):
        out = self.daily(BIRTH_MALE, "2026-02-05")
        block = out["result"]["strength_side_by_side"]
        self.assertEqual(block["status"], "parallel_only")
        self.assertFalse(block["derivation_between_layers"])
        self.assertIn("无推导关系", block["note"])

    def test_no_fortune_or_auspicious_wording_anywhere(self):
        out = self.daily(BIRTH_MALE, "2026-02-05", target_hour=10)
        blob = json.dumps(out, ensure_ascii=False)
        # The daily envelope legitimately names 吉凶/宜忌 only inside
        # negated disclaimers ("we do NOT infer ..."); strip exactly
        # those phrases, so any other occurrence still fails. The
        # pre-existing daily_structure evidence_scope ("不输出吉凶")
        # and warning ("宜忌或事件预测") carry the same negated use.
        for disclaimer in ("不作效力与吉凶推断", "不输出吉凶",
                           "均非吉凶推断", "不作时辰吉凶",
                           "不作作用效力和吉凶推断",
                           "宜忌或事件预测"):
            blob = blob.replace(disclaimer, "")
        for forbidden in ("吉凶", "宜忌", "宜做", "忌做", "更好", "运势评分",
                          "fortune_score", "daily_score", "auspicious",
                          "overall_effect"):
            self.assertNotIn(forbidden, blob)

    def test_linkage_rule_match_is_evidence_bound(self):
        out = self.daily(BIRTH_MALE, "2026-02-05")
        match = next(row for row in out["rule_matches"]
                     if row["rule_id"] == "bazi.scenario.daily_liuri_linkage")
        self.assertTrue(set(match["evidence_ids"]) <= set(out["evidence"]))
        self.assertEqual(match["facts"]["flow_year_ganzhi"], "丙午")

    def test_public_http_daily_carries_new_keys(self):
        from fastapi.testclient import TestClient

        from tianji_kb.api import create_app

        with TestClient(create_app()) as client:
            result = client.post("/api/v1/scenarios/public", json={
                "scenario_id": "daily",
                "input": {"birth_value": BIRTH_MALE,
                          "target_date": "2026-02-05"},
            })
        self.assertEqual(result.status_code, 200, result.text)
        payload = result.json()
        for key in ("flow_year_linkage", "flow_day_xiyong_presence",
                    "dayun_linkage", "flow_month_linkage", "hour_layer",
                    "strength_side_by_side"):
            self.assertIn(key, payload["result"])
        blob = json.dumps(payload, ensure_ascii=False)
        for forbidden in ("fortune_score", "daily_score", "auspicious",
                          "tiaohou_assessment", "overall_effect"):
            self.assertNotIn(forbidden, blob)


if __name__ == "__main__":
    unittest.main()
