"""Exact-input public gates. The approved quotations are only in sealed data."""
import unittest
from tianji_kb.bazi_four_name_culture import valid,lookup,ALIASES,NAMES,PINS,SIDS,PDFS,SOURCE_SHA
from tianji_kb.runtime_catalog import RuntimeUnavailable

class FourNamePublicTest(unittest.TestCase):
    def test_exact_names_and_scope(self):
        self.assertEqual(set(NAMES), {"印","食","官","財"})
        self.assertEqual(set(PINS),set(NAMES))
        self.assertEqual(len(ALIASES),11)
        self.assertEqual(set(ALIASES.values()),set(NAMES))
        for p in [*PINS.values(),*PDFS,*SOURCE_SHA]:
            self.assertRegex(p,r"^[0-9a-f]{64}$")
        self.assertEqual(len(set(SIDS)),2)
        for name in ALIASES:
            self.assertTrue(valid(name))
            with self.assertRaises(RuntimeUnavailable):
                lookup(name,{"sources":{},"entities":{}})
    def test_no_personal_interpretation_or_unrelated_matches(self):
        for name in ["正官","偏印","伤官","比肩","七杀","正财","偏财","八字","我的印星强不强","印绶命运如何","食神格富贵吗","我的食神能生财吗","我什么时候升官","官煞混杂是否凶","我财运如何","妻财说明能控制妻子吗",None,False,12,["印"],{"name":"印"}," 印","印 ",""]:
            with self.subTest(name=name):
                self.assertFalse(valid(name))
                with self.assertRaises(ValueError):
                    lookup(name,{})
