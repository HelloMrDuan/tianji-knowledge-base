"""TJ-031.43 / E0452: public presentation token cleanup.

Internal task numbers, engineering caliber words and constant
None/0 field names must not reach public presentation text (page
text or API presentation lines), while internal fields themselves
(status / kind enums, rule ids, overall_effect=None) stay exactly
as computed. Normal Chinese prose and 「暂不可判」 are untouched.
"""
import pathlib
import re
import unittest

from tianji_kb.public_text import clean_public_text, clean_public_value

TOKENS = (
    "TJ-017.2", "TJ-023.3", "TJ-013.2", "production_limited",
    "stem_five_combination", "useful_god", "evidence_ids",
    "overall_effect", "score_adjustment", "unified_verdict",
    "not_evaluated", "compatibility_presentation",
    "bazi.phase2.ten_gods", "bazi.phase2.hidden_stems",
    "Q3-A", "foundations_v1.json", "Lane 1", "S-06",
)


def assert_no_tokens(case, text):
    for token in TOKENS:
        case.assertNotIn(token, text)
    case.assertIsNone(re.search(r"TJ-\d", text), text)


class CleanPublicTextTests(unittest.TestCase):
    def test_acceptance_lines_are_cleaned_with_meaning_kept(self):
        samples = {
            "跨层效力（原局＋大运＋流年跨规则调用，TJ-017.2 真定义）："
            "无已审规则，注册表恒为空，overall_effect 恒为 None。":
                ("跨层效力", "无已审规则", "暂不可判"),
            "统一喜用结论：暂不可判（unified_verdict 恒为 None，"
            "已裁定恒拒判）。":
                ("统一喜用结论：暂不可判", "恒拒判"),
            "格局用神恒未审（useful_god 恒 None）。":
                ("格局用神恒未审",),
            "依据：bazi.phase2.ten_gods / bazi.phase2.hidden_stems；"
            "已开放门控 U1（旺衰）/ D-1（寅月真格）/ 喜用 phase-1"
            "（调候+病药）":
                ("十神映射", "藏干映射", "旺衰", "寅月真格", "调候+病药"),
            "依据：用户裁定与产品边界：TJ-013.2 裁决 A、TJ-017.2 "
            "真定义阻塞、TJ-023.3 阻塞、D7（B15）未裁定、"
            "B3 六爻映射未获批":
                ("已裁定口径", "跨层效力阻塞", "流年喜用推演阻塞",
                 "展开范围未裁定", "六爻映射未获批"),
            "Q3-A 工程模型口径：此类关系（冲）在原局现代模型内只记录"
            "作用条件与局限，score_adjustment 恒为 0；跨层冲/害/合的"
            "实际效力仍未裁定（TJ-017.2），本条只陈述模型处理口径。":
                ("现代模型口径", "不作调整", "仍未裁定"),
            "刑不在已审地支关系表中（canonical foundations_v1.json 的 "
            "earthly_branch_relations 无刑表）；刑表登记由 Lane 1 先行"
            "（S-06），本引擎不自行补刑表、不评估刑。":
                ("刑不在已审地支关系表中", "不评估刑"),
            "以下取自本次合盘响应附带的服务端呈现对象"
            "（compatibility_presentation），与合盘计算同源":
                ("合盘呈现",),
            "真实 Scenario Engine · production_limited":
                ("限定呈现",),
            "与原局关系：6 条（stem_five_combination1、"
            "stem_five_element4、branch_six_harmony1）":
                ("天干五合",),
            "地支刑状态：not_evaluated；依据编号 evidence_ids 已附":
                ("未评估", "依据编号"),
        }
        for raw, kept in samples.items():
            cleaned = clean_public_text(raw)
            assert_no_tokens(self, cleaned)
            for phrase in kept:
                self.assertIn(phrase, cleaned)

    def test_internal_enum_values_pass_through_unchanged(self):
        for value in ("production_limited", "stem_five_combination",
                      "not_evaluated", "bazi.phase2.ten_gods",
                      "career-presentation-v1"):
            self.assertEqual(clean_public_text(value), value)

    def test_normal_chinese_and_undecided_wording_unchanged(self):
        for text in ("暂不可判：四柱为庚午、壬午、辛亥、壬辰，日主辛。",
                     "格局：除任氏寅月局部真格外，逐格成立与破格暂不可判。",
                     "大运第 3 运乙酉，交运时间只给区间。"):
            self.assertEqual(clean_public_text(text), text)

    def test_clean_public_value_keeps_structure_and_fields(self):
        payload = {
            "status": "production_limited",
            "overall_effect": None,
            "score_adjustment": 0,
            "pillars": ["庚午", "壬午", "辛亥", "壬辰"],
            "lines": ["跨层效力无已审规则（TJ-017.2），"
                      "overall_effect 恒为 None。"],
            "kind": "stem_five_combination",
        }
        cleaned = clean_public_value(payload)
        self.assertEqual(cleaned["status"], "production_limited")
        self.assertIsNone(cleaned["overall_effect"])
        self.assertEqual(cleaned["score_adjustment"], 0)
        self.assertEqual(cleaned["pillars"], payload["pillars"])
        self.assertEqual(cleaned["kind"], "stem_five_combination")
        assert_no_tokens(self, cleaned["lines"][0])
        self.assertIn("暂不可判", cleaned["lines"][0])


