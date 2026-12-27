"""Public shape/gates only: never embed the private classical excerpts."""
import unittest
from tianji_kb.bazi_ganzhi_gloss import lookup,valid,STEMS,BRANCHES,PINS,SIDS,PDFS,SOURCE_SHA
from tianji_kb.runtime_catalog import RuntimeUnavailable

class GlossPublicTest(unittest.TestCase):
    def test_fixed_symbol_and_pin_universe(self):
        self.assertEqual(len(STEMS),10);self.assertEqual(len(BRANCHES),12)
        self.assertEqual(set(PINS),set(STEMS+BRANCHES))
        self.assertEqual(len(set(PINS.values())),22)
        for v in [*PINS.values(),*PDFS,*SOURCE_SHA]:self.assertRegex(v,r"^[0-9a-f]{64}$")
        self.assertEqual(len(set(SIDS)),2)
        for kind,symbols in [('stem',STEMS),('branch',BRANCHES)]:
            for s in symbols:
                with self.subTest(kind=kind,symbol=s):
                    self.assertTrue(valid(kind,s))
                    other='stem' if kind=='branch' else 'branch'
                    self.assertFalse(valid(other,s))
                    for x in [s+'求运势','不是'+s,'别人说'+s,s+'子',None,[s],{'symbol':s}]:
                        self.assertFalse(valid(kind,x))
                        with self.assertRaises(ValueError):lookup(kind,x,{})
                    with self.assertRaises(RuntimeUnavailable):lookup(kind,s,{'sources':{},'entities':{}})
