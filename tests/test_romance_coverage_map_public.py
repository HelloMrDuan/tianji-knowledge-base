"""Public-only coverage prose regression; never substitutes for sealed acceptance."""
from pathlib import Path
import unittest

from tianji_kb.claim_capabilities import SCENARIO_CLAIMS
from tianji_kb.product_coverage import capability_map

ROOT = Path(__file__).resolve().parents[1]


class RomanceCoverageMapPublicTests(unittest.TestCase):
    def setUp(self):
        # Isolate the actual renderer without fabricated private evidence.
        self.bindings = SCENARIO_CLAIMS["romance"]
        self.report = {
            "_audit": {"topics": {}, "engines": {}},
            "romance": {
                "name": "桃花姻缘", "status": "PARTIAL",
                "scenario_id": "romance",
                "scenario_status": {
                    "runtime_implemented": True, "structural_public_release": True
                },
                "required_topics": [], "supported_capabilities": [],
                "claim_capabilities": self.bindings, "missing_dependencies": [],
                "blocked_claims": ["结婚时间", "桃花概率", "由咸池推人品",
                                   "由官星推现代伴侣身份"],
            },
        }

    def test_map_distinguishes_actual_structure_from_ready_claims(self):
        rendered = capability_map(self.report)
        self.assertNotIn("当前 romance 只接咸池", rendered)
        self.assertIn("正式 READY claim 仍只有咸池结构", rendered)
        for field in ("natal_relations", "annual_branch_relations",
                      "spouse_palace_year_relations", "spouse_star_year_pairing"):
            self.assertIn(f"`{field}`", rendered)
        self.assertIn("未显式选择时不返回配偶星配对块", rendered)
        self.assertIn("不判断合化效力、旺衰喜忌、婚期或吉凶", rendered)
        self.assertEqual(set(self.bindings), {"romance.xianchi_structure"})
        ready = [line for line in rendered.splitlines() if "：READY；" in line]
        self.assertEqual(len(ready), 1)
        self.assertIn("romance.xianchi_structure", ready[0])
        self.assertIn("AI=false", rendered)
        doc = (ROOT / "docs/product/KNOWLEDGE_CAPABILITY_MAP.md").read_text(
            encoding="utf-8")
        prose = next(line for line in rendered.splitlines()
                     if "正式 READY claim 仍只有咸池结构" in line)
        self.assertIn(prose, doc)


if __name__ == "__main__":
    unittest.main()
