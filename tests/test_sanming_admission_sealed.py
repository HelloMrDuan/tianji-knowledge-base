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
        # Seventh group: exact add-only scope, prior B144 rows independently pinned.
        seventh={"classics":2,"chapters":4,"sections":4,"terms":2,"rules":0,"concepts":0}
        seventh_prior_pins={'classics': '79e5f48fb2c5b01901b61c304e9f4aa6627f0503e2ddbff8f691a8741a099aed', 'chapters': '7c61158fb2b390ded195843c3da609462998fe63937f0dc6bb0194f644de2544', 'sections': '04f9e9d688ec0810116a87b6928df5f011edd1338fc7fd0edbc8aa044a9d59f4', 'terms': '5a48362aaafdfa0f2dbd4c542935c17e21f8b08604613c3927cb1872bc78cdb6', 'rules': '7b27d0e5ec36621ddf094584fc70ae1991bb823a9127a6e85cd372916b7a302a', 'concepts': '56ae695e71c49a6c7e8052b265463d4beda9e05598785270e7530a1bb3fc4844'}
        before=dict(b)
        for k,count in seventh.items():
            group=[x for x in b[k] if ".sanming-yin-daoshi-v1." in x["id"]]
            self.assertEqual(len(group),count)
            self.assertEqual(len({x["id"] for x in b[k]}),len(b[k]))
            if count:self.assertEqual(b[k][-count:],group)
            before[k]=b[k][:-count] if count else b[k]
            self.assertEqual(hashlib.sha256(json.dumps(before[k],ensure_ascii=False,sort_keys=True,separators=(",",":")).encode()).hexdigest(),seventh_prior_pins[k])
        b=before
        # Sixth group: exact append, all prior canonical rows byte-canonical hash unchanged.
        sixth={"classics":2,"chapters":4,"sections":4,"terms":2,"rules":0,"concepts":0}
        sixth_prior_pins={'classics': 'b67d249bdc5c0683ce64d6846ebc3bb250549747ae32de3379b065990b9847c7', 'chapters': 'f2604d0a4ffff4bac52d653c73b10a2c904e785724dd3dc1a33c218f929366e6', 'sections': 'b44a98a014b73c2e58dc55c517752b61651e9b8c2e4427ab8607c0f9af2cc9c4', 'terms': 'f177300bbca762943a64acc49cdf99bc2c4f5ff6745157acdbcae998e0e6e0a8', 'rules': '7b27d0e5ec36621ddf094584fc70ae1991bb823a9127a6e85cd372916b7a302a', 'concepts': '56ae695e71c49a6c7e8052b265463d4beda9e05598785270e7530a1bb3fc4844'}
        before=dict(b)
        for k,count in sixth.items():
            group=[x for x in b[k] if ".sanming-shishang-v1." in x["id"]]
            self.assertEqual(len(group),count)
            self.assertEqual(len({x["id"] for x in b[k]}),len(b[k]))
            if count:self.assertEqual(b[k][-count:],group)
            before[k]=b[k][:-count] if count else b[k]
            self.assertEqual(hashlib.sha256(json.dumps(before[k],ensure_ascii=False,sort_keys=True,separators=(",",":")).encode()).hexdigest(),sixth_prior_pins[k])
        b=before
        # Fifth group is a separately admitted add-only culture scope.
        fifth={"classics":2,"chapters":8,"sections":8,"terms":4,"rules":0,"concepts":0}
        prior_pins={'classics': '88bff00175a1092fab551d8f1b970c62a9ff3b51b6aba15671620c1a9551c5bb', 'chapters': '4ad174906458faf3d2fad899a4f621bfc13ade116b6f8a0ef706c8886a93bd9d', 'sections': 'bd898d625cc7d4a25e2fcbc120d744f8cc78d6a026100b60bc47a701e62ce4aa', 'terms': '8d435008b6096606836098a00129fa49a6fb98b601b94a4479d7d0d933b7e55c', 'rules': '7b27d0e5ec36621ddf094584fc70ae1991bb823a9127a6e85cd372916b7a302a', 'concepts': '56ae695e71c49a6c7e8052b265463d4beda9e05598785270e7530a1bb3fc4844'}
        prior=dict(b)
        for k,count in fifth.items():
            group=[x for x in b[k] if ".sanming-officer-wealth-v1." in x["id"]]
            self.assertEqual(len(group),count)
            self.assertEqual(len({x["id"] for x in b[k]}),len(b[k]))
            if count:
                self.assertEqual(b[k][-count:],group)
            prior[k]=b[k][:-count] if count else b[k]
            self.assertEqual(hashlib.sha256(json.dumps(prior[k],ensure_ascii=False,sort_keys=True,separators=(",",":")).encode()).hexdigest(),prior_pins[k])
        b=prior
        old={"classics":7,"chapters":45,"sections":185,"terms":39,"rules":51,"concepts":18}
        inc={"classics":4,"chapters":4,"sections":63,"terms":31,"rules":0,"concepts":0}
        third={"classics":2,"chapters":4,"sections":44,"terms":22,"rules":0,"concepts":0}
        fourth={"classics":2,"chapters":2,"sections":8,"terms":4,"rules":0,"concepts":0}
        old_pins={'classics': 'a8a2adf160e1b097349a8204d46c3bd7a4deb14243ace8825bc9b76805feec17', 'chapters': '8800f4b1659a6c156058fd76ed7e5ff8e50f9af51af71aa8d294c4eb46feb185', 'sections': '08f91afdaab544a847f599aa8ee6215808a57404d4801115cf06035c210d0922', 'terms': '55f9877ed40e563f4dc0a1ad3d2997154266f2da5f6fb42bcb5f8c45d7cadd90', 'rules': '7b27d0e5ec36621ddf094584fc70ae1991bb823a9127a6e85cd372916b7a302a', 'concepts': '56ae695e71c49a6c7e8052b265463d4beda9e05598785270e7530a1bb3fc4844'}
        for k,n in old.items():
            original_group=[x for x in b[k] if ".sanming-culture" in x["id"]]
            new_group=[x for x in b[k] if ".sanming-ganzhi-gloss-v1." in x["id"]]
            fourth_group=[x for x in b[k] if ".sanming-four-name-v1." in x["id"]]
            self.assertEqual(len(b[k]),n+inc[k]+third[k]+fourth[k])
            self.assertEqual(len(original_group),inc[k])
            self.assertEqual(len(new_group),third[k])
            self.assertEqual(len(fourth_group),fourth[k])
            self.assertEqual(len({x["id"] for x in b[k]}),len(b[k]))
            self.assertEqual(len(b[k])-len(original_group)-len(new_group)-len(fourth_group),n)
            self.assertFalse({x["id"] for x in original_group}&{x["id"] for x in new_group})
            previous=b[k][:-fourth[k]] if fourth[k] else b[k]
            if third[k]:
                self.assertEqual(previous[-third[k]:],new_group)
            if fourth[k]:
                self.assertEqual(b[k][-fourth[k]:],fourth_group)
            self.assertEqual(hashlib.sha256(json.dumps(previous,ensure_ascii=False,sort_keys=True,separators=(",",":")).encode()).hexdigest(),old_pins[k])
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
