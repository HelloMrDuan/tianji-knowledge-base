"""Actual source-verified private read-only four-name admission."""
import copy
import hashlib
import unittest
from pathlib import Path
from tianji_kb.resolver import EvidenceResolver
from tianji_kb.runtime_catalog import digest,RuntimeUnavailable
from tianji_kb.bazi_four_name_culture import (lookup,ALIASES,NAMES,SIDS,SOURCE_SHA,PINS,MARK)

ROOT=Path(__file__).resolve().parents[1]

class FourNameSealedTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):cls.resolver=EvidenceResolver(ROOT,review_sources=True)
    def test_real_source_bytes_citations_aliases_and_pins(self):
        m=self.resolver.model
        for sid,pin in zip(SIDS,SOURCE_SHA):
            s=m["sources"][sid];self.assertEqual(s["sha256"],pin)
            self.assertEqual(hashlib.sha256((self.resolver.root/s["content_path"]).read_bytes()).hexdigest(),pin)
        for query,key in ALIASES.items():
            with self.subTest(query=query):
                r=lookup(query,m);self.assertEqual(r["key"],key);self.assertEqual(r["historical_name"],NAMES[key])
                self.assertFalse(r["ai_enabled"]);self.assertEqual([x["grade"] for x in r["editions"]],["C","C"])
                self.assertEqual(r["editions"][0]["text"],r["editions"][1]["text"])
                self.assertEqual(digest({k:v for k,v in r.items() if k not in ("status","scope","ai_enabled")}),PINS[key])
    def test_exact_additions_and_not_rules(self):
        b=next(x for x in self.resolver.model["bundles"] if x["domain"]=="bazi")
        before=dict(b)
        for k,count in {"classics":2,"chapters":4,"sections":4,"terms":2,"rules":0,"concepts":0}.items():
            group=[r for r in b[k] if ".sanming-yin-daoshi-v1." in r["id"]]
            self.assertEqual(len(group),count)
            if count:self.assertEqual(b[k][-count:],group)
            before[k]=b[k][:-count] if count else b[k]
        b=before
        before=dict(b)
        for k,count in {"classics":2,"chapters":4,"sections":4,"terms":2,"rules":0,"concepts":0}.items():
            group=[r for r in b[k] if ".sanming-shishang-v1." in r["id"]]
            self.assertEqual(len(group),count)
            if count:self.assertEqual(b[k][-count:],group)
            before[k]=b[k][:-count] if count else b[k]
        b=before
        for k,v in {"classics":2,"chapters":2,"sections":8,"terms":4,"rules":0,"concepts":0}.items():
            group=[r for r in b[k] if "."+MARK+"." in r["id"]]
            self.assertEqual(len(group),v,k)
            fifth_count={"classics":2,"chapters":8,"sections":8,"terms":4,"rules":0,"concepts":0}[k]
            fifth_group=[r for r in b[k] if ".sanming-officer-wealth-v1." in r["id"]]
            self.assertEqual(len(fifth_group),fifth_count)
            if fifth_count:self.assertEqual(b[k][-fifth_count:],fifth_group)
            prior=b[k][:-fifth_count] if fifth_count else b[k]
            if v:self.assertEqual(prior[-v:],group)
    def test_missing_source_or_tamper_fails_closed(self):
        original=self.resolver.model
        for sid in SIDS:
            m=dict(original,sources=dict(original["sources"]));m["sources"].pop(sid)
            for name in NAMES:
                with self.assertRaises(RuntimeUnavailable):lookup(name,m)
        for field in ("sha256","pdf_sha256","evidence_level","catalog_id"):
            m=dict(original,sources=dict(original["sources"]))
            m["sources"][SIDS[0]]=dict(m["sources"][SIDS[0]],**{field:"invalid"})
            with self.assertRaises(RuntimeUnavailable):lookup("印",m)
        for field in ("text","locator","review","source_id"):
            m=dict(original,entities=dict(original["entities"]))
            sid="bazi.section."+MARK+".nlc.00";tid="bazi.term."+MARK+".00"
            entry=copy.deepcopy(m["entities"][sid][1]);entry[field]="invalid"
            m["entities"][sid]=("sections",entry)
            if field=="text":
                term=copy.deepcopy(m["entities"][tid][1]);term["source_refs"][0]["original_text"]="invalid";m["entities"][tid]=("terms",term)
            with self.assertRaises(RuntimeUnavailable):lookup("印",m)
