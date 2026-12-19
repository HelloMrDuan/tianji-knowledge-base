"""TJ-031.44 / E0453: prose residual token cleanup.

Three residuals left after #624 deployment: (a) narrative sentence
spliced the pair_id English enum, (b) abstain_gaps hard-coded English
strings with task numbers reached the public response, (c) life
evidence_scope carried 「determination 恒 None」. Presentation layer
only: calculation, adjudication, status enums and overall_effect
stay exactly as computed.
"""
import unittest

from tianji_kb.cross_layer_narrative import _PAIR_LABELS
from tianji_kb.public_text import clean_public_text, clean_public_value


class ResidualTokenTests(unittest.TestCase):
    def test_pair_labels_are_chinese(self):
        self.assertEqual(_PAIR_LABELS["wealth_peer_officer"],
                         "财—比劫—官杀对")
        self.assertEqual(_PAIR_LABELS["foodwound_seal_wealth"],
                         "食伤—印—财对")

    def test_pair_enum_in_prose_is_mapped(self):
        out = clean_public_text(
            "该侧干 甲（比肩）属已触发病药对 wealth_peer_officer 的病神类")
        self.assertNotIn("wealth_peer_officer", out)
        self.assertIn("财—比劫—官杀对", out)
        out = clean_public_text("触发的病药对：foodwound_seal_wealth")
        self.assertNotIn("foodwound_seal_wealth", out)
        self.assertIn("食伤—印—财对", out)

    def test_abstain_gaps_english_mapped_to_chinese(self):
        out = clean_public_value({"abstain_gaps": [
            "TJ-017.2: no reviewed cross-layer efficacy rule",
            "TJ-023.3: annual yongshen derivation blocked",
        ]})
        gaps = out["abstain_gaps"]
        self.assertEqual(len(gaps), 2)
        for gap in gaps:
            self.assertNotIn("TJ-", gap)
            self.assertNotIn("no reviewed", gap)
            self.assertNotIn("blocked", gap)
        self.assertIn("跨层效力无已审规则", gaps[0])
        self.assertIn("流年喜用推演未裁定", gaps[1])

    def test_determination_none_wording_cleaned(self):
        out = clean_public_text(
            "注册只绑定证据与执行形态：determination 恒 None、"
            "无「无病」输出")
        self.assertNotIn("determination", out)
        self.assertNotIn("None", out)
        self.assertIn("成立判定恒未裁定", out)

    def test_internal_enums_untouched(self):
        # Exact enum values are internal fields, not prose.
        self.assertEqual(clean_public_text("production_limited"),
                         "production_limited")
        self.assertEqual(clean_public_text("wealth_peer_officer"),
                         "wealth_peer_officer")
        self.assertEqual(clean_public_value(
            {"overall_effect": None, "status": "not_evaluated"}),
            {"overall_effect": None, "status": "not_evaluated"})


if __name__ == "__main__":
    unittest.main()
