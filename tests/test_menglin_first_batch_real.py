"""Sealed only: actual audited source retrieval and both existing public endpoints."""
import unittest
from pathlib import Path
from fastapi.testclient import TestClient
from tianji_kb.api import create_app
from tianji_kb.knowledge import validate_knowledge
from tianji_kb.operations.dream_knowledge import retrieve
from test_menglin_first_batch_matcher import CASES, PREFIX

QUOTES = {'bridge_big_river': '橋跨大河', 'huishi':'夢應會試',
          'wedding_congratulations':'結姻稱賀'}
OLD = ('snake','water','fire','flying','falling','dragon','fish','house','family','money',
       'death','revival','tooth_fall','tiger_house','coffin_house','rain_road','fire_door','snake_water')
ROOT=Path(__file__).resolve().parents[1]

class MenglinSealedTests(unittest.TestCase):
    def test_source_policy_original18_and_exact_new3(self):
        model=validate_knowledge(ROOT)
        bundle=next(b for b in model['bundles'] if b['domain']=='dream')
        policy=next(c for c in bundle['concepts'] if c['id']=='dream.concept.traditional_variant_v1')
        old=['dream.term.'+name for name in OLD]
        new=[PREFIX+name for name in QUOTES]
        self.assertEqual(policy['attributes']['reviewed_term_ids'][:21],old+new)
        self.assertEqual([t['id'] for t in bundle['terms']][:21],old+new)
        self.assertEqual(len(bundle['rules']),43)
        self.assertEqual(bundle['classics'][0]['body_stage'],'quarantine')
        for key in ('v2','v6'):
            source=model['sources']['dream.source.menglin-harvard-'+key]
            self.assertTrue(source['public_domain'])
            self.assertEqual(source['evidence_level'],'C')
            self.assertEqual(source['provenance_kind'],'library_scan')
            self.assertIsNone(source['commit'])
            self.assertRegex(source['pdf_sha256'], r'^[0-9a-f]{64}$')

    def test_retrieve_and_both_public_endpoints_on_exact_new_and_refusal(self):
        client=TestClient(create_app(admin_read_token='sealed-fixture'))
        for slug,(positives,wrong,abstain) in CASES.items():
            term=PREFIX+slug
            for text in positives+wrong+abstain:
                expected=text in positives
                with self.subTest(text=text,slug=slug):
                    out=retrieve(text)
                    ids=[row['term_id'] for row in out['interpretation_candidates']]
                    self.assertEqual(term in ids,expected)
                    if expected:
                        self.assertEqual(ids,[term])
                        row=out['interpretation_candidates'][0]
                        self.assertEqual(row['original_text_short_quote'], QUOTES[slug])
                        self.assertEqual(row['evidence_level'],'C')
                        self.assertIs(row['personal_prediction'],False)
                        for hit in row['input_matches']:
                            for span in hit['input_spans']:
                                self.assertEqual(text[span['start']:span['end']],span['text'])
                        refs=[out['evidence'][ref] for ref in row['evidence_ids']]
                        self.assertEqual(refs[0]['original_text'],QUOTES[slug])
                        self.assertEqual(refs[0]['classic_title'],'梦林玄解')
                        self.assertTrue(all(r['sha256'] and r['locator'] and r['commit'] is None for r in refs))
                    self.assertFalse(out['ai_enabled'])
                    for url,field in (('/api/v1/dream/culture','matches'),('/api/v1/dream/interpret','symbols')):
                        response=client.post(url,json={'dream_text':text})
                        self.assertEqual(response.status_code,200)
                        data=response.json()
                        found=[row for row in data[field] if row['short_quote']==QUOTES[slug]]
                        self.assertEqual(len(found),int(expected))
                        if expected:
                            self.assertEqual(len(data[field]),1)
                            self.assertEqual(found[0]['source_title'],'梦林玄解')
                            self.assertEqual(found[0]['evidence_level'],'C')
                        self.assertFalse(data['personal_prediction'])
                        self.assertFalse(data['ai_enabled'])
                        self.assertEqual(response.headers['cache-control'],'no-store')
                        for forbidden in ('data/canonical/','source_id','input_spans','pdf_sha256'):
                            self.assertNotIn(forbidden,response.text)

if __name__=='__main__':
    unittest.main()