class ProjectionMappingTests(unittest.TestCase):
    def test_project_execution_cleans_lines_not_calculation(self):
        from tianji_kb.public_projection import project_execution

        internal = {
            "scenario_id": "career",
            "status": "production_limited",
            "public_release": False,
            "evidence": {},
            "rule_matches": [],
            "trace": [],
            "result": {
                "pillars": ["庚午", "壬午", "辛亥", "壬辰"],
                "day_master": "辛",
                "overall_effect": None,
                "limitations": [
                    "原局与大运流年的跨层效力无已审规则，"
                    "overall_effect 恒为 None（TJ-017.2）。",
                    "Q3-A 只记录、score_adjustment 恒为 0。",
                ],
                "relations": [{"kind": "stem_five_combination",
                               "status": "not_evaluated"}],
            },
        }
        public = project_execution(internal)
        self.assertEqual(public["status"], "production_limited")
        self.assertIs(public["public_release"], False)
        result = public["result"]
        self.assertEqual(result["pillars"], internal["result"]["pillars"])
        self.assertEqual(result["day_master"], "辛")
        self.assertIsNone(result["overall_effect"])
        self.assertEqual(result["relations"][0]["kind"],
                         "stem_five_combination")
        self.assertEqual(result["relations"][0]["status"],
                         "not_evaluated")
        for line in result["limitations"]:
            assert_no_tokens(self, line)


class SourcePresentationTextTests(unittest.TestCase):
    """Builders write clean text at the source, not only in projection."""

    def test_career_presentation_constants_are_clean(self):
        from tianji_kb import career_presentation as career

        for line in career.LIMITATIONS + career._NOT_CLAIMED:
            assert_no_tokens(self, line)

    def test_bazi_profile_unified_line_is_clean(self):
        from tianji_kb import bazi_profile_presentation as profile

        assert_no_tokens(self, profile.UNIFIED_VERDICT_LINE)
        self.assertIn("暂不可判", profile.UNIFIED_VERDICT_LINE)

    def test_narrative_abstain_sentences_are_clean(self):
        from tianji_kb.cross_layer_narrative import _abstain_paragraph

        for sentence in _abstain_paragraph():
            assert_no_tokens(self, sentence["text"])

    def test_combination_conditional_reason_is_clean(self):
        from tianji_kb import bazi_combination_engine as engine

        assert_no_tokens(self, engine._ABSTAIN_EFFECT_REASON)
        assert_no_tokens(self, engine.PUNISHMENT_STATUS["reason"])
        for line in engine.LIMITATIONS:
            assert_no_tokens(self, line)

class FrontendRenderContractTests(unittest.TestCase):
    """Pages map/filter tokens at render; no raw token copy remains.

    Pure file reads. Skips where the web tree is absent (sealed
    backend partition), per the established convention.
    """

    def _public_src(self):
        root = (pathlib.Path(__file__).resolve().parents[1]
                / "web" / "visual-prototype" / "src" / "public")
        if not root.is_dir():
            self.skipTest("web tree absent in this partition")
        return root

    def test_no_raw_token_copy_in_page_jsx_text(self):
        root = self._public_src()
        banned = ("真实 Scenario Engine", "· production_limited",
                  "（compatibility_presentation）",
                  "（career_presentation）", "daily_structure_only</span>")
        for page in sorted(root.glob("*.tsx")):
            text = page.read_text(encoding="utf-8")
            for phrase in banned:
                self.assertNotIn(phrase, text, page.name)

    def test_presentation_helpers_export_mapping(self):
        root = self._public_src()
        text = (root / "presentation.ts").read_text(encoding="utf-8")
        for name in ("cleanPublicText", "relationKindLabel",
                     "FACT_HIDDEN_KEYS", "evidence_ids",
                     "overall_effect", "useful_god"):
            self.assertIn(name, text)
        # Generic facts rendering hides constant internal fields and
        # labels relation kinds instead of dumping raw keys.
        self.assertIn("FACT_HIDDEN_KEYS.has(key)", text)
        question = (root / "QuestionPage.tsx").read_text(encoding="utf-8")
        report = (root / "LiuyaoLiveReport.tsx").read_text(encoding="utf-8")
        self.assertIn('import { LiuyaoLiveReport } from "./LiuyaoLiveReport"', question)
        self.assertIn("<LiuyaoLiveReport", question)
        self.assertIn("result={result}", question)
        self.assertIn('import { stringifyFacts } from "./presentation"', report)
        self.assertIn("stringifyFacts(Object.fromEntries(", report)
        self.assertNotIn("`${key}: ${String(value)}`", question)
        self.assertNotIn("`${key}: ${String(value)}`", report)


if __name__ == "__main__":
    unittest.main()
