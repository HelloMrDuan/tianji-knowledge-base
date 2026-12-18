"""TJ-031.42 / E0451: 「刑表不存在」旧文案对齐专项测试。

修复车道 2（2026-12-15 最终验收缺陷 3）：刑表已由 B7-A
（TJ-031.33 / E0443）登记为研究级事实（来源《三命通会》卷二
《论三刑》，审定 E0267），但事业/人生呈现文本、叙述节与合盘页
硬编码文案仍写「刑表不存在」，与已登记口径不一致。本批只对齐
文案：R12 未批准三刑事实公开，不公开刑事实、不改
overall_effect（恒 None）、不改计算/裁定，刑仍 not_evaluated。

精确期望（不放宽断言）：
* career linkage / narrative 两节 undecided_conditions 逐字等于
  UNDECIDED_LINE；
* cross_layer_narrative abstain_punishment 句逐字等于
  NARRATIVE_LINE，overall_effect 恒 None；
* 合盘 punishment reason 逐字等于 #615 已登记口径
  COMPAT_REASON，status 恒 not_evaluated；刑表缺席（None）时
  理由逐字等于 COMPAT_ABSENT_REASON（诚实写「未登记」，不冒充
  已登记）；
* 前端事业页 fallback 与合盘页硬编码文案逐字钉住；
* 呈现源文件与前端文件全文不含旧文案「刑表不存在」，且不含
  刑事实泄漏标记（directed_pairs / 自刑成员表等研究层字段名
  不进呈现源）。
"""

import json
import pathlib
import unittest

from tianji_kb import compatibility_presentation as cp
from tianji_kb.career_presentation import (
    _linkage_section,
    _narrative_section,
)
from tianji_kb.cross_layer_narrative import build_cross_layer_narrative

UNDECIDED_LINE = (
    "地支刑：刑表已登记为研究级事实（来源：《三命通会》卷二"
    "《论三刑》），效力未裁定，不评估、不作刑相关结论。")
NARRATIVE_LINE = (
    "地支刑未评估：刑表已登记为研究级事实（来源：《三命通会》"
    "卷二《论三刑》），效力未裁定，本节不报刑。")
COMPAT_REASON = (
    "刑表已登记为研究级事实（来源：《三命通会》卷二《论三刑》）；"
    "刑的效力未裁定，本页不作任何刑相关结论。")
COMPAT_ABSENT_REASON = (
    "刑表未登记（PUNISHMENT_TABLE 为 None）；"
    "不自造刑表，不作任何刑相关结论。")
OLD_COPY = "刑表不存在"

ROOT = pathlib.Path(__file__).resolve().parents[1]
# 后端呈现源（组装后端内存在）；前端源扫描见
# test_tj0451_xing_copy_frontend（public-only 分区，真实 checkout 运行）。
PRESENTATION_SOURCES = (
    "src/tianji_kb/career_presentation.py",
    "src/tianji_kb/cross_layer_narrative.py",
    "src/tianji_kb/compatibility_presentation.py",
)
# 研究层刑事实字段名不得进入呈现源（R12 未批准公开）。
LEAK_MARKERS = ("directed_pairs", "self_punishment", "无恩之刑",
                "恃势之刑", "无礼之刑")


def _synthetic_compatibility_result():
    """Minimal synthetic shape _relations_facts reads (plumbing only)."""
    return {
        "day_master_relations": {"person_a_to_b": [],
                                 "person_b_to_a": []},
        "reviewed_cross_relations": {
            "day_master_five_combination": {"status": "not_matched"},
            "spouse_palace_relation": {"status": "presented"},
        },
        "cross_relation_matrix": {"hits": [], "summary": "s",
                                  "tier_policy": "t"},
        "xianchi_cross_matches": {"matches": []},
        "relation_evidence_matrix": [],
        "person_a": {"natal_triple_harmonies": []},
        "person_b": {"natal_triple_harmonies": []},
    }


class XingCopyAlignTests(unittest.TestCase):
    def test_career_linkage_undecided_line_exact(self):
        section = _linkage_section(None, None)
        self.assertIn(UNDECIDED_LINE, section["undecided_conditions"])
        self.assertNotIn(OLD_COPY, json.dumps(section,
                                              ensure_ascii=False))

    def test_career_narrative_undecided_line_exact(self):
        section = _narrative_section(None, None, 2026)
        self.assertIn(UNDECIDED_LINE, section["undecided_conditions"])
        self.assertNotIn(OLD_COPY, json.dumps(section,
                                              ensure_ascii=False))

    def test_cross_layer_narrative_abstain_line_exact(self):
        narrative = build_cross_layer_narrative(
            None, None, target_year=2026)
        self.assertIsNone(narrative["overall_effect"])
        texts = [sentence["text"]
                 for paragraph in narrative["paragraphs"]
                 for sentence in paragraph["sentences"]]
        self.assertIn(NARRATIVE_LINE, texts)
        self.assertNotIn(OLD_COPY, json.dumps(narrative,
                                              ensure_ascii=False))

    def test_compatibility_punishment_reason_exact(self):
        facts = cp._relations_facts(_synthetic_compatibility_result())
        self.assertEqual(facts["punishment"], {
            "status": "not_evaluated", "reason": COMPAT_REASON})

    def test_compatibility_absent_table_reason_exact(self):
        original = cp.PUNISHMENT_TABLE
        cp.PUNISHMENT_TABLE = None
        try:
            facts = cp._relations_facts(
                _synthetic_compatibility_result())
        finally:
            cp.PUNISHMENT_TABLE = original
        self.assertEqual(facts["punishment"], {
            "status": "not_evaluated",
            "reason": COMPAT_ABSENT_REASON})

    def test_no_old_copy_or_punishment_fact_leak_in_sources(self):
        for relative in PRESENTATION_SOURCES:
            text = (ROOT / relative).read_text(encoding="utf-8")
            self.assertNotIn(OLD_COPY, text, relative)
            for marker in LEAK_MARKERS:
                self.assertNotIn(marker, text, relative)


if __name__ == "__main__":
    unittest.main()
