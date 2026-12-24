"""B1 flow-month facts (TJ-031.26, E0435): solar-term month intervals.

Part A runs in a public checkout (calendar provider + local ten-god
implementation only). Part B needs the sealed production runtime and
skips cleanly where it is unavailable; it runs in sealed acceptance.

Golden values below are hand-derived, never copied from the module
under test: the 2026 month sequence follows the registered wuhudun
order (b1-liuyue-scheme.md section 3.4) and the ten-god sequence for
day-master 辛 follows the five-element / polarity table by hand.
"""
import json
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

from tianji_kb.bazi_liuyue import (
    flow_month_facts,
    flow_month_interval,
    flow_month_natal_linkage,
)
from tianji_kb.calendar import calendar

ROOT = Path(__file__).resolve().parents[1]


def _sealed_runtime_available():
    try:
        from tianji_kb.runtime_catalog import load_catalog

        load_catalog(ROOT)
        return True
    except Exception:  # noqa: BLE001 - public checkout has no runtime
        return False


SEALED = _sealed_runtime_available()

BIRTH_MALE = "1990-06-15T08:30:00+09:00"  # June 1990 Shanghai is DST +09:00 (China 1986-1991 summer DST, D1 adjudication); +08:00 is rejected by audit_birth_instant in sealed runs
BIRTH_FEMALE = "1992-03-20T14:00:00+08:00"
SHANGHAI = ZoneInfo("Asia/Shanghai")

# b1-liuyue-scheme.md section 3.4 (2026, 丙午年）.
SEQ_2026 = ["庚寅", "辛卯", "壬辰", "癸巳", "甲午", "乙未",
            "丙申", "丁酉", "戊戌", "己亥", "庚子", "辛丑"]
BRANCHES_2026 = ["寅", "卯", "辰", "巳", "午", "未",
                 "申", "酉", "戌", "亥", "子", "丑"]
TERMS_2026 = [("立春", "惊蛰"), ("惊蛰", "清明"), ("清明", "立夏"),
              ("立夏", "芒种"), ("芒种", "小暑"), ("小暑", "立秋"),
              ("立秋", "白露"), ("白露", "寒露"), ("寒露", "立冬"),
              ("立冬", "大雪"), ("大雪", "小寒"), ("小寒", "立春")]
# Ten gods of the 2026 month stems relative to day-master 辛, derived
# by hand from the five-element / polarity table (not from ten_god_for):
# 庚劫财 / 辛比肩 / 壬伤官 / 癸食神 / 甲正财 / 乙偏财 / 丙正官 / 丁七杀 /
# 戊正印 / 己偏印 / 庚劫财 / 辛比肩.
TEN_GODS_XIN_2026 = ["劫财", "比肩", "伤官", "食神", "正财", "偏财",
                     "正官", "七杀", "正印", "偏印", "劫财", "比肩"]


def _noon(date_text):
    return datetime.fromisoformat(date_text + "T12:00:00+08:00")


def _hook_resolve(observation):
    """Replicate B2 resolve_flow_month's selection over this module.

    B2's hook (not present in this worktree) tries the observation's
    Gregorian year then the previous year, requires the interval
    ganzhi to equal the calendar month ganzhi at the instant, and
    requires the instant to fall inside [start, end). This pins the
    contract the hook depends on, without importing B2 code.
    """
    month_ganzhi = calendar(observation)["month_ganzhi"]
    month_branch = month_ganzhi[1]
    china = observation.astimezone(SHANGHAI)
    for year in (china.year, china.year - 1):
        try:
            interval = flow_month_interval(year, month_branch)
        except ValueError:
            continue
        start = datetime.fromisoformat(interval["start_inclusive"])
        end = datetime.fromisoformat(interval["end_exclusive"])
        if interval["ganzhi"] != month_ganzhi:
            continue
        if start <= observation < end:
            return {"status": "resolved", "month_ganzhi": month_ganzhi,
                    "flow_year": interval["flow_year"]}
    return {"status": "unresolved"}


