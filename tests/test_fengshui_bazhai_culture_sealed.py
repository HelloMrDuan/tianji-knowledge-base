"""Full authorized real source release gate; no synthetic backend in this suite."""
import hashlib
import json
import unittest
from pathlib import Path
from tianji_kb.resolver import EvidenceResolver
from tianji_kb.fengshui_bazhai_culture import lookup, PREFIX, SOURCE_IDS
from tianji_kb.operations.fengshui_chart import chart
from tianji_kb.runtime_catalog import RuntimeUnavailable
from test_fengshui_bazhai_culture import EXPECTED, SOURCES

ROOT=Path(__file__).resolve().parents[1]

class BazhaiRealSourceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.resolver=EvidenceResolver(ROOT,review_sources=True)

    def test_only_scoped_growth_in_fengshui(self):
        bundle=next(b for b in self.resolver.model["bundles"] if b["domain"]=="fengshui")
        bases={"classics":6,"chapters":9,"sections":22,"terms":37,"rules":8,"concepts":3}
        increments={"classics":2,"chapters":3,"sections":4,"terms":8,"rules":0,"concepts":0}
        for k,old in bases.items():
            entries=bundle[k]
            self.assertEqual(len(entries),old+increments[k])
            self.assertEqual(sum(".bazhai-culture." in e["id"] for e in entries),increments[k])
            self.assertEqual(len({e["id"] for e in entries}),len(entries))

    def test_exact_two_actual_short_source_files(self):
        for sid,(_,work,edition,catalog,pdf,pin,groups) in zip(SOURCE_IDS,SOURCES):
            s=self.resolver.sources[sid];path=ROOT/s["content_path"]
            self.assertEqual(hashlib.sha256(path.read_bytes()).hexdigest(),pin)
            self.assertEqual(s["sha256"],pin)
            actual=json.loads(path.read_text())
            self.assertEqual((actual["classic"],actual["edition"],actual["catalog_id"],actual["pdf_sha256"]),(work,edition,catalog,pdf))
            self.assertEqual(actual["evidence_grade_ceiling"],"C")
            self.assertFalse(actual["independent_doctrinal_vote"])
            self.assertEqual(set(actual["groups"]),{"east","west"})
            for key,(label,text,locator,_,_) in groups.items():
                group=actual["groups"][key]
                self.assertEqual((group["text"],group["label"],group["locator"]),(text,label,locator))
                self.assertEqual(len(group["image_sha256"]),64)

    def test_every_actual_symbol_and_missing_ref_fails_closed(self):
        model=self.resolver.model
        for symbol,(_,_,group) in EXPECTED.items():
            r=lookup(symbol,model);self.assertFalse(r["ai_enabled"])
            self.assertEqual(r["trigram"],symbol)
            self.assertEqual(len(r["citations"]),2)
            for c,(_,work,edition,_,_,_,groups) in zip(r["citations"],SOURCES):
                label,quote,locator,_,_=groups[group]
                self.assertEqual((c["work"],c["edition"],c["locator"],c["label"],c["text"],c["grade"]),(work,edition,locator,label,quote,"C"))
        missing=dict(model);missing["entities"]=dict(model["entities"])
        missing["entities"].pop(PREFIX+"dui")
        with self.assertRaises(RuntimeUnavailable):lookup("坎",missing)

    def test_original_compass_24_centers_unchanged_by_separate_lookup(self):
        values=[i*15 for i in range(24)]
        before=[chart(v) for v in values]
        for symbol in EXPECTED:lookup(symbol,self.resolver.model)
        after=[chart(v) for v in values]
        self.assertEqual(after,before)
        self.assertEqual([r["result"]["mountain"] for r in after],list("子癸丑艮寅甲卯乙辰巽巳丙午丁未坤申庚酉辛戌乾亥壬"))
        self.assertTrue(all(r["result"]["period"] is None for r in after))
        self.assertTrue(all("fengshui.term.bazhai-culture" not in str(r) for r in after))
if __name__=="__main__":unittest.main()
