"""Monthly flow-month wiring (TJ-031.40, E0440): B1 facts in monthly scene.

Part A runs in a public checkout (calendar provider + local ten-god
implementation only). Part B needs the sealed production runtime and
skips cleanly where it is unavailable; it runs in sealed acceptance.
"""
import json
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

from tianji_kb.bazi_liuyue import flow_months_overlapping
from tianji_kb.bazi_xiyong_engine import (
    evaluate_daily_xiyong,
    evaluate_monthly_xiyong,
    public_daily_xiyong_presence,
    public_monthly_xiyong_presence,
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

BIRTH_MALE = "1990-06-15T08:30:00+09:00"  # June 1990 Shanghai is DST +09:00 (China 1986-1991 summer DST, D1 adjudication)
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


def _window(year, month):
    start = datetime(year, month, 1, tzinfo=SHANGHAI)
    if month == 12:
        end = datetime(year + 1, 1, 1, tzinfo=SHANGHAI)
    else:
        end = datetime(year, month + 1, 1, tzinfo=SHANGHAI)
    return start, end


class FlowMonthsOverlappingTests(unittest.TestCase):
    """Gregorian window -> overlapping solar-term months (B1 Q4)."""

    def test_december_2026_overlaps_jihai_then_gengzi(self):
        months = flow_months_overlapping(*_window(2026, 12))
        self.assertEqual([m["ganzhi"] for m in months], ["己亥", "庚子"])
        self.assertEqual(months[0]["start_term"], "立冬")
        self.assertEqual(months[0]["start_inclusive"],
                         "2026-11-07T17:52:05+08:00")
        self.assertEqual(months[0]["end_term"], "大雪")
        self.assertEqual(months[0]["end_exclusive"],
                         "2026-12-07T10:52:32+08:00")
        self.assertEqual(months[1]["start_inclusive"],
                         months[0]["end_exclusive"])
        self.assertEqual(months[1]["end_term"], "小寒")
        self.assertEqual(months[1]["end_exclusive"],
                         "2027-01-05T22:09:58+08:00")
        self.assertEqual([m["flow_year"] for m in months], [2026, 2026])
        self.assertEqual([m["flow_year_ganzhi"] for m in months],
                         ["丙午", "丙午"])

    def test_february_2027_spans_two_flow_years(self):
        months = flow_months_overlapping(*_window(2027, 2))
        self.assertEqual([m["ganzhi"] for m in months], ["辛丑", "壬寅"])
        self.assertEqual(months[0]["flow_year"], 2026)
        self.assertEqual(months[0]["flow_year_ganzhi"], "丙午")
        self.assertEqual(months[0]["end_term"], "立春")
        self.assertEqual(months[0]["end_exclusive"],
                         "2027-02-04T09:46:18+08:00")
        self.assertEqual(months[1]["flow_year"], 2027)
        self.assertEqual(months[1]["flow_year_ganzhi"], "丁未")

    def test_january_2026_belongs_to_previous_flow_year(self):
        months = flow_months_overlapping(*_window(2026, 1))
        self.assertEqual([m["ganzhi"] for m in months], ["戊子", "己丑"])
        self.assertEqual([m["flow_year_ganzhi"] for m in months],
                         ["乙巳", "乙巳"])

    def test_every_2026_month_is_covered_contiguously(self):
        for month in range(1, 13):
            with self.subTest(month=month):
                start, end = _window(2026, month)
                months = flow_months_overlapping(start, end)
                self.assertGreaterEqual(len(months), 2)
                self.assertLessEqual(
                    datetime.fromisoformat(months[0]["start_inclusive"]),
                    start)
                self.assertGreaterEqual(
                    datetime.fromisoformat(months[-1]["end_exclusive"]),
                    end)
                for prev, nxt in zip(months, months[1:]):
                    self.assertEqual(prev["end_exclusive"],
                                     nxt["start_inclusive"])

    def test_out_of_range_windows_fail_closed(self):
        for year, month in ((2099, 12), (1900, 1)):
            with self.subTest(year=year, month=month):
                with self.assertRaises(ValueError):
                    flow_months_overlapping(*_window(year, month))

    def test_naive_or_inverted_window_fails_closed(self):
        start, end = _window(2026, 12)
        with self.assertRaises(ValueError):
            flow_months_overlapping(start.replace(tzinfo=None), end)
        with self.assertRaises(ValueError):
            flow_months_overlapping(end, start)
        with self.assertRaises(ValueError):
            flow_months_overlapping(start, start + timedelta(days=90))


class MonthlyXiyongTests(unittest.TestCase):
    """Month-stem presence against the four systems (presence only)."""

    def test_presence_flags_against_synthetic_systems(self):
        # Day master 辛, month stem 丙 -> 正官: in tiaohou sequence,
        # not a fuyi candidate, bingyao subject, in pattern basis.
        public = public_monthly_xiyong_presence(
            evaluate_monthly_xiyong(SYSTEMS, "丙午", day_master="辛"))
        self.assertEqual(public["status"], "computed")
        self.assertEqual(public["flow_month"]["ganzhi"], "丙午")
        self.assertEqual(public["flow_month"]["stem_ten_god"], "正官")
        self.assertTrue(public["tiaohou"]["present"])
        self.assertFalse(public["fuyi"]["present"])
        self.assertTrue(public["pattern_yongshen"]["present"])
        self.assertEqual(public["bingyao"]["roles"][0]["role"], "subject")
        self.assertIsNone(public["unified_verdict"])

    def test_monthly_matches_daily_for_the_same_flow_stem(self):
        monthly = public_monthly_xiyong_presence(
            evaluate_monthly_xiyong(SYSTEMS, "壬子", day_master="辛"))
        daily = public_daily_xiyong_presence(
            evaluate_daily_xiyong(SYSTEMS, "壬子", day_master="辛"))
        for key in ("tiaohou", "fuyi", "bingyao", "pattern_yongshen"):
            self.assertEqual(monthly[key], daily[key], key)
        self.assertTrue(monthly["fuyi"]["present"])

    def test_missing_systems_yield_unknown_presence(self):
        public = public_monthly_xiyong_presence(
            evaluate_monthly_xiyong({}, "庚子", day_master="辛"))
        self.assertIsNone(public["tiaohou"]["present"])
        self.assertIsNone(public["fuyi"]["present"])
        self.assertIsNone(public["pattern_yongshen"]["present"])
        self.assertEqual(public["bingyao"]["roles"], [])

    def test_public_projection_drops_fuyi_candidate_stems(self):
        public = public_monthly_xiyong_presence(
            evaluate_monthly_xiyong(SYSTEMS, "壬子", day_master="辛"))
        self.assertEqual(set(public["fuyi"]), {"present"})
        blob = json.dumps(public, ensure_ascii=False)
        self.assertNotIn("candidate_stems", blob)
        self.assertNotIn("flow_references", blob)

    def test_public_projection_rejects_drift(self):
        contract = evaluate_monthly_xiyong(SYSTEMS, "庚子",
                                           day_master="辛")
        contract["unified_verdict"] = "庚"
        with self.assertRaises(ValueError):
            public_monthly_xiyong_presence(contract)
        contract = evaluate_monthly_xiyong(SYSTEMS, "庚子",
                                           day_master="辛")
        contract["variant"] = "bazi-xiyong-daily-contract-v1"
        with self.assertRaises(ValueError):
            public_monthly_xiyong_presence(contract)

    def test_invalid_inputs_fail_closed(self):
        with self.assertRaises(ValueError):
            evaluate_monthly_xiyong(SYSTEMS, "庚", day_master="辛")
        with self.assertRaises(ValueError):
            evaluate_monthly_xiyong(SYSTEMS, "庚子", day_master="x")
        with self.assertRaises(ValueError):
            evaluate_monthly_xiyong(None, "庚子", day_master="辛")


@unittest.skipUnless(SEALED, "sealed runtime unavailable in this checkout")
class MonthlyLiuyueSealedTests(unittest.TestCase):
    """End-to-end monthly flow-month wiring; sealed acceptance only."""

    def setUp(self):
        from tianji_kb import scenario_engine

        self.engine = scenario_engine

    def monthly(self, birth, target_month, **extra):
        payload = {"birth_value": birth, "target_month": target_month}
        payload.update(extra)
        return self.engine.execute_scenario("monthly", payload)

    def linkage(self, birth, target_month, **extra):
        out = self.monthly(birth, target_month, **extra)
        return out, out["result"]["flow_month_linkage"]

    def test_december_2026_overlaps_two_flow_months_exact(self):
        out, linkage = self.linkage(BIRTH_MALE, "2026-12")
        self.assertEqual(linkage["status"], "resolved")
        self.assertEqual(linkage["basis"], "gregorian_month_overlap")
        months = linkage["months"]
        self.assertEqual([m["flow_month"]["ganzhi"] for m in months],
                         ["己亥", "庚子"])
        first, second = months
        self.assertEqual(first["flow_month"]["start_term"], "立冬")
        self.assertEqual(first["flow_month"]["end_term"], "大雪")
        self.assertEqual(first["flow_month"]["end_exclusive"],
                         "2026-12-07T10:52:32+08:00")
        self.assertEqual(first["overlap_start_inclusive"],
                         "2026-12-01T00:00:00+08:00")
        self.assertEqual(first["overlap_end_exclusive"],
                         "2026-12-07T10:52:32+08:00")
        self.assertEqual(second["overlap_start_inclusive"],
                         "2026-12-07T10:52:32+08:00")
        self.assertEqual(second["overlap_end_exclusive"],
                         "2027-01-01T00:00:00+08:00")
        self.assertEqual(second["flow_month"]["flow_year_ganzhi"], "丙午")
        self.assertIsNone(first["contains_observation"])
        self.assertIn("流月己亥", linkage["summary"]["text"])
        self.assertIn("流月庚子", linkage["summary"]["text"])
        self.assertIn("2026-12-07 10:52:32", linkage["summary"]["text"])
        blob = json.dumps(out["limitations"], ensure_ascii=False)
        self.assertNotIn("尚未实现完整节气月", blob)
        self.assertNotIn("流月支", blob)

    def test_february_2027_spans_two_flow_years(self):
        _out, linkage = self.linkage(BIRTH_MALE, "2027-02")
        months = linkage["months"]
        self.assertEqual([m["flow_month"]["ganzhi"] for m in months],
                         ["辛丑", "壬寅"])
        self.assertEqual(
            [m["flow_month"]["flow_year_ganzhi"] for m in months],
            ["丙午", "丁未"])

    def test_month_stem_ten_gods_and_strength_parallel(self):
        _out, linkage = self.linkage(BIRTH_MALE, "2026-12")
        # Day master 辛: 己 is 偏印, 庚 is 劫财.
        self.assertEqual(
            [m["month_stem_ten_god"] for m in linkage["months"]],
            ["偏印", "劫财"])
        block = linkage["strength_side_by_side"]
        self.assertEqual(block["status"], "parallel_only")
        self.assertFalse(block["derivation_between_layers"])
        self.assertIn("无推导关系", block["note"])

    def test_natal_linkage_matches_independent_reviewed_tables(self):
        from tianji_kb.bazi_core import (
            reviewed_branch_pair_relations,
            stem_five_combination,
        )

        out, linkage = self.linkage(BIRTH_MALE, "2026-12")
        # D1 natal: 庚午 / 壬午 / 辛亥 / 壬辰.
        natal_stems = ["庚", "壬", "辛", "壬"]
        natal_branches = ["午", "午", "亥", "辰"]
        for month in linkage["months"]:
            month_stem = month["flow_month"]["stem"]
            month_branch = month["flow_month"]["branch"]
            rows = month["natal_stem_rows"]
            self.assertEqual([r["natal_stem"] for r in rows], natal_stems)
            for row, natal_stem in zip(rows, natal_stems):
                combo = stem_five_combination(month_stem, natal_stem)
                self.assertEqual(
                    row["five_combination"]["matched"], combo["matched"])
                self.assertEqual(row["same_stem"],
                                 month_stem == natal_stem)
            structure = month["month_branch_structure"]
            self.assertEqual(structure["flow_branch"], month_branch)
            expected = []
            for pillar, natal_branch in zip(
                    ("year", "month", "day", "hour"), natal_branches):
                for relation in reviewed_branch_pair_relations(
                        month_branch, natal_branch):
                    expected.append((pillar, relation["kind"]))
            self.assertEqual(
                [(h["natal_pillar"], h["relation_type"])
                 for h in structure["hits"]], expected)
            for hit in structure["hits"]:
                self.assertTrue(hit["evidence_ids"])
                self.assertTrue(
                    set(hit["evidence_ids"]) <= set(out["evidence"]))
        # 庚子 month: 子午 clash against year and month pillars.
        zi_hits = linkage["months"][1]["month_branch_structure"]["hits"]
        self.assertEqual(
            [(h["natal_pillar"], h["relation_type"]) for h in zi_hits],
            [("year", "clash"), ("month", "clash")])
        # Xianchi month targets agree with the daily scene's targets
        # for the same birth (independent path).
        daily = self.engine.execute_scenario("daily", {
            "birth_value": BIRTH_MALE, "target_date": "2026-12-10"})
        targets = daily["result"]["xianchi"]["targets"]
        for month in linkage["months"]:
            xianchi = month["xianchi_month"]
            self.assertEqual(xianchi["year_target_branch"],
                             targets["year_branch"])
            self.assertEqual(xianchi["day_target_branch"],
                             targets["day_branch"])
            branch = month["flow_month"]["branch"]
            self.assertEqual(xianchi["year_target_hit"],
                             branch == targets["year_branch"])
            self.assertEqual(xianchi["day_target_hit"],
                             branch == targets["day_branch"])

    def test_xiyong_presence_is_presence_only(self):
        out, linkage = self.linkage(BIRTH_MALE, "2026-12")
        for month in linkage["months"]:
            presence = month["xiyong_presence"]
            self.assertEqual(presence["status"], "computed")
            self.assertIsNone(presence["unified_verdict"])
            self.assertEqual(set(presence["fuyi"]), {"present"})
            self.assertIn(presence["tiaohou"]["present"],
                          (True, False, None))
            self.assertIn(presence["fuyi"]["present"], (True, False, None))
            self.assertIn(presence["pattern_yongshen"]["present"],
                          (True, False, None))

        def walk(node):
            if isinstance(node, dict):
                for key, value in node.items():
                    yield key
                    yield from walk(value)
            elif isinstance(node, list):
                for item in node:
                    yield from walk(item)

        keys = set(walk(out["result"]))
        self.assertNotIn("candidate_stems", keys)
        self.assertNotIn("natal_fuyi_modern_candidate_stems", keys)
        self.assertNotIn("flow_references", keys)
        self.assertNotIn("research_only", keys)

    def test_observation_marks_containing_flow_month(self):
        _out, linkage = self.linkage(
            BIRTH_MALE, "2026-12", observation_date="2026-12-10")
        self.assertEqual(
            [m["contains_observation"] for m in linkage["months"]],
            [False, True])
        # The jie instant itself belongs to the incoming month
        # (left-closed interval); one second before, the outgoing one.
        _out, linkage = self.linkage(
            BIRTH_MALE, "2026-12",
            observation_date="2026-12-07T10:52:32+08:00")
        self.assertEqual(
            [m["contains_observation"] for m in linkage["months"]],
            [False, True])
        _out, linkage = self.linkage(
            BIRTH_MALE, "2026-12",
            observation_date="2026-12-07T10:52:31+08:00")
        self.assertEqual(
            [m["contains_observation"] for m in linkage["months"]],
            [True, False])

    def test_observation_outside_target_month_refused(self):
        for bad in ("2026-11-30", "2027-01-01",
                    "2026-12-10T12:00:00", "garbage"):
            with self.subTest(observation_date=bad):
                with self.assertRaises(ValueError):
                    self.monthly(BIRTH_MALE, "2026-12",
                                 observation_date=bad)

    def test_dayun_role_key_rejected_and_not_inferred(self):
        with self.assertRaises(ValueError):
            self.monthly(BIRTH_MALE, "2026-12", traditional_role="male")
        _out, linkage = self.linkage(BIRTH_MALE, "2026-12")
        dayun = linkage["dayun_linkage"]
        self.assertEqual(dayun["status"], "traditional_role_not_given")
        self.assertNotIn("periods", dayun)
        self.assertIn("永不推断", dayun["note"])

    def test_five_combination_summary_states_structure_not_hehua(self):
        # 2026-10 overlaps 丁酉 (丁 five-combines with natal 壬) and 戊戌.
        _out, linkage = self.linkage(BIRTH_MALE, "2026-10")
        self.assertEqual(
            [m["flow_month"]["ganzhi"] for m in linkage["months"]],
            ["丁酉", "戊戌"])
        text = linkage["summary"]["text"]
        self.assertIn("五合（传统配属木，仅结构事实，未裁定合化成立）",
                      text)
        self.assertNotIn("五合化", text)
        rows = linkage["months"][0]["natal_stem_rows"]
        matched = [r["natal_pillar"] for r in rows
                   if r["five_combination"]["matched"]]
        self.assertEqual(matched, ["month", "hour"])

    def test_no_fortune_or_auspicious_wording_anywhere(self):
        out = self.monthly(BIRTH_MALE, "2026-12",
                           observation_date="2026-12-10")
        blob = json.dumps(out, ensure_ascii=False)
        for disclaimer in ("不作效力与吉凶推断", "不等同于月运吉凶",
                           "宜忌或事件预测", "不输出月运吉凶",
                           "不得推断吉凶", "不判定吉凶"):
            blob = blob.replace(disclaimer, "")
        for forbidden in ("吉凶", "宜忌", "宜做", "忌做", "运势评分",
                          "fortune_score", "monthly_score", "auspicious",
                          "overall_effect", "五合化"):
            self.assertNotIn(forbidden, blob)

    def test_linkage_rule_match_and_trace_are_evidence_bound(self):
        out, _linkage = self.linkage(BIRTH_MALE, "2026-12")
        match = next(row for row in out["rule_matches"]
                     if row["rule_id"]
                     == "bazi.scenario.monthly_liuyue_linkage")
        self.assertTrue(set(match["evidence_ids"]) <= set(out["evidence"]))
        self.assertEqual(match["facts"]["flow_month_ganzhis"],
                         ["己亥", "庚子"])
        self.assertEqual(out["trace"][-1]["step"], "monthly_liuyue_linkage")
        self.assertTrue(
            set(out["trace"][-1]["evidence_ids"]) <= set(out["evidence"]))

    def test_gregorian_aggregation_unchanged(self):
        out = self.monthly(BIRTH_MALE, "2026-12")
        self.assertEqual(out["result"]["release_scope"],
                         "monthly_structure_only")
        self.assertEqual(out["result"]["month"]["day_count"], 31)
        self.assertEqual(len(out["result"]["month"]["days"]), 31)
        self.assertEqual(
            sum(out["result"]["summary"]
                ["structure_group_counts"].values()), 31)

    def test_unresolved_window_still_returns_gregorian_aggregation(self):
        # Inside the supported calendar range (1900..2099) but outside the
        # flow-month window (flow years 1900..2098): the linkage degrades
        # to unresolved while the Gregorian aggregation still returns.
        for target, day_count in (("2099-12", 31), ("2099-02", 28),
                                  ("1900-01", 31)):
            with self.subTest(target_month=target):
                out, linkage = self.linkage(BIRTH_MALE, target)
                self.assertEqual(linkage["status"], "unresolved")
                self.assertEqual(linkage["months"], [])
                self.assertTrue(linkage["reason"])
                self.assertEqual(out["result"]["month"]["day_count"],
                                 day_count)
                self.assertEqual(
                    sum(out["result"]["summary"]
                        ["structure_group_counts"].values()),
                    out["result"]["month"]["day_count"])

    def test_public_http_monthly_carries_linkage_and_hides_candidates(self):
        from fastapi.testclient import TestClient

        from tianji_kb.api import create_app

        with TestClient(create_app()) as client:
            result = client.post("/api/v1/scenarios/public", json={
                "scenario_id": "monthly",
                "input": {"birth_value": BIRTH_MALE,
                          "target_month": "2026-12",
                          "observation_date": "2026-12-10"},
            })
        self.assertEqual(result.status_code, 200, result.text)
        payload = result.json()
        linkage = payload["result"]["flow_month_linkage"]
        self.assertEqual(linkage["status"], "resolved")
        self.assertEqual(
            [m["flow_month"]["ganzhi"] for m in linkage["months"]],
            ["己亥", "庚子"])
        for month in linkage["months"]:
            self.assertEqual(set(month["xiyong_presence"]["fuyi"]),
                             {"present"})

        def walk(node):
            if isinstance(node, dict):
                for key, value in node.items():
                    yield key
                    yield from walk(value)
            elif isinstance(node, list):
                for item in node:
                    yield from walk(item)

        keys = set(walk(payload))
        self.assertNotIn("candidate_stems", keys)
        self.assertNotIn("natal_fuyi_modern_candidate_stems", keys)
        self.assertNotIn("flow_references", keys)
        blob = json.dumps(payload, ensure_ascii=False)
        for forbidden in ("fortune_score", "monthly_score", "auspicious",
                          "tiaohou_assessment", "overall_effect"):
            self.assertNotIn(forbidden, blob)


if __name__ == "__main__":
    unittest.main()