class FlowMonthIntervalTests(unittest.TestCase):
    def test_2026_sequence_matches_scheme_shape(self):
        for branch, ganzhi, (start_term, end_term) in zip(
                BRANCHES_2026, SEQ_2026, TERMS_2026):
            with self.subTest(branch=branch):
                out = flow_month_interval(2026, branch)
                self.assertEqual(out["ganzhi"], ganzhi)
                self.assertEqual(out["stem"], ganzhi[0])
                self.assertEqual(out["branch"], ganzhi[1])
                self.assertEqual(out["start_term"], start_term)
                self.assertEqual(out["end_term"], end_term)
                self.assertEqual(out["flow_year"], 2026)
                self.assertEqual(out["flow_year_ganzhi"], "丙午")
                self.assertTrue(all(c["passed"] for c in out["checks"]))

    def test_zi_stem_equals_yin_stem(self):
        self.assertEqual(flow_month_interval(2026, "子")["stem"],
                         flow_month_interval(2026, "寅")["stem"])

    def test_2025_and_2027_yin_months(self):
        yin_2025 = flow_month_interval(2025, "寅")
        self.assertEqual(yin_2025["ganzhi"], "戊寅")
        self.assertEqual(yin_2025["start_inclusive"],
                         "2025-02-03T22:10:28+08:00")
        yin_2027 = flow_month_interval(2027, "寅")
        self.assertEqual(yin_2027["ganzhi"], "壬寅")
        self.assertEqual(yin_2027["start_inclusive"],
                         "2027-02-04T09:46:18+08:00")

    def test_chou_month_belongs_to_the_lichun_year_before_it(self):
        chou = flow_month_interval(2026, "丑")
        self.assertEqual(chou["ganzhi"], "辛丑")
        self.assertEqual(chou["flow_year"], 2026)
        self.assertEqual(chou["start_inclusive"],
                         "2027-01-05T22:09:58+08:00")
        self.assertEqual(chou["end_exclusive"],
                         "2027-02-04T09:46:18+08:00")
        chou_2025 = flow_month_interval(2025, "丑")
        self.assertEqual(chou_2025["ganzhi"], "己丑")
        self.assertEqual(chou_2025["flow_year"], 2025)
        self.assertEqual(chou_2025["start_inclusive"],
                         "2026-01-05T16:23:10+08:00")
        self.assertEqual(chou_2025["end_exclusive"],
                         "2026-02-04T04:02:08+08:00")

    def test_lichun_instant_flips_the_month_within_one_second(self):
        from tianji_kb.bazi_annual_reference import _li_chun_of

        lichun = _li_chun_of(2026)
        before = calendar(lichun - timedelta(seconds=1))
        after = calendar(lichun + timedelta(seconds=1))
        self.assertEqual(before["month_ganzhi"], "己丑")
        self.assertEqual(after["month_ganzhi"], "庚寅")
        self.assertEqual(flow_month_interval(2025, "丑")["end_exclusive"],
                         lichun.isoformat())
        self.assertEqual(flow_month_interval(2026, "寅")["start_inclusive"],
                         lichun.isoformat())

    def test_in_interval_sampling_agrees_with_calendar(self):
        for branch, ganzhi in zip(BRANCHES_2026, SEQ_2026):
            with self.subTest(branch=branch):
                out = flow_month_interval(2026, branch)
                start = datetime.fromisoformat(out["start_inclusive"])
                end = datetime.fromisoformat(out["end_exclusive"])
                for probe in (start + timedelta(seconds=1),
                              start + (end - start) / 2,
                              end - timedelta(seconds=1)):
                    cal = calendar(probe)
                    self.assertEqual(cal["month_ganzhi"], ganzhi)
                    self.assertEqual(cal["year_ganzhi"], "丙午")
                self.assertTrue(all(c["passed"] for c in out["checks"]))

    def test_b2_hook_contract_resolves_observation_months(self):
        cases = [
            ("2026-01-15", "己丑"), ("2026-02-05", "庚寅"),
            ("2026-01-03", "戊子"), ("2026-12-15", "庚子"),
            ("2027-01-15", "辛丑"), ("2026-06-15", "甲午"),
        ]
        for date_text, expected in cases:
            with self.subTest(date_text=date_text):
                out = _hook_resolve(_noon(date_text))
                self.assertEqual(out["status"], "resolved")
                self.assertEqual(out["month_ganzhi"], expected)

    def test_2098_chou_closes_but_2099_fails_closed(self):
        chou = flow_month_interval(2098, "丑")
        self.assertEqual(chou["ganzhi"], "乙丑")
        self.assertEqual(chou["flow_year"], 2098)
        with self.assertRaises(ValueError):
            flow_month_interval(2099, "丑")
        with self.assertRaises(ValueError):
            flow_month_interval(2099, "寅")

    def test_invalid_inputs_fail_closed(self):
        for bad_year in (1899, 2100, "2026", 2026.0, None):
            with self.subTest(bad_year=bad_year):
                with self.assertRaises(ValueError):
                    flow_month_interval(bad_year, "寅")
        for bad_branch in ("X", "子丑", 1, None):
            with self.subTest(bad_branch=bad_branch):
                with self.assertRaises(ValueError):
                    flow_month_interval(2026, bad_branch)

    def test_output_carries_no_july_first_and_no_efficacy_keys(self):
        out = flow_month_interval(2026, "寅")
        blob = json.dumps(out, ensure_ascii=False)
        self.assertNotIn("07-01", blob)
        # No overall_effect *key* anywhere in the output (the word
        # appears in the limitations prose, which only states the
        # boundary; the quoted form matches a JSON key only).
        self.assertNotIn('"overall_effect"', blob)
        self.assertTrue(out["research_only"])
        self.assertFalse(out["public_enabled"])
        self.assertFalse(out["ai_enabled"])


