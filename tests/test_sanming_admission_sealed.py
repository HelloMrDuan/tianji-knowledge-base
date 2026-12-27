"""Actual sealed runtime gate, not public fixtures or API mocks."""
import collections
import hashlib
import json
import unittest
from pathlib import Path
from tianji_kb.resolver import EvidenceResolver
from tianji_kb.bazi_cultural_lookup import lookup, SOURCE_IDS, PREFIX
from tianji_kb.foundations import CYCLE
from tianji_kb.runtime_catalog import RuntimeUnavailable
from test_sanming_admission_public import PINS

ROOT=Path(__file__).resolve().parents[1]
class FormalSealedTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):cls.resolver=EvidenceResolver(ROOT,review_sources=True)
    def test_bazi_old_new_precise_counts(self):
        m=self.resolver.model
        b=next(b for b in m["bundles"] if b["domain"]=="bazi")
        old={"classics":7,"chapters":45,"sections":185,"terms":39,"rules":51,"concepts":18}
        inc={"classics":4,"chapters":4,"sections":63,"terms":31,"rules":0,"concepts":0}
        third={"classics":2,"chapters":4,"sections":44,"terms":22,"rules":0,"concepts":0}
        for k,n in old.items():
            original_group=[x for x in b[k] if ".sanming-culture" in x["id"]]
            new_group=[x for x in b[k] if ".sanming-ganzhi-gloss-v1." in x["id"]]
            self.assertEqual(len(b[k]),n+inc[k]+third[k])
            self.assertEqual(len(original_group),inc[k])
            self.assertEqual(len(new_group),third[k])
            self.assertEqual(len({x["id"] for x in b[k]}),len(b[k]))
            self.assertEqual(len(b[k])-len(original_group)-len(new_group),n)
            self.assertFalse({x["id"] for x in original_group}&{x["id"] for x in new_group})
            if third[k]:
                self.assertEqual(b[k][-third[k]:],new_group)
    def test_source_actual_bytes_pinned(self):
        for sid,pin in PINS.items():
            src=self.resolver.sources[sid]; path=ROOT/src["content_path"]
            self.assertTrue(path.is_file())
            self.assertEqual(hashlib.sha256(path.read_bytes()).hexdigest(),pin[2])
            self.assertEqual(src["sha256"],pin[2])
    def test_full_sixty_and_historical_boundaries(self):
        model=self.resolver.model;seen=collections.Counter()
        for g in CYCLE:
            r=lookup(g,model);seen[r["nayin"]["element"]]+=1
            self.assertEqual(r["ganzhi"],g);self.assertFalse(r["ai_enabled"])
            self.assertEqual(len(r["nayin"]["editions"]),2)
            self.assertEqual(len(r["xunkong"]["unlisted_branches"]),2)
        self.assertEqual(seen,collections.Counter(dict.fromkeys("金木水火土",12)))
        a,b=lookup("辛巳",model)["nayin"]["editions"]
        self.assertTrue(a["reading_uncertain"]);self.assertFalse(b["reading_uncertain"])
        self.assertNotEqual(a["text"],b["text"])
        a,b=lookup("壬寅",model)["nayin"]["editions"]
        self.assertEqual(len(a["alternate_readings"]),1);self.assertEqual(b["alternate_readings"],[])
        self.assertNotEqual(a["alternate_readings"][0]["text"],a["text"])
        self.assertEqual(lookup("甲子",model)["xunkong"]["unlisted_branches"],["戌","亥"])
        self.assertEqual(lookup("癸亥",model)["xunkong"]["unlisted_branches"],["子","丑"])
    def test_catalog_projection_missing_source_ref_rejected(self):
        m=dict(self.resolver.model);m["entities"]=dict(m["entities"])
        m["entities"].pop(PREFIX+"nayin-29")
        with self.assertRaises(RuntimeUnavailable):lookup("甲子",m)
if __name__=="__main__":unittest.main()
