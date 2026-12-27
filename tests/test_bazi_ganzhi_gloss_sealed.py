import unittest,hashlib
from pathlib import Path
from tianji_kb.resolver import EvidenceResolver
from tianji_kb.runtime_catalog import digest,RuntimeUnavailable
from tianji_kb.bazi_ganzhi_gloss import lookup,STEMS,BRANCHES,PINS,SIDS,SOURCE_SHA
from tianji_kb.bazi_cultural_lookup import lookup as old_lookup
from tianji_kb.foundations import CYCLE
class GlossSealedTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):cls.resolver=EvidenceResolver(Path(__file__).resolve().parents[1],review_sources=True)
    def test_all_22_exact_source_and_scope(self):
        m=self.resolver.model
        for sid,pin in zip(SIDS,SOURCE_SHA):
            s=m['sources'][sid];self.assertEqual(s['sha256'],pin)
            self.assertEqual(hashlib.sha256((self.resolver.root/s['content_path']).read_bytes()).hexdigest(),pin)
        for kind,symbols in [('stem',STEMS),('branch',BRANCHES)]:
            for s in symbols:
                r=lookup(kind,s,m);self.assertEqual(r['symbol'],s);self.assertEqual(r['kind'],kind);self.assertFalse(r['ai_enabled'])
                self.assertEqual(len(r['editions']),2);self.assertEqual([c['grade'] for c in r['editions']],['C','C'])
                self.assertEqual(digest({k:v for k,v in r.items() if k not in ('status','scope','ai_enabled')}),PINS[s])
        d=lookup('stem','丁',m);self.assertNotEqual(d['editions'][0]['text'],d['editions'][1]['text'])
        self.assertTrue(lookup('branch','巳',m)['reading_uncertain'])
    def test_old31_and_missing_fail_closed(self):
        m=self.resolver.model
        for g in CYCLE:
            r=old_lookup(g,m);self.assertEqual(r['ganzhi'],g);self.assertFalse(r['ai_enabled']);self.assertEqual(len(r['nayin']['editions']),2)
        missing=dict(m,sources=dict(m['sources']));del missing['sources'][SIDS[0]]
        with self.assertRaises(RuntimeUnavailable):lookup('stem','甲',missing)
    def test_additive_scope_no_rules_or_concepts(self):
        b=next(x for x in self.resolver.model['bundles'] if x['domain']=='bazi')
        for k,v in {'classics':2,'chapters':4,'sections':44,'terms':22,'rules':0,'concepts':0}.items():
            rows=[r for r in b[k] if '.sanming-ganzhi-gloss-v1.' in r['id']]
            self.assertEqual(len(rows),v,k)