class FlowMonthFactsTests(unittest.TestCase):
    def test_month_stem_ten_god_sequence_for_xin(self):
        for branch, expected in zip(BRANCHES_2026, TEN_GODS_XIN_2026):
            with self.subTest(branch=branch):
                facts = flow_month_facts("辛", 2026, branch)
                self.assertEqual(facts["month_stem_ten_god"], expected)
                self.assertEqual(facts["month_ganzhi"],
                                 flow_month_interval(2026, branch)["ganzhi"])

    def test_month_stem_ten_god_for_other_day_masters(self):
        self.assertEqual(flow_month_facts("乙", 2026, "寅")["month_stem_ten_god"],
                         "正官")
        self.assertEqual(flow_month_facts("甲", 2026, "寅")["month_stem_ten_god"],
                         "七杀")

    def test_facts_reject_bad_day_master(self):
        with self.assertRaises(ValueError):
            flow_month_facts("X", 2026, "寅")


class FlowMonthXianchiTests(unittest.TestCase):
    TARGETS = {"year_branch": "卯", "day_branch": "子"}

    def test_xianchi_month_hits_are_boolean_only(self):
        cases = [
            ("卯", True, False), ("子", False, True), ("寅", False, False),
        ]
        for branch, year_hit, day_hit in cases:
            with self.subTest(branch=branch):
                out = flow_month_natal_linkage(
                    "辛", 2026, branch, xianchi_targets=self.TARGETS)
                hit = out["xianchi_month"]
                self.assertEqual(hit["year_target_branch"], "卯")
                self.assertEqual(hit["day_target_branch"], "子")
                self.assertIs(hit["year_target_hit"], year_hit)
                self.assertIs(hit["day_target_hit"], day_hit)
                self.assertEqual(out["stem_rows"], [])
                self.assertEqual(out["branch_rows"], [])

    def test_no_targets_means_no_xianchi_section(self):
        out = flow_month_natal_linkage("辛", 2026, "寅")
        self.assertIsNone(out["xianchi_month"])

    def test_bad_xianchi_targets_fail_closed(self):
        with self.assertRaises(ValueError):
            flow_month_natal_linkage("辛", 2026, "寅",
                                     xianchi_targets={"year_branch": "X"})
        with self.assertRaises(ValueError):
            flow_month_natal_linkage("辛", 2026, "寅",
                                     xianchi_targets=["卯"])
        with self.assertRaises(ValueError):
            flow_month_natal_linkage("辛", 2026, "寅",
                                     natal_stems=["甲", "乙", "丙"])


