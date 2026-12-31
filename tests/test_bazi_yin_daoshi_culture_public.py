"""Exact input gates only; real original text lives in the sealed admission."""
import unittest
from tianji_kb.bazi_yin_daoshi_culture import valid,lookup,ALIASES,NAMES,PINS,SIDS,PDFS,SOURCE_SHA
from tianji_kb.runtime_catalog import RuntimeUnavailable

class YinDaoshiPublicTest(unittest.TestCase):
    def test_exact_names_and_missing_data(self):
        self.assertEqual(set(NAMES),{"印绶","倒食"})
        self.assertEqual(set(PINS),set(NAMES))
        self.assertEqual(len(ALIASES),3)
        self.assertEqual(len(set(SIDS)),2)
        for p in [*PINS.values(),*PDFS,*SOURCE_SHA]:
            self.assertRegex(p,r"^[0-9a-f]{64}$")
        for name in ALIASES:
            self.assertTrue(valid(name))
            with self.assertRaises(RuntimeUnavailable): lookup(name,{"sources":{},"entities":{}})

    def test_invalid_or_personal_requests(self):
        for name in ["印","官","财","財","七杀","偏印","印绶格","倒食运","伤官","食神","正官","偏官","正财","偏财","正财格","偏财运如何","我什么时候升官","正官 配偶","正官偏官","正官 "," 正官",None,12,False,[],{},""]:
            with self.subTest(name=name):
                self.assertFalse(valid(name))
                with self.assertRaises(ValueError): lookup(name,{})
