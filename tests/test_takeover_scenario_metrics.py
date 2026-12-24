"""Runnable without private knowledge or backend."""
import json
import unittest
from scenario_matrix_helpers import fixtures, scenario_input, SCENARIOS, Metric

class ScenarioMetricsTests(unittest.TestCase):
    def test_fixed_diverse_synthetic_inputs(self):
        rows = fixtures()
        self.assertEqual(len(set(rows)), 30)
        self.assertEqual(len({zone for _, zone in rows}), 5)
        for scene in SCENARIOS:
            self.assertEqual(len({json.dumps(scenario_input(scene, i), sort_keys=True)
                                  for i in range(30)}), 30)

    def test_counts_distinguish_structure_presentation_and_rejection(self):
        metric = Metric()
        for stem in ("甲", "乙", "甲"):
            metric.observe("bazi-profile", 200, {
                "result": {"pillars": [{"ganzhi": stem+"子"}, {"ganzhi": "丙寅"},
                                                {"ganzhi": stem+"午"}, {"ganzhi": "庚申"}],
                           "day_master": {"stem": stem},
                           "profile_presentation": {"summary": "repeated-private-sentinel"},
                           "ignored": "private-extra"},
                "warnings": ["private-warning"], "limitations": ["private-limit"]})
        metric.observe("bazi-profile", 422, {}, expected=422)
        metric.observe("bazi-profile", 503, {})
        s = metric.summary()
        self.assertEqual(s["distinct_structures"], 2)
        self.assertEqual(s["largest_identical_structure_group"], 2)
        self.assertEqual(s["distinct_exact_presentations"], 1)
        self.assertEqual(s["largest_identical_presentation_group"], 3)
        self.assertEqual(s["warnings_present"], 3)
        self.assertEqual(s["expected_rejections"], 1)
        self.assertEqual(s["unexpected"], 1)
        self.assertNotIn("private", json.dumps(s))
        self.assertNotIn("甲", json.dumps(s, ensure_ascii=False))

    def test_echo_does_not_count_as_diversity(self):
        metric = Metric()
        for i in range(2):
            metric.observe("yearly", 200, {"result": {
                "birth_value": str(i), "evidence": {"x": str(i)},
                "target_year": {"stem_ten_god": "正印"}}})
        self.assertEqual(metric.summary()["distinct_structures"], 1)

    def test_blank_or_malformed_required_shape_not_counted(self):
        cases = [
            ("bazi-profile", {"pillars":[{}]*4, "day_master":{"stem":"甲"}}),
            ("bazi-profile", {"pillars":[{"ganzhi":"甲子"}], "day_master":{"stem":"甲"}}),
            ("bazi-profile", {"pillars":[{"ganzhi":"甲子"}]*4, "day_master":{"stem":" "}}),
            ("weekly", {"week":{"days":[{}]*7}}),
            ("weekly", {"week":{"days":[{"ganzhi":"甲子","stem_ten_god":"正印"}]*6}}),
            ("monthly", {"month":{"days":[{"ganzhi":"甲子","stem_ten_god":None}]*31}}),
            ("monthly", {"month":{"days":[{"ganzhi":"甲子","stem_ten_god":"正印"}]*30}}),
            ("yearly", {"target_year":{"structure_group":"peers"}}),
            ("romance", {"xianchi":{"targets":{"year":None}}, "annual_branch_relations":{"counts":{"合":0}}}),
            ("compatibility", {"day_master_relations":{"a_sees_b":{"ten_god":"正印"}}}),
            ("life", {"yearly":{"target_year":{"stem_ten_god":"正印"}}}),
        ]
        for scene, value in cases:
            with self.subTest(scene=scene, value=value):
                metric = Metric()
                metric.observe(scene, 200, {"result":value})
                self.assertEqual(metric.summary()["missing_structural_facts"], 1)
                self.assertEqual(metric.summary()["distinct_structures"], 0)

    def test_valid_false_zero_and_optional_group(self):
        cases = [
            ("romance", {"xianchi":{"targets":{"year":"卯","day":"午"}},
                         "annual_branch_relations":{"counts":{"合":0,"冲":0}}}),
            ("compatibility", {"day_master_relations":{"a_sees_b":{"ten_god":"正印"},
                                                       "b_sees_a":{"ten_god":"食神"}},
                              "reviewed_cross_relations":{"day_master_five_combination":{"matched":False}}}),
            ("yearly", {"target_year":{"stem_ten_god":"正印","structure_group":None}}),
            ("weekly", {"week":{"days":[{"ganzhi":"甲子","stem_ten_god":"正印"}]*7}}),
            ("monthly", {"month":{"days":[{"ganzhi":"甲子","stem_ten_god":"正印"}]*31}}),
        ]
        for scene, value in cases:
            with self.subTest(scene=scene):
                metric = Metric()
                metric.observe(scene, 200, {"result":value})
                self.assertEqual(metric.summary()["missing_structural_facts"], 0)
                self.assertEqual(metric.summary()["distinct_structures"], 1)