@unittest.skipUnless(SEALED, "sealed runtime unavailable in this checkout")
class FlowMonthNatalLinkageSealedTests(unittest.TestCase):
    """End-to-end linkage; runs in sealed acceptance only."""

    def natal(self, birth):
        from tianji_kb.engine import execute

        return execute("bazi", {"value": birth, "include_xianchi": True,
                                "include_relations": True})

    def test_branch_rows_match_annual_branch_structure(self):
        from tianji_kb.scenario_engine import _annual_branch_structure

        cases = [(BIRTH_MALE, 2026, "寅"), (BIRTH_MALE, 2026, "申"),
                 (BIRTH_FEMALE, 2026, "卯"), (BIRTH_FEMALE, 2026, "丑")]
        for birth, year, branch in cases:
            with self.subTest(birth=birth, branch=branch):
                natal = self.natal(birth)
                pillars = natal["result"]["pillars"]
                stems = [p["stem"]["value"] for p in pillars]
                branches = [p["branch"]["value"] for p in pillars]
                day_master = natal["result"]["day_master"]["stem"]
                targets = natal["result"]["xianchi_lookup"]["targets"]
                out = flow_month_natal_linkage(
                    day_master, year, branch, natal_stems=stems,
                    natal_branches=branches, xianchi_targets=targets)
                expected = _annual_branch_structure(natal, branch)
                self.assertEqual(
                    [(r["relation_type"], r["natal_pillar"])
                     for r in out["branch_rows"]],
                    [(h["relation_type"], h["natal_pillar"])
                     for h in expected["hits"]])
                for row in out["branch_rows"]:
                    self.assertEqual(row["evidence_binding"],
                                     "pending_scenario_layer")
                    if row["relation_type"] == "six_harmony":
                        self.assertFalse(
                            row["transformation_effectiveness_assessed"])
                for hit in expected["hits"]:
                    self.assertTrue(hit["evidence_ids"])
                self.assertEqual(
                    out["xianchi_month"]["year_target_hit"],
                    branch == targets["year_branch"])
                self.assertEqual(
                    out["xianchi_month"]["day_target_hit"],
                    branch == targets["day_branch"])
                self.assertEqual(len(out["stem_rows"]), 4)
                for row in out["stem_rows"]:
                    self.assertIn(row["five_combination"]["matched"],
                                  (True, False))
                    self.assertEqual(row["same_stem"],
                                     row["month_stem"] == row["natal_stem"])

    def test_linkage_flow_year_agrees_with_lichun_boundaries(self):
        from tianji_kb.bazi_annual_reference import annual_lichun_boundaries

        natal = self.natal(BIRTH_MALE)
        day_master = natal["result"]["day_master"]["stem"]
        bounds = annual_lichun_boundaries(day_master, [2026])
        out = flow_month_natal_linkage(day_master, 2026, "寅",
                                       natal_stems=None,
                                       natal_branches=None)
        self.assertEqual(bounds["rows"][0]["ganzhi_in_interval"], "丙午")
        self.assertEqual(out["month"]["interval"]["flow_year_ganzhi"], "丙午")



