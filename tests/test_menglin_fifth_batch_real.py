"""Sealed-only: strict fifth-batch original text and both public routes."""
import unittest
from pathlib import Path
from fastapi.testclient import TestClient
from tianji_kb.api import create_app
from tianji_kb.knowledge import validate_knowledge
from tianji_kb.operations.dream_knowledge import retrieve
from test_menglin_fifth_batch_matcher import CASES, PREFIX

ROOT = Path(__file__).resolve().parents[1]
QUOTES = {
    'face_to_face_weeping': ('夢與人對坐流泣', '与人对坐流泪'),
    'cry_aloud_tears_flowing': ('夢放聲大哭涕淚交垂', '放声大哭且流泪'),
}
SOURCE = 'dream.source.menglin-harvard-v6'

class MenglinFifthRealTests(unittest.TestCase):
    def test_exact_source_and_two_scene_extension(self):
        m = validate_knowledge(ROOT)
        b = next(b for b in m['bundles'] if b['domain'] == 'dream')
        expected = [PREFIX + key for key in QUOTES]
        self.assertEqual(len(b['terms']), 63)
        self.assertEqual(len(b['rules']), 63)
        self.assertEqual([t['id'] for t in b['terms'][48:50]], expected)
        self.assertEqual(b['concepts'][0]['attributes']['reviewed_term_ids'], [t['id'] for t in b['terms']])
        source = m['sources'][SOURCE]
        self.assertEqual(source['sha256'], '882d06169fb7db6e6ba9584c6810d79cfae9e84883cb53973d863ae16498668d')
        self.assertEqual(source['evidence_level'], 'C')
        self.assertTrue(source['public_domain'])
        for term, (quote, label) in zip(b['terms'][48:50], QUOTES.values()):
            self.assertEqual(term['attributes']['scene'], label)
            self.assertEqual(term['source_refs'][0]['source_id'], SOURCE)
            self.assertEqual(term['source_refs'][0]['original_text'], quote)
            self.assertEqual(term['attributes']['original_text_short_quote'], quote)
            self.assertFalse(term['attributes']['ai_enabled'])
            self.assertFalse(term['attributes']['public_enabled'])

    def test_strict_retrieval_and_both_routes(self):
        client = TestClient(create_app(admin_read_token='sealed-fixture'))
        scenarios = []
        for key, (positives, negatives) in CASES.items():
            scenarios += [(text, (key,)) for text in positives]
            scenarios += [(text, ()) for text in negatives]
        scenarios.append(('我梦见和人对坐流泪，后来我又梦见自己放声大哭泪流满面', tuple(QUOTES)))
        for text, keys in scenarios:
            with self.subTest(text=text):
                ids = [PREFIX + key for key in keys]
                out = retrieve(text)
                candidates = out['interpretation_candidates']
                self.assertEqual([c['term_id'] for c in candidates], ids)
                self.assertFalse(out['ai_enabled'])
                for candidate, key in zip(candidates, keys):
                    quote, _ = QUOTES[key]
                    self.assertEqual(candidate['original_text_short_quote'], quote)
                    self.assertEqual(candidate['evidence_level'], 'C')
                    self.assertFalse(candidate['personal_prediction'])
                    for hit in candidate['input_matches']:
                        for span in hit['input_spans']:
                            self.assertEqual(text[span['start']:span['end']], span['text'])
                    evidence = [out['evidence'][eid] for eid in candidate['evidence_ids']]
                    self.assertEqual(evidence[0]['original_text'], quote)
                    self.assertTrue(evidence[0]['locator'])
                for url, field in (('/api/v1/dream/culture','matches'), ('/api/v1/dream/interpret','symbols')):
                    response = client.post(url, json={'dream_text':text})
                    self.assertEqual(response.status_code, 200)
                    self.assertEqual(response.headers['cache-control'], 'no-store')
                    data = response.json()
                    self.assertFalse(data['ai_enabled'])
                    self.assertFalse(data['personal_prediction'])
                    expected = [(QUOTES[k][0], QUOTES[k][1], 'C') for k in keys]
                    self.assertEqual([(row['short_quote'], row['scene'], row['evidence_level']) for row in data[field]], expected)
                    for forbidden in ('data/canonical/', 'source_id', 'input_spans', 'pdf_sha256'):
                        self.assertNotIn(forbidden, response.text)

if __name__ == '__main__':
    unittest.main()
