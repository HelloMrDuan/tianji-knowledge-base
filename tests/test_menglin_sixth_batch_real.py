"""Sealed-only exact sixth-batch source and API acceptance; run only after authorization and actual private Canonical assembly."""
import hashlib
import unittest
from pathlib import Path
from fastapi.testclient import TestClient
from tianji_kb.api import create_app
from tianji_kb.knowledge import validate_knowledge
from tianji_kb.operations.dream_knowledge import retrieve
from test_menglin_sixth_batch_matcher import CASES, PREFIX
ROOT=Path(__file__).resolve().parents[1]
SOURCE='dream.source.menglin-harvard-v6'
QUOTES={'boat_inside_room': ('夢房內乘舟', '屋内乘船'), 'boat_watch_sun_moon': ('夢乘舟看日月', '乘船看日月'), 'board_boat_cross_ferry': ('夢登舟渡關津', '登舟渡关津'), 'drink_on_boat': ('夢舟中飲酒', '船中饮酒'), 'lie_in_small_boat': ('夢身臥小舟中', '身卧小舟'), 'cabin_leak_wets_clothes': ('夢船艙水漏沾衣', '船舱漏水沾衣'), 'capsized_river_rescued_ashore': ('夢覆舟江中有他船救扶登岸', '江中覆舟获另一船救上岸'), 'favorable_sail_reaches_shore': ('夢順帆達岸', '顺帆达岸')}

class MenglinSixthRealTests(unittest.TestCase):
    def test_exact_source_order_and_eight_scene_extension(self):
        model=validate_knowledge(ROOT);b=next(b for b in model['bundles'] if b['domain']=='dream')
        self.assertEqual(len(b['terms']),63);self.assertEqual(len(b['rules']),63)
        ids=[t['id'] for t in b['terms']];self.assertEqual(ids[50:58],[PREFIX+k for k in QUOTES]);self.assertEqual(len(set(ids)),63)
        concept=next(c for c in b['concepts'] if c['id']=='dream.concept.traditional_variant_v1');self.assertEqual(concept['attributes']['reviewed_term_ids'],ids)
        source=model['sources'][SOURCE];self.assertEqual(source['pdf_sha256'],'cf5a6179f32c75a24ac07fa31969c66451fdd173e0189c7665d7434a606d86a4');self.assertEqual(source['evidence_level'],'C');self.assertTrue(source['public_domain']);self.assertIsNone(source['commit'])
        body=(ROOT/source['content_path']).read_bytes();self.assertEqual(hashlib.sha256(body).hexdigest(),source['sha256'])
        for term,(quote,label) in zip(b['terms'][50:58],QUOTES.values()):
            self.assertEqual(term['attributes']['scene'],label);self.assertEqual(term['source_refs'][0]['source_id'],SOURCE);self.assertEqual(term['source_refs'][0]['original_text'],quote);self.assertEqual(term['attributes']['original_text_short_quote'],quote);self.assertIn(quote.encode('utf-8'),body);self.assertFalse(term['attributes']['ai_enabled']);self.assertFalse(term['attributes']['public_enabled'])
    def test_new_exact_scenes_and_near_misses_both_routes(self):
        client=TestClient(create_app(admin_read_token='sealed-fixture'));scenarios=[]
        for key,(positives,negatives) in CASES.items():
            scenarios.extend((text,(key,)) for text in positives);scenarios.extend((text,()) for text in negatives)
        scenarios.append(('我梦见我在房间里坐船，然后我又梦见舟中饮酒',('boat_inside_room','drink_on_boat')))
        for text,keys in scenarios:
            with self.subTest(text=text):
                ids=[PREFIX+k for k in keys];out=retrieve(text);self.assertEqual([c['term_id'] for c in out['interpretation_candidates']],ids);self.assertFalse(out['ai_enabled']);self.assertFalse(out['public_enabled'])
                for candidate,key in zip(out['interpretation_candidates'],keys):
                    quote,label=QUOTES[key];self.assertEqual(candidate['original_text_short_quote'],quote);self.assertEqual(candidate['scene'],label);self.assertEqual(candidate['evidence_level'],'C');self.assertFalse(candidate['personal_prediction']);refs=[out['evidence'][ref] for ref in candidate['evidence_ids']];self.assertTrue(any(ref['original_text']==quote and ref['locator'] for ref in refs));
                    for hit in candidate['input_matches']:
                        for span in hit['input_spans']:self.assertEqual(text[span['start']:span['end']],span['text'])
                for url,field in (('/api/v1/dream/culture','matches'),('/api/v1/dream/interpret','symbols')):
                    resp=client.post(url,json={'dream_text':text});self.assertEqual(resp.status_code,200);self.assertEqual(resp.headers['cache-control'],'no-store');data=resp.json();self.assertFalse(data['ai_enabled']);self.assertFalse(data['personal_prediction']);self.assertEqual([(row['short_quote'],row['scene'],row['evidence_level'])for row in data[field]],[(QUOTES[k][0],QUOTES[k][1],'C')for k in keys]);
                    for forbidden in ('data/canonical/','source_id','input_spans','pdf_sha256'):self.assertNotIn(forbidden,resp.text)
if __name__=='__main__':unittest.main()