class HistoricalDstFlowMonthTests(unittest.TestCase):
    """B1/B2 provider-instant contract; fixed public historical fixtures.

    #647 independently checked lunar-python 1.4.8 against sxtwl 2.0.7
    (立夏 diff 0.267395s, 小暑 diff 0.303528s; existing 60s precision
    window unchanged). These tests check downstream B1/B2 absolute
    interval agreement, not new astronomical or命理 rules.
    """

    def test_term_edges_and_three_equivalent_observation_zones(self):
        from datetime import timezone
        from zoneinfo import ZoneInfo
        from tianji_kb.bazi_liuri import resolve_flow_month
        from tianji_kb.calendar_tz import calendar_for_zone
        from tianji_kb.scenario_engine import _daily_observation_instant

        for boundary, before, after in (
            ("1990-05-05T18:35:26+00:00", "庚辰", "辛巳"),
            ("1990-07-07T09:00:28+00:00", "壬午", "癸未"),
        ):
            instant = datetime.fromisoformat(boundary)
            for delta in (-3660, -1800, -1, 0, 1, 1800, 3660):
                point = instant + timedelta(seconds=delta)
                expected = before if delta < 0 else after
                china_date = point.astimezone(ZoneInfo("Asia/Shanghai")).date()
                for zone in ("Asia/Shanghai", "Europe/London", "Asia/Tokyo"):
                    with self.subTest(boundary=boundary, delta=delta, zone=zone):
                        local = point.astimezone(ZoneInfo(zone))
                        observation = _daily_observation_instant(
                            china_date.isoformat(), china_date, local.isoformat())
                        out = resolve_flow_month(observation)
                        self.assertEqual(out["status"], "resolved")
                        self.assertEqual(out["month_ganzhi"], expected)
                        start = datetime.fromisoformat(out["start_inclusive"])
                        end = datetime.fromisoformat(out["end_exclusive"])
                        self.assertLessEqual(start.astimezone(timezone.utc), point)
                        self.assertLess(point, end.astimezone(timezone.utc))
                        boundary_value = end if delta < 0 else start
                        self.assertEqual(boundary_value.astimezone(timezone.utc),
                                         instant)
                        self.assertEqual(boundary_value.utcoffset(),
                                         timedelta(hours=9))
                        cal = calendar_for_zone(local.isoformat(), zone)
                        self.assertEqual(cal["month_ganzhi"], expected)

    def test_civil_display_and_elapsed_seconds_across_dst_transition(self):
        from datetime import timezone

        # The 辰 interval crosses the actual Shanghai spring DST jump.
        # The provider wall table is UTC+08 for both terms, while display
        # must show +08 before and +09 after the transition.
        chen = flow_month_interval(1990, "辰")
        start = datetime.fromisoformat(chen["start_inclusive"])
        end = datetime.fromisoformat(chen["end_exclusive"])
        self.assertEqual(start.utcoffset(), timedelta(hours=8))
        self.assertEqual(end.utcoffset(), timedelta(hours=9))
        self.assertEqual(start.astimezone(timezone.utc).isoformat(),
                         "1990-04-05T01:12:56+00:00")
        self.assertEqual(end.astimezone(timezone.utc).isoformat(),
                         "1990-05-05T18:35:26+00:00")
        checked = {row["name"]: row for row in chen["checks"]}
        self.assertEqual(checked["interval_length"]["seconds"],
                         (end.astimezone(timezone.utc) -
                          start.astimezone(timezone.utc)).total_seconds())
        self.assertTrue(all(row["passed"] for row in chen["checks"]))
        self.assertEqual(chen["ganzhi"], "庚辰")
        self.assertTrue(chen["research_only"])
        self.assertFalse(chen["public_enabled"])
        self.assertFalse(chen["ai_enabled"])

    def test_gregorian_month_overlap_preserves_exact_jie_split(self):
        from datetime import timezone
        from zoneinfo import ZoneInfo
        from tianji_kb.bazi_liuyue import flow_months_overlapping

        china = ZoneInfo("Asia/Shanghai")
        for month, expected, boundary in (
            (5, ["庚辰", "辛巳"], "1990-05-05T18:35:26+00:00"),
            (7, ["壬午", "癸未"], "1990-07-07T09:00:28+00:00"),
        ):
            with self.subTest(month=month):
                instant = datetime.fromisoformat(boundary)
                intervals = flow_months_overlapping(
                    datetime(1990, month, 1, tzinfo=china),
                    datetime(1990, month + 1, 1, tzinfo=china))
                self.assertEqual([i["ganzhi"] for i in intervals], expected)
                self.assertEqual(intervals[0]["end_exclusive"],
                                 intervals[1]["start_inclusive"])
                self.assertEqual(datetime.fromisoformat(
                    intervals[0]["end_exclusive"]).astimezone(timezone.utc),
                    instant)
                # The same overlap helper accepts a sub-month half-open
                # window; the exact jie must not pull in the next interval.
                self.assertEqual([i["ganzhi"] for i in flow_months_overlapping(
                    instant - timedelta(minutes=30), instant)], expected[:1])
                self.assertEqual([i["ganzhi"] for i in flow_months_overlapping(
                    instant, instant + timedelta(minutes=30))], expected[1:])

    def test_fractional_observation_retains_half_open_provider_second(self):
        from tianji_kb.bazi_liuri import resolve_flow_month
        from tianji_kb.bazi_liuyue import flow_months_overlapping

        normal = flow_month_interval(2026, "巳")
        start = datetime.fromisoformat(normal["start_inclusive"])
        end = datetime.fromisoformat(normal["end_exclusive"])
        midpoint = start + (end - start) / 2
        self.assertEqual(midpoint.microsecond, 500000)
        checked = {row["name"]: row for row in normal["checks"]}
        self.assertTrue(checked["sampling_midpoint"]["passed"])
        self.assertEqual(checked["sampling_midpoint"]["month_ganzhi"], "癸巳")

        edge = datetime.fromisoformat("1990-05-05T18:35:26+00:00")
        before = edge - timedelta(microseconds=500000)
        after = edge + timedelta(microseconds=500000)
        self.assertEqual(resolve_flow_month(before)["month_ganzhi"], "庚辰")
        self.assertEqual(resolve_flow_month(after)["month_ganzhi"], "辛巳")
        self.assertEqual([i["ganzhi"] for i in flow_months_overlapping(before, edge)],
                         ["庚辰"])
        self.assertEqual([i["ganzhi"] for i in flow_months_overlapping(edge, after)],
                         ["辛巳"])

    def test_b2_unavailable_malformed_or_inconsistent_interval_still_unresolved(self):
        from unittest.mock import patch
        from tianji_kb.bazi_liuri import resolve_flow_month

        point = datetime.fromisoformat("1990-05-05T18:05:26+00:00")
        hook = "tianji_kb.bazi_liuri._load_flow_month_interval"
        with patch(hook, return_value=None):
            self.assertEqual(resolve_flow_month(point)["status"],
                             "pending_b1_rebase")
        for fixture, reason in (
            ([], "non-mapping"),
            ({}, "shape drifted"),
            ({"ganzhi":"庚辰","start_inclusive":"1990-04-05T09:12:56",
              "end_exclusive":"1990-05-06T03:35:26"}, "timezone-aware"),
            ({"ganzhi":"辛巳","start_inclusive":"1990-04-05T09:12:56+08:00",
              "end_exclusive":"1990-05-06T03:35:26+09:00"}, "disagrees"),
            ({"ganzhi":"庚辰","start_inclusive":"1990-04-05T09:12:56+08:00",
              "end_exclusive":"1990-05-05T18:05:26+00:00"}, "no containing"),
        ):
            with self.subTest(reason=reason):
                with patch(hook, return_value=lambda *_: fixture):
                    out = resolve_flow_month(point)
                self.assertEqual(out["status"], "unresolved")
                self.assertIn(reason, out["reason"])
                self.assertNotIn("month_ganzhi", out)
        # A correctly named but naive hook interval must not leak a
        # comparison TypeError on an otherwise ordinary valid observation.
        normal = datetime.fromisoformat("2026-02-05T12:00:00+08:00")
        with patch(hook, return_value=lambda *_: {
            "ganzhi":"庚寅", "start_inclusive":"2026-02-04T04:02:08",
            "end_exclusive":"2026-03-05T21:59:00",
        }):
            out = resolve_flow_month(normal)
        self.assertEqual(out["status"], "unresolved")
        self.assertIn("timezone-aware", out["reason"])
        with self.assertRaises(ValueError):
            resolve_flow_month(datetime(1990, 5, 5, 18, 5, 26))

if __name__ == "__main__":
    unittest.main()
