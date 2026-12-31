"""Real sealed-source acceptance, not the isolated candidate fixture."""
import hashlib,unittest,copy
from pathlib import Path
from fastapi.testclient import TestClient
from tianji_kb.api import create_app
from tianji_kb.resolver import EvidenceResolver
from tianji_kb.runtime_catalog import digest,RuntimeUnavailable
from tianji_kb.bazi_yin_daoshi_culture import lookup,ALIASES,NAMES,SIDS,SOURCE_SHA,PINS,MARK

ROOT=Path(__file__).resolve().parents[1]
ENDPOINT='/api/v1/bazi/yin-daoshi-culture'

class YinDaoshiSealedTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.resolver=EvidenceResolver(ROOT,review_sources=True)

    def test_source_file_and_response_rows(self):
        model=self.resolver.model
        for sid,pin in zip(SIDS,SOURCE_SHA):
            source=model["sources"][sid]
            self.assertEqual(hashlib.sha256((ROOT/source['content_path']).read_bytes()).hexdigest(),pin)
        client=TestClient(create_app(admin_read_token='sealed-fixture'))
        for name,key in ALIASES.items():
            with self.subTest(name=name):
                checked=lookup(name,model)
                result=client.post(ENDPOINT,json={'name':name})
                self.assertEqual(result.status_code,200)
                self.assertEqual(result.headers['cache-control'],'no-store')
                self.assertEqual(result.json(),checked)
                self.assertEqual(checked['key'],key)
                self.assertFalse(checked['ai_enabled'])
                self.assertEqual([x['grade'] for x in checked['editions']],['C','C'])
                self.assertEqual(checked['editions'][0]['text'],checked['editions'][1]['text'])
                self.assertEqual(len(checked['editions'][0]['text']),25 if key=='印绶' else 7)
                self.assertEqual(digest({k:v for k,v in checked.items() if k not in ('status','scope','ai_enabled')}),PINS[key])
                for forbidden in ('source_id','content_path','pdf_sha256','data/canonical/'):
                    self.assertNotIn(forbidden,result.text)
        for payload in ({'name':'官'},{'name':'偏印'},{'name':'伤官'},{'name':'食神'},{'name':'倒食运'},{'name':'正官'},{'name':'偏财'},{'name':'七杀'},{'name':'印绶','birth_date':'2000-01-01'},{'name':False},{}):
            with self.subTest(payload=payload):self.assertEqual(client.post(ENDPOINT,json=payload).status_code,422)

    def test_distinct_entities_never_rules(self):
        bundle=next(b for b in self.resolver.model['bundles'] if b['domain']=='bazi')
        for kind,count in {'classics':2,'chapters':4,'sections':4,'terms':2,'rules':0,'concepts':0}.items():
            self.assertEqual(sum('.'+MARK+'.' in row['id'] for row in bundle[kind]),count)

    def test_missing_or_mutated_sources_refuse(self):
        original=self.resolver.model
        for sid in SIDS:
            model=dict(original,sources=dict(original['sources']));model['sources'].pop(sid)
            for name in NAMES:
                with self.assertRaises(RuntimeUnavailable):lookup(name,model)
        for field in ('sha256','pdf_sha256','evidence_level','catalog_id','review_scope'):
            model=dict(original,sources=dict(original['sources']))
            model['sources'][SIDS[0]]=dict(model['sources'][SIDS[0]],**{field:'invalid'})
            with self.assertRaises(RuntimeUnavailable):lookup('印绶',model)
        for field in ('text','locator','review','source_id','chapter_id'):
            model=dict(original,entities=dict(original['entities']))
            sid='bazi.section.'+MARK+'.nlc.00'
            item=copy.deepcopy(model['entities'][sid][1]);item[field]='invalid'
            model['entities'][sid]=('sections',item)
            with self.assertRaises(RuntimeUnavailable):lookup('印绶',model)
